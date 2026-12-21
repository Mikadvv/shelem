# برای Google AI Studio & DSH — وضعیت و راهنمای دیپلوی

## ۰-د) بازنویسی کامل نسخه نیتیو React Native (صفر WebView) در `mobile-rn/`

پوشه **`mobile-rn/`** از پایه به یک اپلیکیشن **۱۰۰٪ نیتیو React Native (بدون هیچ `react-native-webview`)** بازنویسی شده و مستقیماً به API واقعی **`https://shelem.ccmaker.ir`** متصل است:

1. **کامپوننت‌ها و صفحات نیتیو کامل (`mobile-rn/App.tsx` و `mobile-rn/src/`)**:
   - `LoginScreen.tsx`: ورود/ثبت حساب واقعی با نام نمایشی و `@handle` یکتا روی `POST /api/auth/session` + حالت مهمان آفلاین.
   - `LobbyScreen.tsx`: هدر تمام‌عرض نیتیو با کپسول سکه و تتر، نوار XP، پینگ واقعی سرور (`/healthz`)، اعلان‌ها، ورود به میزهای رسمی، تمرین با/بدون جوکر، دوستان و پروفایل.
   - `TablesScreen.tsx`: نمایش زنده ظرفیت و تعداد میزهای در حال بازی از `GET /api/rooms/summary` (`byTier`) + ورود با کد دعوت خصوصی.
   - `WaitingRoomScreen.tsx`: اتاق انتظار واقعی ۴ نفره (`seat.name`, آمادگی، شروع خودکار بازی زنده و چت واقعی داخل اتاق).
   - `GameTableScreen.tsx`: همگام کامل با قرارداد واقعی `server.ts` (`BIDDING`, `KITTY_DISCARD`, `PLAYING`, `HAND_OVER`, `FINISHED`, `trickCards`, `handCounts`, `myCumulative/myScore`, `turnSecondsLeft`, `lastHandSummary`, چت زنده میز) + حالت تمرین آفلاین با امتیازدهی رسمی شلم (`-bid`، دوبل منفی در ≤۱۰۰/۸۰، پاداش ۲۵۰/۲۰۰ برای شلم کامل).
   - `FriendsScreen.tsx`: لیست واقعی دوستان (`GET /api/friends`)، افزودن دوست واقعی (`POST /api/friends/add`)، مشاهده پروفایل واقعی (`GET /api/users/profile/:handle`) و چت واقعی با long-poll (`GET /api/messages/wait`) — **بدون هیچ پیام فیک یا پاسخ خودکار**.
   - `ProfileScreen.tsx`: ویرایش واقعی `@handle` و پروفایل (`POST /api/user/profile`) با نمایش خطای واقعی سرور، لیست تراکنش‌های واقعی (`currency`/`amountDelta`/`direction`) و خروج.
   - `CardView.tsx` + `src/data/tables.ts` + `src/game/shelemEngine.ts`: نمایش نیتیو کارت‌ها با `cache: 'force-cache'`، فال‌بک متنی فوری در صورت قطعی شبکه، و هماهنگی کامل با `suit`/`rank` واقعی سرور (`hearts/spades/diamonds/clubs/joker`).
2. **همگام‌سازی کامل با سرور واقعی (`mobile-rn/src/api/client.ts`)**:
   - هیچ `react-native-webview` یا داده فیک داخل `mobile-rn/` وجود ندارد (`package.json` نسخه `2.0.0`).
   - اسکریپت `npm run typecheck` (`tsc --noEmit`) برای بررسی تایپ‌های TypeScript اضافه شد.
   - **یادداشت فنی سرور**: در `server.ts` تابع `applyLiveDiscard` هنگام تعیین حکم (`trumpSuit`) در مرحله `KITTY_DISCARD` باید کارت‌های زمین‌گذاشته‌شده را از `m.hands[seat]` نیز حذف کند (در صورت دیپلوی بعدی سرور بررسی شود).
3. **راهنمای بیلد APK روی لپ‌تاپ (در این کانتینر `JDK`/`Android SDK`/`Gradle` موجود نیست)**:
   - پیش‌نمایش وب در ریشه (`src/` + `vite.config.ts`) و فایل `android/` قبلی دست‌نخورده باقی مانده‌اند تا هم نسخه وب و هم APK قبلی بدون اختلال کار کنند.
   - برای بیلد نسخه جدید **React Native خالص**:
     ```bash
     cd mobile-rn
     npm install
     npm run typecheck
     ```
     توجه: پوشه `mobile-rn/android/` فعلاً فقط `app/src/main/res/xml` را دارد (فایل‌های `gradlew` و پروژه Gradle اندروید RN داخل آن اسکافولد نشده‌اند). روی لپ‌تاپ با **JDK 17 + Android SDK** پروژه اندروید React Native را با `npx @react-native-community/cli init` (یا کپی اسکافولد اندروید RN 0.78 با پکیج `com.shelem.live`) کنار `App.tsx` و `src/` قرار دهید، سپس `cd mobile-rn/android && ./gradlew assembleRelease` را اجرا کنید.

