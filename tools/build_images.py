"""Build the storefront images from the original Unsplash photos.

Usage:  python tools/build_images.py <folder-with-originals> assets/images

The originals (not committed, see README for the photo list) are expected as
rail.jpg, fabric-sky.jpg, fabric-white.jpg, fabric-rose.jpg, navy.jpg,
plum.jpg, tiebars.jpg and suit.jpg.

One studio photo of the sky-blue shirt is recoloured into the white and rose
colourways (only the garment pixels change), then everything is cropped and
exported as WebP at two widths for srcset.
"""
import sys
import numpy as np
from PIL import Image, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]


def rgb_to_hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx, mn = rgb.max(-1), rgb.min(-1)
    d = mx - mn
    h = np.zeros_like(mx)
    nz = d > 1e-6
    rc = np.where(nz, (mx - r) / np.where(nz, d, 1), 0)
    gc = np.where(nz, (mx - g) / np.where(nz, d, 1), 0)
    bc = np.where(nz, (mx - b) / np.where(nz, d, 1), 0)
    h = np.where(mx == r, bc - gc, np.where(mx == g, 2 + rc - bc, 4 + gc - rc))
    h = (h / 6.0) % 1.0
    s = np.where(mx > 1e-6, d / np.where(mx > 1e-6, mx, 1), 0)
    return np.stack([h, s, mx], -1)


def hsv_to_rgb(hsv):
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    i = np.floor(h * 6).astype(int) % 6
    f = h * 6 - np.floor(h * 6)
    p, q, t = v * (1 - s), v * (1 - f * s), v * (1 - (1 - f) * s)
    r = np.choose(i, [v, q, p, p, t, v])
    g = np.choose(i, [t, v, v, q, p, p])
    b = np.choose(i, [p, p, t, v, v, q])
    return np.stack([r, g, b], -1)


def garment_mask(hsv):
    """Soft silhouette of the shirt.

    The shirt is the only thing in the frame that is pale and cool: the wall,
    hanger and hand are saturated orange, the rail is dark. So "blue hue, or
    bright with almost no saturation" below the hanger hook selects it.
    """
    h, s, v = hsv[..., 0] * 360, hsv[..., 1], hsv[..., 2]
    blue = (np.abs(h - 222) < 50) & (s > 0.02)
    pale = s < 0.11
    m = (blue | pale) & (v > 0.36)
    rows = np.arange(m.shape[0])[:, None] / m.shape[0]
    cols = np.arange(m.shape[1])[None, :] / m.shape[1]
    m &= (rows > 0.375) & (cols < 0.915)
    img = Image.fromarray((m * 255).astype(np.uint8))
    k = 9 if m.shape[0] < 1500 else 13
    img = img.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(k)).filter(ImageFilter.MinFilter(k - 4))
    img = img.filter(ImageFilter.GaussianBlur(2.0))
    return np.asarray(img).astype(np.float32) / 255


def recolour(rgb, hsv, mask, hue_deg=None, sat_scale=1.0, sat_floor=0.0, val_scale=1.0, warm=0.0):
    out = hsv.copy()
    if hue_deg is not None:
        out[..., 0] = hue_deg / 360
    out[..., 1] = np.clip(np.maximum(hsv[..., 1] * sat_scale, sat_floor), 0, 1)
    out[..., 2] = np.clip(hsv[..., 2] * val_scale, 0, 1)
    new = hsv_to_rgb(out)
    if warm:
        new = np.clip(new * np.array([1 + warm, 1 + warm * 0.35, 1 - warm]), 0, 1)
    m = mask[..., None]
    return rgb * (1 - m) + new * m


def export(img, name, widths):
    for w in widths:
        h = round(img.height * w / img.width)
        img.resize((w, h), Image.LANCZOS).save(f"{OUT}/{name}-{w}.webp", "WEBP", quality=80, method=6)


def crop_box(img, ratio, cx=0.5, cy=0.5):
    """Largest crop of the given width/height ratio, centred on (cx, cy)."""
    w, h = img.size
    cw, ch = (w, round(w / ratio)) if w / h < ratio else (round(h * ratio), h)
    x = min(max(round(cx * w - cw / 2), 0), w - cw)
    y = min(max(round(cy * h - ch / 2), 0), h - ch)
    return img.crop((x, y, x + cw, y + ch))


