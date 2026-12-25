# برای Google AI Studio — تغییرات اعمال‌شده و کارهای باقی‌مانده

آخرین به‌روزرسانی: 2026-12-20 — تهیه‌شده توسط ایجنت DSH پس از بررسی مخزن و دپلوی روی سرور.

سرور زنده: **https://shelem.ccmaker.ir** (پکیج اندروید: `com.shelem.live`)
مخزن: **https://github.com/Mikadvv/shelem** — شاخه `main`

> این فایل مشخص می‌کند (۱) من چه چیزهایی را عوض کردم، (۲) خواسته‌های کاربر چه بود و چه چیزهایی هنوز باید در AI Studio انجام شود.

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
