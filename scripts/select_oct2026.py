"""Step 2 of the Oct 2026 import (run in the folder holding cat/ from extract_oct2026.py). Pick ~1,550 well-known, complete, compliant products from the Oct 2026 medicine sheets."""
import json, re, math, collections

# ---------------- drugs ----------------
BIG = ["Sun Pharma", "Cipla", "Intas", "Lupin", "Torrent", "Mankind", "Alkem", "Macleods", "Abbott", "Micro Labs",
       "Dr Reddy", "Zydus", "Glenmark", "Ipca", "Eris", "Aristo", "Alembic", "Emcure", "Ajanta", "Corona Remedies",
       "Zuventus", "FDC", "Cadila", "USV", "J B Chemicals", "Medley", "Indoco", "Blue Cross", "Sanofi", "Pfizer",
       "Knoll", "GlaxoSmithKline", "GSK", "Novartis", "Wockhardt", "Hetero", "Biocon", "Piramal", "Elder", "Franco",
       "Merck", "Bayer", "AstraZeneca", "Boehringer", "Novo Nordisk", "Eli Lilly", "MSD", "Allergan", "Sentiss",
       "Raptakos", "Unichem", "Natco", "Ranbaxy", "Shreya", "Entod", "Galderma", "Leeford", "Dr. Reddy", "Mylan", "Systopic",
       "Centaur", "Tablets India", "East India", "Fourrts", "Walter Bushnell", "Ind-Swift", "Akumentis", "Integrace"]
DRUG_QUOTA = {
    "ANTI INFECTIVES": 115, "GASTRO INTESTINAL": 110, "PAIN ANALGESICS": 95, "NEURO CNS": 85, "RESPIRATORY": 90,
    "CARDIAC": 90, "ANTI DIABETIC": 80, "DERMA": 75, "VITAMINS MINERALS NUTRIENTS": 60, "OPHTHAL": 35,
    "OPHTHAL OTOLOGICALS": 10, "OTOLOGICALS": 8, "HORMONES": 30, "GYNAECOLOGICAL": 40, "UROLOGY": 25, "BLOOD RELATED": 18,
    "ANTI MALARIALS": 8, "STOMATOLOGICALS": 8,
}
DRUG_CAT = {
    "CARDIAC": "heart", "NEURO CNS": "neuro", "ANTI DIABETIC": "diabetes", "ANTI INFECTIVES": "antibiotic",
    "PAIN ANALGESICS": "fever", "GASTRO INTESTINAL": "stomach", "RESPIRATORY": "respiratory",
    "VITAMINS MINERALS NUTRIENTS": "vitamins", "OPHTHAL": "eye", "OPHTHAL OTOLOGICALS": "eye", "OTOLOGICALS": "eye",
    "DERMA": "skin", "HORMONES": "hormones", "GYNAECOLOGICAL": "women", "UROLOGY": "urology", "BLOOD RELATED": "heart",
    "ANTI MALARIALS": "antibiotic", "STOMATOLOGICALS": "oral",
}
COLD_USE = re.compile(r"cough|cold|allerg|sneez|runny|congestion|hay fever", re.I)
# Controlled, habit-forming or high-misuse molecules: never listed for online ordering.
CONTROLLED = re.compile(r"tramadol|tapentadol|codeine|pregabalin|alprazolam|clonazepam|lorazepam|diazepam|nitrazepam|"
                        r"chlordiazepoxide|clobazam|zolpidem|zopiclone|eszopiclone|etizolam|buprenorphine|pentazocine|"
                        r"morphine|fentanyl|methadone|phenobarbit|butorphanol|dextropropoxyphene|nalbuphine|ketamine|"
                        r"modafinil|armodafinil|methylphenidate|sildenafil|tadalafil|vardenafil|dapoxetine|misoprostol|mifepristone|"
                        r"isotretinoin|thalidomide|testosterone|nandrolone|stanozolol|oxandrolone|clomiphene|letrozole", re.I)
BAD_FORM = re.compile(r"inject|infusion|vial|ampoule|respule|transfusion|implant|vaccine|kit", re.I)


def tclass(r):
    for p in str(r.get("Fact_Box") or "").split("|"):
        if "Therapeutic Class" in p and "::" in p:
            return p.split("::", 1)[1].strip()
    return ""


