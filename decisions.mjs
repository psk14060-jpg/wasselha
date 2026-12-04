// /admin decision indicators (Hassan approved 2026-11-30 after the executive's review of the two real closes).
// First line: the branch's average daily sales this month (direct + apps) against 3,000, from COMPLETE days only.
// A day is complete when every active app platform has its statement written through that day; a platform's days before
// its last written day with no row count as zero sales (flagged on the page). Then the last closed day: each indicator with
// its target, the 7-day average, and «أول ما يُفحص» — a hypothesis to check, never a cause.
export const BRANCH_TARGET = 3000; // ⚠️ VAT inclusion not yet confirmed by Hassan
export const PLATFORMS = ["هنقرستيشن", "ذا شفز"]; // Keeta and Ninja stopped mid-October 2026
export const TARGETS = { orders: 39, avg: 50, late: 0.10, reply: 5, branch: 3000 };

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
    out.push({ platform: String(r[1]).trim(), from: m[1], to: m[2] || m[1], orders: num(r[2]) || 0, ordersKnown: num(r[2]) != null, sales }); // ordersKnown: a statement with an amount and no count (/admin2 shows «غير متوفر»)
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
  // the last 7 closed days (direct + apps), only when the statements cover them: is the branch on target NOW
  const f7 = addDays(yest, -6);
  let pace7 = null;
  if (completeTo && completeTo >= yest) {
    let dsum = 0; for (let d = f7; d <= yest; d = addDays(d, 1)) dsum += direct(d);
    const asum = apps.filter(a => a.from >= f7 && a.to <= yest).reduce((t, a) => t + a.sales, 0);
    pace7 = r2((dsum + asum) / 7);
  }
  return {
    month: mStart.slice(0, 7), target: BRANCH_TARGET, completeTo: completeTo && completeTo >= mStart ? completeTo : null,
    completeDays: cDays, avg, pace7, gap: avg == null ? null : r2(BRANCH_TARGET - avg), appsShare: cDirect + cApps ? r2(cApps / (cDirect + cApps)) : null,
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

// ---------- the focused screen (Hassan 2026-12-01: «مزدحمة… نريد شاشة مركزة تساعدني على اتخاذ القرار») ----------
// The basis is the last 7 closed days (a single day never decides), compared with the 7 before.
export function week7(days, wa, today) {
  const yest = addDays(today, -1);
  const span = (from, to) => {
    const ds = days.filter(y => y.d >= from && y.d <= to);
    const sum = k => ds.reduce((s, y) => s + (Number(y[k]) || 0), 0);
    const priced = sum("priced"), sales = sum("sales"), orders = sum("orders"), out = sum("lateOut"), prep = sum("latePrep");
    const rep = []; for (let q = from; q <= to; q = addDays(q, 1)) { const w = wa.get(q); if (w && w.median != null) rep.push(w.median); }
    return { days: ds.length, orders: ds.length ? r2(priced / ds.length) : null, avg: priced ? r2(sales / priced) : null,
      late: orders ? r2((out + prep) / orders) : null, lateOut: out, latePrep: prep, lateN: out + prep, all: orders,
      reply: rep.length ? r2(rep.reduce((a, b) => a + b, 0) / rep.length) : null };
  };
  return { cur: span(addDays(yest, -6), yest), prev: span(addDays(yest, -13), addDays(yest, -7)), to: yest };
}

// at most 3 decisions, the most urgent first; each says what is wrong (with its number), what to decide, and who acts
export function decide({ branch, w, drawer, drawerStarted, targets = TARGETS }) {
  const c = w.cur, cards = [];
  const fmt = n => Math.round(n).toLocaleString("en-US");
  if (branch.missing.length) cards.push({ level: "bad", title: "ما نعرف هل الفرع على الهدف",
    why: `كشوف ${branch.missing.map(m => m.platform).join(" و")} ناقصة من ${branch.missing.map(m => m.from.slice(8) + "/" + m.from.slice(5, 7)).join(" و")}، فرقم الفرع واقف عند ${branch.completeTo ? branch.completeTo.slice(8) + "/" + branch.completeTo.slice(5, 7) : "بداية الشهر"}.`,
    act: "حدد من يكتب كشوف التطبيقات كل يوم، وإلى أي ساعة.", owner: "حسن" });
  if (drawer && drawer.count == null && drawerStarted) cards.push({ level: "warn", title: "الدرج ما انعدّ أمس",
    why: "بدون العدّ ما نعرف هل الكاش كامل.", act: "الكاشير يعدّ الدرج الليلة من «⋯ ← الدرج».", owner: "التشغيل" });
  else if (drawer && drawer.diff != null && Math.abs(drawer.diff) >= 20) cards.push({ level: Math.abs(drawer.diff) >= 100 ? "bad" : "warn",
    title: `${drawer.diff < 0 ? "نقص" : "زيادة"} ${fmt(Math.abs(drawer.diff))} ريال في الدرج أمس`,
    why: `العدّ ${fmt(drawer.count)} والمفروض ${fmt(drawer.expected)} (كاش الطلبات ${fmt(drawer.cash)}، مشتريات ${fmt(drawer.purchases)}، سحب ${fmt(drawer.withdrawals)}).`,
    act: "اسأل الكاشير عن السبب قبل بداية وردية اليوم.", owner: "التشغيل" });
  if (c.late != null && c.late > targets.late) {
    const exit = c.lateOut >= c.latePrep;
    cards.push({ level: c.late > targets.late * 1.5 ? "bad" : "warn", title: `التأخير ${Math.round(c.late * 100)}٪ في آخر 7 أيام`,
      why: `${c.lateN} من ${c.all} طلب، الهدف 10٪ أو أقل. ${exit ? `أغلبه توصيل خرج بعد وقته (${c.lateOut})` : `أغلبه استلام جهز بعد وقته (${c.latePrep})`}.`,
      act: exit ? "قرر: مندوب ثاني وقت الذروة، أو ما نقبل موعد توصيل أقرب من وقت التحضير والطريق." : "قرر: تجهيز مسبق قبل الذروة، أو عامل إضافي في ساعاتها.", owner: "التشغيل" });
  }
  const ordersLow = c.orders != null && c.orders < targets.orders, avgLow = c.avg != null && c.avg < targets.avg;
  if (ordersLow) cards.push({ level: "warn", title: `الطلبات ${c.orders.toFixed(1)} يوميًا، الهدف ${targets.orders}`,
    why: `متوسط آخر 7 أيام${w.prev.orders != null ? `، وكان ${w.prev.orders.toFixed(1)} في الأسبوع اللي قبله` : ""}.`,
    act: "قرر مع التسويق: رفع ميزانية الإعلان اللي يجيب طلبات، أو رسالة للعملاء المنقطعين.", owner: "التسويق" });
  if (avgLow) cards.push({ level: "warn", title: `متوسط الطلب ${c.avg.toFixed(1)} ريال، الهدف ${targets.avg}`,
    why: `آخر 7 أيام${w.prev.avg != null ? `، وكان ${w.prev.avg.toFixed(1)} قبلها` : ""}.`,
    act: "اعتمد عرض إضافة ثابت في الرد (مشروب أو بوكس أكبر).", owner: "التشغيل" });
  if (c.reply != null && c.reply > targets.reply) cards.push({ level: "warn", title: `أول رد في الواتساب ${c.reply.toFixed(1)} دقيقة`,
    why: "الهدف 5 دقائق أو أقل.", act: "حدد من يرد على الواتساب وقت الذروة.", owner: "التشغيل" });
  // the month's gap needs a decision only if the last 7 days are below target too (an early-month gap that is already closing does not)
  if (!branch.missing.length && branch.pace7 != null && branch.pace7 < targets.branch && !ordersLow && !avgLow) cards.push({ level: "warn",
    title: `الفرع ${fmt(branch.pace7)} ريال يوميًا في آخر 7 أيام`, why: `الهدف ${fmt(targets.branch)}. الطلبات المباشرة ومتوسطها على الهدف، فالنقص من التطبيقات.`,
    act: "راجع مع التسويق حضورنا في هنقرستيشن وذا شفز.", owner: "التسويق" });
  const rank = { bad: 0, warn: 1 };
  const tile = (key, v, t, low, unit, f) => {
    const p = w.prev[key], ok = v == null ? null : low ? v <= t : v >= t;
    return { key, v, t, unit, ok, trend: v != null && p != null && p !== 0 ? r2((v - p) / Math.abs(p)) : null, better: v != null && p != null ? (low ? v < p : v > p) : null, f };
  };
  return {
    cards: cards.sort((a, b) => rank[a.level] - rank[b.level]).slice(0, 3), more: Math.max(0, cards.length - 3),
    tiles: [tile("orders", c.orders, targets.orders, false, "طلب يوميًا"), tile("avg", c.avg, targets.avg, false, "ريال"),
      tile("late", c.late, targets.late, true, "تأخير"), tile("reply", c.reply, targets.reply, true, "دقيقة أول رد")],
  };
}
