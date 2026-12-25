import io
for p in [r"D:\shelem-live\mobile-rn\android\app\build.gradle", r"D:\shelem-live\mobile-rn\src\config\env.ts"]:
    b = open(p, "rb").read()
    if b.startswith(b"\xef\xbb\xbf"):
        b = b[3:]
        open(p, "wb").write(b)
        print("stripped BOM", p)
    else:
        print("ok", p)