---

## ۰-ج) به‌روزرسانی پروداکشن: ذخیره واقعی آیدی/پروفایل + چت واقعی بدون پیام خودکار + کش پرسرعت تصاویر

تمام موارد زیر با سرور واقعی پیاده‌سازی شده و **`dist-server/server.mjs`** تازه بیلد شده است:

1. **ذخیره واقعی `@handle` و اطلاعات پروفایل روی سرور (`server.ts`, `ProfileScreen.tsx`, `App.tsx`)**:
   - مسیر جدید **`POST /api/user/profile`** با اعتبارسنجی فرمت `@handle`، بررسی یکتا بودن در `db.handleIndex` (خطای `409` در صورت تکراری بودن)، به‌روزرسانی اتمیک ایندکس، ذخیره `displayName`، `bio`، `phone` و `avatarUrl` در `.data/shelem-ledger.json`.
   - **`POST /api/auth/session`** و **`GET /api/auth/session`** اکنون همه فیلدهای واقعی (`bio`, `avatarUrl`, `phone`, `phoneVerified`, `gamesPlayed`, `wins`, `losses`, `shelemCount`) را برمی‌گردانند.
   - فرم ویرایش پروفایل در `ProfileScreen.tsx` اکنون منتظر تایید سرور می‌ماند و خطای واقعی (تکراری یا نامعتبر بودن آیدی) را داخل فرم نمایش می‌دهد.
2. **حذف کامل چت فیک و پیام خودکار + پیاده‌سازی چت واقعی بین کاربران (`server.ts`, `FriendsScreen.tsx`, `App.tsx`)**:
   - پاسخ خودکار `setTimeout` («حله! کد میز رو بفرست...») و آمار جعلی دوستان به‌طور کامل حذف شد.
   - مسیرهای واقعی چت و دوستان روی سرور اضافه شد (ذخیره در `db.directMessages` + اعلان سرور + تحویل لحظه‌ای با long-poll):
     - `GET /api/friends` (لیست واقعی دوستان + آخرین پیام + تعداد پیام خوانده‌نشده + وضعیت آنلاین)
     - `GET /api/users/profile/:handle` (آمار واقعی پروفایل بازیکن)
     - `GET /api/messages/threads`
     - `GET /api/messages/wait?after=<ts>` (تحویل لحظه‌ای)
     - `GET /api/messages/:handle` (تاریخچه واقعی و خوانده‌شدن)
     - `POST /api/messages/:handle` (اعتبارسنجی، محدودیت نرخ، ذخیره روی سرور، اعلان)
   - افزودن دوست (`POST /api/friends/add`) فقط در صورت وجود واقعی کاربر روی سرور انجام می‌شود و دوست خیالی/لوکال ساخته نمی‌شود.
3. **لود فوری و کش دائمی تصاویر (`public/sw.js`, `src/main.tsx`, `assetPreloader.ts`, `server.ts`, `MainActivity.java`, `mobile-rn/App.tsx`)**:
   - Service Worker کش‌محور (`public/sw.js`) برای تمام تصاویر/کارت‌ها/فونت‌ها/بافت‌های `/assets/*`, `/mediapipe/*`, `/models/*` (مسیرهای `/api/*` هرگز کش نمی‌شوند).
   - هدر `Cache-Control: public, max-age=31536000, immutable` روی فایل‌های استاتیک و `no-cache` روی `index.html` و `sw.js`.
   - پیش‌بارگذاری بافت‌های لابی و میز در `assetPreloader.ts`.
   - فعال‌سازی رندر سخت‌افزاری، `offscreenPreRaster` و کش پایدار در `MainActivity.java` و `mobile-rn/App.tsx` (همراه با `BackHandler` اندروید).
4. **شفاف‌سازی معماری اندروید/React Native**:
   - هسته UI بازی با React + Vite نوشته شده و پروژه‌های `android/` و `mobile-rn/` هر دو پوسته WebView نیتیو متصل به `https://shelem.ccmaker.ir` هستند (بیلد APK با Gradle/JDK/Android SDK و کلید خصوصی روی لپ‌تاپ انجام می‌شود).
5. **دستور دیپلوی DSH روی VPS**:
   ```bash
   cd /opt/shelem && git pull origin main && npm run build && systemctl restart shelem-web
   ```

---

