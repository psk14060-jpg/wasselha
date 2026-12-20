// «إدارة مينيقيش» للجوال (Hassan 2026-12-04, /admin2): one operating day, any day the board holds.
// One definition of a sale, live or closed (Hassan 2026-12-04, 3rd brief): a direct order counts only once it is «تم» (handed over),
// with VAT, without the delivery fee, minus the returns recorded that day. Bookings and orders still open sit apart: during the shift
// as «حجوزات وطلبات مفتوحة», after it as «طلبات تحتاج مطابقة» — never in the sales, the curve, the channels, the average or the month.
// The apps join only when every platform's statement for that day is in «مبيعات_التطبيقات».
// A read that failed is never shown as zero or as «مطابق»: every section knows whether it was read (unread → «تعذّر التحقق»).
// Facts only: a case says what is recorded, a cause shows only when it was written down, and nobody is blamed without a recorded reason.
import { addDays, opDayOf } from "./dash.mjs";
import { feeOf } from "./weeksales.mjs";
import { drawerDetail, START as DRAWER_START } from "./drawer.mjs";
import { picture, itemsOf } from "./today.mjs";
import { getMenu } from "./menu.mjs";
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
const net = o => r2(Math.max(0, Number(o.total) - feeOf(o)));
const isDirect = o => LIVE.includes(o.status) && !APPS.includes(o.source) && o.total != null;

