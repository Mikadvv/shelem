import io, json, collections
p = r"D:\shelem-live\mobile-rn\src\i18n\rn-fa.json"
data = json.load(io.open(p, encoding="utf-8"), object_pairs_hook=collections.OrderedDict)
new = collections.OrderedDict([
 ("kav_close", "بستن"),
 ("kav_title_select", "انتخاب تصویر پروفایل"),
 ("kav_title_crop", "برش دایره‌ای تصویر پروفایل"),
 ("kav_presets_hint", "از آواتارهای آماده انتخاب کن یا عکس دلخواهت را بارگذاری کن:"),
 ("kav_preset_1", "آواتار ۱"),
 ("kav_preset_2", "آواتار ۲"),
 ("kav_preset_3", "آواتار ۳"),
 ("kav_preset_4", "آواتار ۴"),
 ("kav_confirm_preset", "تایید آواتار انتخاب‌شده"),
 ("kav_or", "یا"),
 ("kav_upload", "بارگذاری عکس دلخواه و برش دایره‌ای"),
 ("kav_crop_hint", "عکس را بکش، بزرگ و کوچک کن یا بچرخان؛ بخش داخل دایره طلایی در پروفایل نمایش داده می‌شود."),
 ("kav_zoom_out", "کوچک‌نمایی"),
 ("kav_zoom_in", "بزرگ‌نمایی"),
 ("kav_rotate_left", "چرخش به چپ"),
 ("kav_rotate_right", "چرخش به راست"),
 ("kav_reset", "بازنشانی"),
 ("kav_presets_btn", "آواتارها"),
 ("kav_other_photo", "عکس دیگر"),
 ("kav_save", "تایید و ذخیره تصویر"),
 ("kav_pick_failed", "انتخاب عکس ناموفق بود؛ دوباره تلاش کنید."),
 ("kav_pick_unsupported", "انتخاب عکس فقط در نسخه اندروید فعال است."),
 ("kav_crop_failed", "برش تصویر انجام نشد؛ دوباره تلاش کنید."),
 ("kav_edit_title", "تنظیمات و ویرایش اطلاعات کاربر"),
 ("kav_avatar_row", "انتخاب آواتار یا بارگذاری عکس"),
 ("kav_edit_avatar_hint", "برای تغییر عکس پروفایل روی تصویر بزن"),
])
for k, v in new.items():
    data[k] = v
io.open(p, "w", encoding="utf-8", newline="\n").write(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
print(len(data))
