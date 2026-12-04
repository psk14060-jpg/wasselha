// «إدارة مينيقيش» للجوال (Hassan 2026-12-04, preview at /admin2): one operating day, any day the board holds.
// Same definitions as «الملخص_التنفيذي»: direct sales include VAT, after returns, without delivery fees and without the apps;
// the apps join only when their statement for that day is in «مبيعات_التطبيقات». Facts only: a case says what is recorded,
// a cause shows only when it was written down, and nobody is blamed without a recorded reason.
import { collectDays, addDays, opDayOf } from "./dash.mjs";
import { feeOf } from "./weeksales.mjs";
import { drawerDetail, START as DRAWER_START } from "./drawer.mjs";
import { dayPicture } from "./today.mjs";
import { PLATFORMS } from "./decisions.mjs";

const APPS = ["hunger", "keeta", "ninja", "chefz"];
const LIVE = ["new", "prep", "ready", "out", "done"];
const SRC = { shop: "المحل", call: "اتصال", wa: "واتساب", web: "الموقع" };
const TARGET = 3000;
export const FIRST_DAY = "2026-10-31";
// branch hours (the WhatsApp reader's rule: orders 3:30 pm → 12:30 am, Riyadh time)
export const HOURS = { open: "15:30", close: "00:30" };
// pure (tested): the state of today's shift by Riyadh time. A sale already made (e.g. at the counter at 1 pm) starts the shift early.
export function shiftState(now, executed) {
  const t = new Date(now + 3 * 3600e3), m = t.getUTCHours() * 60 + t.getUTCMinutes();
  if (m >= 6 * 60 && m < 15 * 60 + 30) return executed ? "live" : "before";
  if (m >= 30 && m < 6 * 60) return "ended";
  return "live";
}
const r2 = x => Math.round(Number(x) * 100) / 100;
// pure (tested): the month line «٢٬٣٢٧ من ٣٬٠٠٠ ريال يوميًا · المتبقي ٦٧٣ · تحقق ٧٨٪» — from the rounded average, so the shown numbers add up
export function monthMeter(avg, target = TARGET) {
  if (avg == null) return null;
  const a = Math.round(avg), pct = Math.round(100 * a / target);
  return { avg: a, target, pct, left: Math.max(0, target - a), over: Math.max(0, a - target), fill: Math.min(100, 100 * a / target) };
}
const hourOf = ms => (new Date(Number(ms) + 3 * 3600e3).getUTCHours());
const hhmm = ms => ms ? new Date(Number(ms) + 3 * 3600e3).toISOString().slice(11, 16) : null;
const mins = ms => Math.round(ms / 60e3);
// an order booked before its operating day (e.g. the night before) counts on the shift at its requested time, not when it was typed
const tOf = o => { const c = Number(o.created), start = Date.parse(o.op_day + "T03:00:00Z"); return o.op_day && c < start && o.due ? Number(o.due) : c; };