## ۰-ب) آخرین به‌روزرسانی قبلی برای دیپلوی توسط DSH (رابط تمام‌عرض موبایل + امتیازدهی رسمی شلم + باندل سرور آماده)

تمامی اصلاحات زیر اعمال، کامپایل و بررسی شده و باندل تولیدی سمت سرور (**`dist-server/server.mjs`**) از پیش با `npm run build:server` بازسازی و داخل ریپو کامیت شده است. (`dist/` به‌دلیل حجم ۷۳MB کپی `public/` در `.gitignore` است و فقط با `npm run build` سبک در چند ثانیه ساخته می‌شود.)

1. **بکگراند و هدر/نوار پایین تمام‌عرض یکپارچه بدون دوتیکه‌شدن (`src/index.css`, `AppShell.tsx`, `GameTableScreen.tsx`, `LiveMultiplayerTable.tsx`, `MatchReplayModal.tsx`)**:
   - در موبایل (`max-width: 768px`)، `.home` و `.app` هر دو روی **`100vw × 100dvh`** با **یک بکگراند کشیده‌شده‌ی یکپارچه (`background-size: 100% 100%`)** بدون برش یا حاشیه دو‌تیکه نمایش داده می‌شوند.
   - هدر بالا (`.htop`) و نوار ناوبری پایین (`.hnavp` / `.hbar`) با `preserveAspectRatio="none"` به‌طور کامل تا لبه‌های چپ و راست صفحه کش می‌آیند.
   - موقعیت افقی آیتم‌های لابی (گردونه، دکمه تمرین، آیکون‌های دسترسی سریع) و صندلی‌ها/هدر میز بازی در عرض `100vw` پخش می‌شود، در حالی که **اندازه آیتم‌ها و فاصله‌های عمودی** دقیقاً متناسب با `--W` و `--Y` قفل مانده است تا در گوشی‌های کم‌ارتفاع هیچ به‌هم‌ریختگی رخ ندهد.
   - مودال‌های بازبینی میز (`MatchReplayModal`) و تماشای زنده (`LiveSpectatorTable`) نیز با `.sl-modal-viewport.sl-viewport--table` هماهنگ شده‌اند و `.sitbadge` همراه `.myavatar` وسط‌چین شده است.
2. **رفع هم‌پوشانی‌های هدر، بنر، دکمه تمرین و کپشن‌های پایین (`src/index.css`)**:
   - نوار XP و عدد `۰/۱۰۰` داخل محدوده امن هدر (بالای خط طلایی) تثبیت شد.
   - متن بنر لیگ (`h-banner.png`)، دکمه «تمرین رایگان» (`h-p4.png`) و کپشن‌های سه آیکون پایین (`.hqc`) طبق محدوده واقعی تصاویر تنظیم شد تا روی قاب یا آیکون‌ها نیفتد.
3. **نمایش دائمی کپسول سکه و تتر در میز بازی (`GameTableScreen.tsx`, `LiveMultiplayerTable.tsx`)**:
   - محدودیت مخفی‌سازی `.topwallet` برای حالت تمرین/مهمان برداشته شد تا دو کپسول بالا سمت راست همیشه روی میز نمایش داده شوند.
4. **برگ‌های بزرگ‌تر روی میز و فاصله بیشتر صندلی رقبا (`src/index.css`)**:
   - برگ‌های بازی‌شده در مرکز میز (`.tslot .cardface`) بزرگ‌تر و خواناتر شدند و صندلی‌های رقبا کمی به کناره‌ها منتقل شدند تا هم‌پوشانی رخ ندهد.
5. **محاسبه رسمی امتیازات شلم (`src/utils/shelemEngine.ts`, `server.ts`, `GameTableScreen.tsx`)**:
   - تابع مشترک `calculateShelemHandScore`: جریمه عدم تحقق تعهد برابر `-bid`، دوبل منفی (`-bid * 2`) در صورت امتیاز ≤ نصف حد نصاب (**`100`** با جوکر / **`80`** بدون جوکر)، و پاداش شلم کامل (**`250`** با جوکر / **`200`** بدون جوکر).
   - باندل **`dist-server/server.mjs`** شامل همین اصلاح امتیازدهی بوده و آماده اجراست.
