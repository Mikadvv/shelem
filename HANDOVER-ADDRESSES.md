# HANDOVER — تغییرات آدرس‌دهی (سرویس روی IP خالی → آمادهٔ مهاجرت به دامنه)

> تاریخ: 2026-12-29 · سرور: `40.233.70.119` (Oracle Cloud, Toronto) · دامنه‌های قبلی: `shelem.ccmaker.ir` (توکر) و `app.ccmaker.ir` (بوبی)
>
> **چرا:** دامنه‌های `ccmaker.ir` در ایران گری‌لیست شده‌اند و در Cloudflare هم محدود شده بودند (abuse report مربوط به فیلترشکن). پس هر دو اپ را روی **IP خالی** سرو کردیم و همه‌چیز را طوری نوشتیم که بعداً با خرید دامنهٔ جدید، تغییر آدرس فقط در چند نقطه باشد.

---

## 0) آدرس‌های فعلی (بدون دامنه)

| سرویس | آدرس |
|---|---|
| **Tjoker** (شلم/حکم + مینی‌گیم‌ها) | `https://40.233.70.119/tjoker/` |
| **BooBy** (پیام‌رسان + تماس) | `https://40.233.70.119/booby/` |
| صفحهٔ انتخاب اپ (دو دکمه) | `https://ccmaker.ir/1/` (و `/1` → ریدایرکت) |
| ریشهٔ IP | `https://40.233.70.119/` → `308` به `/tjoker/` (query حفظ می‌شود) |
| مسیر قدیمی BooBy | `https://40.233.70.119/app/` → `308` به `/booby/` |
| API توکر | همان مبدأ: `/api/*` · وب‌ساکت: `wss://40.233.70.119/api/minigame-ws` |
| API بوبی | همان مبدأ: `/api/v1/*`, `/booby.v1.*`, `/blobs/*` → `127.0.0.1:8080` |
| STUN/TURN روی مبدأ IP | `turn:40.233.70.119:3478?transport=udp|tcp` و `stun:40.233.70.119:3478` |

گواهی TLS برای IP از **Let's Encrypt پروفایل `shortlived`** گرفته می‌شود (پروفایل پیش‌فرض برای IP خطای `rejectedIdentifier` می‌دهد). عمرش ~۷ روز است و Caddy خودش تمدید می‌کند.

---

## 1) Caddy (`/etc/caddy/Caddyfile`)

### ۱-۱) بلوک سراسری (global)
```caddy
{
    email ops@ccmaker.ir
    admin localhost:2019
    auto_https ignore_loaded_certs

    # مرورگر برای اتصال به IP خالی هیچ SNI نمی‌فرستد؛ بدون این خط TLS با
    # "alert internal error" رد می‌شود.
    default_sni 40.233.70.119

    servers { protocols h1 h2 }
}
```

### ۱-۲) سایت `40.233.70.119`
```caddy
40.233.70.119 {
    tls {
        issuer acme {
            profile shortlived
        }
    }

    # --- Tjoker ---
    handle /tjoker { redir * /tjoker/ 308 }
    handle_path /tjoker/* { reverse_proxy 127.0.0.1:8100 }
    handle / { redir * /tjoker{uri} 308 }        # ریشه → بازی؛ query حفظ می‌شود (?pinwheel= ?join= ?duel=)

    # --- BooBy (قبلاً روی app.ccmaker.ir) ---
    handle /booby { redir * /booby/ 308 }
    handle_path /booby/* {
        root * /opt/booby/current/web
        try_files {path} /index.html
        file_server
    }
    handle /app  { redir * /booby/ 308 }         # سازگاری با لینک قبلی
    handle_path /app/* { redir * /booby/ 308 }

    # دارایی‌هایی که باندل BooBy با مسیر مطلق از ریشهٔ مبدأ می‌خواند
    handle /_expo/*               { root * /opt/booby/current/web; file_server }
    handle /assets/__node_modules/* { root * /opt/booby/current/web; file_server }
    handle /booby_ffi.wasm        { root * /opt/booby/current/web; file_server }
    handle /vendor/*              { root * /opt/booby/current/web; file_server }
    handle /dict/*                { root * /opt/booby/current/web; file_server }
    handle /locales/*             { root * /opt/booby/current/web; file_server }
    handle /demo/*                { root * /opt/booby/current/web; file_server }
    handle /icon-512.png          { root * /opt/booby/current/web; file_server }

    # API بوبی
    handle /api/v1/*    { reverse_proxy 127.0.0.1:8080 }
    handle /booby.v1.*  { reverse_proxy 127.0.0.1:8080 }
    handle /blobs/*     { reverse_proxy 127.0.0.1:8080 }

    # بقیه → Tjoker (API، /assets، /manifest.webmanifest، /sw.js، /healthz، /download/...)
    handle {
        encode zstd gzip
        reverse_proxy 127.0.0.1:8100
    }
}
```
> در فایل واقعی هر `handle` یک‌خطی به شکل چندخطی نوشته شده؛ محتوا یکی است.

