"""Import the medicine master Excel (DRUGS + OTC FMCG sheets) into the app.

Usage: python3 scripts/import_excel.py "/path/to/DRUGS and OTC samples.xlsx"

Writes:
  src/lib/catalogue.json  light list used by cards, search and cart (existing non-Excel rows are kept)
  src/lib/details.json    full monograph per product id, loaded only on the product page
  public/products/        up to 3 photos per product, downloaded from the sheet's Image_Urls
"""
import html, json, os, re, subprocess, sys
import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1]
MAX_IMAGES = 3
DEMO_DISCOUNT = 0.15  # the sheet has MRP only; selling price is a placeholder until pharmacies set theirs

DRUG_CAT = {
    "CARDIAC": "heart", "NEURO CNS": "neuro", "ANTI DIABETIC": "diabetes", "ANTI INFECTIVES": "antibiotic",
    "PAIN ANALGESICS": "fever", "GASTRO INTESTINAL": "stomach", "RESPIRATORY": "respiratory",
    "VITAMINS MINERALS NUTRIENTS": "vitamins", "OPHTHAL": "eye", "OPHTHAL OTOLOGICALS": "eye", "DERMA": "skin",
    "HORMONES": "hormones",
}
OTC_CAT = {
    "Homeopathy": "homeopathy", "Ayurveda Products": "ayush", "Vitamins & Nutrition": "vitamins",
    "Personal Care Products": "personal", "Healthcare Devices": "devices", "Diabetes": "diabetes",
    "Stomach Care": "stomach", "Nutritional Drinks": "vitamins", "Hair Care": "hair", "Elderly Care": "elderly",
    "Pet Care": "pet", "Fitness & Health": "sports",
}


# Text copied from another pharmacy site's page footer ends up in some cells; cut everything from these markers on.
SITE_JUNK = ["The price displayed is the MRP", "Authentic ProductsGreat Savings", "260m+Visitors", "About UsContact Us", "Tata 1mg", "All products displayed on"]


def clean(v):
    if v is None:
        return ""
    s = str(v).replace("\\u003c", "<").replace("\\u003e", ">").replace("\\u0026", "&")
    s = re.sub(r"<\s*(p|br)\s*/?>", " ", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = re.sub(r"\s+", " ", html.unescape(s)).strip()
    cuts = [i for i in (s.find(m) for m in SITE_JUNK) if i >= 0]
    return s[: min(cuts)].rstrip() if cuts else s


def parts(v, sep="|"):
    return [x for x in (clean(p) for p in str(v or "").split(sep)) if x]


def rows(ws):
    it = ws.iter_rows(values_only=True)
    head = [str(h).strip() for h in next(it)]
    return [dict(zip(head, r)) for r in it if r and r[0]]


def money(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return 0.0


def base(pid, name, sub, form, brand, cat, mrp, rx, urls):
    mrp_f = money(mrp)
    return {
        "id": pid, "name": clean(name), "sub": sub, "comp": sub, "form": clean(form), "brand": clean(brand),
        "cat": cat, "price": max(1, round(mrp_f * (1 - DEMO_DISCOUNT))), "mrp": max(1, round(mrp_f)), "rx": rx,
        "_urls": [u.strip() for u in str(urls or "").split("|") if u.strip().startswith("http")][:MAX_IMAGES],
    }


wb = openpyxl.load_workbook(SRC, read_only=True, data_only=True)
items, details = [], {}

for r in rows(wb["DRUGS"]):
    facts = dict(p.split("::", 1) for p in str(r.get("Fact_Box") or "").split("|") if "::" in p)
    facts = {k.strip(): clean(v) for k, v in facts.items()}
    pid = str(r["v"]).strip()
    p = base(pid, r["Product Name"], clean(r["Composition"]), r["Product Form"], r["Marketer"],
             DRUG_CAT.get(facts.get("Therapeutic Class", ""), "other"), r["MRP"],
             "required" in str(r.get("prescription_required", "")).lower(), r.get("Image_Urls"))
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

for r in rows(wb["OTC FMCG"]):
    pid = str(r["Product ID"]).strip()
    path = [x.strip() for x in str(r.get("Category") or "").split(">")]
    top = path[1] if len(path) > 2 else ""
    p = base(pid, r["name"], clean(r.get("Packaging")), r["Product Form"], r["Marketing Company"],
             OTC_CAT.get(top, "health"), r["MRP"], False, r.get("Image_Urls"))
    p["use"] = clean(r.get("type"))
    items.append(p)
    details[pid] = {
        "kind": "otc",
        "pack": clean(r.get("Packaging")),
        "mrp": money(r["MRP"]),
        "highlights": parts(r.get("product_highlights")),
        "intro": clean(r.get("Information")),
        "ingredients": clean(r.get("Key Ingredients")),
        "benefits": clean(r.get("Key Benefits")),
        "howToUse": clean(r.get("Directions for Use")),
        "safetyInfo": clean(r.get("Safety Information")),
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
        ext = os.path.splitext(u.split("?")[0])[1] or ".jpg"
        f = f"{p['id']}_{i}{ext}"
        p["_files"].append(f)
        if not os.path.exists(os.path.join(img_dir, f)):
            cfg.append(f'url = "{u}"\noutput = "{os.path.join(img_dir, f)}"')
if cfg:
    subprocess.run(["curl", "-sS", "--fail-early", "--parallel", "--parallel-max", "12", "-K", "-"], input="\n".join(cfg).encode(), check=False)

# Many files are PNGs served with a .jpg name; flatten on white and store as compact JPEGs (needs Pillow).
try:
    from PIL import Image
    for f in os.listdir(img_dir):
        fp = os.path.join(img_dir, f)
        if not re.match(r"^DRS?\d", f) or os.path.getsize(fp) <= 500:
            continue
        try:
            im = Image.open(fp)
            im.load()
        except Exception:
            os.remove(fp)
            continue
        if im.format == "JPEG" and max(im.size) <= 600:
            continue
        if im.mode in ("RGBA", "LA", "P"):
            im = im.convert("RGBA")
            bg = Image.new("RGB", im.size, (255, 255, 255))
            bg.paste(im, mask=im.split()[3])
            im = bg
        else:
            im = im.convert("RGB")
        im.thumbnail((600, 600))
        im.save(fp, "JPEG", quality=80, optimize=True)
except ImportError:
    print("Pillow not installed: photos left at original size")

missing = 0
for p in items:
    ok = [f for f in p.pop("_files") if os.path.exists(os.path.join(img_dir, f)) and os.path.getsize(os.path.join(img_dir, f)) > 500]
    p.pop("_urls")
    if ok:
        p["img"] = "/products/" + ok[0]
        details[p["id"]]["images"] = ["/products/" + f for f in ok]
    else:
        missing += 1

cat_path = os.path.join(ROOT, "src", "lib", "catalogue.json")
old = json.load(open(cat_path))
new_ids = {p["id"] for p in items}
kept = [p for p in old if p["id"] not in new_ids and not re.match(r"^(DRS|DR)\d", p["id"])]
json.dump(items + kept, open(cat_path, "w"), ensure_ascii=False, indent=0)
json.dump(details, open(os.path.join(ROOT, "src", "lib", "details.json"), "w"), ensure_ascii=False)
print(f"imported {len(items)} products ({missing} without a photo), kept {len(kept)} existing; details for {len(details)}")
