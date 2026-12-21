# -*- coding: utf-8 -*-
"""Where does a NaN come from in the asset build?"""
import runpy, sys, numpy as np
src = open("D:\\shelem\\tools\\bid-assets7.py", encoding="utf-8").read()
src = src.replace('print("cartouche cleaned box', 'print("FIN", np.isfinite(body2).all(), np.isfinite(body).all())\nprint("cartouche cleaned box', 1)
src = src.replace('print("quick glyph cleaned', 'print("FIN2", np.isfinite(body2).all())\nprint("quick glyph cleaned', 1)
src = src.replace('print("digit ink  local', 'print("FIN3", np.isfinite(body2).all())\nprint("digit ink  local', 1)
src = src.replace('print("debug: cmp-line2', 'print("FIN4", np.isfinite(body2).all(), "nanpx", int((~np.isfinite(body2)).sum()))\nprint("debug: cmp-line2', 1)
src = src.replace('print("debug: cmp-quick.png")', 'print("FIN5", np.isfinite(body2).all(), "nanpx", int((~np.isfinite(body2)).sum()))\nprint("debug: cmp-quick.png")', 1)
exec(compile(src, "bid-assets7-instrumented", "exec"), {"__name__": "__main__"})
