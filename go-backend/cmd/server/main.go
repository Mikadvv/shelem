package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

const (
	coinsPerUSDT               = 1000
	microUSDT                  = 1_000_000
	genesisNewUserCoins        = 50
	referralInstallCoins       = 50
	referralVerifyRemainCoins  = 100
	loyalFriendTarget          = 25
	loyalFriendBonusCoins      = 1000
	leagueInstallTarget        = 10000
	adRewardCoins              = 15
)

var (
	handleRegex = regexp.MustCompile(`^@[A-Za-z0-9_]{5,24}$`)
	xpRules     = map[string]struct{ win, loss int }{
		"starter_joker":    {win: 3, loss: 1},
		"classic_no_joker": {win: 6, loss: 2},
		"pro_joker":        {win: 9, loss: 3},
		"shah_heavy":       {win: 12, loss: 4},
		"vip_usdt":         {win: 15, loss: 5},
	}
)

type Server struct {
	db              *pgxpool.Pool
	tomanPerUSDT    int64
	currentInstalls int64
	allowedOrigins  map[string]bool
	googleEnabled   bool
	applovinEnabled bool
}

type contextKey string

const userIDKey contextKey = "user_id"

type UserDTO struct {
	UserID               string            `json:"userId"`
	Handle               string            `json:"handle"`
	DisplayName          string            `json:"displayName"`
	WalletAddress        string            `json:"walletAddress"`
	Coins                int64             `json:"coins"`
	USDT                 float64           `json:"usdt"`
	IsVIP                bool              `json:"isVip"`
	AllowFriendSpectate  bool              `json:"allowFriendSpectate"`
	Level                int               `json:"level"`
	XP                   int               `json:"xp"`
	XPNext               int               `json:"xpNext"`
	DefaultWins          int               `json:"defaultWins"`
	DefaultLosses        int               `json:"defaultLosses"`
	LeaguePoints         map[string]int    `json:"leaguePoints"`
	VerifiedReferrals    int               `json:"verifiedReferrals"`
	PendingReferrals     int               `json:"pendingReferrals"`
	UnlockedHonors       []string          `json:"unlockedHonors"`
	ClaimedHonorRewards  []string          `json:"claimedHonorRewards"`
}

func xpRequiredForLevel(level int) int {
	if level < 1 {
		level = 1
	}
	req := 100
	for i := 1; i < level; i++ {
		req = int(math.Floor(float64(req) * 1.1))
	}
	return req
}

func sha256Hex(v string) string {
	sum := sha256.Sum256([]byte(v))
	return hex.EncodeToString(sum[:])
}

func randomHex(nBytes int) (string, error) {
	buf := make([]byte, nBytes)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeErr(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func parseEnvInt64(key string, fallback int64) int64 {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	v, err := strconv.ParseInt(raw, 10, 64)
	if err != nil {
		return fallback
	}
	return v
}

func (s *Server) withSecurityAndCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		if origin := strings.TrimSpace(r.Header.Get("Origin")); origin != "" && s.allowedOrigins[origin] {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) requireAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		auth := r.Header.Get("Authorization")
		if !strings.HasPrefix(auth, "Bearer ") {
			writeErr(w, http.StatusUnauthorized, "نشست کاربری معتبر نیست.")
			return
		}
		token := strings.TrimSpace(strings.TrimPrefix(auth, "Bearer "))
		if len(token) < 32 {
			writeErr(w, http.StatusUnauthorized, "توکن احراز هویت نامعتبر است.")
			return
		}
		var userID string
		err := s.db.QueryRow(
			r.Context(),
			`SELECT user_id::text FROM sessions WHERE token_sha256 = $1 AND expires_at > now()`,
			sha256Hex(token),
		).Scan(&userID)
		if err != nil {
			writeErr(w, http.StatusUnauthorized, "نشست منقضی شده است؛ دوباره وارد شوید.")
			return
		}
		ctx := context.WithValue(r.Context(), userIDKey, userID)
		next(w, r.WithContext(ctx))
	}
}

