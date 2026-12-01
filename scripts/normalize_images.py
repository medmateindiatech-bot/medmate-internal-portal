"""Makes every product photo sit the same way in its tile: trims the empty margin around the pack, centres it on a
square white canvas so the pack's longest side fills 84% of it, and saves at 520px. PNGs keep their transparency.
Usage: python3 scripts/normalize_images.py public/products [file ...]  (originals are backed up separately; run once,
or name only new files, because re-running re-encodes JPGs)."""
import sys, os
from PIL import Image, ImageOps

SIZE, FILL = 520, 0.84
root = sys.argv[1]
only = set(sys.argv[2:])
done, skipped = 0, 0

for name in sorted(only or os.listdir(root)):
    path = os.path.join(root, name)
    ext = name.rsplit(".", 1)[-1].lower()
    if ext not in ("jpg", "png"):
        continue
    try:
        im = Image.open(path)
        im.load()
    except Exception:
        skipped += 1
        continue
    if ext == "png" and im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        box = im.getchannel("A").point(lambda v: 255 if v > 16 else 0).getbbox()
        bg = (255, 255, 255, 0)
    else:
        im = im.convert("RGB")
        box = ImageOps.grayscale(im).point(lambda v: 255 if v < 238 else 0).getbbox()
        bg = (255, 255, 255)
    if not box:
        skipped += 1
        continue
    pad = 4
    box = (max(0, box[0] - pad), max(0, box[1] - pad), min(im.width, box[2] + pad), min(im.height, box[3] + pad))
    part = im.crop(box)
    scale = (SIZE * FILL) / max(part.size)
    part = part.resize((max(1, round(part.width * scale)), max(1, round(part.height * scale))), Image.LANCZOS)
    canvas = Image.new(im.mode, (SIZE, SIZE), bg)
    canvas.paste(part, ((SIZE - part.width) // 2, (SIZE - part.height) // 2), part if im.mode == "RGBA" else None)
    if ext == "png":
        canvas.save(path, optimize=True)
    else:
        canvas.save(path, quality=86, optimize=True, progressive=True)
    done += 1

print(f"normalised {done}, skipped {skipped}")
