package main

// The wallet service refuses in English — it is also the operator's API, and the
// ledger's vocabulary is not a player's. The screen talks to a player, so the
// translation lives here, next to the screen, and never in the ledger: measured
// rules stay exactly as strict whatever language they are reported in.

import (
	"errors"
	"regexp"
	"strings"

	"shelem/backend/internal/players"
	"shelem/backend/internal/wallet"
)

var numberRun = regexp.MustCompile(`[0-9]+(?:\.[0-9]+)?`)

// faErr rewrites a refusal as one short Persian sentence. Unknown refusals keep
// the original text: a rule we failed to translate must still be readable, not
// silently swallowed into "خطا".
func faErr(err error) string {
	if err == nil {
		return ""
	}
	detail := err.Error()
	// The service prefixes its refusals with the sentinel's own words
	// ("wallet: invalid request: …"); the Persian sentence is only about the
	// part after them.
	for _, prefix := range []string{
		"wallet: invalid request: ", "wallet: not enough balance: ",
		"wallet: below the minimum: ", "wallet: over the daily limit: ",
		"wallet: that operation is already in flight: ", "wallet: ",
	} {
		if strings.HasPrefix(detail, prefix) {
			detail = strings.TrimPrefix(detail, prefix)
		}
	}
	// Identity refusals come from internal/players and have their own sentences:
	// they are about a name, not about money.
	switch {
	case errors.Is(err, players.ErrHandleTaken):
		return "این آیدی گرفته شده است"
	case errors.Is(err, players.ErrHandleReserved):
		return "این آیدی برای خود شلم است"
	case errors.Is(err, players.ErrHandleShape):
		return "آیدی ۳ تا ۲۰ نویسه است: حرف انگلیسی، عدد و _ (و با حرف شروع میشود)"
	case errors.Is(err, players.ErrCooldown):
		return "آیدی را تازه عوض کردهاید؛ هفتهای یک بار میشود"
	case errors.Is(err, players.ErrUnauthenticated):
		return "اول با جیمیل وارد شوید"
	case errors.Is(err, players.ErrBadName):
		return "نام نمایشی ۲ تا ۳۲ نویسه است"
	case errors.Is(err, players.ErrNoPlayer):
		return "این آیدی را پیدا نکردم"
	}
	if msg, ok := faDetail(detail); ok {
		return faDigits(msg)
	}
	switch {
	case errors.Is(err, wallet.ErrInsufficient):
		return "موجودی کافی نیست"
	case errors.Is(err, wallet.ErrTooSmall):
		return "مبلغ از حد مجاز کمتر است"
	case errors.Is(err, wallet.ErrLimit):
		return "از سقف مجاز گذشتید"
	case errors.Is(err, wallet.ErrInFlight):
		return "این عملیات همین حالا در جریان است"
	case errors.Is(err, wallet.ErrInvalid):
		return "درخواست نامعتبر است"
	}
	return faDigits(detail)
}