func (s *Server) loadUserDTO(ctx context.Context, userID string) (UserDTO, error) {
	var dto UserDTO
	var usdtMicro int64
	var wk, mo, se int
	err := s.db.QueryRow(ctx, `
		SELECT id::text, handle, display_name, wallet_address, coins, usdt_micro, is_vip,
		       allow_friend_spectate, level, xp, default_wins, default_losses,
		       league_points_weekly, league_points_monthly, league_points_seasonal,
		       verified_referrals, pending_referrals, unlocked_honors, claimed_honor_rewards
		FROM users WHERE id = $1::uuid
	`, userID).Scan(
		&dto.UserID, &dto.Handle, &dto.DisplayName, &dto.WalletAddress, &dto.Coins, &usdtMicro, &dto.IsVIP,
		&dto.AllowFriendSpectate, &dto.Level, &dto.XP, &dto.DefaultWins, &dto.DefaultLosses,
		&wk, &mo, &se, &dto.VerifiedReferrals, &dto.PendingReferrals, &dto.UnlockedHonors, &dto.ClaimedHonorRewards,
	)
	if err != nil {
		return dto, err
	}
	dto.USDT = float64(usdtMicro) / float64(microUSDT)
	dto.XPNext = xpRequiredForLevel(dto.Level)
	dto.LeaguePoints = map[string]int{"weekly": wk, "monthly": mo, "seasonal": se}
	if dto.UnlockedHonors == nil {
		dto.UnlockedHonors = []string{}
	}
	if dto.ClaimedHonorRewards == nil {
		dto.ClaimedHonorRewards = []string{}
	}
	return dto, nil
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	var userCount int64
	if err := s.db.QueryRow(ctx, `SELECT COUNT(*) FROM users`).Scan(&userCount); err != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"ok": false, "db": "down"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":        true,
		"db":        "up",
		"users":     userCount,
		"timestamp": time.Now().UnixMilli(),
	})
}