def habit(r):
    return "Habit Forming :: Yes" in str(r.get("Fact_Box") or "")


def ok_text(v, n=40):
    return v and v != "None" and len(v) >= n


salt_count = collections.Counter()
drugs = []
for line in open("cat/drugs.jsonl"):
    r = json.loads(line)
    comp = (r.get("Composition") or "").strip()
    salt_count[re.sub(r"\s*\([^)]*\)", "", comp).lower()] += 1
    drugs.append(r)

cand = collections.defaultdict(list)
for r in drugs:
    tc = tclass(r)
    if tc not in DRUG_QUOTA or habit(r):
        continue
    name, comp, form = r["Product Name"] or "", r.get("Composition") or "", r.get("Product Form") or ""
    if CONTROLLED.search(comp) or CONTROLLED.search(name) or BAD_FORM.search(form) or BAD_FORM.search(name):
        continue
    try:
        mrp = float(str(r["MRP"]).strip())
    except Exception:
        continue
    if not (5 <= mrp <= 3000):
        continue
    if not (ok_text(r.get("Introduction"), 80) and ok_text(r.get("primary_use"), 3) and ok_text(r.get("side_effect"), 5) and ok_text(r.get("how_to_use"), 30)):
        continue
    if len(r["_imgs"]) < 2:
        continue
    big = any(b.lower() in (r["Marketer"] or "").lower() for b in BIG)
    if not big:
        continue
    salt = re.sub(r"\s*\([^)]*\)", "", comp).lower()
    score = math.log(1 + salt_count[salt]) + 0.15 * min(len(r["_imgs"]), 5) + (0.5 if r.get("Q_A") not in (None, "None") else 0)
    cand[tc].append((score, salt, r))

picked_drugs = []
for tc, quota in DRUG_QUOTA.items():
    per_salt, per_stem, n = collections.Counter(), collections.Counter(), 0
    for score, salt, r in sorted(cand[tc], key=lambda x: -x[0]):
        stem = (r["Product Name"] or "").split()[0].lower()
        if per_salt[salt] >= 2 or per_stem[stem] >= 2:
            continue
        per_salt[salt] += 1; per_stem[stem] += 1
        cat = DRUG_CAT[tc]
        if tc == "RESPIRATORY" and COLD_USE.search(r.get("primary_use") or ""):
            cat = "cold"
        r["_cat"] = cat
        picked_drugs.append(r)
        n += 1
        if n >= quota:
            break
    print("drug", tc, n, "of", len(cand[tc]))

