import io
p = r"D:\shelem-live\mobile-rn\android\app\build.gradle"
s = io.open(p, encoding="utf-8").read()
s = s.replace("versionCode 9", "versionCode 10").replace('versionName "1.0.5"', 'versionName "1.0.6"')
io.open(p, "w", encoding="utf-8", newline="\n").write(s)
p2 = r"D:\shelem-live\mobile-rn\src\config\env.ts"
s2 = io.open(p2, encoding="utf-8").read()
s2 = s2.replace("APP_VERSION_NAME: '1.0.5'", "APP_VERSION_NAME: '1.0.6'").replace("APP_VERSION_CODE: 9", "APP_VERSION_CODE: 10")
io.open(p2, "w", encoding="utf-8", newline="\n").write(s2)
print("ok")