func (s *Server) handleCreateSession(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Handle      string `json:"handle"`
		DisplayName string `json:"displayName"`
		Phone       string `json:"phone"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "ساختار درخواست نامعتبر است.")
		return
	}
	handle := strings.TrimSpace(body.Handle)
	if handle != "" && !strings.HasPrefix(handle, "@") {
		handle = "@" + handle
	}
	if !handleRegex.MatchString(handle) {
		writeErr(w, http.StatusBadRequest, "شناسه کاربری باید با حروف انگلیسی، عدد یا _ و بین ۵ تا ۲۴ کاراکتر باشد.")
		return
	}
	displayName := strings.TrimSpace(body.DisplayName)
	if displayName == "" {
		displayName = strings.TrimPrefix(handle, "@")
	}
	if len([]rune(displayName)) > 40 {
		displayName = string([]rune(displayName)[:40])
	}

	ctx := r.Context()
	tx, err := s.db.Begin(ctx)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "خطای پایگاه داده.")
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var userID string
	err = tx.QueryRow(ctx, `SELECT id::text FROM users WHERE lower(handle) = lower($1)`, handle).Scan(&userID)
	if errors.Is(err, pgx.ErrNoRows) {
		suffix, err := randomHex(6)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "خطای داخلی سرور.")
			return
		}
		walletAddr := "SHLM" + strings.ToUpper(sha256Hex(handle+suffix)[:28])
		refCode := "SH-" + strings.ToUpper(suffix[:6])
		err = tx.QueryRow(ctx, `
			INSERT INTO users (handle, display_name, phone, wallet_address, referral_code, coins)
			VALUES ($1, $2, NULLIF($3, ''), $4, $5, $6)
			RETURNING id::text
		`, handle, displayName, strings.TrimSpace(body.Phone), walletAddr, refCode, genesisNewUserCoins).Scan(&userID)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "ثبت حساب کاربری ناموفق بود.")
			return
		}
		txHash := sha256Hex(fmt.Sprintf("genesis:%s:%d", userID, time.Now().UnixNano()))
		_, err = tx.Exec(ctx, `
			INSERT INTO ledger_transactions (tx_hash, tx_type, title_fa, asset, amount_minor, fee_minor, from_account, to_account, note)
			VALUES ($1, 'GENESIS_ALLOCATION', 'هدیه خوش‌آمدگویی عضویت جدید', 'COINS', $2, 0, 'TREASURY', $3, 'ثبت خودکار در دفتر کل PostgreSQL')
		`, txHash, genesisNewUserCoins, userID)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "ثبت تراکنش خوش‌آمدگویی ناموفق بود.")
			return
		}
	} else if err != nil {
		writeErr(w, http.StatusInternalServerError, "خطا در بازیابی کاربر.")
		return
	}

	rawToken, err := randomHex(32)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "خطا در ساخت نشست.")
		return
	}
	expiresAt := time.Now().Add(30 * 24 * time.Hour)
	_, err = tx.Exec(ctx, `
		INSERT INTO sessions (token_sha256, user_id, expires_at)
		VALUES ($1, $2::uuid, $3)
	`, sha256Hex(rawToken), userID, expiresAt)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "ذخیره نشست ناموفق بود.")
		return
	}
	if err := tx.Commit(ctx); err != nil {
		writeErr(w, http.StatusInternalServerError, "تایید تراکنش ناموفق بود.")
		return
	}

	account, err := s.loadUserDTO(ctx, userID)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "خطا در بارگذاری پروفایل.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"token":        rawToken,
		"account":      account,
		"transactions": []any{},
	})
}

func (s *Server) handleGetSession(w http.ResponseWriter, r *http.Request) {
	userID := r.Context().Value(userIDKey).(string)
	account, err := s.loadUserDTO(r.Context(), userID)
	if err != nil {
		writeErr(w, http.StatusNotFound, "حساب کاربری یافت نشد.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"account": account})
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	auth := strings.TrimSpace(strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer "))
	_, _ = s.db.Exec(r.Context(), `DELETE FROM sessions WHERE token_sha256 = $1`, sha256Hex(auth))
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleWalletSummary(w http.ResponseWriter, r *http.Request) {
	userID := r.Context().Value(userIDKey).(string)
	account, err := s.loadUserDTO(r.Context(), userID)
	if err != nil {
		writeErr(w, http.StatusNotFound, "حساب یافت نشد.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"walletAddress": account.WalletAddress,
		"coins":         account.Coins,
		"usdt":          account.USDT,
		"transactions":  []any{},
	})
}

func (s *Server) handlePricingRate(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"coinsPerUsdt": coinsPerUSDT,
		"tomanPerUsdt": s.tomanPerUSDT,
		"tomanPerCoin": s.tomanPerUSDT / coinsPerUSDT,
		"source":       "SERVER_ENV",
		"updatedAt":    time.Now().UnixMilli(),
	})
}

func (s *Server) handleMatchSettle(w http.ResponseWriter, r *http.Request) {
	userID := r.Context().Value(userIDKey).(string)
	var body struct {
		TableID        string `json:"tableId"`
		TableTitle     string `json:"tableTitle"`
		Won            bool   `json:"won"`
		IsDefaultTable bool   `json:"isDefaultTable"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32<<10)).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "درخواست نامعتبر.")
		return
	}
	rule, isOfficial := xpRules[body.TableID]
	xpGain := 0
	if isOfficial && body.IsDefaultTable {
		if body.Won {
			xpGain = rule.win
		} else {
			xpGain = rule.loss
		}
	}

	ctx := r.Context()
	tx, err := s.db.Begin(ctx)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "خطای پایگاه داده.")
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var level, xp, defWins, defLosses, wk, mo, se int
	err = tx.QueryRow(ctx, `
		SELECT level, xp, default_wins, default_losses,
		       league_points_weekly, league_points_monthly, league_points_seasonal
		FROM users WHERE id = $1::uuid FOR UPDATE
	`, userID).Scan(&level, &xp, &defWins, &defLosses, &wk, &mo, &se)
	if err != nil {
		writeErr(w, http.StatusNotFound, "کاربر یافت نشد.")
		return
	}

	leveledUp := false
	if xpGain > 0 {
		xp += xpGain
		for xp >= xpRequiredForLevel(level) {
			xp -= xpRequiredForLevel(level)
			level++
			leveledUp = true
		}
		if body.Won {
			defWins++
		} else {
			defLosses++
		}
		wk += xpGain
		mo += xpGain
		se += xpGain
		_, err = tx.Exec(ctx, `
			UPDATE users SET level=$1, xp=$2, default_wins=$3, default_losses=$4,
			    league_points_weekly=$5, league_points_monthly=$6, league_points_seasonal=$7,
			    last_played_date=CURRENT_DATE
			WHERE id=$8::uuid
		`, level, xp, defWins, defLosses, wk, mo, se, userID)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "به‌روزرسانی امتیاز ناموفق بود.")
			return
		}
	}

	if err := tx.Commit(ctx); err != nil {
		writeErr(w, http.StatusInternalServerError, "خطا در تایید نتیجه.")
		return
	}
	account, _ := s.loadUserDTO(ctx, userID)
	writeJSON(w, http.StatusOK, map[string]any{
		"coins":        account.Coins,
		"usdt":         account.USDT,
		"transactions": []any{},
		"progression": map[string]any{
			"level":         account.Level,
			"xp":            account.XP,
			"xpNext":        account.XPNext,
			"xpGained":      xpGain,
			"leveledUp":     leveledUp,
			"defaultWins":   account.DefaultWins,
			"defaultLosses": account.DefaultLosses,
			"leaguePoints":  account.LeaguePoints,
		},
	})
}