# ---------------- OTC ----------------
BRANDS = ["Himalaya", "Dabur", "Dettol", "Savlon", "Johnson", "Pampers", "Huggies", "MamyPoko", "Accu-Chek", "OneTouch", "Omron",
          "Dr Morepen", "Dr. Morepen", "Ensure", "Revital", "Volini", "Moov", "Iodex", "Vicks", "Strepsils", "Cetaphil", "Neutrogena",
          "Nivea", "Vaseline", "Sebamed", "Mamaearth", "Durex", "Manforce", "Whisper", "Stayfree", "Sofy", "Colgate", "Sensodyne",
          "Listerine", "Hansaplast", "Band-Aid", "Zandu", "Baidyanath", "Patanjali", "SBL", "Reckeweg", "Schwabe", "Bakson", "Tynor",
          "Vissco", "Liveasy", "HealthKart", "MuscleBlaze", "Optimum Nutrition", "Supradyn", "Becosules", "Shelcal", "Limcee",
          "Neurobion", "Seven Seas", "Pedigree", "Drools", "Friends", "Eno", "Digene", "Pudin Hara", "Hajmola", "Sat-Isabgol",
          "Isabgol", "Kapiva", "Charak", "Dhootapapeshwar", "Organic India", "Boiron", "Lord's", "Wheezal", "Morepen", "Dr Trust",
          "Beurer", "Rossmax", "Contour", "Freestyle", "Dr. Odin", "Pigeon", "Chicco", "Mee Mee", "Himalaya Baby", "Sebamed Baby",
          "Lacto Calamine", "Boroline", "Boro Plus", "Burnol", "Soframycin", "Betadine", "Dermicool", "Candid", "Itch Guard",
          "Ring Guard", "Zandu Balm", "Amrutanjan", "Tiger Balm", "Otrivin", "Nasivion", "Sinarest", "Crocin", "Saridon",
          "Disprin", "Electral", "Enerzal", "ORS", "Glucon-D", "Protinex", "Horlicks", "Pediasure", "Similac", "Nestle",
          "Cerelac", "Fast&Up", "Wellbeing", "Carbamide Forte", "Neuherbs", "Plix", "WOW", "Minimalist", "The Derma Co",
          "Bioderma", "La Shield", "Suncros", "Physiogel", "Aveeno", "Uprise", "Kesh King", "Indulekha", "Parachute",
          "Bajaj", "Dant Kanti", "Meswak", "Vademecum", "Oral-B", "Pepsodent", "Closeup", "Stim-u-dent", "Secret Temptation",
          "Gillette", "Veet", "Nair", "Lifebuoy", "Pears", "Dove", "Lux", "Medimix", "Santoor", "Cinthol", "Margo", "Godrej",
          "Good Knight", "All Out", "Odomos", "Mortein", "Sugar Free", "Stevia", "Fitbit", "Healthgenie", "Equinox", "Agaro",
          "Philips", "Easycare", "Karma", "Romsons", "Smith & Nephew", "3M", "Coloplast", "Kotex", "Carefree", "Paree", "Nua",
          "Pee Safe", "Sirona", "Everteen", "Lactogen", "Nan Pro", "Dexolac", "Venusia", "Episoft", "Ahaglow", "Kojivit",
          "Acnestar", "Saslic", "Cipla Health", "Nicotex", "Nicorette", "Vitamin Shoppe", "Now Foods", "GNC", "Carbamide",
          "Inlife", "Oziva", "Pure Nutrition", "Kerala Ayurveda", "Kottakkal", "Arya Vaidya", "Sri Sri Tattva", "Jiva",
          "Divya", "Hamdard", "Rex", "Mother Sparsh", "Chicco", "Little's", "Doctor's Best", "Absolut", "Pharmeasy",
          "Morison", "Dr. Batra", "Allen", "Adel", "Haslab", "Medisynth", "Hapdco", "Similia"]
EXCLUDE_TOP = {"Healthy Snacks", "Nutritional Drinks", "Food & Beverages", "Herbal Juice"}
EXCLUDE_SUB = re.compile(r"Sexual Wellness > Performance|Ayurveda Products > Sexual Wellness|Diabetic Footwear|Sugar Substitutes|"
                         r"Diabetic Diet|Healthy Breakfast|Green Tea|Herbal Tea|Apple Cider|Honey|Peanut|Cookies|Superfoods|Edible|"
                         r"Weight|Slim|Fat Burn|Herbal Juice|Juices", re.I)
CLAIMS = re.compile(r"slim|weight loss|fat burn|fat cutter|libido|stamina|vigou?r|virility|sex|josh|power ?prash|shilajit|"
                    r"madhumeh|diabetes cure|cure|kamasutra|testo|enlarg|performance|delay|ling|fairness|whiten", re.I)


PROMO = re.compile(r"combo|buy \d|\bfree\b|\bjuice|\bkit\b|episiotomy|catheter|suture|\boffer\b|pack of \d|\(pack|value pack|super saver|addyzoa|fertility|sperm|enfamil|lactogen|\bnan\b|dexolac|similac|nusobee|infant|cerelac|catheter|central venous", re.I)


