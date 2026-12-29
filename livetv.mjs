// /tv2 — the live screen (Hassan 2026-12-29, after a dashboard video he sent): a preview beside /tv until he approves it.
// Same definitions as /tv (dash.mjs collectDays: direct channels after returns, no delivery fees, no apps). It must never carry
// balance, profit, commissions or customer data: guard findings are sent without phone or name.
import { collectDays, sumDays, addDays, weekStart, opDayOf } from "./dash.mjs";
import { topItems } from "./dayview.mjs";
import { getMenu } from "./menu.mjs";
import { feeOf } from "./weeksales.mjs";
import { guardNow } from "./guard.mjs";

const APPS = ["chefz", "hunger", "keeta", "ninja"], SRC = { shop: "المحل", call: "اتصال", wa: "واتساب", web: "الموقع" };
const OPEN_H = 15, FIRST_DAY = "2026-10-31";
const r2 = x => Math.round(x * 100) / 100;
const netOf = o => Math.max(0, Number(o.total) - feeOf(o));
const startOf = d => Date.parse(d + "T06:00:00+03:00");
export const hourNow = ms => new Date(ms + 3 * 3600e3).getUTCHours();
// 06:00–15:00 the shop has not opened: the screen shows yesterday's full day instead of zeros
export function showDay(now) { const today = opDayOf(now), h = hourNow(now), closed = h >= 6 && h < OPEN_H; return { today, closed, day: closed ? addDays(today, -1) : today }; }

// pure: running total by arrival; minutes from 06:00 of the operating day. A booking taken on an earlier day counts from the start.
export function curveOf(orders, returns, d) {
  const t0 = startOf(d), at = ms => Math.max(0, Math.round((Number(ms) - t0) / 60e3));
  const st = [...orders.map(o => [at(o.created), netOf(o)]), ...returns.map(r => [at(r.at || t0 + 19 * 3600e3), -Number(r.amount)])].sort((a, b) => a[0] - b[0]);
  const out = []; let s = 0;
  for (const [m, v] of st) { s += v; if (out.length && out[out.length - 1][0] === m) out[out.length - 1][1] = r2(s); else out.push([m, r2(s)]); }
  return out;
}
export const guardForTv = list => list.map(g => ({ lost: "طلب معتمد في الواتساب وما له بطاقة", dup: "طلب يمكن مكرر في اللوحة", fee: "رسوم توصيل غير اللي انكتب للعميل" })[g.kind]).filter(Boolean);

let base = null; // the finished days change rarely: read again every 10 minutes
async function past(pool, today, now) {
  if (!base || base.today !== today || now - base.at > 600e3) base = { today, at: now, days: await collectDays(pool, addDays(weekStart(today), -7), addDays(today, -1)) };
  return base.days;
}
let cache = null;
export async function liveTv(pool, now = Date.now()) {
  if (cache && Math.abs(now - cache.at) < 8e3) return cache;
  const { today, closed, day } = showDay(now), last = addDays(day, -7), cut = closed ? null : now - 7 * 864e5;
  const days = [...await past(pool, today, now), ...await collectDays(pool, today, today)];
  const row = d => sumDays(days, d, d), t = row(day);
  const [lw] = await collectDays(pool, last, last, cut), lf = cut == null ? lw : (await collectDays(pool, last, last))[0];
  const live = (await pool.query(`SELECT id, num, op_day::text AS d, source, type, status, area, items, total, delivery_fee, created, confirmed_at, due, travel_min, note, pay FROM orders
    WHERE op_day = ANY($1::date[]) AND status IN ('new','prep','ready','out','done') ORDER BY created`, [[...new Set([today, day, last])]])).rows;
  const rets = (await pool.query("SELECT op_day::text AS d, amount, at FROM returns_waste WHERE kind='return' AND op_day = ANY($1::date[])", [[day, last]])).rows;
  const direct = d => live.filter(o => o.d === d && !APPS.includes(o.source)), priced = d => direct(d).filter(o => o.total != null), of = d => rets.filter(r => r.d === d);
  const late = closed ? [] : live.filter(o => o.d === today && ["new", "prep", "ready"].includes(o.status)).map(o => {
    const ourDel = o.type === "del" && !APPS.includes(o.source);
    if (o.status === "ready" && !ourDel) return null;
    const m = Math.floor((now - (Number(o.due) - (ourDel ? (Number(o.travel_min) || 15) * 60e3 : 0))) / 60e3);
    return m >= 1 ? { num: o.num, min: m, out: o.status === "ready" } : null;
  }).filter(Boolean).sort((a, b) => b.min - a.min);
  const ws = weekStart(today), pws = addDays(ws, -7), end = closed ? addDays(today, -1) : today; // closed: only finished days are compared
  const span = Math.round((Date.parse(end) - Date.parse(ws)) / 864e5);
  let week = null;
  if (span >= 0) {
    const w = sumDays(days, ws, end), pd = addDays(pws, span), p = sumDays(days.filter(x => x.d !== pd), pws, pd), l = closed ? days.find(x => x.d === pd) : lw;
    week = { from: ws, to: end, sales: w.sales, orders: w.orders, prev: { sales: r2(p.sales + Number(l?.sales || 0)), orders: p.orders + Number(l?.orders || 0), partial: pws < FIRST_DAY } };
  }
  const products = (await getMenu().catch(() => null))?.products || [];
  const arrivals = direct(day).sort((a, b) => Number(b.confirmed_at || b.created) - Number(a.confirmed_at || a.created));
  cache = {
    at: now, today, day, closed, openHour: OPEN_H, dayName: t && days.find(x => x.d === day)?.day,
    sales: t.sales, orders: t.orders, avg: t.avg, prep: t.prep, ch: t.ch && [["shop", t.ch.shop], ["call", t.ch.call], ["wa", t.ch.wa], ["web", t.ch.web]].map(([k, v]) => ({ name: SRC[k], sales: v })).sort((a, b) => b.sales - a.sales),
    last: last < FIRST_DAY || !lw ? null : { d: last, sales: lw.sales, orders: lw.orders, full: lf.sales },
    curve: curveOf(priced(day), of(day), day), lastCurve: last < FIRST_DAY ? [] : curveOf(priced(last), of(last), last), nowMin: closed ? null : Math.round((now - startOf(today)) / 60e3),
    late, guard: closed ? [] : guardForTv(guardNow()), open: live.filter(o => o.d === today && ["new", "prep", "ready", "out"].includes(o.status)).length,
    lastOrderAt: arrivals.length ? Number(arrivals[0].confirmed_at || arrivals[0].created) : null,
    recent: arrivals.slice(0, 8).map(o => ({ num: o.num, src: SRC[o.source] || o.source, del: o.type === "del", total: o.total == null ? null : r2(netOf(o)), at: Number(o.confirmed_at || o.created) })),
    top: topItems(direct(day), products).list.sort((a, b) => b.boxes - a.boxes || b.sales - a.sales).slice(0, 6).map(x => ({ name: x.name, boxes: x.boxes })), week,
  };
  return cache;
}
export const resetLiveTv = () => { cache = base = null; };