func (s *Server) handleLeaguesConfig(w http.ResponseWriter, r *http.Request) {
	period := r.URL.Query().Get("period")
	if period != "monthly" && period != "seasonal" {
		period = "weekly"
	}
	col := "league_points_weekly"
	prize := 50
	if period == "monthly" {
		col = "league_points_monthly"
		prize = 100
	} else if period == "seasonal" {
		col = "league_points_seasonal"
		prize = 200
	}

	// Safe column selection from hardcoded switch above (never interpolated from user input)
	query := fmt.Sprintf(`
		SELECT handle, display_name, %s, default_wins, default_losses, is_vip
		FROM users
		ORDER BY %s DESC, default_wins DESC
		LIMIT 50
	`, col, col)

	rows, err := s.db.Query(r.Context(), query)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "خطا در دریافت جدول لیگ.")
		return
	}
	defer rows.Close()

	board := make([]map[string]any, 0)
	rank := 1
	for rows.Next() {
		var handle, name string
		var pts, wins, losses int
		var isVIP bool
		if err := rows.Scan(&handle, &name, &pts, &wins, &losses, &isVIP); err != nil {
			continue
		}
		winRate := 0
		if wins+losses > 0 {
			winRate = (wins * 100) / (wins + losses)
		}
		rowPrize := 0
		if rank == 1 {
			rowPrize = prize
		} else if rank == 2 {
			rowPrize = prize / 2
		} else if rank == 3 {
			rowPrize = (prize * 30) / 100
		}
		board = append(board, map[string]any{
			"rank":      rank,
			"name":      name,
			"handle":    handle,
			"points":    pts,
			"shelems":   0,
			"winRate":   winRate,
			"prizeUsdt": rowPrize,
			"isVip":     isVIP,
		})
		rank++
	}

	var totalUsers int64
	_ = s.db.QueryRow(r.Context(), `SELECT COUNT(*) FROM users`).Scan(&totalUsers)
	installs := s.currentInstalls
	if totalUsers > installs {
		installs = totalUsers
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"schemaVersion": "1.0.0",
		"updatedAt":     time.Now().UnixMilli(),
		"period":        period,
		"seasonId":      "winter_1405_" + period,
		"prizeUsdt":     prize,
		"announcement": map[string]any{
			"visible": true,
			"title":   "اطلاعیه شروع لیگ‌های واقعی جایزه‌دار",
			"body":    "پس از رسیدن به ۱۰,۰۰۰ نصب بازی، لیگ‌های واقعی جایزه‌دار (۵۰، ۱۰۰ و ۲۰۰ تتر) شروع می‌شوند.",
		},
		"milestone": map[string]any{
			"visible":         true,
			"label":           "پیشرفت تا شروع جوایز نقدی لیگ",
			"currentInstalls": installs,
			"targetInstalls":  leagueInstallTarget,
		},
		"leaderboard": board,
	})
}