بلوک `40-233-70-119.sslip.io` هم اضافه شده بود (alias با گواهی معمولی) ولی از ایران timeout داد؛ می‌شود حذفش کرد.

### ۱-۳) سایت‌هایی که دست‌نخورده ماندند
- `shelem.ccmaker.ir` → `8100` + `/rtc*` → LiveKit (`7880`)
- `app.ccmaker.ir, mil.ccmaker.ir` → وب BooBy + `8080` (+ relay در `import /etc/caddy/relay.caddy`)
- `turn.ccmaker.ir` → TURN TLS (5349)
- `ccmaker.ir` → `root /srv/ccmaker-web` (صفحهٔ جدید `/1/` اینجاست)

### ۱-۴) صفحهٔ دو دکمه‌ای
فایل: `/srv/ccmaker-web/1/index.html` → روی `https://ccmaker.ir/1/` (و `/1` با 308 به `/1/`). دو دکمه:
- Tjoker → `https://40.233.70.119/tjoker/`
- BooBy → `https://40.233.70.119/booby/`

---

## 2) تغییرات کد Tjoker (`D:\shelem-live`)

| فایل | تغییر |
|---|---|
| `mobile-rn/src/config/env.ts` | `API_BASE_URL` و `WEB_APP_URL` در **وب** از `window.location.origin` گرفته می‌شوند (با fallback: `https://shelem.ccmaker.ir`). در اندروید بومی `window.location` نیست → همان دامنهٔ fallback. |
| `mobile-rn/src/api/minigameSocket.ts` (جدید قبلاً) | آدرس WS: `${APP_CONFIG.API_BASE_URL.replace(/^http/i,'ws')}/api/minigame-ws` |
| `mobile-rn/src/api/realtimeUpdate.ts` (جدید) | سوکت مشترک push برای میز/مسابقه (`table`/`match`) |
| `mobile-rn/src/screens/WaitingRoomScreen.tsx` | اشتراک `table` + polling پشتیبان ۵ ثانیه (قبلاً ۱۵۰۰ms) |
| `mobile-rn/src/screens/GameTableScreen.tsx` | اشتراک `match` + polling پشتیبان ۵ ثانیه (قبلاً ۱۲۰۰ms) |
| `server/minigameWs.ts` (جدید) | هاب `/api/minigame-ws`: توکن در اولین پیام، چند اشتراک روی یک سوکت، heartbeat |
| `server.ts` (نزدیک انتهای `startServer`) | `attachMiniGameWebSocket(httpServer, …)` |
| `server.ts` ~خط ۶۴۵۶ (`/api/rtc/ice`) | اگر `Host` ≠ `shelem.ccmaker.ir` → فقط STUN/TURN مبتنی بر IP (`turn:${TURN_PUBLIC_IP}:3478`, `stun:${TURN_PUBLIC_IP}:3478`)؛ روی دامنه مثل قبل + `turns:turn.ccmaker.ir:5349` |
| `server.ts` ~خط ۲۲۰ | `apkUrl: 'https://shelem.ccmaker.ir/download/app-release.apk'` |
| `mobile-rn/src/i18n/rn-fa.json` | `kflappy_retry`: «پرواز دوباره» → «دوباره امتحان کن» |

### systemd (`/etc/systemd/system/shelem-web.service`)
```ini
WorkingDirectory=/opt/shelem
Environment=NODE_ENV=production
Environment=PORT=8100
Environment=TOMAN_PER_USDT=300000
Environment=TURN_HOST=shelem.ccmaker.ir
Environment=TURN_PUBLIC_IP=40.233.70.119
Environment=TURN_SECRET=…
ExecStart=/usr/local/bin/node /opt/shelem/dist-server/server.mjs
```
- `TURN_TLS_HOST` ست نشده → پیش‌فرض کد: `turn.ccmaker.ir`.
- `LIVEKIT_URL/LIVEKIT_API_KEY/LIVEKIT_API_SECRET` ست نشده → حالت relay (`/api/rtc/*`)؛ اگر LiveKit را فعال کردید، این سه را هم به این فایل اضافه کنید.

---

## 3) تغییرات BooBy