// pure (tested): one day's sales under the one definition. returns = rows of returns_waste kind 'return' (null = could not be read).
// A return tied to a sold order of the day comes off that order's channel and hour; one that can't be tied shows as its own
// reconciliation line, so the channels and the hours always add up to the big number. The curve takes each return off at its time.
export function ledger(orders, returns) {
  const direct = orders.filter(isDirect);
  const sold = direct.filter(o => o.status === "done"), open = direct.filter(o => o.status !== "done");
  const byId = new Map(sold.map(o => [String(o.id), o])), byNum = new Map(sold.map(o => [Number(o.num), o]));
  const tie = r => (r.order_id != null ? byId.get(String(r.order_id)) : r.order_num != null ? byNum.get(Number(r.order_num)) : null) || null;
  const rets = (returns || []).map(r => ({ amount: r2(Number(r.amount) || 0), at: Number(r.at) || null, order: tie(r), num: r.order_num ?? null, reason: r.reason || "" }));
  const gross = r2(sold.reduce((s, o) => s + net(o), 0)), ret = r2(rets.reduce((s, r) => s + r.amount, 0));
  const loose = r2(rets.filter(r => !r.order).reduce((s, r) => s + r.amount, 0));
  const ch = {}, hr = {};
  for (const o of sold) {
    const c = ch[o.source] ||= { key: o.source, name: SRC[o.source] || o.source, orders: 0, gross: 0, returns: 0 }; c.orders++; c.gross += net(o);
    const h = hourOf(tOf(o)), x = hr[h] ||= { h, orders: 0, gross: 0, returns: 0 }; x.orders++; x.gross += net(o);
  }
  for (const r of rets) if (r.order) { ch[r.order.source].returns += r.amount; hr[hourOf(tOf(r.order))].returns += r.amount; }
  const fin = x => ({ ...x, gross: r2(x.gross), returns: r2(x.returns), sales: r2(x.gross - x.returns), avg: x.orders ? r2((x.gross - x.returns) / x.orders) : 0 });
  const channels = Object.values(ch).map(fin).sort((a, b) => b.sales - a.sales);
  const hours = Object.values(hr).map(fin).sort((a, b) => ((a.h + 18) % 24) - ((b.h + 18) % 24)); // the shift starts in the afternoon and runs past midnight
  // the curve: + each sale at its time, − each return at its time (a return without a time goes at the end), so its last point = the big number
  const t1 = sold.length ? Math.max(...sold.map(tOf)) : 0;
  const steps = [...sold.map(o => [tOf(o), net(o)]), ...rets.map(r => [r.at || t1, -r.amount])].sort((a, b) => a[0] - b[0]);
  const curve = []; let s = 0; for (const [t, v] of steps) { s += v; curve.push([t, r2(s)]); }
  return { sold, open, gross, returns: returns == null ? null : ret, net: r2(gross - ret), count: sold.length, avg: sold.length ? r2((gross - ret) / sold.length) : null,
    looseReturns: loose, retList: rets.map(r => ({ amount: r.amount, num: r.num, at: r.at, tied: !!r.order, reason: r.reason })),
    openValue: r2(open.reduce((t, o) => t + net(o), 0)), channels, hours, curve, appOrders: orders.filter(o => LIVE.includes(o.status) && APPS.includes(o.source)).length };
}
// pure (tested): the apps for one day — only when every platform's statement covers it. A statement with an amount and no order count
// keeps the amount; its count and average are «غير متوفر» (null), never 0.
export function appsFor(apps, d) {
  if (!apps) return { status: "unread", rows: [] };
  const rows = PLATFORMS.map(p => {
    const r = apps.filter(a => a.platform === p && a.from === d && a.to === d);
    if (!r.length) return { platform: p, missing: true };
    const known = r.every(a => a.ordersKnown !== false && a.orders != null && Number(a.orders) > 0);
    const sales = r2(r.reduce((s, a) => s + a.sales, 0)), orders = known ? r.reduce((s, a) => s + Number(a.orders), 0) : null;
    return { platform: p, orders, sales, avg: orders ? r2(sales / orders) : null };
  });
  const done = rows.every(r => !r.missing);
  return { status: done ? "complete" : rows.some(r => !r.missing) ? "partial" : "pending", rows, sales: done ? r2(rows.reduce((s, r) => s + r.sales, 0)) : null };
}
// pure (tested): the month's daily average on closed days. days = [{d, orders, sales}] with sales under the one definition (handed-over
// orders minus returns). A day with orders counts; a day with nothing recorded is «ناقص» and left out; a closed day the drawer was
// counted with no sales is a real zero. The apps join only when every closed day has its statements.
export function monthAvg(days, apps, counted, upTo) {
  const m0 = upTo.slice(0, 8) + "01", list = [];
  for (let d = m0 < FIRST_DAY ? FIRST_DAY : m0; d <= upTo; d = addDays(d, 1)) {
    const x = days.find(y => y.d === d), a = appsFor(apps, d);
    const kind = x && (x.orders || x.sales) ? "day" : counted.has(d) ? "zero" : "missing";
    list.push({ d, kind, direct: x ? Number(x.sales) || 0 : 0, apps: a.sales, open: x ? x.open || 0 : 0 });
  }
  const used = list.filter(x => x.kind !== "missing"), withApps = used.length > 0 && used.every(x => x.apps != null);
  const sum = used.reduce((s, x) => s + x.direct + (withApps ? x.apps : 0), 0);
  const avg = used.length ? r2(sum / used.length) : null;
  return { month: m0.slice(0, 7), from: used[0] ? used[0].d : null, to: upTo, closed: used.length, missing: list.filter(x => x.kind === "missing").map(x => x.d),
    zero: list.filter(x => x.kind === "zero").map(x => x.d), withApps, avg, target: TARGET, gap: avg == null ? null : r2(avg - TARGET),
    appsDays: list.filter(x => x.apps != null).length, matchDays: used.filter(x => x.open).map(x => x.d) };
}
// pure (tested): the month's days from raw orders and returns, through the same ledger as the day itself
export function monthDays(orders, returns) {
  const byDay = new Map();
  const at = k => { if (!byDay.has(k)) byDay.set(k, { o: [], r: [] }); return byDay.get(k); };
  for (const o of orders) at(o.op_day).o.push(o);
  for (const r of returns) at(r.op_day).r.push(r);
  return [...byDay].map(([d, x]) => { const L = ledger(x.o, x.r); return { d, orders: x.o.filter(o => LIVE.includes(o.status)).length, sales: L.net, open: L.open.length }; });
}


