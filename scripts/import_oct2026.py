"""Import the Oct 2026 medicine master selection into the app.

The full sheets (about 395,000 drugs and 342,000 OTC/FMCG rows) are too big to ship, so a selection is made first
(well-known makers and brands, complete details, at least two photos, compliance exclusions) and saved as JSON:
  {"drugs": [<row from 'Oct 2026 DRUGS Part N of 2.xlsx'> + "_imgs", "_cat"], "otc": [<row from 'OTC FMCG Part 1 of 1'> + "_imgs", "_cat"]}

Usage: python3 scripts/import_oct2026.py /path/to/picked.json

Writes:
  src/lib/catalogue.json     light list for cards, search and cart (existing rows are kept unless the id is re-imported)
  public/details/<id>.json   full monograph per product, fetched only by the product page
  public/products/<id>_N.jpg up to 3 photos per product, max 520px, JPEG
"""
import html, json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1]
MAX_IMAGES = 3
SIZE = 520
DEMO_DISCOUNT = 0.15  # the sheet has MRP only; selling price is a placeholder until pharmacies set theirs

SITE_JUNK = ["The price displayed is the MRP", "Authentic ProductsGreat Savings", "260m+Visitors", "About UsContact Us", "Tata 1mg", "All products displayed on"]


def clean(v):
    if v is None or str(v).strip() in ("None", "nan"):
        return ""
    s = str(v).replace("\\u003c", "<").replace("\\u003e", ">").replace("\\u0026", "&")
    s = re.sub(r"<\s*(p|br)\s*/?>", " ", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = re.sub(r"\s+", " ", html.unescape(s)).strip()
    cuts = [i for i in (s.find(m) for m in SITE_JUNK) if i >= 0]
    return s[: min(cuts)].rstrip() if cuts else s


def parts(v, sep="|"):
    return [x for x in (clean(p) for p in str(v or "").split(sep)) if x]


def tidy_word(w):
    """'NOvastat-EZ' -> 'Novastat-EZ', 'COMBItide' -> 'Combitide'; leaves 'MR', 'SR', 'Dolo' and '650mg' alone."""
    out = []
    for seg in w.split("-"):
        letters = re.sub(r"[^A-Za-z]", "", seg)
        mixed = letters and not letters.isupper() and not letters.islower() and not (letters[0].isupper() and letters[1:].islower())
        out.append(seg[:1].upper() + seg[1:].lower() if mixed and not re.search(r"\d", seg) else seg)
    return "-".join(out)


def tidy_name(n):
    n = clean(n).split("|")[0].strip()
    words = n.split(" ")
    if words:
        words[0] = tidy_word(words[0])
    return re.sub(r"\s+", " ", " ".join(words)).strip()


def money(v):
    try:
        return float(str(v).strip())
    except (TypeError, ValueError):
        return 0.0


def base(pid, name, sub, form, brand, cat, mrp, rx, urls):
    mrp_f = money(mrp)
    return {
        "id": pid, "name": tidy_name(name), "sub": sub, "comp": sub, "form": clean(form), "brand": clean(brand).split(" | ")[0],
        "cat": cat, "price": max(1, round(mrp_f * (1 - DEMO_DISCOUNT))), "mrp": max(1, round(mrp_f)), "rx": rx,
        "_urls": [u for u in urls if u.startswith("http")][:MAX_IMAGES],
    }


picked = json.load(open(SRC))
items, details = [], {}

for r in picked["drugs"]:
    facts = dict(p.split("::", 1) for p in str(r.get("Fact_Box") or "").split("|") if "::" in p)
    facts = {k.strip(): clean(v) for k, v in facts.items()}
    pid = str(r["Product ID"]).strip()
    p = base(pid, r["Product Name"], clean(r["Composition"]), r["Product Form"], r["Marketer"], r["_cat"], r["MRP"],
             "required" in str(r.get("prescription_required", "")).lower(), r["_imgs"])
    uses = parts(r.get("primary_use"))
    p["use"] = uses[0] if uses else ""
    items.append(p)
    details[pid] = {
        "kind": "drug",
        "pack": clean(r.get("Packaging Detail")),
        "mrp": money(r["MRP"]),
        "intro": clean(r.get("Introduction")),
        "uses": uses,
        "benefits": clean(r.get("Benefits")),
        "howToUse": clean(r.get("how_to_use")),
        "howItWorks": clean(r.get("How it works")),
        "sideEffects": parts(r.get("side_effect")),
        "safety": {k: clean(r.get(k + "Interaction")) for k in ("alcohol", "pregnancy", "lactation", "driving", "kidney", "liver")},
        "safetyNotes": {m.group(1).strip().lower(): clean(m.group(2)) for m in
                        (re.match(r"\s*-\s*([A-Za-z ]+?)\s*:\s*[A-Z ]+<p>(.*)", x, re.S) for x in str(r.get("safety_advise") or "").split("|")) if m},
        "ifMiss": clean(r.get("if_miss")),
        "storage": clean(r.get("storage")),
        "facts": facts,
        "faq": [[clean(q), clean(a)] for q, a in (x.split(":::", 1) for x in str(r.get("Q_A") or "").split("|") if ":::" in x)][:6],
        "interactions": [clean(x).lstrip("-").strip() for x in str(r.get("drug-drug Interaction") or "").split("|") if clean(x)][:4],
        "marketer": clean(r.get("Marketer details")),
        "origin": clean(r.get("country_of_origin")),
    }

for r in picked["otc"]:
    pid = str(r["Product ID"]).strip()
    p = base(pid, r["Product Name"], clean(r.get("Packaging")), r["Product Form"], r["Marketing Company"], r["_cat"], r["MRP"], False, r["_imgs"])
    path = [x.strip() for x in str(r.get("Category") or "").split(">")]
    p["use"] = clean(r.get("type")) or (path[2] if len(path) > 3 else "")
    items.append(p)
    details[pid] = {
        "kind": "otc",
        "pack": clean(r.get("Packaging")),
        "mrp": money(r["MRP"]),
        "highlights": parts(r.get("product_highlights")),
        "intro": clean(r.get("Information")),
        "ingredients": clean(r.get("Key Ingredients")),
        "benefits": "; ".join(parts(r.get("Key Benefits"))),
        "howToUse": clean(r.get("Directions for Use")),
        "safetyInfo": "; ".join(parts(r.get("Safety Information"))),
        "marketer": clean(r.get("Marketer details")),
        "origin": clean(r.get("country_of_origin")),
    }

# Download photos (skips files already present).
img_dir = os.path.join(ROOT, "public", "products")
os.makedirs(img_dir, exist_ok=True)
cfg = []
for p in items:
    p["_files"] = []
    for i, u in enumerate(p["_urls"], 1):
        f = f"{p['id']}_{i}.jpg"
        p["_files"].append(f)
        if not os.path.exists(os.path.join(img_dir, f)):
            cfg.append(f'url = "{u}"\noutput = "{os.path.join(img_dir, f)}"')
print("downloading", len(cfg), "photos", flush=True)
if cfg:
    subprocess.run(["curl", "-sS", "--retry", "2", "--max-time", "60", "--parallel", "--parallel-max", "16", "-K", "-"], input="\n".join(cfg).encode(), check=False)

# Flatten onto white (cards multiply them onto the mint art background) and store as compact JPEGs.
from PIL import Image
new_files = {f for p in items for f in p["_files"]}
for f in new_files:
    fp = os.path.join(img_dir, f)
    if not os.path.exists(fp):
        continue
    try:
        im = Image.open(fp)
        im.load()
    except Exception:
        os.remove(fp)
        continue
    if im.format == "JPEG" and max(im.size) <= SIZE and os.path.getsize(fp) < 60000:
        continue
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGB", im.size, (255, 255, 255))
        bg.paste(im, mask=im.split()[3])
        im = bg
    else:
        im = im.convert("RGB")
    im.thumbnail((SIZE, SIZE))
    im.save(fp, "JPEG", quality=76, optimize=True, progressive=True)

# Some sheet rows repeat the description in other fields; drop the copies.
for d in details.values():
    intro = (d.get("intro") or "")[:80]
    for k in ("ingredients", "benefits", "howToUse", "safetyInfo"):
        if intro and (d.get(k) or "")[:80] == intro:
            d.pop(k)

det_dir = os.path.join(ROOT, "public", "details")
os.makedirs(det_dir, exist_ok=True)
missing = 0
for p in items:
    ok = [f for f in p.pop("_files") if os.path.exists(os.path.join(img_dir, f)) and os.path.getsize(os.path.join(img_dir, f)) > 1500]
    p.pop("_urls")
    if ok:
        p["img"] = "/products/" + ok[0]
        details[p["id"]]["images"] = ["/products/" + f for f in ok]
    else:
        missing += 1
items = [p for p in items if p.get("img")]  # only products with a real photo are listed

# Older monographs (June sample) move from the bundled details.json to per-product files too.
old_det_path = os.path.join(ROOT, "src", "lib", "details.json")
if os.path.exists(old_det_path):
    for k, v in json.load(open(old_det_path)).items():
        details.setdefault(k, v)
for k, v in details.items():
    json.dump(v, open(os.path.join(det_dir, f"{k}.json"), "w"), ensure_ascii=False, separators=(",", ":"))

cat_path = os.path.join(ROOT, "src", "lib", "catalogue.json")
old = json.load(open(cat_path))
new_ids = {p["id"] for p in items}
kept = [p for p in old if p["id"] not in new_ids]
json.dump(kept + items, open(cat_path, "w"), ensure_ascii=False, separators=(",", ":"))
print(f"imported {len(items)} products ({missing} dropped for missing photos), kept {len(kept)} existing; details files {len(details)}")
