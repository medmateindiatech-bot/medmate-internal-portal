/**
 * The plain parts of escalation texts (no database), so they can be tested: who gets a text and what it says.
 * See escalation.ts for the rules in words.
 */
export type PickStaff = { id: string; name: string; role: string };
export type PickStep = { p: { id: string; orderId: string; title: string }; level: 1 | 2; phId: string | null };
export type PickPresence = { activeAt: number; sessionEnds: number };
const MIN = 60_000;
export const ROLE_AT = { 1: "lead", 2: "manager" } as const;
export const ROLE_WORD = { 1: "shift lead", 2: "city manager" } as const;

/**
 * For each step: the people in that role in the problem's city (`inCity`); of them, those signed in this shift, or
 * all of them when `all` is on or nobody is signed in. Anyone who clicked or typed in the last 2 minutes is at the desk
 * and is left out. One entry per person with every step for them.
 */
export function chooseRecipients<S extends PickStep>(steps: S[], staff: PickStaff[], pres: Map<string, PickPresence>, inCity: (s: PickStaff, phId: string | null) => boolean, all: boolean, now: number) {
  const byPerson = new Map<string, { s: PickStaff; steps: S[] }>();
  const atDesk = new Set<string>();
  for (const st of steps) {
    const inRole = staff.filter((s) => s.role === ROLE_AT[st.level] && inCity(s, st.phId));
    const onShift = inRole.filter((s) => (pres.get(s.id)?.sessionEnds ?? 0) > now);
    for (const s of all || !onShift.length ? inRole : onShift) {
      if (now - (pres.get(s.id)?.activeAt ?? 0) < 2 * MIN) { atDesk.add(s.name); continue; }
      const e = byPerson.get(s.id) ?? { s, steps: [] };
      e.steps.push(st); byPerson.set(s.id, e);
    }
  }
  return { list: [...byPerson.values()], atDesk: [...atDesk] };
}

/** One short text for everything escalating to one person now. Order numbers and problem names only. */
export function smsText(steps: PickStep[], level: 1 | 2, site: string) {
  const n = steps.length;
  const items = steps.slice(0, 3).map((x) => `${x.p.orderId ? `#${x.p.orderId} ` : ""}${x.p.title}`.slice(0, 60)).join("; ");
  return `MedMate Tower: ${n} urgent problem${n === 1 ? "" : "s"} escalated to you (${ROLE_WORD[level]}), nobody is working on ${n === 1 ? "it" : "them"}. ${items}${n > 3 ? ` and ${n - 3} more` : ""}. ${site ? `${site}/tower?tab=queue&f=esc` : "Open the tower: Problems, Escalated."}`;
}