// pure (tested): the cumulative curve of direct sales over the shift, from each order's time
export function curve(orders) {
  const pts = []; let s = 0;
  for (const o of orders.filter(o => LIVE.includes(o.status) && !APPS.includes(o.source) && o.total != null).sort((a, b) => tOf(a) - tOf(b))) {
    s += Math.max(0, Number(o.total) - feeOf(o)); pts.push([tOf(o), r2(s)]);
  }
  return pts;
}
// pure (tested): channels and hours
export function split(orders) {
  const ch = {}, hr = {};
  for (const o of orders) {
    if (!LIVE.includes(o.status) || APPS.includes(o.source) || o.total == null) continue;
    const v = Math.max(0, Number(o.total) - feeOf(o));
    const c = ch[o.source] ||= { name: SRC[o.source] || o.source, orders: 0, sales: 0 }; c.orders++; c.sales += v;
    const h = hourOf(tOf(o)), x = hr[h] ||= { h, orders: 0, sales: 0 }; x.orders++; x.sales += v;
  }
  const chs = Object.values(ch).map(c => ({ ...c, sales: r2(c.sales), avg: r2(c.sales / c.orders) })).sort((a, b) => b.sales - a.sales);
  const hrs = Object.values(hr).map(x => ({ ...x, sales: r2(x.sales) })).sort((a, b) => ((a.h + 18) % 24) - ((b.h + 18) % 24)); // the shift starts in the afternoon and runs past midnight
  return { channels: chs, hours: hrs };
}
// pure (tested): the apps for one day — only when every platform's statement covers it
export function appsFor(apps, d) {
  if (!apps) return { status: "unread", rows: [] };
  const rows = PLATFORMS.map(p => { const r = apps.filter(a => a.platform === p && a.from === d && a.to === d); return r.length ? { platform: p, orders: r.reduce((s, a) => s + (a.orders || 0), 0), sales: r2(r.reduce((s, a) => s + a.sales, 0)) } : { platform: p, missing: true }; });
  const done = rows.every(r => !r.missing);
  return { status: done ? "complete" : rows.some(r => !r.missing) ? "partial" : "pending", rows, sales: done ? r2(rows.reduce((s, r) => s + r.sales, 0)) : null };
}
// pure (tested): the month's daily average on closed days. A day with orders counts; a day with nothing recorded is «ناقص» and left out;
// a closed day the drawer was counted with no sales is a real zero. The apps join only when every closed day has its statements.
export function monthAvg(days, apps, counted, upTo) {
  const m0 = upTo.slice(0, 8) + "01", list = [];
  for (let d = m0 < FIRST_DAY ? FIRST_DAY : m0; d <= upTo; d = addDays(d, 1)) {
    const x = days.find(y => y.d === d), a = appsFor(apps, d);
    const kind = x && (x.orders || x.sales) ? "day" : counted.has(d) ? "zero" : "missing";
    list.push({ d, kind, direct: x ? Number(x.sales) || 0 : 0, apps: a.sales });
  }
  const used = list.filter(x => x.kind !== "missing"), withApps = used.length > 0 && used.every(x => x.apps != null);
  const sum = used.reduce((s, x) => s + x.direct + (withApps ? x.apps : 0), 0);
  const avg = used.length ? r2(sum / used.length) : null;
  return { month: m0.slice(0, 7), from: used[0] ? used[0].d : null, to: upTo, closed: used.length, missing: list.filter(x => x.kind === "missing").map(x => x.d),
    zero: list.filter(x => x.kind === "zero").map(x => x.d), withApps, avg, target: TARGET, gap: avg == null ? null : r2(avg - TARGET),
    appsDays: list.filter(x => x.apps != null).length };
}