6. **دستور دقیق دیپلوی برای DSH روی VPS (`40.233.70.119`)**:
   ```bash
   cd /opt/shelem && git pull origin main && npm run build && systemctl restart shelem-web
   ```
   - بررسی سلامت سریع پس از ری‌استارت:
     ```bash
     curl -s http://127.0.0.1:8100/api/market/config | head -c 200
     ```
   - **نکته APK نیتیو اندروید**: به‌دلیل نبود `JDK`/`Android SDK`/`Gradle` و کلید امضای خصوصی (`android/keystore.jks` و `android/keystore.properties` که در گیت نیستند) در سرور/کانتینر ابری، ساخت APK امضاشده فقط روی لپ‌تاپ انجام می‌شود (در پوشه `android/` با Gradle 8.11.1 و JDK 17). با این حال، چون `BuildConfig.APP_URL` مستقیماً `https://shelem.ccmaker.ir` را لود می‌کند، تمام اصلاحات UI و امتیازدهی بلافاصله پس از دیپلوی سرور در APK فعلی هم دیده می‌شوند.
   - توجه: فایل تکراری `app/applet/AI-STUDIO-NEXT-STEPS.md` حذف شد و این فایل ریشه مرجع اصلی است. دیتای `@milad` در `/opt/shelem/.data/shelem-ledger.json` نباید حذف یا بازنویسی شود.

---

## ۰) به‌روزرسانی آماده دیپلوی قبلی (ارسال‌شده از AI Studio برای DSH)

تمام تغییرات زیر در این کامیت انجام و تست شده و **باندل تولیدی کلاینت (`dist/`) و سمت سرور (`dist-server/server.mjs`) از پیش بیلد و روی گیت‌هاب پوش شده است** تا نیازی به کامپایل TypeScript یا `tsx` روی سرور ۱GB نباشد:

1. **باندل سمت سرور (`dist-server/server.mjs`) و کلاینت (`dist/`)**:
   - با دستور `npm run build:all` (Vite برای کلاینت + esbuild برای سرور) ساخته شده و مستقیماً با Node اجرا می‌شود (`npm start` یا `node /opt/shelem/dist-server/server.mjs`).
   - در `server.ts` مسیر ریشه (`APP_ROOT`) طوری تنظیم شده که چه با `tsx server.ts` و چه با `node dist-server/server.mjs`، پوشه‌های `.data`، `dist/` و `public/mediapipe/` را درست پیدا کند.
2. **دستور ساده دیپلوی برای DSH روی VPS**:
   ```bash
   cd /opt/shelem && git pull origin main
   # باندل‌های dist/ و dist-server/server.mjs آماده داخل ریپو هستند؛ نیازی به بیلد سنگین روی VPS نیست.
   systemctl restart shelem-web
   ```
   - بررسی سریع پس از ری‌استارت: `curl -s http://127.0.0.1:8100/api/market/config | head -c 200` باید بخش `vip_packs` را برگرداند.
   - *(نکته یک‌باره برای پاکسازی اتاق‌های قدیمی Smoke روی VPS در صورت وجود)*: در `server.ts` هنگام استارت و هر ۱۵ ثانیه (`pruneStaleRoomsAndSeats`)، صندلی‌های بدون heartbeat بعد از ۳۵ ثانیه و دعوت‌های بی‌پاسخ بعد از ۹۰ ثانیه و اتاق‌های `playing` قدیمی به صورت خودکار پاک می‌شوند. اگر اکانت‌های تستی در `/opt/shelem/.data/shelem-ledger.json` هستند، بدون حذف اکانت‌های واقعی مثل `@milad` آن‌ها را پاک کنید.
