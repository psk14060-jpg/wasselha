// «الدرج» (Hassan approved 2026-12-01 12:25, via the pricing agent): the cashier records each withdrawal from the drawer
// (amount + reason + who, at the time it happens) and one count every night after closing. The expected drawer:
//   yesterday's count (or yesterday's expected when nobody counted) + cash collected today − purchases paid from the drawer − withdrawals.
// Start: 2,185 counted by Hassan on 2026-12-01 12:23, before the shop opened. Withdrawals live in cash_moves (the drawer's one
// source of movements, unique key = no double tap); counts live in drawer_counts (one per operating day, a recount replaces it).
import { payCols } from "./execsummary.mjs";

const r2 = x => Math.round(Number(x) * 100) / 100;
const nOf = v => { const x = parseFloat(String(v ?? "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/,/g, "")); return isFinite(x) ? x : NaN; };
const clip = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const opDayOf = ms => new Date(ms + 3 * 3600e3 - 6 * 3600e3).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
// Hassan 2026-12-02: the drawer pays the courier's delivery fees and service work like repairs ("أخرى" stays, with details)
export const REASONS = ["رسوم توصيل", "رسوم خدمات (تصليح وغيره)", "أخرى"];
export const START = { day: "2026-12-01", amount: 2185 };

export async function migrateDrawer(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS drawer_counts (op_day DATE PRIMARY KEY, amount NUMERIC NOT NULL, at BIGINT NOT NULL, by_name TEXT, prev NUMERIC)`);
  await pool.query("INSERT INTO board_settings (key, value) VALUES ('drawer_start', $1) ON CONFLICT (key) DO NOTHING", [JSON.stringify(START)]);
}
async function start(pool) {
  const v = (await pool.query("SELECT value FROM board_settings WHERE key='drawer_start'")).rows[0];
  const s = v ? (typeof v.value === "string" ? JSON.parse(v.value) : v.value) : START; // board_settings.value comes back as an object (lesson 2026-11-15)
  return { day: String(s.day), amount: Number(s.amount) };
}

// pure (tested): one day's drawer from its parts
export function dayDrawer({ base, cash, purchases, withdrawals, count }) {
  const expected = r2(base + cash - purchases - withdrawals);
  return { base: r2(base), cash: r2(cash), purchases: r2(purchases), withdrawals: r2(withdrawals), expected,
    count: count == null ? null : r2(count), diff: count == null ? null : r2(count - expected) };
}

async function parts(pool, day) {
  const { rows: orders } = await pool.query("SELECT source, status, total, pay FROM orders WHERE op_day=$1 AND status NOT IN ('pending','dismissed')", [day]);
  const mv = (await pool.query(`SELECT COALESCE(-sum(amount) FILTER (WHERE type='purchase'),0) AS p, COALESCE(-sum(amount) FILTER (WHERE type='withdraw'),0) AS w
    FROM cash_moves WHERE op_day=$1`, [day])).rows[0];
  const c = (await pool.query("SELECT amount FROM drawer_counts WHERE op_day=$1", [day])).rows[0];
  return { cash: payCols(orders)[0], purchases: Number(mv.p), withdrawals: Number(mv.w), count: c ? Number(c.amount) : null };
}
// the drawer for one operating day (null before the starting count); each day starts from the day before's count if there is one
export async function drawerOf(pool, day) {
  const s = await start(pool);
  if (day < s.day) return null;
  let base = s.amount, out = null;
  for (let d = s.day; d <= day; d = addDays(d, 1)) {
    out = dayDrawer({ base, ...(await parts(pool, d)) });
    out.day = d;
    base = out.count != null ? out.count : out.expected;
  }
  return out;
}

export async function withdraw(pool, b, now = Date.now()) {
  const a = r2(nOf(b.amount));
  if (!(a > 0) || a > 20000) return { error: "اكتب المبلغ" };
  const reason = REASONS.includes(b.reason) ? b.reason : null;
  if (!reason) return { error: "اختر السبب" };
  const by = clip(b.by, 30);
  if (!by) return { error: "اكتب اسم اللي سحب" };
  const note = clip(b.note, 120);
  if (reason === "أخرى" && !note) return { error: "اكتب وش السبب" };
  const key = clip(b.key, 60) || `wd-${now}`;
  const day = opDayOf(now);
  const r = await pool.query(`INSERT INTO cash_moves (key, op_day, type, label, amount, at, by_name, reason) VALUES ($1,$2,'withdraw',$3,$4,$5,$6,$7)
    ON CONFLICT (key) DO NOTHING RETURNING id`, [key, day, "سحب: " + reason, -a, now, by, note || reason]);
  return { added: r.rows.length > 0, day };
}
// one count per operating day; a recount replaces it and keeps the earlier number in prev
export async function countDrawer(pool, b, now = Date.now()) {
  const a = r2(nOf(b.amount));
  if (!(a >= 0) || a > 100000) return { error: "اكتب المبلغ اللي عديته" };
  const by = clip(b.by, 30);
  if (!by) return { error: "اكتب اسمك" };
  const day = opDayOf(now);
  await pool.query(`INSERT INTO drawer_counts (op_day, amount, at, by_name) VALUES ($1,$2,$3,$4)
    ON CONFLICT (op_day) DO UPDATE SET prev=drawer_counts.amount, amount=EXCLUDED.amount, at=EXCLUDED.at, by_name=EXCLUDED.by_name`, [day, a, now, by]);
  return { day, drawer: await drawerOf(pool, day) };
}
// for the page: today's withdrawals and whether the night count is done; the expected figure shows only after the count (blind count)
export async function drawerState(pool, now = Date.now()) {
  const day = opDayOf(now), s = await start(pool);
  const list = (await pool.query("SELECT amount, at, by_name, label, reason FROM cash_moves WHERE op_day=$1 AND type='withdraw' ORDER BY at", [day])).rows
    .map(r => ({ amount: r2(-Number(r.amount)), at: Number(r.at), by: r.by_name || "", reason: String(r.label || "").replace(/^سحب: /, ""), note: r.reason || "" }));
  const c = (await pool.query("SELECT amount, at, by_name FROM drawer_counts WHERE op_day=$1", [day])).rows[0];
  const d = c ? await drawerOf(pool, day) : null;
  return { day, started: day >= s.day, reasons: REASONS, withdrawals: list, count: c ? { amount: r2(c.amount), at: Number(c.at), by: c.by_name || "" } : null,
    result: d ? { expected: d.expected, diff: d.diff, base: d.base, cash: d.cash, purchases: d.purchases, withdrawals: d.withdrawals } : null };
}
// the four columns at the end of «الملخص_التنفيذي»
export async function drawerCols(pool, day) {
  const d = await drawerOf(pool, day).catch(() => null);
  return d ? [d.withdrawals, d.expected, d.count ?? "", d.diff ?? ""] : ["", "", "", ""];
}

// the whole cashier drawer for /admin (Hassan 2026-12-04: «يظهر درج الكاشير كاملًا، عمليات بيع الشبكة والكاش»):
// every direct sale with its payment way, every purchase paid from the drawer and every withdrawal, in time order, plus the totals.
// App orders are paid to the app, not the drawer, so they stay out. Card and transfer don't touch the drawer cash but are listed with it.
const SRC = { shop: "المحل", call: "اتصال", wa: "واتساب", web: "الموقع" };
const PAY = { cash: "كاش", card: "شبكة", transfer: "تحويل" };
export async function drawerDetail(pool, day) {
  const d = await drawerOf(pool, day);
  const { rows: orders } = await pool.query(`SELECT num, source, status, total, pay, created FROM orders WHERE op_day=$1 AND status IN ('new','prep','ready','out','done')
    AND source NOT IN ('chefz','hunger','keeta','ninja') AND total IS NOT NULL ORDER BY created`, [day]);
  const { rows: mv } = await pool.query("SELECT type, label, amount, at, by_name, reason FROM cash_moves WHERE op_day=$1 AND type IN ('purchase','withdraw') ORDER BY at", [day]);
  const ops = [
    ...orders.map(o => ({ at: Number(o.created), kind: "sale", num: o.num, src: SRC[o.source] || o.source, pay: PAY[o.pay] || "بدون", amount: r2(o.total), open: o.status !== "done" })),
    ...mv.map(m => ({ at: Number(m.at), kind: m.type, label: String(m.label || "").replace(/^(سحب|مشتريات): /, ""), by: m.by_name || "", note: m.reason && m.reason !== m.label ? m.reason : "", amount: r2(-Number(m.amount)) })),
  ].sort((a, b) => a.at - b.at);
  const sum = f => r2(ops.filter(f).reduce((s, o) => s + o.amount, 0));
  const cnt = f => ops.filter(f).length;
  const tot = {};
  for (const k of ["كاش", "شبكة", "تحويل", "بدون"]) tot[k] = { n: cnt(o => o.kind === "sale" && o.pay === k), v: sum(o => o.kind === "sale" && o.pay === k) };
  return { ...(d || {}), started: !!d, ops, tot, sales: sum(o => o.kind === "sale"), salesN: cnt(o => o.kind === "sale") };
}
