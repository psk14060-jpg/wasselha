// /admin decision indicators (Hassan approved 2026-11-30 after the executive's review of the two real closes).
// First line: the branch's average daily sales this month (direct + apps) against 3,000, from COMPLETE days only.
// A day is complete when every active app platform has its statement written through that day; a platform's days before
// its last written day with no row count as zero sales (flagged on the page). Then the last closed day: each indicator with
// its target, the 7-day average, and «أول ما يُفحص» — a hypothesis to check, never a cause.
export const BRANCH_TARGET = 3000; // ⚠️ VAT inclusion not yet confirmed by Hassan
export const PLATFORMS = ["هنقرستيشن", "ذا شفز"]; // Keeta and Ninja stopped mid-October 2026
export const TARGETS = { orders: 39, avg: 50, late: 0.10, reply: 5 };

const r2 = x => Math.round(x * 100) / 100;
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const num = v => { if (typeof v === "number") return v; const n = Number(String(v ?? "").replace(/[٬,]/g, "").replace("٫", ".")); return v === "" || v == null || !Number.isFinite(n) ? null : n; };

// «مبيعات_التطبيقات» rows → {platform, from, to, orders, sales}; daily rows say "2026-11-10" or "2026-11-10 إلى 2026-11-10"
export function parseApps(rows) {
  const out = [];
  for (const r of rows || []) {
    const m = String(r[7] ?? "").match(/(\d{4}-\d\d-\d\d)(?:\s*إلى\s*(\d{4}-\d\d-\d\d))?/);
    const sales = num(r[3]);
    if (!m || sales == null || !PLATFORMS.includes(String(r[1] || "").trim())) continue;
    out.push({ platform: String(r[1]).trim(), from: m[1], to: m[2] || m[1], orders: num(r[2]) || 0, sales });
  }
  return out;
}

// «محادثات_واتساب» rows → Map(date → {convs, ordered, median, noReply})
export function parseWa(rows) {
  const m = new Map();
  for (const r of rows || []) if (/^\d{4}-\d\d-\d\d$/.test(String(r[0] || ""))) m.set(r[0], { convs: num(r[2]), ordered: num(r[3]), median: num(r[6]), noReply: num(r[7]) });
  return m;
}

export function branchMonth(days, apps, today) {
  const yest = addDays(today, -1), mStart = yest.slice(0, 8) + "01";
  const last = {};
  for (const p of PLATFORMS) { const ends = apps.filter(a => a.platform === p).map(a => a.to); last[p] = ends.length ? ends.sort().pop() : null; }
  const lasts = PLATFORMS.map(p => last[p]);
  const completeTo = lasts.includes(null) ? null : [...lasts, yest].sort()[0];
  const direct = d => { const x = days.find(y => y.d === d); return x ? Number(x.sales) || 0 : 0; };
  let cDays = 0, cDirect = 0, cApps = 0, oDays = 0, oDirect = 0;
  for (let d = mStart; d <= yest; d = addDays(d, 1)) {
    if (completeTo && d <= completeTo) { cDays++; cDirect += direct(d); } else { oDays++; oDirect += direct(d); }
  }
  if (completeTo && completeTo >= mStart) for (const a of apps) if (a.from >= mStart && a.to <= completeTo) cApps += a.sales;
  const avg = cDays ? r2((cDirect + cApps) / cDays) : null;
  return {
    month: mStart.slice(0, 7), target: BRANCH_TARGET, completeTo: completeTo && completeTo >= mStart ? completeTo : null,
    completeDays: cDays, avg, gap: avg == null ? null : r2(BRANCH_TARGET - avg), appsShare: cDirect + cApps ? r2(cApps / (cDirect + cApps)) : null,
    openDays: oDays, openDirectAvg: oDays ? r2(oDirect / oDays) : null,
    missing: PLATFORMS.filter(p => !last[p] || last[p] < yest).map(p => ({ platform: p, last: last[p], from: last[p] ? addDays(last[p], 1) : mStart })),
  };
}

