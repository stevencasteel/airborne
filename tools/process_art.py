"""Offline art pipeline for the Nano Banana source images.

  plate  <src> <dst.jpg>                       crop a 16:9 plate to the 16:10 game frame (1920x1200)
  sheet  <src> <outdir> <key> <name1,name2..>  chroma-key a sprite sheet and split it into named PNGs
                                               (key = green|magenta; names in reading order)

Requires Pillow + NumPy. Source 4K files are kept out of the repo; only the
downsized outputs in assets/ are committed.
"""
import sys
import numpy as np
from PIL import Image

PLATE_OFFSET = 0.0714  # fraction of source width trimmed from the left


def plate(src, dst):
    im = Image.open(src).convert('RGB')
    w, h = im.size
    cw = round(h * 1.6)
    ox = round(PLATE_OFFSET * w)
    im.crop((ox, 0, ox + cw, h)).resize((1920, 1200), Image.LANCZOS).save(dst, quality=86, optimize=True, progressive=True)


def key_alpha(rgb, key):
    r, g, b = rgb[..., 0].astype(np.float32), rgb[..., 1].astype(np.float32), rgb[..., 2].astype(np.float32)
    if key == 'green':
        spill = g - np.maximum(r, b)
    else:  # magenta
        spill = np.minimum(r, b) - g
    # spill > 90 -> fully transparent, < 35 -> opaque, soft in between
    a = np.clip((90 - spill) / 55, 0, 1)
    out = rgb.astype(np.float32).copy()
    edge = spill > 8
    if key == 'green':
        # hostile camo is warm (r > g > b): any green dominance is spill
        out[..., 1] = np.minimum(np.minimum(g, np.maximum(r, b) * 0.98), r * 1.0)
        del edge
    else:
        m = np.maximum(g, (r + b) / 2 - 20)
        out[..., 0] = np.where(edge, np.minimum(r, m + 30), r)
        out[..., 2] = np.where(edge, np.minimum(b, m + 10), b)
    return out.astype(np.uint8), (a * 255).astype(np.uint8)


def components(mask):
    # simple flood-fill labelling on a downsampled mask (fast enough for 4K / 8)
    h, w = mask.shape
    lab = np.zeros((h, w), np.int32)
    n = 0
    sizes = {}
    for y in range(h):
        for x in range(w):
            if mask[y, x] and lab[y, x] == 0:
                n += 1
                stack = [(y, x)]
                lab[y, x] = n
                cnt = 0
                while stack:
                    cy, cx = stack.pop()
                    cnt += 1
                    for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                        if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and lab[ny, nx] == 0:
                            lab[ny, nx] = n
                            stack.append((ny, nx))
                sizes[n] = cnt
    return lab, sizes


def fill_holes(alpha):
    # transparent pixels not connected to the border become opaque (e.g. an open door showing key colour)
    h, w = alpha.shape
    outside = np.zeros((h, w), bool)
    stack = [(y, x) for y in (0, h - 1) for x in range(w)] + [(y, x) for x in (0, w - 1) for y in range(h)]
    while stack:
        y, x = stack.pop()
        if outside[y, x] or alpha[y, x] > 128:
            continue
        outside[y, x] = True
        if y > 0: stack.append((y - 1, x))
        if y < h - 1: stack.append((y + 1, x))
        if x > 0: stack.append((y, x - 1))
        if x < w - 1: stack.append((y, x + 1))
    return (~outside) & (alpha <= 128)


def sheet(src, outdir, key, names):
    im = np.array(Image.open(src).convert('RGB'))
    rgb, a = key_alpha(im, key)
    small = np.array(Image.fromarray(a).resize((im.shape[1] // 8, im.shape[0] // 8), Image.BILINEAR)) > 100
    lab, sizes = components(small)
    big = sorted(sizes, key=lambda k: -sizes[k])[:len(names)]
    boxes = []
    k_of_box = {}
    for k in big:
        ys, xs = np.where(lab == k)
        bx = (max(0, xs.min() * 8 - 16), max(0, ys.min() * 8 - 16), min(im.shape[1], xs.max() * 8 + 24), min(im.shape[0], ys.max() * 8 + 24))
        boxes.append(bx)
        k_of_box[bx] = k
    # reading order: rows then columns
    boxes.sort(key=lambda b: (round(b[1] / (im.shape[0] / 3)), b[0]))
    for name, (x0, y0, x1, y1) in zip(names, boxes):
        crop_a = a[y0:y1, x0:x1].copy()
        # keep only the main object: drop specks not touching its component
        comp = (lab == k_of_box[(x0, y0, x1, y1)])
        comp_full = np.array(Image.fromarray((comp * 255).astype(np.uint8)).resize((comp.shape[1] * 8, comp.shape[0] * 8), Image.NEAREST)) > 0
        from PIL import ImageFilter
        m = Image.fromarray((comp_full * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(25))
        m = np.array(m)[y0:y1, x0:x1] > 0
        crop_a = np.where(m, crop_a, 0).astype(np.uint8)
        crop_rgb = rgb[y0:y1, x0:x1].copy()
        holes = fill_holes(crop_a)
        crop_rgb[holes] = (38, 32, 30)
        crop_a[holes] = 255
        # trim to content
        ys, xs = np.where(crop_a > 20)
        crop_rgb = crop_rgb[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        crop_a = crop_a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        out = Image.fromarray(np.dstack([crop_rgb, crop_a]), 'RGBA')
        # store at ~3x the in-game draw width for crisp hi-dpi scaling
        target = {'heli': 260, 'transport': 520, 'jet': 260, 'tank': 200, 'cactus': 200}.get(name, 256)
        hgt = round(out.height * target / out.width)
        out = out.resize((target, hgt), Image.LANCZOS)
        out.save(f'{outdir}/{name}.png', optimize=True)
        print(name, out.size)


if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'plate':
        plate(sys.argv[2], sys.argv[3])
    elif cmd == 'sheet':
        sheet(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5].split(','))