# --- Featured shirt: one frame, three colourways --------------------------
rail = Image.open(f"{SRC}/rail.jpg").convert("RGB")
W, H = rail.size
s = W / 1800
rail = rail.crop((round(330 * s), 0, round(330 * s) + H, H))  # square, keeps hand + rail corner
rgb = np.asarray(rail).astype(np.float32) / 255
rgb = rgb.copy()
u = H / 1200  # retouch coordinates below are in a 1200px-square frame


def clone_up(arr, x0, x1, y0, y1, dy, feather=16):
    """Cover a patch with the clean wall directly above it.

    The wall gets darker towards the floor, so the cloned rows are re-lit to
    match the real wall just above and just below the patch, then feathered in.
    """
    x0, x1, y0, y1, dy, f = [round(n * u) for n in (x0, x1, y0, y1, dy, feather)]
    patch = arr[y0 - dy:y1 - dy, x0:x1].copy()
    top = arr[y0 - 6:y0 - 2, x0:x1].mean((0, 1)) / patch[:4].mean((0, 1))
    bottom = arr[y1 + 2:y1 + 6, x0:x1].mean((0, 1)) / patch[-4:].mean((0, 1))
    t = np.linspace(0, 1, patch.shape[0])[:, None, None]
    patch *= top * (1 - t) + bottom * t
    a = Image.new("L", (x1 - x0, y1 - y0), 0)
    a.paste(255, (0, f // 2, x1 - x0 - f, y1 - y0 - f // 2))
    a = np.asarray(a.filter(ImageFilter.GaussianBlur(f / 2.5))).astype(np.float32)[..., None] / 255
    arr[y0:y1, x0:x1] = arr[y0:y1, x0:x1] * (1 - a) + patch * a


clone_up(rgb, 0, 142, 540, 716, 170)
clone_up(rgb, 104, 152, 580, 624, 70, feather=8)

# Remove the maker's name from the neck label (a greyscale "closing" erases the
# thin dark lettering and keeps the label itself), so the demo store does not
# show another brand's name.
lx0, lx1, ly0, ly1 = [round(n * u) for n in (477, 548, 588, 626)]
label = Image.fromarray((rgb[ly0:ly1, lx0:lx1] * 255).astype(np.uint8))
k = 2 * round(5 * u) + 1
label = label.filter(ImageFilter.MaxFilter(k)).filter(ImageFilter.MinFilter(k)).filter(ImageFilter.GaussianBlur(1))
rgb[ly0:ly1, lx0:lx1] = np.asarray(label).astype(np.float32) / 255
hsv = rgb_to_hsv(rgb)
mask = garment_mask(hsv)

variants = {
    "sky": rgb,
    "white": recolour(rgb, hsv, mask, sat_scale=0.10, val_scale=1.035, warm=0.012),
    "rose": recolour(rgb, hsv, mask, hue_deg=338, sat_scale=1.3, sat_floor=0.05, val_scale=1.012),
}
for name, arr in variants.items():
    img = Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8))
    export(img, f"shirt-{name}-rail", [800, 1600])

# --- Fabric close-ups (unedited, one real photo per colour) ---------------
for name in ("sky", "white", "rose"):
    img = crop_box(Image.open(f"{SRC}/fabric-{name}.jpg").convert("RGB"), 1, 0.45, 0.5)
    export(img, f"shirt-{name}-fabric", [800, 1600])
    export(crop_box(img, 4 / 3, 0.5, 0.5), f"swatch-{name}", [192])

# --- Related product cards (4:5) -------------------------------------------
cards = {"navy": (0.5, 0.55), "plum": (0.5, 0.6), "tiebars": (0.5, 0.55), "suit": (0.49, 0.5)}
for name, (cx, cy) in cards.items():
    img = crop_box(Image.open(f"{SRC}/{name}.jpg").convert("RGB"), 4 / 5, cx, cy)
    export(img, f"card-{name}", [480, 960])
print("done")