3. **تغییرات جدید داخل این کامیت**:
   - **پنجره تنظیمات کامل بازی تمرینی (`Modals.tsx` + `App.tsx`)**: کاربر پیش از شروع تمرین می‌تواند نوع بازی (**با جوکر ۲۰۰** / **کلاسیک ۱۶۵**)، **شرط پیروزی** (`targetScore`: ۳۰۰ / ۵۰۰ / ۱۰۰۰ و...) و حالت **آنلاین / آفلاین** را انتخاب کند.
   - **بازی خودکار ربات پس از اتمام زمان + تیک‌تاک ۵ ثانیه آخر + افکت و لرزش کوبیدن برگ‌ها**:
     - در **تمام بازی‌ها** (تمرینی و لایو ۴ نفره سرور)، با پایان تایمر هر نوبت (مزایده، گذاشتن ۶ برگ کنار، یا بازی برگ)، ربات به جای کاربر تصمیم‌گیری و حرکت می‌کند (`advanceLiveTurnTimeoutIfNeeded` روی سرور هر ۱ ثانیه چک می‌شود).
     - در ۵ ثانیه پایانی نوبت کاربر، صدای **تیک‌تاک هشدار** پخش می‌شود (`playTickTockSound`).
     - بازی برگ دارای افکت و صدای کوبیدن است؛ **برگ حکم** ضربه محکم‌تر + لرزش نرم، و **جوکر** و **برش زدن با حکم (وقتی خال سر وجود ندارد)** صدای سنگین‌تر، لرزش بیشتر و ویبره هپتیک دارند (`playCardSlamSound`, `getCardImpactKind`, `triggerCardImpactHaptic`, `.tslot.slam-*`, `.board.impact-*`).
   - **اتاق‌های سرریز (Overflow) میزهای پیش‌فرض + نمایش واضح میزهای عمومی بازیکنان (`server.ts` + `TablesScreen.tsx`)**:
     - وقتی یک میز پیش‌فرض به ۴/۴ می‌رسد و بازی شروع می‌شود، بازیکنان جدید در اتاق انتظار جدیدِ همان فاز وارد می‌شوند و بازی قبلی کاملاً مستقل ادامه پیدا می‌کند (`GET /api/rooms/summary` تعداد نفرات اتاق انتظار باز و تعداد میزهای در حال بازی را همزمان برمی‌گرداند).
     - در صفحه انتخاب میز (`TablesScreen.tsx`)، سوئیچر دو تبی **«میزهای رسمی» / «میزهای عمومی بازیکنان»** به همراه بنر میزهای عمومی فعال و آپدیت خودکار ۵ ثانیه‌ای اضافه شد تا همه کاربران میزهای ساخته‌شده توسط سایر بازیکنان را ببینند و وارد شوند.
   - **جدول امتیازات تجمیعی لحظه‌ای + پایان بازی فقط در شرط پیروزی (`GameTableScreen.tsx` + `LiveMultiplayerTable.tsx`)**:
     - امتیاز نمایشی در HUD بالای میز برابر است با **امتیاز کل قبلی + امتیاز لحظه‌ای دست فعلی**.
     - برنده فقط زمانی اعلام می‌شود که یکی از دو تیم به `targetScore` برسد و جایزه سکه یا تتر در پایان کل مسابقه به حساب واریز می‌شود.
   - **ساختار کارمزد ۱۰٪ (VIP تتر = ۳.۶) و ۱٪ برای کاربران VIP + بسته‌های VIP در مارکت**:
     - جایزه میز VIP تتر از ۴ به **`3.6` تتر** (۴۰ سنت / ۱۰٪ کارمزد) تغییر یافت.
     - در تمام میزهای رسمی، عمومی و خصوصی کارمزد استاندارد **۱۰٪** (`3.6x` مجموع جایزه / `1.8x` سهم هر برنده) و برای کاربران **VIP فعال کارمزد ۱٪** (`3.96x` مجموع / `1.98x` سهم هر برنده) اعمال می‌شود (`POST /api/matches/settle` و `settleLiveMatch`).
     - بخش جدید **بسته‌های VIP** (`vip_packs`: ۷ روزه، ۳۰ روزه، ۹۰ روزه قابل خرید با سکه یا تتر) در مارکت (`MarketScreen.tsx` و `POST /api/market/buy-vip`) اضافه شد.

---

آخرین به‌روزرسانی قبلی (گزارش DSH): 2026-12-20

سرور زنده: **https://shelem.ccmaker.ir** (پکیج اندروید: `com.shelem.live`)
مخزن: **https://github.com/Mikadvv/shelem** — شاخه `main`

---

## ۱) تغییرات اعمال‌شده توسط DSH

