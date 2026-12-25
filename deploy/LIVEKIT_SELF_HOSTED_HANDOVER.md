# Self-Hosted LiveKit SFU Handover Guide (Production VPS)

This guide is for the deployment / backend agent to run **self-hosted LiveKit Server** on **our own VPS** (NOT LiveKit Cloud) and connect it to the existing Shelem & Hokm backend + React Native app.

---

## 1. What Is Already Implemented in This Repo

1. **Backend JWT endpoint (`server.ts` → `POST /api/livekit/token`)**:
   - Auth-protected (`requireAuth`) and membership-checked (user must be seated in the room/match).
   - Enforces Waiting Room media consent server-side (`canPublish: mediaAllowed`, `canSubscribe: true`).
   - Mints standard HS256 LiveKit JWTs via Node `crypto.createHmac` (zero extra npm dependencies, zero hardcoded secrets).
   - Room naming convention: `shelem_<roomId>`.
   - Returns `{ enabled: false, canPublish }` cleanly when env vars are missing; returns `{ enabled: true, url, roomName, token, canPublish }` when configured.
2. **Environment placeholders (`.env.example`)**:
   - `LIVEKIT_URL=""`
   - `LIVEKIT_API_KEY=""`
   - `LIVEKIT_API_SECRET=""`
3. **Client media layer (`mobile-rn/src/media/nativeMedia.tsx`)**:
   - Probes `POST /api/livekit/token` on join and updates `transport` (`'livekit' | 'relay'`).
   - Already enforces ultra-low bandwidth: **Opus mono 18 kbps DTX/FEC** + **160×160 px @ 10–12 fps (~90 kbps max)** video + Android speakerphone routing boost (`ShelemNative.setSpeakerphoneOn(true)`).
   - Currently falls back to the tuned P2P/TURN WebRTC relay when LiveKit is unconfigured OR until the LiveKit client SDK is installed.

---

## 2. What Remains for the Server / Deploy Agent

### A. DNS & Firewall Ports on Your Own VPS
Point a subdomain (e.g. `livekit.yourdomain.com`) to your VPS public IPv4 address.

Open these ports:
- `80/tcp` & `443/tcp` — TLS termination (Nginx / Caddy) for `wss://livekit.yourdomain.com`
- `7880/tcp` — LiveKit HTTP/WebSocket signaling (localhost only if behind reverse proxy)
- `7881/tcp` — WebRTC over TCP fallback (for restrictive mobile networks)
- `50000-50100/udp` — WebRTC media (RTP/RTCP) — keep range compact for small-to-medium rooms
- `3478/udp` — Built-in STUN (and `5349/tcp` if enabling built-in TURN/TLS)

### B. Generate Strong Credentials (Never Commit!)
```bash
# Example using openssl:
export LIVEKIT_API_KEY="LK$(openssl rand -hex 8)"
export LIVEKIT_API_SECRET="$(openssl rand -hex 32)"
```

### C. Self-Hosted `livekit.yaml`
Save to `/opt/livekit/livekit.yaml`:
```yaml
port: 7880
rtc:
  tcp_port: 7881
  port_range_start: 50000
  port_range_end: 50100
  use_external_ip: true

# Restrict codecs & keep bandwidth low for 4-player mobile tables
room:
  auto_create: true
  empty_timeout: 300
  max_participants: 8
  enabled_codecs:
    - mime: audio/opus
    - mime: video/vp8
    - mime: video/h264

keys:
  REPLACE_WITH_LIVEKIT_API_KEY: REPLACE_WITH_LIVEKIT_API_SECRET

# Optional built-in TURN for strict Iranian/corporate NATs:
turn:
  enabled: true
  domain: turn.yourdomain.com
  tls_port: 5349
  udp_port: 3478
  # external_tls: true  # set true if TLS is terminated by proxy

logging:
  level: info
```

### D. `docker-compose.yml` (Host Network Recommended for WebRTC UDP)
Save to `/opt/livekit/docker-compose.yml`:
```yaml
services:
  livekit:
    image: livekit/livekit-server:latest
    container_name: shelem-livekit
    restart: unless-stopped
    network_mode: host
    command: --config /etc/livekit.yaml
    volumes:
      - ./livekit.yaml:/etc/livekit.yaml:ro
```
Start it:
```bash
cd /opt/livekit && docker compose up -d && docker compose logs -f --tail=40
```

### E. Nginx WSS Reverse Proxy Snippet
```nginx
server {
    listen 443 ssl http2;
    server_name livekit.yourdomain.com;

    ssl_certificate     /etc/letsencrypt/live/livekit.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/livekit.yourdomain.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:7880;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 86400;
    }
}
```

### F. Connect the Game Backend (`server.ts`)
Set these environment variables in your production server `.env` / systemd / container config (never commit real values):
```env
LIVEKIT_URL="wss://livekit.yourdomain.com"
LIVEKIT_API_KEY="REPLACE_WITH_LIVEKIT_API_KEY"
LIVEKIT_API_SECRET="REPLACE_WITH_LIVEKIT_API_SECRET"
```
Restart the backend server (`npm run build:server` then restart `node dist-server/server.mjs`).

### G. Smoke-Test Backend Token Endpoint
```bash
curl -sS -X POST "https://YOUR_API_HOST/api/livekit/token" \
  -H "Authorization: Bearer YOUR_USER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"roomId":"ACTIVE_ROOM_ID"}' | jq .
```
Expected when configured:
```json
{
  "enabled": true,
  "url": "wss://livekit.yourdomain.com",
  "roomName": "shelem_ACTIVE_ROOM_ID",
  "token": "eyJhbGciOiJIUzI1NiJ9...",
  "canPublish": false
}
```
Confirm `canPublish` flips to `true` only after Waiting Room media permission is granted (unanimous on official tables, host toggle on custom tables).

---

## 3. Optional Next Step: Full Client SFU SDK Wiring (Android RN)

Right now `mobile-rn/src/media/nativeMedia.tsx` already probes `/api/livekit/token` and keeps the low-bandwidth WebRTC relay running so calls work immediately. To switch the actual media tracks to flow through the self-hosted LiveKit SFU instead of peer-to-peer relay:

1. Install in `mobile-rn/`:
   - `livekit-client`
   - `@livekit/react-native`
   - `@livekit/react-native-webrtc` (note: check compatibility with existing `react-native-webrtc` — replace rather than duplicate)
2. Call `registerGlobals()` once in `mobile-rn/index.js`.
3. In `mobile-rn/src/media/nativeMedia.tsx`, when `POST /api/livekit/token` returns `{ enabled: true, url, token }`:
   - Connect a `new Room({ adaptiveStream: true, dynacast: true })` to `(url, token)`.
   - Publish local audio (`dtx: true`, `red: true`, `maxBitrate: 18000`) and local video (`width: 160, height: 160, frameRate: 12, maxBitrate: 90000`) only when `canPublish === true` and mic/cam toggles are on.
   - Subscribe to remote audio/video tracks and feed `RoomEvent.ActiveSpeakersChanged` / `participant.audioLevel` directly into the existing `audioLevels` map (already rendered by `VoiceLevelRing.tsx`).
   - Keep the existing `/api/rtc/*` relay as automatic fallback if LiveKit connection fails.
4. Rebuild APK via GitHub Actions (`.github/workflows/build-apk.yml`).

---

## 4. Security Notes
- Never commit `LIVEKIT_API_SECRET` or `livekit.yaml` with real keys into Git.
- Keep `canPublish` strictly controlled by server-side `mediaAllowed` (already enforced in `/api/livekit/token`).
- Rotate `LIVEKIT_API_SECRET` immediately if exposed.
