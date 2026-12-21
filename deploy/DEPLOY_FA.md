# راهنمای دیپلوی روی سرور شخصی (بدون ارسال کلید SSH در چت)

**نکته امنیتی مهم:** هرگز کلید خصوصی SSH، رمز عبور یا اطلاعات حساس سرور را در چت ارسال نکنید. دیپلوی را مستقیماً از ترمینال سیستم خودتان با دستورهای زیر انجام دهید.

## ۱) ساخت دیتابیس PostgreSQL روی سرور
```bash
sudo -u postgres psql
CREATE USER shelem_user WITH PASSWORD 'یک_رمز_قوی_بگذارید';
CREATE DATABASE shelem_db OWNER shelem_user;
\q
```

## ۲) آپلود پروژه به سرور (از سیستم خودتان)
```bash
scp -P PORT -r go-backend wallet-service deploy USER@YOUR_SERVER_IP:/tmp/shelem-deploy
```

## ۳) اجرا و ساخت سرویس Go روی سرور
```bash
ssh -p PORT USER@YOUR_SERVER_IP
cd /tmp/shelem-deploy
sudo bash deploy/setup-server.sh
```
بار اول فایل `/etc/shelem/shelem-api.env` ساخته می‌شود؛ مقدار `DATABASE_URL` را با رمز واقعی خودتان پر کنید و دوباره `sudo bash deploy/setup-server.sh` را اجرا کنید.

تست سلامت سرور:
```bash
curl http://127.0.0.1:8080/healthz
```

## ۴) بیلد هسته Rust برای اندروید
روی سیستم توسعه‌تان (که Rust و Android NDK نصب است):
```bash
cargo install cargo-ndk
rustup target add aarch64-linux-android armv7-linux-androideabi
cd mobile-rn
npm run build:rust
```

## ۵) آماده‌سازی و بیلد APK اندروید
1. در فایل `mobile-rn/src/config/env.ts` مقدار `YOUR_SERVER_IP` را با IPv4 سرور جایگزین کنید.
2. در فایل `mobile-rn/android/app/src/main/res/xml/network_security_config.xml` هم همین IP را قرار دهید.
3. برای بیلد تست:
```bash
cd mobile-rn
npm install
npm run build:apk
```
*(پس از تهیه دامنه و فعال‌سازی HTTPS، مقدار `cleartextTrafficPermitted` را به `false` برگردانید.)*

## ۶) فعال‌سازی بعدی جیمیل و AppLovin
وقتی حساب Google Cloud و AppLovin ساخته شد، کافی است در `/etc/shelem/shelem-api.env` مقادیر `ENABLE_GOOGLE_AUTH=true` و `ENABLE_APPLOVIN_ADS=true` و کلیدهای مربوطه را وارد کرده و سرویس را ری‌استارت کنید:
```bash
sudo systemctl restart shelem-api
```