// «النوع الأكثر مبيعًا» (Hassan 2026-12-08: «كل يوم وفي الأسبوع والشهر»): items of the sold orders only (the one definition of a sale),
// by product as the menu names it. A line keeps its written price; one unpriced line takes the rest of its order (as the sheet does);
// otherwise an unpriced line counts boxes, not money. Returns are not split by item.
export function topItems(sold, products = []) {
  const m = new Map();
  for (const o of sold) {
    const lines = itemsOf(o.items, products), total = net(o);
    const priced = lines.filter(l => l.priced), un = lines.filter(l => !l.priced);
    const rest = r2(Math.max(0, total - priced.reduce((t, l) => t + l.value, 0)));
    for (const l of lines) {
      const v = l.priced ? l.value : un.length === 1 ? rest : 0;
      const x = m.get(l.product) || { name: l.product, boxes: 0, sales: 0, orders: new Set() };
      x.boxes += l.qty; x.sales += v; x.orders.add(String(o.id)); m.set(l.product, x);
    }
  }
  const list = [...m.values()].map(x => ({ name: x.name, boxes: x.boxes, sales: r2(x.sales), orders: x.orders.size })).sort((a, b) => b.sales - a.sales || b.boxes - a.boxes);
  return { list: list.slice(0, 10), kinds: list.length, sales: r2(list.reduce((t, x) => t + x.sales, 0)), boxes: list.reduce((t, x) => t + x.boxes, 0) };
}
// Hassan 2026-12-21: website orders the customer filled in and never finished (no WhatsApp message, or the shop pressed «ما وصلت»).
// On the live day a waiting order counts only after 10 minutes, as on the board.
export function lostWeb(rows, now, live) {
  return (rows || []).filter(o => o.status === "dismissed" || (o.status === "pending" && (!live || now - Number(o.created) >= 10 * 60e3)))
    .map(o => ({ num: o.ref || o.num, src: "الموقع", amount: o.total == null ? null : r2(o.total), status: o.status }));
}
const menuProducts = async () => (await getMenu().catch(() => null))?.products || [];