func (s *Server) handleMarketConfig(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"schemaVersion": "1.0.0",
		"updatedAt":     time.Now().UnixMilli(),
		"title":         "فروشگاه و بازار شاه شلم",
		"adRewardCoins": adRewardCoins,
		"defaultTab":    "store",
		"sections": []map[string]any{
			{"id": "banner", "visible": true, "order": 1},
			{"id": "coin_packs", "visible": true, "order": 2},
			{"id": "ar_preview", "visible": true, "order": 3},
			{"id": "eyewear", "visible": true, "order": 4},
			{"id": "card_backs", "visible": true, "order": 5},
		},
	})
}

func (s *Server) handlePublicTables(w http.ResponseWriter, r *http.Request) {
	rows, err := s.db.Query(r.Context(), `
		SELECT id::text, invite_code, host_user_id::text, host_handle, title,
		       media_mode, joker_mode, target_score, currency_mode,
		       entry_coins, entry_usdt_micro, anti_cheat, (password_hash IS NOT NULL),
		       is_public, players_online, max_players, created_at
		FROM custom_tables
		WHERE is_public = true AND active = true
		ORDER BY created_at DESC
		LIMIT 50
	`)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "خطا در دریافت میزهای عمومی.")
		return
	}
	defer rows.Close()

	tables := make([]map[string]any, 0)
	for rows.Next() {
		var id, code, hostID, hostHandle, title, mediaMode, currMode string
		var joker, antiCheat, hasPass, isPublic bool
		var target, online, maxP int
		var entryCoins, entryUsdtMicro int64
		var createdAt time.Time
		if err := rows.Scan(&id, &code, &hostID, &hostHandle, &title, &mediaMode, &joker, &target, &currMode,
			&entryCoins, &entryUsdtMicro, &antiCheat, &hasPass, &isPublic, &online, &maxP, &createdAt); err != nil {
			continue
		}
		tables = append(tables, map[string]any{
			"id":            id,
			"inviteCode":    code,
			"hostUserId":    hostID,
			"hostHandle":    hostHandle,
			"title":         title,
			"mediaMode":     mediaMode,
			"jokerMode":     joker,
			"targetScore":   target,
			"currencyMode":  currMode,
			"entryCoins":    entryCoins,
			"entryUsdt":     float64(entryUsdtMicro) / float64(microUSDT),
			"antiCheat":     antiCheat,
			"hasPassword":   hasPass,
			"isPublic":      isPublic,
			"playersOnline": online,
			"maxPlayers":    maxP,
			"createdAt":     createdAt.UnixMilli(),
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"tables": tables})
}

