package main

// The socket: one connection, one seat.
//
// The protocol is deliberately tiny, because everything interesting already
// happened in `internal/rooms`: the server sends the seat's own projection, and
// the client sends moves. There is no subscribe, no room list, no acknowledgement
// — a re-send is a move the engine refuses with a reason, which is the same thing
// the second click of a double-tap gets.
//
//	server → client   {roomId, seat, hand, legal, trick, …}   (rooms.View)
//	                  {error: "..."}                          (a refused move)
//	client → server   {"kind":"play","card":17}               (rooms.Action)
//
// The connection is authenticated the same way the lobby is: the session cookie,
// so a browser is one player per window. The **development door** also accepts
// `?as=<email>`, and only when the harness is running without a Google client id:
// that is what makes "two windows, two players" testable on one machine, and it
// is exactly as trustworthy as the dev sign-in the lobby already offers.

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"sync"

	"golang.org/x/net/websocket"

	"shelem/backend/internal/rooms"
)

// socketOutbox is a seat's connection: writes are serialised here because a
// broadcast and a fresh view can be produced by different goroutines.
type socketOutbox struct {
	mu   sync.Mutex
	conn *websocket.Conn
}

func (o *socketOutbox) Send(payload []byte) error {
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.conn == nil {
		return nil
	}
	_, err := o.conn.Write(payload)
	return err
}

// registerWS serves the room socket.
func registerWS(mux *http.ServeMux, roomSvc *rooms.Service, identity *identityAPI, sess *session, devSignIn bool) {
	mux.Handle("/ws", websocket.Handler(func(conn *websocket.Conn) {
		serveSocket(conn, roomSvc, identity, sess, devSignIn)
	}))
}

// socketPlayer works out which account this connection belongs to: the session
// cookie, or — in the development configuration only — the `as` query parameter.
//
// It is one function so there is one place where "a connection becomes a player"
// is decided, and one place to look when that decision is wrong.
func socketPlayer(conn *websocket.Conn, identity *identityAPI, sess *session, devSignIn bool) (rooms.Player, error) {
	if devSignIn {
		if email := strings.TrimSpace(conn.Request().URL.Query().Get("as")); email != "" {
			token := `{"email":"` + email + `"}`
			player, created, err := identity.svc.SignIn(context.Background(), token)
			if err != nil {
				return rooms.Player{}, err
			}
			// The same first-sight work the lobby's sign-in does: a socket player
			// is a player, and must be able to pay an entry fee.
			identity.afterSignIn(context.Background(), player, created, false)
			return rooms.Player{ID: player.ID, Handle: player.Handle, Name: player.Name}, nil
		}
	}
	playerID := sess.Current()
	player := rooms.Player{ID: playerID}
	if known, ok := identity.svc.ByID(playerID); ok {
		player.Handle = known.Handle
		player.Name = known.Name
	}
	return player, nil
}

// serveSocket runs one connection: attach the seat, push the table, then read
// moves until the socket closes.
func serveSocket(conn *websocket.Conn, roomSvc *rooms.Service, identity *identityAPI, sess *session, devSignIn bool) {
	roomID := strings.TrimSpace(conn.Request().URL.Query().Get("room"))
	player, err := socketPlayer(conn, identity, sess, devSignIn)
	if err != nil {
		_ = json.NewEncoder(conn).Encode(map[string]string{"error": faErr(err)})
		return
	}
	out := &socketOutbox{conn: conn}
	room, err := roomSvc.Attach(roomID, player.ID, out)
	if err != nil {
		_ = json.NewEncoder(conn).Encode(map[string]string{"error": faErr(faRoomErr(err))})
		return
	}
	// The first thing a seat is told is the table, so a client never has to ask.
	_ = roomSvc.Send(room.ID, player.ID)
	defer roomSvc.Detach(room.ID, player.ID)

	for {
		var action rooms.Action
		if err := websocket.JSON.Receive(conn, &action); err != nil {
			// EOF, a closed socket, or a malformed frame: all of them are "the
			// connection is over", and the seat is held for the grace window.
			return
		}

		if err := roomSvc.Act(room.ID, player.ID, action); err != nil {
			// A refused move is not a broken connection: the seat is told why and
			// the table is re-sent, so a client that misread the state catches up.
			out.mu.Lock()
			_ = json.NewEncoder(out.conn).Encode(map[string]string{"error": faErr(roomErr(err))})
			out.mu.Unlock()
			_ = roomSvc.Send(room.ID, player.ID)
			continue
		}
		// Every accepted move already broadcast the new table to all four seats.
	}
}

// roomErr maps the room layer's refusals into something a player can read.
func roomErr(err error) error { return faRoomErr(err) }