// faDetail matches the refusal's own words. Numbers are filled in the order the
// service printed them, which is the order the Persian sentence wants them.
func faDetail(detail string) (string, bool) {
	nums := numberRun.FindAllString(detail, -1)
	fill := func(template string) (string, bool) {
		msg := template
		// Replace one %s at a time, left to right — the Persian sentence asks
		// for the numbers in the order the service printed them.
		for _, n := range nums {
			if !strings.Contains(msg, "%s") {
				break
			}
			msg = strings.Replace(msg, "%s", n, 1)
		}
		return msg, true
	}
	switch {
	case strings.HasPrefix(detail, "a TRC-20 address"):
		return "آدرس TRC-20 با T شروع میشود و ۳۴ نویسه است", true
	case strings.HasPrefix(detail, "the smallest payout is"):
		return fill("کمترین برداشت %s تتر است")
	case strings.HasPrefix(detail, "the payout plus the"):
		return fill("مبلغ بهعلاوهٔ %s تتر کارمزد، %s تتر میخواهد")
	case strings.HasPrefix(detail, "%s USDT per day"):
		return fill("سقف برداشت روزانه %s تتر است؛ تا حالا %s تتر برداشت کردهاید")
	case strings.HasPrefix(detail, "the smallest price step"):
		return fill("کمترین گام قیمت %s تتر برای هر بسته است")
	case strings.HasPrefix(detail, "orders come in lots of"):
		return fill("سفارشها مضرب %s سکهاند")
	case strings.HasPrefix(detail, "this bid needs"):
		return fill("این سفارش %s تتر لازم دارد و %s تتر آزاد دارید")
	case strings.HasPrefix(detail, "needs") && strings.Contains(detail, "has"):
		return fill("%s تتر لازم است و %s تتر دارید")
	case strings.Contains(detail, "coins to sell,"):
		return fill("برای فروش %s سکه لازم است و %s سکه دارید")
	case strings.HasPrefix(detail, "buy at least one pack of"):
		return fill("حداقل یک بستهٔ %s سکهای بخرید")
	case strings.HasPrefix(detail, "at least one pack"):
		return "حداقل یک بسته بخرید", true
	case strings.HasPrefix(detail, "a transfer needs another player"):
		return "گیرنده یک بازیکن دیگر است؛ نام او را درست بنویسید", true
	case strings.HasPrefix(detail, "a deposit needs a chain transaction id"):
		return "برای شارژ، شناسهٔ تراکنش لازم است", true
	case strings.HasPrefix(detail, "an amount must be positive"):
		return "مبلغ باید بیشتر از صفر باشد", true
	case strings.Contains(detail, "is not an amount"):
		return "این یک مبلغ درست نیست", true
	case strings.HasPrefix(detail, "no such payout"):
		return "چنین برداشتی وجود ندارد", true
	case strings.HasPrefix(detail, "one spin a day"):
		return "روزی یک بار میتوان چرخاند؛ فردا دوباره سر بزنید", true
	case strings.HasPrefix(detail, "this code is already claimed"):
		return "این کد دعوت قبلاً ثبت شده است", true
	case strings.HasPrefix(detail, "that is not somebody else's code"):
		return "این کد دعوت شناخته نشد", true
	case strings.HasPrefix(detail, "that is not a referral code"):
		return "کد دعوت ۷ نویسه است و با SH شروع میشود (نمونه: SH00042)", true
	case strings.HasPrefix(detail, "that order is"):
		return "این سفارش دیگر باز نیست (" + faState(strings.TrimSpace(strings.TrimPrefix(detail, "that order is "))) + ")", true
	case strings.HasPrefix(detail, "side must be"):
		return "سمت سفارش باید خرید یا فروش باشد", true
	case strings.HasPrefix(detail, "unknown asset"):
		return "این دارایی را نمیشناسم", true
	case strings.HasSuffix(detail, "ads a day"):
		return fill("امروز %s تبلیغ دیدهاید؛ سقف روزانه %s تبلیغ است")
	}
	return "", false
}

func faState(status string) string {
	switch status {
	case "filled":
		return "انجام شده"
	case "cancelled":
		return "لغو شده"
	case "open":
		return "باز"
	}
	return status
}

// faDigits writes numbers the way the rest of the screen does — Persian digits,
// with a decimal point between digits as the Persian decimal separator. A full
// stop that ends a sentence stays a full stop: the separator only applies when
// there is a digit on both sides of it.
func faDigits(s string) string {
	runes := []rune(s)
	var b strings.Builder
	b.Grow(len(s))
	for i, r := range runes {
		switch {
		case r >= '0' && r <= '9':
			b.WriteRune(rune('۰' + (r - '0')))
		case r == '.' && i > 0 && i < len(runes)-1 && isDigit(runes[i-1]) && isDigit(runes[i+1]):
			b.WriteRune('٫')
		default:
			b.WriteRune(r)
		}
	}
	return b.String()
}

func isDigit(r rune) bool { return r >= '0' && r <= '9' }