func (s *Server) handleCreateTable(w http.ResponseWriter, r *http.Request) {
	userID := r.Context().Value(userIDKey).(string)
	var body struct {
		Title        string  `json:"title"`
		MediaMode    string  `json:"mediaMode"`
		JokerMode    bool    `json:"jokerMode"`
		TargetScore  int     `json:"targetScore"`
		CurrencyMode string  `json:"currencyMode"`
		EntryCoins   int64   `json:"entryCoins"`
		EntryUSDT    float64 `json:"entryUsdt"`
		AntiCheat    bool    `json:"antiCheat"`
		IsPublic     bool    `json:"isPublic"`
		Password     string  `json:"password"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32<<10)).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "اطلاعات میز نامعتبر است.")
		return
	}
	title := strings.TrimSpace(body.Title)
	if title == "" {
		title = "میز دوستانه"
	}
	if body.TargetScore < 100 || body.TargetScore > 2000 {
		body.TargetScore = 500
	}
	if body.MediaMode != "REQUIRED" && body.MediaMode != "OFF" && body.MediaMode != "OPTIONAL" {
		body.MediaMode = "OPTIONAL"
	}
	if body.CurrencyMode != "COINS" && body.CurrencyMode != "USDT" && body.CurrencyMode != "EITHER" {
		body.CurrencyMode = "COINS"
	}
	var passHash *string
	if strings.TrimSpace(body.Password) != "" {
		hashed, err := bcrypt.GenerateFromPassword([]byte(body.Password), bcrypt.DefaultCost)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "خطا در رمزگذاری رمز میز.")
			return
		}
		hStr := string(hashed)
		passHash = &hStr
	}

	codeRaw, err := randomHex(3)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "خطا در تولید کد دعوت.")
		return
	}
	inviteCode := "SH-" + strings.ToUpper(codeRaw)
	account, err := s.loadUserDTO(r.Context(), userID)
	if err != nil {
		writeErr(w, http.StatusNotFound, "کاربر یافت نشد.")
		return
	}

	var tableID string
	err = s.db.QueryRow(r.Context(), `
		INSERT INTO custom_tables (
			invite_code, host_user_id, host_handle, title, media_mode, joker_mode,
			target_score, currency_mode, entry_coins, entry_usdt_micro, anti_cheat,
			is_public, password_hash
		) VALUES ($1,$2::uuid,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
		RETURNING id::text
	`, inviteCode, userID, account.Handle, title, body.MediaMode, body.JokerMode,
		body.TargetScore, body.CurrencyMode, max64(0, body.EntryCoins), int64(math.Round(math.Max(0, body.EntryUSDT)*microUSDT)),
		body.AntiCheat, body.IsPublic, passHash,
	).Scan(&tableID)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "ایجاد میز ناموفق بود.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"coins":        account.Coins,
		"usdt":         account.USDT,
		"transactions": []any{},
		"table": map[string]any{
			"id":           tableID,
			"inviteCode":   inviteCode,
			"hostUserId":   userID,
			"hostHandle":   account.Handle,
			"title":        title,
			"mediaMode":    body.MediaMode,
			"jokerMode":    body.JokerMode,
			"targetScore":  body.TargetScore,
			"currencyMode": body.CurrencyMode,
			"entryCoins":   max64(0, body.EntryCoins),
			"entryUsdt":    math.Max(0, body.EntryUSDT),
			"antiCheat":    body.AntiCheat,
			"isPublic":     body.IsPublic,
			"hasPassword":  passHash != nil,
		},
	})
}

func (s *Server) handleGoogleDeferred(w http.ResponseWriter, _ *http.Request) {
	if !s.googleEnabled {
		writeErr(w, http.StatusNotImplemented, "ورود واقعی با جیمیل هنوز فعال نشده است (پس از ساخت حساب Google Cloud فعال می‌شود).")
		return
	}
	writeErr(w, http.StatusNotImplemented, "اعتبارسنجی توکن گوگل در نسخه بعدی فعال می‌شود.")
}

func (s *Server) handleAppLovinDeferred(w http.ResponseWriter, _ *http.Request) {
	if !s.applovinEnabled {
		writeJSON(w, http.StatusOK, map[string]any{
			"available":      false,
			"remainingToday": 0,
			"message":        "تبلیغات AppLovin هنوز فعال نشده است. لطفاً بعداً امتحان کنید یا از مارکت سکه بخرید.",
		})
		return
	}
	writeErr(w, http.StatusNotImplemented, "تایید سرور به سرور AppLovin در حال راه‌اندازی است.")
}

func max64(a, b int64) int64 {
	if a > b {
		return a
	}
	return b
}

// normalizePhone keeps only digits and a leading '+', then folds the Iranian
// country code so "+98912..." and "0912..." match the same account.
func normalizePhone(raw string) string {
	var b strings.Builder
	for _, r := range raw {
		if (r >= '0' && r <= '9') || r == '+' {
			b.WriteRune(r)
		}
	}
	s := b.String()
	switch {
	case strings.HasPrefix(s, "+98"):
		s = "0" + s[3:]
	case strings.HasPrefix(s, "0098"):
		s = "0" + s[4:]
	}
	return s
}

// handleContactsMatch matches the phone contacts sent by the app (Android shell
// reads them with READ_CONTACTS) against registered Shelem accounts, so the
// friends screen can show "already on Shelem" contacts directly.
func (s *Server) handleContactsMatch(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Contacts []struct {
			ID    string `json:"id"`
			Name  string `json:"name"`
			Phone string `json:"phone"`
		} `json:"contacts"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 512<<10)).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "لیست مخاطبین نامعتبر است.")
		return
	}

	type account struct {
		displayName string
		handle      string
		level       int
		isVIP       bool
	}
	byPhone := map[string]account{}
	if len(body.Contacts) > 0 {
		ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
		defer cancel()
		rows, err := s.db.Query(ctx, `
			SELECT handle, display_name, COALESCE(phone, ''), level, is_vip
			FROM users
			WHERE phone IS NOT NULL AND phone <> ''
		`)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "خواندن کاربران ناموفق بود.")
			return
		}
		defer rows.Close()
		for rows.Next() {
			var handle, displayName, phone string
			var level int
			var isVIP bool
			if err := rows.Scan(&handle, &displayName, &phone, &level, &isVIP); err != nil {
				continue
			}
			np := normalizePhone(phone)
			if np == "" {
				continue
			}
			byPhone[np] = account{displayName: displayName, handle: handle, level: level, isVIP: isVIP}
		}
	}

	out := make([]map[string]any, 0, len(body.Contacts))
	for i, c := range body.Contacts {
		id := strings.TrimSpace(c.ID)
		if id == "" {
			id = fmt.Sprintf("cnt_%d", i)
		}
		np := normalizePhone(c.Phone)
		acc, registered := byPhone[np]
		name := strings.TrimSpace(c.Name)
		if name == "" && registered {
			name = acc.displayName
		}
		item := map[string]any{
			"id":           id,
			"name":         name,
			"phone":        c.Phone,
			"isRegistered": registered,
		}
		if registered {
			item["userHandle"] = acc.handle
			item["userLevel"] = acc.level
		}
		out = append(out, item)
	}
	writeJSON(w, http.StatusOK, map[string]any{"contacts": out})
}