### ۱-۱. دپلوی سرور (40.233.70.119 — Ubuntu 22.04، 1GB RAM)
- Node 24 در `/usr/local/bin/node`؛ اپ در `/opt/shelem` (کاربر `shelem`)؛ اجرا با `tsx server.ts`.
- سرویس systemd: `shelem-web` (`NODE_ENV=production`, `PORT=8100`) → `http://127.0.0.1:8100`.
- Caddy روی سرور: `shelem.ccmaker.ir` (HTTPS خودکار Let's Encrypt) → reverse_proxy 127.0.0.1:8100.
- دیتای فعلی: JSON در `/opt/shelem/.data/shelem-ledger.json` (توابع `loadDb/saveDb` در `server.ts`).
- env سرویس: `TURN_SECRET`, `TURN_HOST=shelem.ccmaker.ir`, `TURN_TLS_HOST=turn.ccmaker.ir`, `TURN_PUBLIC_IP=40.233.70.119`, `TOMAN_PER_USDT=300000`.
- نکته: `go-backend` (ناقص) دیپلوی نشد؛ نسخهٔ Node (`server.ts`) با هر ۳۳ مسیر سرو می‌شود. JDK/SDK/Gradle که برای تست اولیه روی سرور نصب شده بود پاک شد. **بیلد APK روی لپ‌تاپ انجام می‌شود، نه سرور.**

### ۱-۲. دوربین و صدای زنده بین بازیکنان (WebRTC)
- `src/utils/rtcRoom.ts` — هوک `useRtcRoom`: مش WebRTC تا ۴ نفر، تعیین initiator با `peerId` کوچک‌تر، مدیریت glare و ICE candidates.
- `src/components/GameTableScreen.tsx` — به محض زنده بودن استریم دوربین، وارد اتاق `tier.id` می‌شود و استریم رقبا را در صندلی‌های ۱..۳ با صدا نمایش می‌دهد (`SeatRemoteVideo`).
- `server.ts` مسیرها:
  - `GET /api/rtc/ice` — سرورهای STUN/TURN با اعتبارنامهٔ موقت coturn (HMAC-SHA1 از `TURN_SECRET`).
  - `POST /api/rtc/join`, `POST /api/rtc/signal`, `GET /api/rtc/poll` (long-poll ۱۲ ثانیه)، `POST /api/rtc/leave`.
- coturn سرور: STUN/TURN 3478 UDP+TCP، TLS 5349 (`turn.ccmaker.ir`)، رله UDP 49160–49200.
- تست end-to-end دوهمتایی روی سرور زنده PASS شد.

### ۱-۳. پوستهٔ اندروید (APK)
- پوشهٔ جدید `android/` (Gradle 8.11.1، AGP 8.7.3، compileSdk 35، minSdk 24، Java 17).
- پکیج: **`com.shelem.live`**؛ نام نمایشی «شاه شلم لایو» (نام قبلی `com.shahshelem.live` در `mobile-rn` هم به `com.shelem.live` به‌روز شد).
- `MainActivity.java`: WebView، `onPermissionRequest` برای دوربین/میکروفون، `onShowFileChooser`، مجوزهای runtime (CAMERA، RECORD_AUDIO، READ_CONTACTS)، هندل back.
- `WebAppBridge.java`: پل جاوااسکریپت `window.ShelemNative` با `getContacts()` (خواندن ContactsContract)، `saveBase64ToDownloads()`، `openExternal()`، `vibrate()`.
- Manifest: INTERNET، CAMERA، RECORD_AUDIO، MODIFY_AUDIO_SETTINGS، READ_CONTACTS، VIBRATE، READ_EXTERNAL_STORAGE (≤32)، WRITE_EXTERNAL_STORAGE (≤28)، READ_MEDIA_IMAGES/VIDEO.
- آدرس داخل APK: `BuildConfig.APP_URL` (پیش‌فرض `https://shelem.ccmaker.ir`، قابل override با `-PshelemAppUrl=...`).
- APK ساخته‌شده: `https://shelem.ccmaker.ir/download/app-release.apk` (و کپی محلی `D:\shelem-live\app-release.apk`).
- امضای release: `android/keystore.jks` + `android/keystore.properties` (**در گیت نیست**؛ `.gitignore`). پسورد در HANDOVER — از آن بکاپ بگیرید.

### ۱-۴. مخاطبین گوشی ← لیست دوستان
- `src/utils/contactsService.ts`: خواندن مخاطبین از پل اندروید `window.ShelemNative.getContacts()`، fallback به `navigator.contacts.select`؛ ذخیرهٔ مخاطبین عضو شلم در `localStorage['shelem_matched_contacts']`.
- `src/components/FriendsScreen.tsx`: auto-sync هنگام ورود؛ نمایش «عضو شلم»ها در تب «مخاطبین گوشی» و بخش «از مخاطبین گوشی شما در شلم» در تب «دوستان».
- `POST /api/contacts/match` در `server.ts` (و اضافه‌شده به `go-backend`): تطبیق شماره‌ها با `users.phone`، نرمال‌سازی +98/0098→0...، ذخیرهٔ `contactUserIds` روی اکانت.

### ۱-۵. اتاق انتظار واقعی (بدون بات) + دعوت به صندلی + حریم خصوصی دعوت
- `src/components/MatchmakingScreen.tsx`:
  - **تایمرهای بات حذف شدند** (auto-join صندلی‌ها ۱..۳، auto-ready، auto-kick و چت جعلی).
  - ورود واقعی: `POST /api/rooms/enter`، poll `GET /api/rooms/:id` هر ۱٫۵ ثانیه، آمادگی با `POST /api/rooms/:id/ready`، اخراج با `/api/rooms/:id/kick`، خروج با `/api/rooms/:id/leave`.
  - دکمهٔ **«دعوت»** روی صندلی خالی → مودال با سه بخش: دوستان، مخاطبین عضو شلم، جستجوی `@handle`/شماره (`GET /api/users/lookup`) → `POST /api/rooms/:id/invite`.
  - وقتی ۴ کاربر واقعی باشند و هر ۴ آماده → `onReadyToPlay` (ورود به بازی).
- `server.ts` مسیرهای جدید:
  - `POST /api/rooms/enter` (پیوستن به اتاق باز همان tier یا ساخت اتاق جدید؛ ورود با `inviteCode` یا `roomId`)، `GET /api/rooms/summary`، `GET /api/rooms/:id`، `POST /api/rooms/:id/ready|leave|invite|decline|kick`.
  - `GET /api/notifications`، `POST /api/notifications/read-all`، `POST /api/notifications/:id/read`.
  - `GET /api/users/lookup?q=`، `POST /api/friends/add|remove`.
  - `POST /api/user/privacy` گسترش یافت: `invitePolicy` و `inviteNotifyPolicy`؛ این دو در پاسخ `POST/GET /api/auth/session` هم برگردانده می‌شوند.
  - `POST /api/contacts/match` حالا `contactUserIds` را روی اکانت ذخیره می‌کند.
  - `sanitizeTableForClient` تعداد بازیکنان هر میز را از اتاق‌های واقعی می‌خواند (قبلاً `1` هاردکد بود).
  - داده‌های `LedgerDb`: `rooms: Record<string, RoomRecord>` و `notifications: ServerNotification[]` (با default در `loadDb` → فایل‌های JSON قدیمی میگرند).
- `src/components/TablesScreen.tsx`: تعداد بازیکنان هر tier از `GET /api/rooms/summary` هر ۵ ثانیه (به‌جای `playersOnline` ماک از `mockData`).
- `src/components/Modals.tsx` (`SettingsModal`): دو انتخابگر در تنظیمات:
  - **«چه کسی می‌تواند من را به میز دعوت کند؟»**: همه / مخاطبین / دوستان / هیچ‌کس (`invitePolicy`)
  - **«اعلان دعوت از طرف چه کسی بیاید؟»**: همه / مخاطبین / دوستان / هیچ‌وقت (`inviteNotifyPolicy`)
- `src/App.tsx`: poll اعلان‌های سرور هر ۸ ثانیه؛ `handleAcceptTableInvite` (ورود به اتاق + رفتن به MATCHMAKING با `inviteRoomId`)؛ `handleDeclineTableInvite`؛ `handleAddFriend` حالا `POST /api/friends/add` هم می‌زند.
- `src/components/MenuAndNotifications.tsx`: آیتم‌های `TABLE_INVITE` با دکمه‌های «قبول و ورود به میز» و «رد».

### ۱-۶. وضعیت گیت‌هاب
کامیت‌ها روی `main`: `11bec3f` (RTC + اندروید + مخاطبین + دامنه)، `1eb1849` (HANDOVER)، `eeb8654` (اتاق‌های واقعی + دعوت + حریم خصوصی). همین فایل هم در کامیت بعدی آمده است.

---

## ۲) خواسته‌های کاربر (عیناً) و آنچه هنوز مانده

> از کاربر: «چرا هنوز دیتای ماک و هارد کد روی بازی هست مثلا تعداد کسایی که توی میز هستن از قبل توی صفحه انتخاب میز و اینکه وقتی کسی نشستن رو زد و وارد یک ویتینگ روم شد چرا اتوماتیک چند بات وارد میشن — بات ها برای بازی های تمرینی هستن اینجا باید کاربران واقعی وارد بشن یا اینکه هر کسی بتونه روی یکی از صندلی ها که کسی وارد نشده یکی از دوستان مخاطبینش یا یک نفر رو با آیدی ادد کنه و برای اون طرف نوتیفیکیشن بره و اگه خواست بازی کنه توی حریم خصوصی هم این گزینه میتونه آف بشه که کسی به بازی دعوتت کنه یا اینکه فقط مخاطبین یا دوستان اجازه داشته باشه یا اینکه اصلا هیچکس نتونه تورو به میزی دعوت کنه و یا اینکه نوتیفیکیشن اینکه کی دعوتت کرده برای مخاطبین و برای همه قابل آف شدن باشه یعنی یکی اجازه بده همه اددش کنن به میز ولی نوتیفیکیشن برای مثال فقط وقتی مخاطبینش ادد کردن واسش ارسال شه»

**انجام شد:** تعداد بازیکنان واقعی در صفحهٔ انتخاب میز؛ حذف بات‌های اتاق انتظار؛ ورود کاربران واقعی به اتاق؛ دعوت به صندلی خالی (دوستان/مخاطبین/آیدی یا شماره)؛ اعلان دعوت با قبول/رد؛ دو تنظیم مستقل حریم خصوصی (چه کسی می‌تواند دعوتم کند / اعلان از طرف چه کسی بیاید) با گزینه‌های همه/مخاطبین/دوستان/هیچ‌کس.

> از کاربر (پیام قبلی): «دوربین باید لایو وصل بشه همه بتونن تصویر همدیگه و صدای همو بشنون»

**انجام شد برای میز بازی (`GameTableScreen`)** — اما **در اتاق انتظار (`MatchmakingScreen`) هنوز دوربین زندهٔ رقبا نمایش داده نمی‌شود** (فقط دوربین خودِ کاربر و آواتار بقیه).

### کارهای باقی‌مانده برای AI Studio (به ترتیب اولویت)

1. **بازی چندنفرهٔ واقعیِ شلم**: خودِ بازی هنوز کلاینت‌محور و با بات است (`GameTableScreen` صندلی‌های ۱..۳ را با `bot-1..3` پر می‌کند). باید:
   - state بازی (دست‌ها، مزایده، حکم، برگ‌های پخش‌شده، امتیاز، نوبت) روی سرور نگه داشته شود (WebSocket یا long-poll مشابه `/api/rtc/*`) و ۴ صندلی اتاق از کاربران واقعی همان اتاق پر شود.
   - `GameTableScreen` به‌جای بات‌های محلی، حرکت و state را از سرور بگیرد/بفرستد؛ بات‌ها فقط در حالت تمرین (`practice`) بمانند.
2. **ویدیوی زنده در اتاق انتظار**: `useRtcRoom` را در `MatchmakingScreen` هم وصل کنید (`roomId: room.id`, `localStream` وقتی `camStatus==='granted'`) و استریم رقبا را در `.m-seat-av-hole` صندلی‌های ۱..۳ نمایش دهید (با صدا).
3. **اعلان‌های بیرون از اپ (Push)**: الان اعلان دعوت فقط با polling داخل اپ دیده می‌شود؛ برای اعلان وقتی اپ بسته است نیاز به FCM/WebPush است (نیاز به حساب Google/Firebase).
4. **انتقال کامل مسیرهای جدید به `go-backend` + PostgreSQL** (اختیاری، برای produção): مسیرهای `rooms/*`, `rtc/*`, `notifications*`, `users/lookup`, `friends/add|remove` و بقیهٔ parity gapهای بخش ۳ HANDOVER باید در Go پیاده شوند تا Node کنار گذاشته شود.
5. **اتصال حساب‌های بیرونی** (طبق HANDOVER): Google Sign-In (`ENABLE_GOOGLE_AUTH`)، AppLovin MAX (`ENABLE_APPLOVIN_ADS`)، والت USDT (BEP-20) و درگاه پرداخت.
6. **نکتهٔ UX**: پروفایل بازیکنان صندلی در اتاق انتظار فقط نام/آواتار پیش‌فرض است (آواتار واقعی کاربر در API اتاق نیست) — می‌توان `avatar` را به `roomSeatView` اضافه کرد.

---

## ۳) نکات عملیاتی مهم (برای استودیو)

- **سرور ۱GB RAM** است: `npm install`/بیلد سنگین را روی سرور نکنید؛ بیلد وب (`npm run build` روی سرور سبک است) یا بیلد روی لپ‌تاپ و آپلود. بیلد APK هم فقط روی لپ‌تاپ (Android Studio JDK 17 + `C:\Android\Sdk` + Gradle 8.11.1).
- IP لپ‌تاپ بریتانیا است (M247)؛ Google Maven/JDK از آن در دسترس است. اگر اینترنت ایران مستقیم باشد، `dl.google.com` باز نمی‌شود — از GitHub به‌عنوان کانال انتقال استفاده کنید (سرور از GitHub سریع دانلود می‌کند).
- SSH سرور: `ubuntu@40.233.70.119` پورت `35757` (کلید روی لپ‌تاپ). اتصال از ایران ناپایدار است؛ retry لازم است و آپلود کوچک با `ssh "cat > file" < file` بهتر از scp جواب می‌دهد.
- **پورت‌های TURN** که باید در Oracle Security List باز بمانند: UDP/TCP `3478`، TCP `5349`، UDP `49160-49200`؛ `80/443` برای Caddy. coturn مشترک با پروژهٔ booby است؛ `TURN_SECRET` یا کانفیگ را بدون هماهنگی تغییر ندهید.
- دامنه: رکورد `shelem.ccmaker.ir A 40.233.70.119` فعال است؛ گواهی خودکار Caddy.
- داده‌ها: `/opt/shelem/.data/shelem-ledger.json` (اتاق‌ها و اعلان‌ها هم اینجا ذخیره می‌شوند؛ اتاق‌ها بعد از ۴۵ ثانیه بی‌پاسخ pruned نمی‌شوند ولی اتاق‌های خالی در `leave` حذف می‌شوند).
- برای تست دو دستگاه: هر دو وارد **یک میز** شوند (همان `tier.id` رسمی یا همان کد دعوت خصوصی)؛ در تنظیمات دعوت هر دو روی «همه» باشند یا همدیگر را دوست/مخاطب شده باشند.
