// The WhatsApp text for a website order whose customer never sent the confirmation (Hassan 2026-12-23: «أريدها لأي طلب لا يكتمل», then
// «أساليب التسويق تطبق على أي طلب معلق»). Built into the board: «راسله بالواتساب» opens the chat with it written; the staff press send.
// The order number in it ties the customer's answer to this order, and a reply «1» / «2» / «3» is applied at approval (reminderChoice, wa.mjs).
// Rules of the text: a real suggestion that completes the order (sweet with savoury), pieces before price, the delivery minimum after the
// suggestion, one easy answer. No discount, no invented urgency or claims.
export const FAR_UNLISTED = [[/الحرس/, 20]]; // delivery fee of areas the website does not list (last two orders there: 20; minimum 80, Hassan 2026-12-23)
export const reminderFee = o => {
  const fee = Number(o.deliveryFee) || 0;
  if (fee > 0 || (o.deliveryFee != null && /مجاني/.test(o.area || ""))) return fee;
  const far = FAR_UNLISTED.find(([r]) => r.test(o.area || "")); return far ? far[1] : null;
};
const reminderPieces = l => { const m = String(l).replace(/—.*$/, "").match(/^(\d+)\s*×.*?(\d+)\s*(?:قطع|حب)/); return m ? +m[1] * +m[2] : null; };
// two additions from the menu: what the order lacks; with a gap to the minimum, the smallest size that closes it
export function reminderPicks(items, products, gap) {
  const t = String(items || ""), sweet = /كباجي|نوتيلا|كراميل|تشكيلة 115/.test(t), savoury = /بيتزا|فطائر|فطاير|قوارب|مناقيش|سمبوسة|الحشوات|تشكيلة/.test(t);
  const want = !sweet ? ["kabajiSugar", "miniSugar"] : !savoury ? ["cupPizza", "triangles"] : ["triangles", "boats18", "kabajiSugar", "miniSugar", "cupPizza"];
  const why = !sweet ? "طلبك كله مالح، وش رأيك تكمّله بحلا؟" : !savoury ? "طلبك كله حلا، وش رأيك تضيف له شي مالح؟" : "وش رأيك تزيد التنويع في طلبك؟";
  const list = [];
  for (const id of want) {
    const p = (products || []).find(x => x.id === id); if (!p || !p.variants?.length || (sweet && savoury && t.includes(p.name))) continue;
    const vs = p.variants.slice().sort((a, b) => a.price - b.price), v = vs.find(x => x.price >= gap) || vs[vs.length - 1], qty = gap ? Math.ceil(gap / v.price) : 1;
    if (qty <= 3) list.push({ qty, name: p.name, tag: v.tag, price: v.price * qty });
  }
  if (!gap) list.sort((a, b) => a.price - b.price);
  return { why, list: list.slice(0, 2) };
}
export function webReminder(o, day, clock, min, late, products) {
  const del = o.type === "del", fee = del ? reminderFee(o) : 0;
  const area = String(o.area || "").replace(/^📍\s*/, "").replace(/\s*\(.*\)\s*$/, "").trim();
  const lines = String(o.items || "").split("\n").map(x => x.trim()).filter(Boolean);
  const sub = o.total == null ? null : Number(o.total) - (del ? Number(o.deliveryFee) || 0 : 0), gap = del && fee != null && min && sub != null && sub < min ? min - sub : 0;
  const { why, list } = sub == null ? { list: [] } : reminderPicks(o.items, products, gap);
  const have = lines.map(reminderPieces), pcs = have.length && have.every(n => n) ? have.reduce((a, b) => a + b, 0) : null;
  const emoji = ["1️⃣", "2️⃣", "3️⃣"];
  const opts = list.map((p, i) => { const add = reminderPieces(`${p.qty} × ${p.name} ${p.tag}`), tot = sub + p.price;
    return `${emoji[i]} ${p.qty > 1 ? p.qty + " × " : ""}${p.name}، ${p.tag} بـ ${p.price} ريال${i === 0 && /كباجي جبن/.test(p.name) ? " ⭐" : ""}\nيصير طلبك ${pcs && add ? (pcs + add) + " قطعة " : ""}بـ ${tot} ريال${fee ? `، و${tot + fee} مع التوصيل` : ""}`; });
  const pick = gap && opts.length ? `${emoji[opts.length]} استلام من المحل في حي النايفية، طلبك كما هو بـ ${sub} ريال` : "";
  const n = opts.length + (pick ? 1 : 0);
  return [
    `السلام عليكم${o.name ? " " + String(o.name).trim() : ""}، معك مينيقيش 🌿`, "",
    "وصلنا طلبك من الموقع، وباقي تأكيدك عشان نبدأ تجهيزه:", "",
    `رقم الطلب: ${o.ref}`, ...lines.map(x => "• " + x),
    del ? `التوصيل: ${area || "حسب موقعك"}` : "الاستلام: من المحل، حي النايفية",
    late ? "" : `الموعد: ${day} ${clock}`,
    sub == null ? "" : !del ? `الإجمالي: ${sub} ريال` : fee == null ? `الإجمالي: ${sub} ريال + رسوم التوصيل حسب موقعك` : fee ? `الإجمالي: ${sub} ريال + رسوم التوصيل ${fee} ريال` : `الإجمالي: ${sub} ريال (التوصيل مجاني)`, "",
    ...(opts.length ? [`${why} نرشح لك:`, "", ...opts.flatMap(x => [x, ""])] : []),
    ...(pick ? [pick, "", `وبأي إضافة منها يكتمل حد التوصيل لمنطقتك (${min} ريال)${fee ? `، ورسوم التوصيل نفسها ما تزيد` : ""}.`, ""]
      : gap ? [`حد التوصيل لمنطقتك ${min} ريال وباقي لك ${gap} ريال، أو تقدر تستلمه من المحل.`, ""] : []),
    (pick ? `وش نجهز لك؟ رد علينا بالرقم (${Array.from({ length: n }, (_, i) => i + 1).join(" أو ")})` : `لطلبك كما هو رد بكلمة «أكّد»${n ? "، وللإضافة رد برقمها" : ""}`)
      + (del ? (pick ? "، وإذا توصيل أرسل لنا موقعك" : "، وأرسل لنا موقعك") : "") + (late ? "، واكتب الوقت اللي يناسبك" : "") + ".", "",
    "سعداء بخدمتك 🤍",
  ].filter((l, i, a) => l !== "" || (i > 0 && a[i - 1] !== "")).join("\n");
}
// the customer's answer to that text → { line, price } · { pickup } · null, and the delivery fee the text stated
export function reminderChoice(sent, replies) {
  const feeM = String(sent).match(/\+ رسوم التوصيل (\d+(?:\.\d+)?) ريال/), out = { fee: feeM ? +feeM[1] : null };
  const num = s => { const t = String(s).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[\ufe0f\u20e3.،!]/g, "").replace(/[أإ]/g, "ا").trim();
    const m = t.match(/^(?:ابي|ابغى|اختار|تمام|طيب)?\s*(?:ال)?(?:خيار|رقم)?\s*(1|2|3|الاول|الثاني|الثالث)(?:\s*(?:لو سمحت|لو سمحتي|من فضلك|الله يعطيك العافيه|شكرا|تمام))?$/);
    return m ? { "1": 1, "2": 2, "3": 3, "الاول": 1, "الثاني": 2, "الثالث": 3 }[m[1]] : null; };
  const picked = (replies || []).map((r, i) => [num(r), i]).filter(([n]) => n).pop();
  if (!picked) return out;
  // «1» then «لا خليها 2»: a person reads it, nothing is guessed
  if (replies.slice(picked[1] + 1).some(r => /(?:^|\s)(?:لا|بدل|بدله|غير|غيره|خله|خلها|خليها|خليه)(?=\s|$)/.test(r))) return { ...out, unclear: true };
  const l = String(sent).split("\n").find(x => x.startsWith(picked[0] + "\ufe0f\u20e3")); if (!l) return out;
  out.reply = picked[1];
  if (/استلام من المحل/.test(l)) return { ...out, pickup: true };
  const m = l.match(/^\d\ufe0f\u20e3 (?:(\d+) × )?(.+)، (.+?) بـ (\d+(?:\.\d+)?) ريال/); if (!m) return out;
  return { ...out, line: `${m[1] || 1} × ${m[2]} ${m[3]} — ${m[4]} ريال`, price: +m[4] };
}