export async function dayView(pool, d, apps, now = Date.now()) {
  const today = opDayOf(now);
  if (!/^\d{4}-\d\d-\d\d$/.test(d) || d > today || d < FIRST_DAY) d = today;
  const live = d === today;
  const unread = new Set(); // sections whose data could not be read: shown as «تعذّر التحقق», never as zero
  const q = (part, sql, p) => pool.query(sql, p).then(r => r.rows).catch(e => { unread.add(part); console.log(`dayview: ${part}: ${e.message}`); return null; });
  const upTo = live ? addDays(today, -1) : d;
  const m0 = (upTo < d ? upTo : d).slice(0, 8) + "01", mFrom = m0 < FIRST_DAY ? FIRST_DAY : m0;

  const orders = await q("sales", `SELECT id, num, op_day::text AS op_day, source, type, status, total, delivery_fee, created, due, travel_min, note, pay, cancel_reason, items
    FROM orders WHERE op_day=$1 AND status NOT IN ('pending','dismissed') ORDER BY created`, [d]);
  const rw = await q("returns", "SELECT kind, order_id, order_num, amount, reason, at FROM returns_waste WHERE op_day=$1", [d]);
  const returns = rw && rw.filter(r => r.kind === "return");
  if (!apps) unread.add("apps");
  const L = orders ? ledger(orders, returns) : null;

  // the month, by the same definition (until yesterday while the shift runs)
  const mo = await q("month", `SELECT id, num, op_day::text AS op_day, source, type, status, total, delivery_fee, created, due FROM orders
    WHERE op_day BETWEEN $1 AND $2 AND status NOT IN ('pending','dismissed')`, [mFrom, upTo]);
  const mr = await q("month", "SELECT op_day::text AS op_day, order_id, order_num, amount, at FROM returns_waste WHERE kind='return' AND op_day BETWEEN $1 AND $2", [mFrom, upTo]);
  const mc = await q("month", "SELECT op_day::text AS d FROM drawer_counts WHERE op_day BETWEEN $1 AND $2", [mFrom, upTo]);
  const month = mo && mr && mc ? monthAvg(monthDays(mo, mr), apps, new Set(mc.map(r => r.d)), upTo < m0 ? m0 : upTo) : null;

  // the drawer: «مطابق» only with a real count and a computed difference of zero
  let dr = null, cnt = null, drawer = { state: "none" };
  if (d >= DRAWER_START.day) {
    dr = await drawerDetail(pool, d).catch(e => { unread.add("drawer"); console.log("dayview: drawer: " + e.message); return null; });
    const c = await q("drawer", "SELECT amount, at, by_name, prev FROM drawer_counts WHERE op_day=$1", [d]);
    cnt = c && c[0];
    if (unread.has("drawer") || !dr) drawer = { state: "unread" };
    else if (!dr.started) drawer = { state: "none" };
    else if (dr.count == null || dr.diff == null) drawer = { state: "pending", expected: dr.expected };
    else drawer = { state: Math.abs(dr.diff) < 0.5 ? "matched" : "diff", count: dr.count, expected: dr.expected, diff: dr.diff };
  }
  const lastAt = orders ? orders.reduce((m, o) => Math.max(m, Number(o.created) || 0), 0) : 0;

  // the cases, most important first
  const cases = [];
  if (drawer.state === "diff") cases.push({
    id: "drawer", weight: 1000 + Math.abs(dr.diff), kind: "observation", owner: "الكاشير · الدرج",
    title: "فرق الدرج", value: dr.diff, unit: "ريال", sub: `المعدود ${Math.round(dr.count)} ريال · المتوقع ${Math.round(dr.expected)} ريال`,
    detail: { base: dr.base, cash: dr.cash, card: (dr.tot || {})["شبكة"], transfer: (dr.tot || {})["تحويل"], purchases: dr.purchases, withdrawals: dr.withdrawals,
      expected: dr.expected, count: dr.count, diff: dr.diff, countedBy: cnt ? cnt.by_name || "" : "", countedAt: cnt ? Number(cnt.at) : null, recount: cnt && cnt.prev != null ? Number(cnt.prev) : null,
      noPay: (dr.ops || []).filter(o => o.kind === "sale" && o.pay === "بدون").map(o => ({ num: o.num, amount: o.amount })),
      outs: (dr.ops || []).filter(o => o.kind !== "sale").map(o => ({ at: o.at, kind: o.kind, label: o.label, by: o.by, amount: o.amount })) },
    note: "الفرق مسجّل في العدّ، وسببه غير مكتوب. ما يُنسب لأحد قبل ما يتسجّل السبب." });
  if (drawer.state === "pending" && !live) cases.push({ id: "nocount", weight: 900, kind: "observation", owner: "الكاشير · الدرج", title: "الدرج ما انعدّ", sub: `المتوقع ${Math.round(dr.expected)} ريال`, note: "ما فيه عدّ ليلي مسجّل لهذا اليوم." });
  const noPay = orders ? orders.filter(o => o.status === "done" && !APPS.includes(o.source) && o.total != null && !o.pay) : [];
  if (noPay.length) cases.push({ id: "nopay", weight: 600 + noPay.length, kind: "observation", owner: "الكاشير", title: "طلبات انقفلت بدون طريقة دفع", value: noPay.length, unit: "طلب",
    sub: noPay.slice(0, 6).map(o => `#${o.num}`).join(" · "), list: noPay.map(o => ({ num: o.num, src: SRC[o.source] || o.source, amount: r2(o.total) })), note: "ما يُعرف هل انحسبت كاش أو شبكة، فتأثّر حساب الدرج." });
  const lw = await q("lost", "SELECT num, ref, status, total, created FROM orders WHERE op_day=$1 AND source='web' AND status IN ('pending','dismissed') ORDER BY created", [d]);
  const lost = lostWeb(lw, now, live);
  if (lost.length) cases.push({ id: "lostweb", weight: 550 + lost.length, kind: "observation", owner: "الكاشير · الواتساب", title: "طلبات موقع ما اكتملت",
    value: lost.length, unit: "طلب", sub: `قيمتها ${r2(lost.reduce((t, o) => t + (o.amount || 0), 0))} ريال`,
    list: lost.map(o => ({ num: o.num, src: o.src, amount: o.amount })), note: "العميل عبّى الطلب في الموقع وما وصلت رسالته بالواتساب، أو المحل ضغط «ما وصلت». تظهر في اللوحة بعد 10 دقائق مع رقم العميل." });
  const stuck = live && L ? L.open.filter(o => now - Number(o.due) > 2 * 3600e3) : [];
  if (stuck.length) cases.push({ id: "open", weight: 500 + stuck.length, kind: "observation", owner: "المطبخ · اللوحة", title: "طلبات ما انقفلت بعد موعدها بساعتين", value: stuck.length, unit: "طلب",
    sub: stuck.slice(0, 6).map(o => `#${o.num}`).join(" · "), list: stuck.map(o => ({ num: o.num, src: SRC[o.source] || o.source, status: o.status, due: hhmm(o.due) })), note: "تحتاج «تم» أو إلغاء بسبب." });

  // late orders, each once, with its stages inside (the same rule as «الملخص_التنفيذي», from picture())
  const ids = orders ? orders.map(o => o.id) : [];
  const ev = ids.length ? await q("late", "SELECT order_id, kind, to_status, at, items FROM order_events WHERE order_id = ANY($1) ORDER BY at", [ids]) : orders ? [] : null;
  let late = null;
  if (orders && ev && rw) {
    const pic = picture(orders, ev, rw, [], now);
    late = pic.late.map(l => {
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
    }).filter(l => l && (live || !l.live)).sort((a, b) => b.m - a.m); // a closed day's open orders sit under «تحتاج مطابقة», not «متأخر الحين»
  } else unread.add("late");

  const a = appsFor(apps, d);
  const shift = live ? shiftState(now, !!(L && L.count)) : "closed";
  // the same weekday last week; while the shift runs, only what was typed by the same clock time a week ago
  const rd = addDays(d, -7), cut = live ? now - 7 * 864e5 : null;
  let ref = null;
  if (rd >= FIRST_DAY) {
    const ro = await q("ref", "SELECT id, num, op_day::text AS op_day, source, type, status, total, delivery_fee, created, due FROM orders WHERE op_day=$1 AND status NOT IN ('pending','dismissed')", [rd]);
    const rr = await q("ref", "SELECT order_id, order_num, amount, at FROM returns_waste WHERE kind='return' AND op_day=$1", [rd]);
    if (ro && rr) { const RL = ledger(cut ? ro.filter(o => Number(o.created) <= cut) : ro, cut ? rr.filter(r => !r.at || Number(r.at) <= cut) : rr); ref = { d: rd, net: RL.net, orders: RL.count, sameTime: !!cut }; }
  }
  const brief = o => ({ num: o.num, src: SRC[o.source] || o.source, status: o.status, t: tOf(o), due: Number(o.due) || null, value: net(o) });
  // open orders: bookings while the shift runs; once it ended, orders that need reconciling — never sales
  const openList = L ? L.open.map(brief).sort((p2, q2) => (p2.due || 0) - (q2.due || 0)) : [];
  const pending = L && L.open.length ? { kind: live && shift !== "ended" ? "booked" : "match", value: L.openValue, orders: L.open.length, list: openList } : null;
  return {
    d, today, live, at: now, lastAt: lastAt || null, shift, hours0: HOURS, ref,
    unread: [...unread],
    sales: L ? { net: L.net, gross: L.gross, returns: L.returns, orders: L.count, avg: L.avg, looseReturns: L.looseReturns, retList: L.retList, appOrders: L.appOrders } : null,
    apps: a, total: a.sales != null && L && L.returns != null ? r2(L.net + a.sales) : null,
    pending, drawer, drawerPending: drawer.state === "pending",
    curveBasis: "وقت تسجيل الطلب (والمحجوز من يوم قبل على موعده)",
    sold: L && L.count && L.count <= 4 ? L.sold.map(brief).sort((p2, q2) => p2.t - q2.t) : null,
    curve: L ? L.curve : [], cases: cases.sort((p, q2) => q2.weight - p.weight), noPay: noPay.length,
    month: month ? { ...month, meter: monthMeter(month.avg) } : null,
    channels: L ? L.channels : [], hours: L ? L.hours : [], late, items: L ? topItems(L.sold, await menuProducts()) : null,
    checked: { orders: orders ? orders.length : null, drawer: drawer.state !== "unread" && drawer.state !== "none", appsRead: !!apps },
  };
}

