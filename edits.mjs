// «تم تعديل الطلب» written by the shop in the customer's WhatsApp chat changes that customer's order on the board
// (Hassan 2026-12-22, after #1 of 2026-12-21 stayed at 14:30 while the customer had asked for 17:00).
// Pure parts, tested: what the phrase is, which order it means, and what changes. Only what the chat changed moves; the rest stays.
import { normItemLines, linesSum, unpricedLines } from "./itemlines.mjs";

export const EDIT = /تم\s*(?:ال)?تعديل\s*(?:على\s*)?(?:ال)?طلب(?:كم|ك|ه|ها)?/;
const latin = s => String(s || "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
const norm = t => String(t || "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();
export const bareArea = a => String(a || "").replace(/\s*\(.*\)\s*$/, "").trim();
const DAY = 864e5, OFF = 3 * 3600e3, CUT = 6 * 3600e3;          // Riyadh; the operating day turns at 6 am
export const opStart = ms => Math.floor((ms + OFF - CUT) / DAY) * DAY; // midnight (UTC-labelled) of the operating day
const clock = ms => { const d = new Date(ms + OFF), h = d.getUTCHours(); return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "ص" : "م"}`; };
const dayName = ms => { const d = new Date(opStart(ms)); return ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"][d.getUTCDay()] + " " + d.getUTCDate() + "/" + (d.getUTCMonth() + 1); };

// one open order in the chat = that one; several need «رقم N» / «#N» in the message (a bare number may be an hour)
export function pickTarget(orders, text) {
  const n = (latin(text).match(/(?:#|رقم)\s*(\d{1,4})/) || [])[1];
  if (n) { const o = orders.find(x => Number(x.num) === Number(n)); return o ? { order: o } : { why: `رقم ${n} مو من طلبات هذا العميل المفتوحة` }; }
  if (!orders.length) return { why: "ما له طلب معتمد مفتوح في اللوحة" };
  if (orders.length > 1) return { why: `له أكثر من طلب مفتوح (${orders.map(o => "#" + o.num).join(" و")})، اكتبوا «تم تعديل الطلب رقم …»` };
  return { order: orders[0] };
}

// A line that did not change keeps its exact text and price (an offer price, a line typed by hand); null = same items as before
export function mergeItems(before, after) {
  const key = l => norm(latin(l).replace(/^؟\s*/, "").replace(/\s*—.*$/, ""));
  const old = normItemLines(before).split("\n").filter(Boolean), left = old.slice();
  const lines = String(after || "").split("\n").filter(Boolean).map(l => {
    const i = left.findIndex(x => key(x) === key(l));
    return i < 0 ? l : left.splice(i, 1)[0];
  });
  if (!lines.length || (!left.length && lines.length === old.length)) return null;
  return lines.join("\n");
}

// o: the order's row · p: what the reader returned · built: priceOrder(p) · said: { day: operating day the customer named, type } · asap: due for «أقرب وقت»
export function planEdit(o, p, built, said, now, asap) {
  const set = {}, log = [], warn = [];
  const wasDue = Number(o.due), base = opStart(wasDue);
  // the day moves only when the customer's words name one; the reader alone naming another day is a warning
  const read = Number.isInteger(p.day) ? opStart(now) + p.day * DAY : null;
  const day = said.day != null && (read == null || read === said.day) ? said.day : base;
  if (day === base && ((said.day != null && said.day !== base) || (p.time && read != null && read !== base))) warn.push("راجع يوم الطلب");
  const mm = String(p.time || "").match(/^(\d{1,2}):(\d{2})$/);
  let due = wasDue + (day - base);
  if (p.time === "asap") due = asap;
  else if (mm) due = day + (+mm[1] * 60 + +mm[2] + (+mm[1] < 6 ? 1440 : 0)) * 60e3 - OFF;
  if (Math.abs(due - wasDue) >= 60e3) {
    if (due < now - 30 * 60e3) warn.push(`الوقت المطلوب فات (${clock(due)})`);
    else { const moved = opStart(due) !== base; set.due = due; log.push(`الوقت ${moved ? dayName(due) + " " : ""}${clock(due)} (كان ${moved ? dayName(wasDue) + " " : ""}${clock(wasDue)})`); }
  }
  const items = Array.isArray(p.items) && p.items.length ? mergeItems(o.items, built.items) : null;
  if (items) { set.items = items; log.push("الأصناف كانت: " + normItemLines(o.items).split("\n").map(l => l.replace(/\s*—.*$/, "")).join("، "));
    if (unpricedLines(items).length) warn.push("صنف بدون سعر"); }
  const oldFee = o.type === "del" ? Number(o.delivery_fee) || 0 : 0; let fee = oldFee;
  const type = said.type || (["del", "pick"].includes(p.type) ? p.type : o.type);
  if (type !== o.type) {
    set.type = type; log.push(type === "pick" ? "صار استلام (كان توصيل)" : "صار توصيل (كان استلام)");
    if (type === "pick") { set.area = ""; set.delivery_fee = null; fee = 0; }
  }
  if (type === "del" && p.area && norm(p.area) !== norm(bareArea(o.area)) && norm(bareArea(built.areaLabel)) !== norm(bareArea(o.area))) {
    set.area = built.areaLabel || String(p.area).slice(0, 80); set.delivery_fee = built.fee; fee = Number(built.fee) || 0;
    if (bareArea(o.area)) log.push(`الحي ${bareArea(set.area)} (كان ${bareArea(o.area)})`); else log.push("الحي " + bareArea(set.area));
    if (built.fee == null) warn.push("رسوم الحي غير معروفة");
  } else if (type === "del" && set.type && !bareArea(o.area)) { set.delivery_fee = null; warn.push("ناقص: الحي"); } // unknown fee, not free
  // the total moves by the difference, so a discount already in it stays
  const diff = (items ? linesSum(items) - linesSum(o.items) : 0) + fee - oldFee;
  if (diff && o.total != null) { set.total = Math.round((Number(o.total) + diff) * 100) / 100; log.push(`الإجمالي ${set.total} (كان ${Number(o.total)})`); }
  else if (o.total == null && items && linesSum(items) > 0) set.total = linesSum(items) + fee;
  return { set, log, warn, changed: Object.keys(set).length > 0 };
}

// the last change first (it replaces the note of an earlier one, order_events keeps the history); the old note stays after it
export function editNote(o, plan, extra) {
  const begun = { prep: "⚠ تعدّل بعد بدء التحضير", ready: "⚠ تعدّل بعد ما جهز", out: "⚠ تعدّل بعد ما خرج" }[o.status];
  const old = String(o.note || "").split(" · ").filter(x => x && !/^(✏️ من الواتساب:|⚠ تعدّل بعد)/.test(x.trim()) && !(plan.set.due && /^⚠ ناقص: الوقت$/.test(x.trim()))).join(" · ");
  return [begun, "✏️ من الواتساب: " + plan.log.join("، "), ...plan.warn.map(w => "⚠ " + w), extra, old].filter(Boolean).join(" · ").slice(0, 300);
}