def otc_cat(top, sub, name):
    n = name.lower()
    if re.search(r"bandage|band-aid|antiseptic|plaster|cotton|gauze|crepe|first aid|burn|wound|dettol liquid|savlon liquid|betadine", n):
        return "firstaid"
    if top == "Homeopathy": return "homeopathy"
    if top == "Ayurveda Products": return "ayush"
    if top in ("Vitamins & Nutrition", "Multivitamins"): return "vitamins"
    if top in ("Immunity Boosters",) or "Immunity" in sub: return "immunity"
    if top in ("Personal Care Products", "Personal Care"):
        return {"Women Care": "women", "Skin Care": "skin", "Hair Care": "hair"}.get(sub, "personal")
    if top in ("Skin Care", "Skin Infection"): return "skin"
    if top == "Summer Essentials": return "skin" if "Sunscreen" in sub else "personal"
    if top in ("Healthcare Devices", "Monitoring Devices", "Supports & Braces"):
        return "surgical" if "Surgical" in sub else "devices"
    if top == "Diabetes": return "diabetes"
    if top == "Stomach Care": return "stomach"
    if top == "Hair Care": return "hair"
    if top == "Elderly Care": return "elderly"
    if top == "Baby Care": return "baby"
    if top == "Pet Care": return "pet"
    if top in ("Fitness Supplements", "Fitness & Health"): return "sports"
    if top == "Sexual Wellness": return "wellness" if re.search(r"condom|lubric", n) else None
    if top == "Feminine Care": return "women"
    if top in ("Pain Relief", "Fever & Headache") or "Pain Relief" in sub: return "fever"
    if top in ("Cold, Cough & Fever",) or "Respiratory" in sub or "Cold" in sub: return "cold"
    if top in ("Eye & Ear Care",) or "Eye Care" in sub: return "eye"
    if top == "First Aid": return "firstaid"
    if top in ("Covid Essentials", "Anti-Pollution", "Air Pollution", "Monsoon Essentials"): return "personal"
    if top == "Rehydration Beverages": return "stomach"
    if top == "Featured" and "Orthopaedic" in sub: return "devices"
    if top == "Health Conditions": return "health"
    if top == "Winter Care Essentials": return "cold" if re.search(r"cold|cough|vapo|balm|inhal", n) else "skin" if re.search(r"lotion|cream|lip|moistur", n) else "health"
    return None


OTC_QUOTA = {"homeopathy": 35, "ayush": 55, "vitamins": 60, "immunity": 20, "women": 35, "skin": 60, "personal": 45, "hair": 30,
             "devices": 50, "surgical": 20, "diabetes": 25, "stomach": 30, "elderly": 20, "baby": 40, "pet": 15, "sports": 25,
             "wellness": 10, "fever": 25, "cold": 25, "eye": 12, "firstaid": 25, "health": 20}
ocand = collections.defaultdict(list)
for line in open("cat/otc.jsonl"):
    r = json.loads(line)
    path = [x.strip() for x in (r.get("Category") or "").split(">")]
    if len(path) < 3:
        continue
    top, sub = path[1], path[2]
    name = r["Product Name"] or ""
    if top in EXCLUDE_TOP or EXCLUDE_SUB.search(r.get("Category") or "") or CLAIMS.search(name) or PROMO.search(name):
        continue
    try:
        mrp = float(str(r["MRP"]).strip())
    except Exception:
        continue
    if not (10 <= mrp <= 6000):
        continue
    if not ok_text(r.get("Information"), 80) or len(r["_imgs"]) < 2:
        continue
    mk = (r.get("Marketing Company") or "") + " " + name
    brand = next((b for b in BRANDS if b.lower() in mk.lower()), None)
    if not brand:
        continue
    cat = otc_cat(top, sub, name)
    if not cat:
        continue
    score = 0.2 * min(len(r["_imgs"]), 6) + (0.6 if ok_text(r.get("product_highlights"), 20) else 0) + (0.4 if ok_text(r.get("Key Ingredients"), 10) else 0) \
        + (0.3 if ok_text(r.get("Directions for Use"), 25) else 0) + (1.0 if BRANDS.index(brand) < 120 else 0)
    r["_cat"], r["_brand"] = cat, brand
    ocand[cat].append((score, r))

picked_otc = []
for cat, quota in OTC_QUOTA.items():
    per_brand, seen, n = collections.Counter(), set(), 0
    cap = max(4, quota // 4)
    for score, r in sorted(ocand[cat], key=lambda x: -x[0]):
        key = re.sub(r"\b\d+(\.\d+)?\s*(ml|gm|g|kg|mg|tablets?|capsules?|n|x|c|ch|pack|s)\b.*$", "", (r["Product Name"] or "").lower()).strip()
        if per_brand[r["_brand"]] >= cap or key in seen:
            continue
        per_brand[r["_brand"]] += 1; seen.add(key)
        picked_otc.append(r)
        n += 1
        if n >= quota:
            break
    print("otc", cat, n, "of", len(ocand[cat]))

print("drugs", len(picked_drugs), "otc", len(picked_otc))
json.dump({"drugs": picked_drugs, "otc": picked_otc}, open("cat/picked.json", "w"), ensure_ascii=False)