// «لوحة تفاعلية» (Hassan 2026-12-04: «تطوير /admin2 نفسها»): a week (Sunday → Saturday) or a month, by the same one definition of a sale,
// day by day, against the period before it over the same number of days. Each day is a bar that opens that day.
export const weekStartOf = d => addDays(d, -new Date(Date.parse(d + "T00:00:00Z")).getUTCDay());
export function rangeOf(kind, d) {
  if (kind === "week") { const from = weekStartOf(d); return { from, to: addDays(from, 6), prevFrom: addDays(from, -7) }; }
  const from = d.slice(0, 8) + "01", next = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 1)).toISOString().slice(0, 10);
  const prevFrom = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 2, 1)).toISOString().slice(0, 10);
  return { from, to: addDays(next, -1), prevFrom };
}
// pure (tested): add up days of ledgers; channels and hours merged so they still add up to the period's total
export function sumLedgers(list) {
  const ch = {}, hr = {}; let net = 0, count = 0, loose = 0;
  for (const L of list) {
    net += L.net; count += L.count; loose += L.looseReturns || 0;
    for (const c of L.channels) { const x = ch[c.key] ||= { key: c.key, name: c.name, orders: 0, gross: 0, returns: 0 }; x.orders += c.orders; x.gross += c.gross; x.returns += c.returns; }
    for (const h of L.hours) { const x = hr[h.h] ||= { h: h.h, orders: 0, gross: 0, returns: 0 }; x.orders += h.orders; x.gross += h.gross; x.returns += h.returns; }
  }
  const fin = x => ({ ...x, gross: r2(x.gross), returns: r2(x.returns), sales: r2(x.gross - x.returns), avg: x.orders ? r2((x.gross - x.returns) / x.orders) : 0 });
  return { net: r2(net), count, avg: count ? r2(net / count) : null, looseReturns: r2(loose),
    channels: Object.values(ch).map(fin).sort((a, b) => b.sales - a.sales), hours: Object.values(hr).map(fin).sort((a, b) => ((a.h + 18) % 24) - ((b.h + 18) % 24)) };
}