export async function dayView(pool, d, apps, now = Date.now()) {
  const today = opDayOf(now);
  if (!/^\d{4}-\d\d-\d\d$/.test(d) || d > today || d < FIRST_DAY) d = today;
  const live = d === today;
  const q = (sql, p) => pool.query(sql, p).then(r => r.rows).catch(() => []);
  const upTo = live ? addDays(today, -1) : d;
  const m0 = (upTo < d ? upTo : d).slice(0, 8) + "01";
  const days = await collectDays(pool, m0 < FIRST_DAY ? FIRST_DAY : m0, d);
  const x = days.find(y => y.d === d);
  const orders = await q(`SELECT id, num, op_day::text AS op_day, source, type, status, total, delivery_fee, created, due, travel_min, note, pay, cancel_reason
    FROM orders WHERE op_day=$1 AND status NOT IN ('pending','dismissed') ORDER BY created`, [d]);
  const counted = new Set((await q("SELECT op_day::text AS d FROM drawer_counts WHERE op_day BETWEEN $1 AND $2", [m0, upTo])).map(r => r.d));
  const lastAt = orders.reduce((m, o) => Math.max(m, Number(o.created) || 0), 0);

  // the cases, most important first
  const cases = [];
  const dr = d >= DRAWER_START.day ? await drawerDetail(pool, d).catch(() => null) : null;
  const cnt = d >= DRAWER_START.day ? (await q("SELECT amount, at, by_name, prev FROM drawer_counts WHERE op_day=$1", [d]))[0] : null;
  if (dr && dr.started && dr.count != null && Math.abs(dr.diff) >= 1) cases.push({
    id: "drawer", weight: 1000 + Math.abs(dr.diff), kind: "observation", owner: "الكاشير · الدرج",
    title: "فرق الدرج", value: dr.diff, unit: "ريال", sub: `المعدود ${Math.round(dr.count)} ريال · المتوقع ${Math.round(dr.expected)} ريال`,
    detail: { base: dr.base, cash: dr.cash, card: (dr.tot || {})["شبكة"], transfer: (dr.tot || {})["تحويل"], purchases: dr.purchases, withdrawals: dr.withdrawals,
      expected: dr.expected, count: dr.count, diff: dr.diff, countedBy: cnt ? cnt.by_name || "" : "", countedAt: cnt ? Number(cnt.at) : null, recount: cnt && cnt.prev != null ? Number(cnt.prev) : null,
      noPay: (dr.ops || []).filter(o => o.kind === "sale" && o.pay === "بدون").map(o => ({ num: o.num, amount: o.amount })),
      outs: (dr.ops || []).filter(o => o.kind !== "sale").map(o => ({ at: o.at, kind: o.kind, label: o.label, by: o.by, amount: o.amount })) },
    note: "الفرق مسجّل في العدّ، وسببه غير مكتوب. ما يُنسب لأحد قبل ما يتسجّل السبب." });
  if (dr && dr.started && dr.count == null && !live) cases.push({ id: "nocount", weight: 900, kind: "observation", owner: "الكاشير · الدرج", title: "الدرج ما انعدّ", sub: `المتوقع ${Math.round(dr.expected)} ريال`, note: "ما فيه عدّ ليلي مسجّل لهذا اليوم." });
  const noPay = orders.filter(o => o.status === "done" && !APPS.includes(o.source) && o.total != null && !o.pay);
  if (noPay.length) cases.push({ id: "nopay", weight: 600 + noPay.length, kind: "observation", owner: "الكاشير", title: "طلبات انقفلت بدون طريقة دفع", value: noPay.length, unit: "طلب",
    sub: noPay.slice(0, 6).map(o => `#${o.num}`).join(" · "), list: noPay.map(o => ({ num: o.num, src: SRC[o.source] || o.source, amount: r2(o.total) })), note: "ما يُعرف هل انحسبت كاش أو شبكة، فتأثّر حساب الدرج." });
  const stuck = orders.filter(o => ["new", "prep", "ready", "out"].includes(o.status) && !APPS.includes(o.source) && (!live || now - Number(o.due) > 2 * 3600e3));
  if (stuck.length) cases.push({ id: "open", weight: 500 + stuck.length, kind: "observation", owner: "المطبخ · اللوحة", title: "طلبات ما انقفلت", value: stuck.length, unit: "طلب",
    sub: stuck.slice(0, 6).map(o => `#${o.num}`).join(" · "), list: stuck.map(o => ({ num: o.num, src: SRC[o.source] || o.source, status: o.status, due: hhmm(o.due) })), note: "تحتاج «تم» أو إلغاء بسبب." });

  // late orders, each once, with its stages inside
  const ids = orders.map(o => o.id);
  const ev = ids.length ? await q("SELECT order_id, kind, to_status, at, items FROM order_events WHERE order_id = ANY($1) ORDER BY at", [ids]) : [];
  const pic = await dayPicture(pool, d, [], now).catch(() => null);
  const late = (pic ? pic.late : []).map(l => {
    const o = orders.find(y => y.num === l.num); if (!o) return null;
    const st = ev.filter(e => String(e.order_id) === String(o.id) && e.kind === "status");
    const at = s => { const e = st.find(y => y.to_status === s); return e ? Number(e.at) : null; };
    const ourDel = o.type === "del" && !APPS.includes(o.source);
    const c = Number(o.created), p = at("prep"), r = at("ready"), out = at("out"), done = at("done");
    const parts = [["انتظار قبل التحضير", c, p], ["التحضير", p, r], ...(ourDel ? [["انتظار المندوب", r, out]] : [])].filter(([, a, b]) => a && b && b > a).map(([n, a, b]) => ({ name: n, m: mins(b - a) }));
    const longest = parts.slice().sort((a, b) => b.m - a.m)[0];
    const reason = /⚠\s*ناقص/.test(o.note || "") ? "ناقصه معلومة في الطلب" : o.created && Number(o.due) - (ourDel ? (Number(o.travel_min) || 15) * 60e3 : 0) - c < 20 * 60e3 ? "موعده كان قريب من دخوله" : null;
    return { num: o.num, src: SRC[o.source] || o.source, m: l.m, live: /الحين/.test(l.text), type: ourDel ? "توصيل" : o.type === "del" ? "توصيل تطبيق" : "استلام",
      stage: longest ? longest.name : null, reason, steps: [["دخل", c], ["بدأ التحضير", p], ["جهز", r], ...(ourDel ? [["خرج", out]] : []), ["انقفل", done]].map(([n, t]) => ({ n, t: hhmm(t) })),
      due: hhmm(o.due), goal: ourDel ? `يخرج قبل الموعد بـ ${Number(o.travel_min) || 15} د` : "يجهز على الموعد", parts };
  }).filter(Boolean).sort((a, b) => b.m - a.m);

  const a = appsFor(apps, d);
  // today: what was sold (closed «تم») apart from what is booked or still open; a closed day counts every live order as before
  const net = o => r2(Math.max(0, Number(o.total) - feeOf(o)));
  const direct = orders.filter(o => LIVE.includes(o.status) && !APPS.includes(o.source) && o.total != null);
  const done = direct.filter(o => o.status === "done"), open = direct.filter(o => o.status !== "done");
  const ret = Number(x && x.returns) || 0;
  const shift = live ? shiftState(now, done.length > 0) : "closed";
  const brief = o => ({ num: o.num, src: SRC[o.source] || o.source, status: o.status, t: tOf(o), due: Number(o.due) || null, value: net(o) });
  const executed = live ? { sales: r2(done.reduce((t, o) => t + net(o), 0) - ret), orders: done.length } : null;
  const booked = live ? { value: r2(open.reduce((t, o) => t + net(o), 0)), orders: open.length, list: open.map(brief).sort((p2, q2) => (p2.due || 0) - (q2.due || 0)) } : null;
  const shown = live ? done : direct;
  const drawerPending = !!(dr && dr.started && dr.count == null);
  const s = split(live ? done : orders); // today: channels and hours of what was sold, not of bookings
  const month = monthAvg(days, apps, counted, upTo < m0 ? m0 : upTo);
  return {
    d, today, live, at: now, lastAt: lastAt || null,
    sales: x ? { direct: Number(x.sales) || 0, priced: Number(x.priced) || 0, avg: x.priced ? r2(x.sales / x.priced) : 0, returns: Number(x.returns) || 0, appOrders: Number(x.apps) || 0, cancelled: Number(x.cancelled) || 0 } : null,
    apps: a, total: a.sales != null && x ? r2(Number(x.sales) + a.sales) : null,
    shift, hours0: HOURS, executed, booked, drawerPending, curveBasis: "وقت تسجيل الطلب (والمحجوز من يوم قبل على موعده)",
    sold: shown.length <= 4 ? shown.map(brief).sort((p2, q2) => p2.t - q2.t) : null,
    curve: curve(live ? done : orders), cases: cases.sort((p, q2) => q2.weight - p.weight),
    month: { ...month, meter: monthMeter(month.avg) }, channels: s.channels, hours: s.hours, late,
    checked: { orders: orders.length, drawer: !!(dr && dr.started), appsRead: !!apps },
  };
}
