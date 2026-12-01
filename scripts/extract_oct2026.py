"""Step 1 of the Oct 2026 import: stream the five sheets and keep rows with a real photo (writes cat/*.jsonl). Then select_oct2026.py, then import_oct2026.py cat/picked.json."""
import sys, json, openpyxl, time, collections
D = "/Users/apple/Documents/MedMate/07 Pharmacy Data & Catalogues/Medicine Data"
OUT = "cat"
t0 = time.time()
def stream(f):
    wb = openpyxl.load_workbook(f, read_only=True)
    ws = wb.worksheets[0]
    it = ws.iter_rows(values_only=True)
    head = [str(h).strip() for h in next(it)]
    for r in it:
        if r and r[0]:
            yield dict(zip(head, r))
imgs = {}
for f, col in ((f"{D}/Oct 2026 Drugs Image URLs.xlsx", "Image_Urls"), (f"{D}/Oct 2026 OTC FMCG Image URLs.xlsx", "Image_urls")):
    for r in stream(f):
        urls = [u.strip() for u in str(r.get(col) or "").split("|") if u.strip().startswith("http") and "image_not_available" not in u]
        if urls:
            imgs[str(r["Product ID"]).strip()] = urls
    print("imgs", f[-30:], len(imgs), round(time.time()-t0), flush=True)
json.dump(imgs, open(f"{OUT}/imgs.json", "w"))
stats = collections.Counter()
for name, files in (("drugs", [f"{D}/OneDrive_1_10-27-2026/Oct 2026 DRUGS Part 1 of 2.xlsx", f"{D}/OneDrive_1_10-27-2026/Oct 2026 DRUGS Part 2 of 2.xlsx"]), ("otc", [f"{D}/Oct 2026 OTC FMCG Part 1 of 1.xlsx"])):
    with open(f"{OUT}/{name}.jsonl", "w") as o:
        for f in files:
            n = 0
            for r in stream(f):
                n += 1
                pid = str(r["Product ID"]).strip()
                if name == "drugs":
                    fb = str(r.get("Fact_Box") or "")
                    tc = [p.split("::",1)[1].strip() for p in fb.split("|") if "Therapeutic Class" in p]
                    stats["drug:" + (tc[0] if tc else "?")] += 1
                else:
                    path = [x.strip() for x in str(r.get("Category") or "").split(">")]
                    stats["otc:" + " > ".join(path[1:3])] += 1
                if pid not in imgs:
                    continue
                r = {k: (str(v) if v is not None else None) for k, v in r.items()}
                r["_imgs"] = imgs[pid]
                o.write(json.dumps(r, ensure_ascii=False) + "\n")
                stats["withimg:" + name] += 1
            print(name, f[-25:], n, round(time.time()-t0), flush=True)
json.dump(stats, open(f"{OUT}/stats.json", "w"), indent=1)
print("done", round(time.time()-t0))