// Hassan 2026-12-21 (ساعات الهدوء): average sales and orders for each weekday × hour over the last 28 closed days, from the same
// ledger() as everything else. A weekday counts only the days that have orders (a closed shop is not a slow day).
export const QUIET_HOURS = [15, 16, 17, 18, 19, 20, 21, 22, 23, 0];
export function quietGrid(dayLedgers) {
  const days = [0, 0, 0, 0, 0, 0, 0], cell = {};
  for (const { d, L } of dayLedgers) {
    if (!L || !L.count) continue;
    const w = new Date(d + "T12:00:00Z").getUTCDay(); days[w]++;
    for (const h of L.hours) { const k = w + ":" + h.h, x = cell[k] ||= { orders: 0, sales: 0 }; x.orders += h.orders; x.sales += h.sales; }
  }
  const cells = [];
  for (let w = 0; w < 7; w++) for (const h of QUIET_HOURS) {
    const x = cell[w + ":" + h] || { orders: 0, sales: 0 };
    cells.push({ w, h, days: days[w], orders: days[w] ? r2(x.orders / days[w]) : null, sales: days[w] ? r2(x.sales / days[w]) : null });
  }
  // the quietest hours of the shift: whole hours only (15:00 opens at 15:30, 00:00 closes at 00:30)
  const lowest = cells.filter(c => c.sales != null && c.days >= 2 && c.h !== 15 && c.h !== 0).sort((a, b) => a.sales - b.sales || a.orders - b.orders).slice(0, 5);
  return { cells, lowest, max: Math.max(0, ...cells.map(c => c.sales || 0)), days };
}
async function quietHours(pool, today) {
  const from = addDays(today, -28) < FIRST_DAY ? FIRST_DAY : addDays(today, -28), to = addDays(today, -1);
  const os = await pool.query(`SELECT id, num, op_day::text AS op_day, source, type, status, total, delivery_fee, created, due FROM orders
    WHERE op_day BETWEEN $1 AND $2 AND status NOT IN ('pending','dismissed')`, [from, to]).then(r => r.rows);
  const rs = await pool.query("SELECT op_day::text AS op_day, order_id, order_num, amount, at FROM returns_waste WHERE kind='return' AND op_day BETWEEN $1 AND $2", [from, to]).then(r => r.rows);
  const list = []; for (let x = from; x <= to; x = addDays(x, 1)) list.push({ d: x, L: ledger(os.filter(o => o.op_day === x), rs.filter(r => r.op_day === x)) });
  return { from, to, ...quietGrid(list) };
}

