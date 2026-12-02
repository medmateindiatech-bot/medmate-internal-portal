/**
 * The "same medicine" key used for generic substitutes: the same ingredients and strengths (in any order), the same
 * form (tablet, syrup…), and the same release type (SR, ER, CR…). No imports, so tests run it directly.
 */
export function genericKey(p: { comp?: string; form?: string; name: string }): string | null {
  const c = (p.comp ?? "").toLowerCase();
  if (/^(box|bottle|strip|packet|tube|jar|pack|sachet|can|pouch)\b/.test(c) || !/\d\s*(mg|mcg|g|ml|%|iu)\b/.test(c)) return null;
  const parts = c.split(/\+|&|,|\band\b/).map((x) => x.replace(/[^a-z0-9.%]+/g, " ").trim()).filter(Boolean).sort();
  const release = /\b(sr|er|xr|cr|mr|od|xl|dsr|pr)\b/i.exec(p.name)?.[1].toLowerCase() ?? "";
  return `${parts.join(" + ")}|${(p.form ?? "").toLowerCase().split(" ")[0]}|${release}`;
}
