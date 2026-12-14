# -*- coding: utf-8 -*-
"""Pinpoint the non-finite pixels after the quick-plate fill."""
import numpy as np
exec(open("D:\\shelem\\tools\\bid-assets7.py", encoding="utf-8").read()
     .replace("print(\"cartouche cleaned box",
              "print('FIN', np.isfinite(body2).all())\nprint(\"cartouche cleaned box", 1)
     .replace("print(\"quick glyph cleaned",
              "print('FIN2', np.isfinite(body2).all())\nprint(\"quick glyph cleaned", 1),
     {"__name__": "__main__"})
bad = ~np.isfinite(body2)
ys, xs = np.where(bad[..., 0])
print("nan px", int(bad[..., 0].sum()))
print("nan bbox local x %d..%d y %d..%d" % (xs.min(), xs.max(), ys.min(), ys.max()))
print("nan over mask gm2:", int((bad[..., 0] & gm2).sum()), "of", int(gm2.sum()))
print("nan inside interior_q:", int((bad[..., 0] & interior_q).sum()))
print("nan outside both:", int((bad[..., 0] & ~gm2 & ~interior_q).sum()))
# check the diffusion's valid seed: is there any interior_q pixel left unfilled?
print("interior_q px", int(interior_q.sum()))