export async function rangeView(pool, kind, d, apps, now = Date.now()) {
  kind = kind === "month" ? "month" : "week";
  const today = opDayOf(now);
  if (!/^\d{4}-\d\d-\d\d$/.test(d) || d > today || d < FIRST_DAY) d = today;
  const R = rangeOf(kind, d), from = R.from < FIRST_DAY ? FIRST_DAY : R.from, to = R.to > today ? today : R.to;
  const span = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) - (to === today ? 1 : 0); // closed days elapsed − 1: the comparison leaves today's open shift out
  const pFrom = R.prevFrom < FIRST_DAY ? FIRST_DAY : R.prevFrom, pTo = addDays(R.prevFrom, span);
  const unread = new Set();
  const q = (part, sql, p) => pool.query(sql, p).then(r => r.rows).catch(e => { unread.add(part); console.log(`rangeview: ${part}: ${e.message}`); return null; });
  const lo = pFrom < from ? pFrom : from;
  const orders = await q("sales", `SELECT id, num, op_day::text AS op_day, source, type, status, total, delivery_fee, created, due, items FROM orders
    WHERE op_day BETWEEN $1 AND $2 AND status NOT IN ('pending','dismissed')`, [lo, to]);
  const products = await menuProducts();
  const rets = await q("returns", "SELECT op_day::text AS op_day, order_id, order_num, amount, reason, at FROM returns_waste WHERE kind='return' AND op_day BETWEEN $1 AND $2", [lo, to]);
  if (!apps) unread.add("apps");
  if (!orders) return { kind, d, from, to, today, unread: [...unread], days: null };
  const byDay = d2 => ledger(orders.filter(o => o.op_day === d2), (rets || []).filter(r => r.op_day === d2));
  const days = [], Ls = [];
  for (let x = from; x <= to; x = addDays(x, 1)) {
    const L = byDay(x), a = appsFor(apps, x); Ls.push(L);
    const top = topItems(L.sold, products).list[0] || null;
    days.push({ d: x, net: L.net, orders: L.count, avg: L.avg, open: L.open.length, openValue: L.openValue, apps: a.sales, live: x === today, recorded: orders.some(o => o.op_day === x), top });
  }
  const P = []; if (pTo >= pFrom && R.prevFrom >= FIRST_DAY) for (let x = pFrom; x <= pTo; x = addDays(x, 1)) P.push(byDay(x));
  const T = sumLedgers(Ls), PT = P.length ? sumLedgers(P) : null;
  const closed = days.filter(x => !x.live && x.recorded), withApps = closed.length > 0 && closed.every(x => x.apps != null);
  const best = closed.length ? closed.reduce((a, b) => b.net > a.net ? b : a) : null, low = closed.length ? closed.reduce((a, b) => b.net < a.net ? b : a) : null;
  const avgDay = closed.length ? r2(closed.reduce((s, x) => s + x.net + (withApps ? x.apps : 0), 0) / closed.length) : null;
  return {
    kind, d, from, to, end: R.to, today, live: to === today, at: now, unread: [...unread],
    days, total: { net: T.net, orders: T.count, avg: T.avg, looseReturns: T.looseReturns, open: days.reduce((s, x) => s + x.open, 0),
      apps: withApps ? r2(closed.reduce((s, x) => s + x.apps, 0)) : null, appsDays: days.filter(x => x.apps != null).length },
    // the comparison: the closed days of this period against the same number of days of the period before
    prev: PT && span >= 0 ? { from: pFrom, to: pTo, net: PT.net, orders: PT.count, avg: PT.avg, cur: r2(days.filter(x => !x.live).reduce((t, x) => t + x.net, 0)), days: span + 1 } : null,
    closedDays: closed.length, avgDay, withApps, meter: kind === "month" ? monthMeter(avgDay) : null, target: TARGET,
    best: best && closed.length > 1 ? { d: best.d, net: best.net } : null, low: low && closed.length > 1 ? { d: low.d, net: low.net } : null,
    channels: T.channels, hours: T.hours, items: topItems(Ls.flatMap(L => L.sold), products),
    quiet: kind === "month" ? await quietHours(pool, today).catch(e => { unread.add("quiet"); console.log("rangeview: quiet: " + e.message); return null; }) : null,
  };
}
