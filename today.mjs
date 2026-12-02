// «صورة اليوم» for /admin (Hassan 2026-12-02: «يظهر أعلى صنف مبيعًا في نفس اليوم، المشاكل في ذلك اليوم أو اللخبطة أو التأخير؛ لا أهتم للأسبوع»).
// One operating day: what sold most, and every order that went wrong — late, cancelled/returned, or muddled — with its number,
// so Hassan can ask about that order by name. Facts only; no cause is guessed.
const APPS = ["hunger", "keeta", "ninja", "chefz"];
const LIVE = ["new", "prep", "ready", "out", "done"];
const SRC = { shop: "المحل", call: "اتصال", wa: "واتساب", web: "الموقع", hunger: "هنقرستيشن", keeta: "كيتا", ninja: "نينجا", chefz: "ذا شفز" };
const hhmm = ms => ms ? new Date(Number(ms) + 3 * 3600e3).toISOString().slice(11, 16) : "";
const mins = ms => Math.round(ms / 60e3);

// "2 × كب بيتزا 28 قطعة (مارقريتا) — 94 ريال" → product (menu name when it matches), boxes, value
export function itemsOf(items, products = []) {
  const names = products.map(p => p.name).filter(Boolean).sort((a, b) => b.length - a.length);
  const out = [];
  for (const raw of String(items || "").split("\n")) {
    const t = raw.replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).trim();
    const m = t.match(/^(\d+)\s*×\s*(.+?)(?:\s*—\s*([\d.]+)\s*ريال.*)?$/);
    if (!m) continue;
    const text = m[2].replace(/\s*\(.*?\)\s*/g, " ").replace(/\s*—.*$/, "").replace(/\s+/g, " ").trim();
    const p = names.find(n => text.startsWith(n));
    out.push({ product: p || text, qty: +m[1], value: m[3] ? +m[3] : null, priced: !!m[3] });
  }
  return out;
}

// pure (tested): orders + their status events + returns → top items and problems
export function picture(orders, events, rw, products, now = Date.now()) {
  const evBy = new Map();
  for (const e of events) { const k = String(e.order_id); if (!evBy.has(k)) evBy.set(k, []); evBy.get(k).push(e); }
  const top = new Map();
  const late = [], gone = [], mess = [];
  for (const o of orders) {
    const ev = (evBy.get(String(o.id)) || []).sort((a, b) => Number(a.at) - Number(b.at));
    const st = ev.filter(e => e.kind === "status");
    const at = s => { const e = st.find(x => x.to_status === s); return e ? Number(e.at) : null; };
    const label = `#${o.num}`, src = SRC[o.source] || o.source;
    if (o.status === "cancelled") { gone.push({ num: o.num, text: `${label} ${src} ملغي${o.total != null ? ` (${Math.round(o.total)} ريال)` : ""}${o.cancel_reason ? `: ${o.cancel_reason}` : ": بدون سبب"}` }); continue; }
    if (!LIVE.includes(o.status)) continue;
    if (!APPS.includes(o.source)) for (const l of itemsOf(o.items, products)) {
      const x = top.get(l.product) || { product: l.product, qty: 0, value: 0 };
      x.qty += l.qty; x.value += l.value || 0; top.set(l.product, x);
    }
    // late: our delivery leaves after (due − travel), anything else is ready after due — the same rule as «الملخص_التنفيذي»
    const ourDel = o.type === "del" && !APPS.includes(o.source);
    const goal = Number(o.due) - (ourDel ? (Number(o.travel_min) || 15) * 60e3 : 0);
    const done = at(ourDel ? "out" : "ready");
    if (done && done - goal >= 60e3) {
      const ready = at("ready"), out = at("out");
      const wait = ourDel && ready && out && out - ready >= 5 * 60e3 ? `، جهز ${hhmm(ready)} وانتظر المندوب ${mins(out - ready)} د` : "";
      const tight = o.created && goal - Number(o.created) < 20 * 60e3 ? "، موعده كان قريب من دخوله" : "";
      late.push({ num: o.num, m: mins(done - goal), text: `${label} ${src} ${ourDel ? "خرج" : "جهز"} متأخر ${mins(done - goal)} د${wait}${tight}` });
    } else if (!done && ["new", "prep"].includes(o.status) && now - goal >= 60e3 && !APPS.includes(o.source)) {
      late.push({ num: o.num, m: mins(now - goal), text: `${label} ${src} متأخر الحين ${mins(now - goal)} د وما ${ourDel ? "خرج" : "جهز"}` });
    }
    // muddle: things the shop had to redo or left unclear
    const prepAt = at("prep");
    const edits = ev.filter(e => e.kind === "edited" && prepAt && Number(e.at) > prepAt).length;
    if (edits) mess.push({ num: o.num, text: `${label} تعدّلت أصنافه بعد بدء التحضير${edits > 1 ? ` (${edits} مرات)` : ""}` });
    const back = st.some((e, i) => i && ["ready", "out", "done"].includes(st[i - 1].to_status) && ["new", "prep"].includes(e.to_status));
    if (back) mess.push({ num: o.num, text: `${label} رجع من جاهز إلى تحضير` });
    if (/⚠\s*ناقص/.test(o.note || "")) mess.push({ num: o.num, text: `${label} ناقصه معلومة: ${String(o.note).match(/⚠\s*ناقص:?\s*([^·\n]*)/)[1].trim() || "غير محددة"}` });
    if (/صُحّح الإجمالي/.test(o.note || "")) mess.push({ num: o.num, text: `${label} إجماليه كان غلط وتصحّح تلقائيًا` });
    if (!APPS.includes(o.source) && itemsOf(o.items, products).some(l => !l.priced)) mess.push({ num: o.num, text: `${label} فيه صنف بدون سعر` });
    if (!APPS.includes(o.source) && o.status === "done" && !o.pay) mess.push({ num: o.num, text: `${label} انقفل بدون طريقة دفع` });
    if (["prep", "ready"].includes(o.status) && now - Number(o.due) > 2 * 3600e3) mess.push({ num: o.num, text: `${label} مفتوح من ${hhmm(o.due)} وما انقفل` });
  }
  for (const r of rw) if (r.kind === "return") gone.push({ num: null, text: `مرتجع ${Math.round(Number(r.amount) || 0)} ريال${r.reason ? `: ${r.reason}` : ""}` });
  const topList = [...top.values()].sort((a, b) => b.value - a.value || b.qty - a.qty);
  return { top: topList.slice(0, 5), topTotal: Math.round(topList.reduce((s, x) => s + x.value, 0)), late: late.sort((a, b) => b.m - a.m), gone, mess };
}

export async function dayPicture(pool, day, products, now = Date.now()) {
  const q = (sql, p) => pool.query(sql, p).then(r => r.rows).catch(() => []);
  const orders = await q(`SELECT id, num, source, type, status, total, items, note, due, travel_min, created, pay, cancel_reason
    FROM orders WHERE op_day=$1 AND status NOT IN ('pending','dismissed') ORDER BY num`, [day]);
  const ids = orders.map(o => o.id);
  const events = ids.length ? await q("SELECT order_id, kind, to_status, at FROM order_events WHERE order_id = ANY($1)", [ids]) : [];
  const rw = await q("SELECT kind, amount, reason FROM returns_waste WHERE op_day=$1", [day]);
  return { d: day, orders: orders.filter(o => LIVE.includes(o.status)).length, ...picture(orders, events, rw, products, now) };
}
