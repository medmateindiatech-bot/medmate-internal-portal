"use client";

import { ASSISTANT_ENABLED } from "@/lib/assistant";
import Link from "next/link";
import { MainFooter } from "@/components/footer";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Btn, Guard, Icon, Modal, Row, forgetNextOnSignOut } from "@/components/ui";
import { useBack } from "@/components/nav";
import { AppearanceRow } from "@/components/theme";
import { inr, plural } from "@/lib/data";
import { LOW_DAYS, daysLeft, dueNow, initials } from "@/lib/family";
import { openRequest } from "@/lib/requests";
import { orderStage, useApp } from "@/lib/store";
import { useUnread } from "@/lib/notices";
import { SUPPORT_HOURS, hasSupport } from "@/lib/contact";
import pkg from "../../../package.json";

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section aria-label={label}>
      <p className="t-eyebrow px-5 pb-1.5 pt-5 text-green-700">{label}</p>
      <div className="mx-4 divide-y divide-line overflow-hidden rounded-2xl border border-mint-200 bg-surface">{children}</div>
    </section>
  );
}

const chevBadge = (b: React.ReactNode) => <span className="flex shrink-0 items-center gap-2">{b}<Icon name="chev-r" size={20} className="text-faint" /></span>;

function AccountScreen() {
  const app = useApp();
  const router = useRouter();
  const back = useBack("/home");
  const [out, setOut] = useState(false);
  const [busy, setBusy] = useState<"" | "one" | "all">("");
  const due = dueNow(app.meds, app.medLog);
  const unread = useUnread();
  const now = Date.now();
  const live = app.orders.filter((o) => o.status !== "cancelled" && orderStage(o, now) < 3);
  const delivered = app.orders.filter((o) => o.status !== "cancelled" && orderStage(o, now) === 3).length;
  const rxWait = app.orders.filter((o) => o.rxPending && o.status !== "cancelled").length;
  const low = app.meds.filter((m) => { const d = daysLeft(m); return d !== null && d <= LOW_DAYS; }).length;
  const current = app.addresses.find((a) => a.id === app.addressId);

  // Profile completeness: the details pharmacists and riders actually use.
  const p = app.profile;
  const checks: [boolean, string][] = [
    [!!p.name.trim(), "name"], [!!p.dob, "date of birth"], [!!p.gender, "gender"], [!!p.email.trim(), "email"],
    [!!p.blood, "blood group"], [!!(p.emergencyName.trim() && p.emergencyPhone.trim()), "emergency contact"],
  ];
  const done = checks.filter(([ok]) => ok).length;
  const pct = Math.round((done / checks.length) * 100);
  const missing = checks.filter(([ok]) => !ok).map(([, l]) => l);

  const logout = async (all: boolean) => {
    setBusy(all ? "all" : "one");
    forgetNextOnSignOut();
    await app.logout(all);
    router.replace("/login");
  };

  return (
    <main className="flex flex-1 flex-col bg-page">
      <section className="brand-zone rounded-b-[32px] px-4 pb-16 pt-4 text-white">
        <div className="flex items-center gap-3">
          <button type="button" aria-label="Back" className="press flex size-11 items-center justify-center rounded-full bg-white/10" onClick={back}><Icon name="chev-l" size={20} /></button>
          <h1 className="t-h3 flex-1">My account</h1>
          <Link href="/notifications" aria-label={unread ? `Notifications, ${unread} new` : "Notifications"} className="press relative flex size-11 items-center justify-center rounded-full bg-white/10"><Icon name="bell" size={20} />{unread > 0 && <span className="absolute right-2.5 top-2 size-2 rounded-full bg-gold" />}</Link>
        </div>
        <div className="mt-5 flex items-center gap-3.5">
          <span className="t-hero flex size-16 shrink-0 items-center justify-center rounded-full bg-gold text-forest ring-4 ring-white/15" aria-hidden>{p.name.trim() ? initials(p.name) : <Icon name="user" size={24} />}</span>
          <div className="min-w-0 flex-1">
            <p className="t-h2 truncate">{p.name.trim() || "Add your name"}</p>
            <p className="t-body-s text-mint-200">+91 {app.phone.replace(/(\d{5})(\d+)/, "$1 $2")}</p>
            {p.email.trim() && <p className="t-caption truncate text-mint-200">{p.email}</p>}
          </div>
          <Link href="/account/profile" className="press t-btn-s flex h-11 shrink-0 items-center rounded-xl border border-white/30 px-3.5">Edit</Link>
        </div>
      </section>

      <section className="-mt-11 flex flex-col gap-3 px-4">
        <div className="flex divide-x divide-line rounded-2xl bg-surface text-center shadow-sh2">
          {([[String(app.orders.length), "Orders", "/orders"], [String(delivered), "Delivered", "/orders"], [app.rx ? "1" : "0", "Prescriptions", "/prescriptions"]] as const).map(([a, b, href]) => (
            <Link key={b} href={href} className="press min-h-11 flex-1 py-3"><p className="t-amount text-forest">{a}</p><p className="t-caption text-muted">{b}</p></Link>
          ))}
        </div>

        {pct < 100 && (
          <Link href="/account/profile" className="press flex flex-col gap-2 rounded-2xl border border-mint-200 bg-surface p-3.5">
            <span className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-green-700"><Icon name="user" /></span>
              <span className="min-w-0 flex-1"><span className="t-title block">Profile {pct}% complete</span><span className="t-caption block truncate text-muted">Add your {missing.slice(0, 2).join(" and ")}{missing.length > 2 ? ` and ${missing.length - 2} more` : ""}</span></span>
              <span className="t-btn-s flex shrink-0 items-center gap-0.5 text-green">Complete<Icon name="chev-r" size={14} /></span>
            </span>
            <span className="h-1.5 overflow-hidden rounded-full bg-mint-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completeness"><span className="block h-full rounded-full bg-green" style={{ width: `${pct}%` }} /></span>
          </Link>
        )}

        {live.length > 0 && (
          <Link href={`/track/${live[0].id}`} className="press flex items-center gap-3 rounded-2xl bg-forest p-3.5 text-white">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-gold"><Icon name={live[0].rxPending ? "rx-doc" : "scooter"} /></span>
            <span className="min-w-0 flex-1"><span className="t-title block">{live[0].rxPending ? "Order waiting for a prescription" : live.length > 1 ? `${live.length} orders in progress` : "Order in progress"}</span><span className="t-caption block text-mint-200">#{live[0].id}</span></span>
            <span className="t-btn-s flex shrink-0 items-center gap-0.5 text-gold">Track<Icon name="chev-r" size={14} /></span>
          </Link>
        )}

        <Link href="/offers" className="press flex items-center gap-3 rounded-2xl bg-gradient-to-r from-gold to-gold-200 p-4 text-forest shadow-sh1">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name="wallet" size={20} /></span>
          <span className="min-w-0 flex-1"><span className="t-eyebrow block">MedMate Money</span><span className="t-hero block">{inr(app.wallet)}</span></span>
          <span className="t-btn-s flex shrink-0 items-center gap-0.5">{app.wallet > 0 ? "Use at checkout" : "How to earn"}<Icon name="chev-r" size={14} /></span>
        </Link>
      </section>

      <Group label="Orders and savings">
        <Row icon="bag" title="My orders" sub={app.orders.length ? `${plural(app.orders.length, "order")}${live.length ? ` · ${live.length} in progress` : ""}` : "Track, reorder and get help"} href="/orders" />
        <Row icon="percent" title="Offers and coupons" sub="Coupons you can use today" href="/offers" />
        <Row icon="gift" title="Refer and earn" sub="You both get ₹100 off" href="/refer" />
      </Group>
      <Group label="Health">
        <Row icon="rx-doc" title="My prescriptions" sub={app.rx ? `${Math.max(1, app.rxs.length)} on file · latest ${app.rx.status === "verified" ? "verified" : app.rx.status === "rejected" ? "not accepted" : "under review"}` : "Upload one, or a doctor verifies after you order"} href="/prescriptions" right={rxWait > 0 ? chevBadge(<Badge tone="red">{rxWait} waiting</Badge>) : undefined} />
        <Row icon="search" title="My medicine requests" sub={app.requests.length ? `${app.requests.filter(openRequest).length} open · medicines MedMate sources for you` : "Can’t find a medicine nearby? Ask us to get it"} href="/requests" />
        <Row icon="pill" title="Medicine dosage reminder" sub={app.meds.length ? `${plural(app.meds.length, "medicine")} · reminders and refills` : "Reminders and refills for the family"} href="/schedule" right={due > 0 ? chevBadge(<Badge tone="forest">{due} due</Badge>) : low > 0 ? chevBadge(<Badge tone="goldSoft">{low} low</Badge>) : undefined} />
        <Row icon="user" title="Family members" sub={app.family.length ? `${app.family.length} added` : "Add parents, spouse or children"} href="/family" />
        {ASSISTANT_ENABLED && <Row icon="speaker" title="MedMate Assistant" sub={app.assistant.devices.length ? `${plural(app.assistant.devices.length, "device")} at home` : "Reminders at home, in their own voice"} href="/assistant" />}
        <Row icon="id" title="ABHA health ID" sub={app.abha ? "Coming soon · we will tell you when it is live" : "Coming soon"} href="/abha" />
        <Row icon="steth" title="Need a consultation?" sub="Talk to a registered doctor" href="/consult" />
      </Group>
      <Group label="Addresses">
        <Row icon={current?.icon ?? "pin"} title="Saved addresses" sub={app.addresses.length ? `${current ? `Delivering to ${current.label}` : "None chosen"} · ${app.addresses.length} saved` : "Add a delivery address"} href="/location" />
      </Group>
      <Group label="Settings">
        <Row icon="bell" title="Notifications" sub={app.perms.notifications === "granted" ? "Allowed · dose reminders while the app is open" : app.perms.notifications === "denied" ? "Turned off · tap to change" : "Not set · tap to allow dose reminders"} href="/account/privacy#perm-notifications" />
        <Row icon="shield" title="Privacy and permissions" sub="Permissions, consents, download or delete your data" href="/account/privacy" />
        <AppearanceRow />
        <div className="flex items-center gap-3 px-4 py-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-green-700"><Icon name="chat" /></span>
          <span className="min-w-0 flex-1"><span className="t-title block">Language</span><span className="t-caption block text-muted">English. More Indian languages are planned.</span></span>
        </div>
      </Group>
      <Group label="Help and legal">
        <Row icon="help" title="Help and support" sub={hasSupport ? `FAQs and contact · ${SUPPORT_HOURS}` : "FAQs and order help"} href="/help" />
        <Row icon="shield" title="Privacy Policy" href="/legal/privacy" />
        <Row icon="rx-doc" title="Terms and Conditions" href="/legal/terms" />
        <Row icon="card" title="Payments and Refunds" href="/legal/payments" />
        <Row icon="store" title="Partner with us" sub="List your pharmacy on MedMate" href="/partner" />
      </Group>
      <Group label="Account">
        <Row icon="logout" tone="red" title="Log out" sub="On this device or all devices" onClick={() => setOut(true)} />
        <Row icon="trash" tone="red" title="Delete my account" sub="Erase your account and personal data" href="/account/privacy#delete" />
      </Group>
      <p className="t-caption px-5 pb-2 pt-6 text-center text-muted">MedMate version {pkg.version} · Made in Bengaluru</p>

      {out && (
        <Modal onClose={() => !busy && setOut(false)}>
          <span className="flex size-14 items-center justify-center rounded-full bg-red-bg text-red"><Icon name="logout" size={24} /></span>
          <h3 className="t-h3">Log out?</h3>
          <p className="t-body-s text-center text-muted">Your orders, family and schedule stay saved in your account. Sign in again with your number to see them.{Object.keys(app.cart).length ? " Items in your cart on this device will be cleared." : ""}</p>
          <div className="mt-1 flex w-full flex-col gap-2">
            <Btn variant="danger" block disabled={!!busy} onClick={() => logout(false)}>{busy === "one" ? "Logging out…" : "Log out on this device"}</Btn>
            <Btn variant="secondary" block disabled={!!busy} onClick={() => logout(true)}>{busy === "all" ? "Logging out…" : "Log out of all devices"}</Btn>
            <Btn variant="ghost" block disabled={!!busy} onClick={() => setOut(false)}>Cancel</Btn>
          </div>
        </Modal>
      )}
      <MainFooter nav="home" />
    </main>
  );
}

export default function Account() {
  // No address needed: logging out or deleting the account must always be possible.
  return <Guard needAddress={false}><AccountScreen /></Guard>;
}
