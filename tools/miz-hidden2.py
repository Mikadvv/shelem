# -*- coding: utf-8 -*-
# Inspect the miz PSD layer inventory: names + geometry, hidden layers included.
import json

meta = json.load(open(r"D:\shelem\.psd-miz\layers.json", encoding="utf-8"))
rows = meta["layers"] if isinstance(meta, dict) and "layers" in meta else meta
print("keys:", sorted(rows[0].keys()))
print("total layers:", len(rows))
for r in rows:
    i = r.get("index")
    if i is None:
        continue
    if r.get("visible") and i > 30:
        continue
    print(json.dumps({
        "i": i, "vis": bool(r.get("visible")), "name": (r.get("name") or "")[:40],
        "trim": r.get("trim"), "bbox": r.get("psd_bbox"), "kind": r.get("kind"),
        "cov": r.get("coverage"),
    }, ensure_ascii=False))