// the last closed operating day (yesterday) against the targets, with the 7-day average beside it
export function lastDay(days, apps, wa, today) {
  const d = addDays(today, -1), from7 = addDays(d, -6);
  const x = days.find(y => y.d === d);
  if (!x) return null;
  const w7 = days.filter(y => y.d >= from7 && y.d <= d);
  const sum = (arr, k) => arr.reduce((s, y) => s + (Number(y[k]) || 0), 0);
  const late = y => (Number(y.lateOut) || 0) + (Number(y.latePrep) || 0);
  const ord7 = sum(w7, "priced"), sales7 = sum(w7, "sales"), all7 = sum(w7, "orders"), late7 = w7.reduce((s, y) => s + late(y), 0);
  const known = x.keys.length, repeat = x.keys.filter(([, f]) => f < d).length;
  const appRows = apps.filter(a => a.from === d && a.to === d);
  const w = wa.get(d) || null;
  const waMissing = [];
  for (let q = from7; q <= d; q = addDays(q, 1)) if (!wa.has(q)) waMissing.push(q);
  return {
    d, day: x.day, direct: { sales: x.sales, priced: x.priced, orders: x.orders },
    apps: PLATFORMS.map(p => { const r = appRows.filter(a => a.platform === p); return { platform: p, written: r.length > 0, sales: r2(r.reduce((s, a) => s + a.sales, 0)), orders: r.reduce((s, a) => s + a.orders, 0) }; }),
    orders: { v: x.priced, t: TARGETS.orders, avg7: r2(ord7 / Math.max(1, w7.length)) },
    avg: { v: x.priced ? r2(x.sales / x.priced) : null, t: TARGETS.avg, avg7: ord7 ? r2(sales7 / ord7) : null },
    late: { v: x.orders ? r2(late(x) / x.orders) : null, n: late(x), of: x.orders, out: x.lateOut, prep: x.latePrep, t: TARGETS.late, avg7: all7 ? r2(late7 / all7) : null },
    reply: w ? { v: w.median, t: TARGETS.reply, noReply: w.noReply } : null,
    conv: w && w.convs ? { v: r2(w.ordered / w.convs), ordered: w.ordered, convs: w.convs } : null,
    cancelled: { n: x.cancelled, value: x.cancelledValue, share: x.sales ? r2(x.cancelledValue / x.sales) : null },
    waste: x.waste,
    repeat: { known, repeat, share: known ? r2(repeat / known) : null },
    waMissing,
  };
}

// chart series (Hassan 2026-11-30: «حشو بيانات بدون رسوم»): the month's days as bars (direct + apps known per day),
// and the last 14 closed days for each indicator's trend line. Apps written as a multi-day total are not spread over days.
export function series(days, apps, wa, today, completeTo) {
  const yest = addDays(today, -1), mStart = yest.slice(0, 8) + "01", from14 = addDays(yest, -13);
  const dayOf = d => days.find(y => y.d === d);
  const month = [];
  for (let d = mStart; d <= yest; d = addDays(d, 1)) {
    const x = dayOf(d), daily = apps.filter(a => a.from === d && a.to === d);
    month.push({ d, direct: x ? Number(x.sales) || 0 : 0, apps: completeTo && d <= completeTo ? r2(daily.reduce((s, a) => s + a.sales, 0)) : null });
  }
  const lumps = apps.filter(a => a.from !== a.to && a.from >= mStart && a.to <= yest).map(a => ({ platform: a.platform, from: a.from, to: a.to, sales: a.sales }));
  const trend = [];
  for (let d = from14; d <= yest; d = addDays(d, 1)) {
    const x = dayOf(d), w = wa.get(d);
    if (!x) { trend.push({ d }); continue; }
    const late = (Number(x.lateOut) || 0) + (Number(x.latePrep) || 0), known = x.keys.length;
    trend.push({ d, orders: x.priced, avg: x.priced ? r2(x.sales / x.priced) : null, late: x.orders ? r2(late / x.orders) : null,
      reply: w ? w.median : null, conv: w && w.convs ? r2(w.ordered / w.convs) : null,
      cancelled: x.cancelledValue, waste: x.waste, repeat: known ? r2(x.keys.filter(([, f]) => f < d).length / known) : null });
  }
  return { month, lumps, trend };
}

// green / amber / red for a target indicator: the day alone never makes a decision; the 7-day average decides
export function status(v, avg7, t, lowerIsBetter) {
  if (v == null) return "none";
  const ok = x => x != null && (lowerIsBetter ? x <= t : x >= t);
  return ok(v) ? "ok" : ok(avg7) ? "warn" : "bad";
}