- **کد بوبی تغییر نکرد.** کلاینت وب‌اش `baseUrl` را از `window.location.origin` می‌گیرد (`/api/v1/...`)، wasm را از `/booby_ffi.wasm` و دارایی‌ها را از `/_expo/...` و `/assets/__node_modules/...` می‌خواند.
- **Caddy**: همان فایل‌های `/opt/booby/current/web` زیر `/booby/*` سرو می‌شوند (بند ۱-۲). API روی `127.0.0.1:8080`.
- **محدودیت مبدأ مشترک:** روی IP، مسیرهای `/sw.js` و `/manifest.webmanifest` مال Tjoker است؛ پس نصب PWA و نوتیفیکیشن پس‌زمینهٔ بوبی از این آدرس کار نمی‌کند. تماس‌های درون‌برنامه‌ای (`/api/v1`, `/booby.v1.*`, `/blobs/*`) درست کار می‌کنند.
- لینک‌های دو دکمه‌ای در `/srv/ccmaker-web/1/index.html` سمت سرور است (نه در ریپوی بوبی).

---

## 4) وقتی دامنهٔ جدید خریدید — چک‌لیست

1. **DNS**: A رکورد دامنه/ساب‌دامین‌ها → `40.233.70.119`. در Cloudflare حتماً **DNS-only (ابر خاکستری)**، نه proxied.
2. **Caddy** — یک سایت‌بلوک جدید (گواهی خودکار ACME پیش‌فرض، چون دامنه است نه IP):
   ```caddy
   shelem.NEWDOMAIN {
       @livekit path /rtc*
       handle @livekit { reverse_proxy 127.0.0.1:7880 }

       handle /tjoker { redir * /tjoker/ 308 }
       handle_path /tjoker/* { reverse_proxy 127.0.0.1:8100 }
       handle { encode zstd gzip; reverse_proxy 127.0.0.1:8100 }   # یا root را هم به /tjoker هدایت کن
   }
   booby.NEWDOMAIN {    # یا /booby روی همان دامنه (همان مسیرهای آینه‌ای بند ۱-۲)
       @asset path_regexp \.(png|jpe?g|gif|webp|avif|svg|ico|webmanifest|js|mjs|css|wasm|json|txt|map|woff2?|ttf|otf)$
       # ... کپی بلوک app.ccmaker.ir: /booby.v1.* /api/v1/* /blobs/* /healthz /readyz /version → 8080 و rest → web
   }
   ```
   سپس `caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile && systemctl reload caddy`.
3. **Tjoker** — معمولاً **هیچ تغییر کدی لازم نیست** چون کلاینت وب origin-محور است. فقط اگر خواستید مقصد پیش‌فرض/APK را دامنه‌دار کنید:
   - `mobile-rn/src/config/env.ts` → `DEFAULT_ORIGIN`
   - `/etc/systemd/system/shelem-web.service` → `TURN_HOST`، `TURN_TLS_HOST` به دامنهٔ جدید؛ `systemctl daemon-reload && systemctl restart shelem-web`
   - `server.ts` ~۲۲۰ → `apkUrl`
   - `server.ts` ~۶۴۵۶-۶۴۶۴ → پیش‌فرض‌های `TURN_HOST` / `TURN_TLS_HOST` / `TURN_PUBLIC_IP` و شرط `viaMainDomain` (نام دامنهٔ اصلی)
   - برای گواهی TURN-TLS روی `turn.NEWDOMAIN` (پورت ۵۳۴۹) بلوک جدا لازم است (مثل `turn.ccmaker.ir` فعلی).
   - بیلد و دیپلوی: `npm run build:all` سپس اسکریپت دیپلوی در `D:\shelem` (`deploy-live2.sh` + آپلود تکه‌تکه).
4. **BooBy** — اگر روی دامنهٔ اختصاصی root سرو شود، همان کانفیگ قبلی `app.ccmaker.ir` را وسط بگذارید؛ اگر زیر `NEWDOMAIN/booby` بماند، مسیرهای بند ۱-۲ را تکرار کنید.
5. **صفحهٔ `/srv/ccmaker-web/1/index.html`** → دو لینک را از IP به دامنهٔ جدید عوض کنید.
6. **بلوک IP** را می‌شود به‌عنوان fallback نگه داشت یا حذف کرد. اگر حذف کردید، خط `default_sni` را هم بردارید. بلوک `sslip.io` را می‌توان حذف کرد.
7. **APK اندروید** آدرس را از داخل بیلد می‌خواند (fallback در `env.ts`) → بعد از دامنهٔ جدید APK را دوباره بیلد کنید.

---

## 5) نکته‌های باقی‌مانده
- گواهی IP از پروفایل shortlived است؛ Caddy خودکار تمدید می‌کند — تا وقتی روی IP سرویس می‌دهیم، بلوک IP/assets را حذف نکنید.
- `/healthz` روی مبدأ IP جواب Tjoker است (پینگ کلاینت)؛ BooBy از آن استفاده نمی‌کند.
- `/assets/__node_modules/*` باید همیشه **قبل از** `/assets/*` (که می‌رود به 8100) match شود — در فایل، ترتیب `handle`ها مهم است.