func main() {
	dsn := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if dsn == "" {
		log.Fatal("DATABASE_URL environment variable is required")
	}
	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		port = "8080"
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		log.Fatalf("connect postgres: %v", err)
	}
	defer pool.Close()

	if err := pool.Ping(ctx); err != nil {
		log.Fatalf("ping postgres: %v", err)
	}

	origins := make(map[string]bool)
	for _, o := range strings.Split(os.Getenv("ALLOWED_ORIGINS"), ",") {
		if trimmed := strings.TrimSpace(o); trimmed != "" {
			origins[trimmed] = true
		}
	}

	srv := &Server{
		db:              pool,
		tomanPerUSDT:    parseEnvInt64("TOMAN_PER_USDT", 300000),
		currentInstalls: parseEnvInt64("LEAGUE_CURRENT_INSTALLS", 0),
		allowedOrigins:  origins,
		googleEnabled:   strings.EqualFold(os.Getenv("ENABLE_GOOGLE_AUTH"), "true"),
		applovinEnabled: strings.EqualFold(os.Getenv("ENABLE_APPLOVIN_ADS"), "true"),
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", srv.handleHealth)
	mux.HandleFunc("POST /api/auth/session", srv.handleCreateSession)
	mux.HandleFunc("GET /api/auth/session", srv.requireAuth(srv.handleGetSession))
	mux.HandleFunc("POST /api/auth/logout", srv.requireAuth(srv.handleLogout))
	mux.HandleFunc("POST /api/auth/google", srv.handleGoogleDeferred)
	mux.HandleFunc("GET /api/wallet/summary", srv.requireAuth(srv.handleWalletSummary))
	mux.HandleFunc("GET /api/pricing/rate", srv.handlePricingRate)
	mux.HandleFunc("POST /api/ads/reward", srv.requireAuth(srv.handleAppLovinDeferred))
	mux.HandleFunc("POST /api/matches/settle", srv.requireAuth(srv.handleMatchSettle))
	mux.HandleFunc("GET /api/leagues/config", srv.handleLeaguesConfig)
	mux.HandleFunc("GET /api/market/config", srv.handleMarketConfig)
	mux.HandleFunc("GET /api/tables/public", srv.handlePublicTables)
	mux.HandleFunc("POST /api/tables/create", srv.requireAuth(srv.handleCreateTable))
	mux.HandleFunc("POST /api/contacts/match", srv.requireAuth(srv.handleContactsMatch))

	httpServer := &http.Server{
		Addr:              ":" + port,
		Handler:           srv.withSecurityAndCORS(mux),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	log.Printf("Shah Shelem Go API listening on :%s", port)
	if err := httpServer.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatalf("server error: %v", err)
	}
}
