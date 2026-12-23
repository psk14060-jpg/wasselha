// The WhatsApp text for a website order whose customer never sent the confirmation (Hassan 2026-12-23: «أريدها لأي طلب لا يكتمل»).
// Built into the board: «راسله بالواتساب» opens the chat with it written; the staff press send. The order number in it ties the
// customer's later answer to this order (approval in wa.mjs). day: «اليوم / بكرة / الخميس 25/12» · min: the delivery minimum for a known fee
export function webReminder(o, day, clock, min, late) {
  const del = o.type === "del", fee = Number(o.deliveryFee) || 0, known = o.deliveryFee != null && !(fee === 0 && !/مجاني/.test(o.area || ""));
  const area = String(o.area || "").replace(/^📍\s*/, "").replace(/\s*\(.*\)\s*$/, "").trim();
  const items = String(o.items || "").split("\n").map(x => x.trim()).filter(Boolean).map(x => "• " + x);
  const sub = o.total == null ? null : Number(o.total) - (del ? fee : 0), gap = del && known && min && sub != null && sub < min ? min - sub : 0;
  return [
    `السلام عليكم${o.name ? " " + String(o.name).trim() : ""}، معك مينيقيش 🌿`, "",
    "وصلنا طلبك من الموقع، وباقي تأكيدك عشان نعتمده ونبدأ تجهيزه:", "",
    `رقم الطلب: ${o.ref}`, ...items,
    del ? `التوصيل: ${area || "حسب موقعك"}` : "الاستلام: من المحل، حي النايفية",
    late ? "" : `الموعد: ${day} ${clock}`,
    o.total == null ? "" : `الإجمالي: ${Number(o.total)} ريال${!del ? "" : !known ? " + رسوم التوصيل حسب موقعك" : fee ? ` (منها ${fee} رسوم التوصيل)` : " (التوصيل مجاني)"}`, "",
    ...(gap ? [`الحد الأدنى للتوصيل لمنطقتك ${min} ريال، باقي لك ${gap} ريال، أو تقدر تستلمه من المحل.`, ""] : []),
    `إذا التفاصيل صحيحة رد علينا بكلمة «أكّد»${del ? " وأرسل لنا موقعك" : ""}${late ? "، واكتب الوقت اللي يناسبك" : ""}. ولو حاب تعدّل شي، اكتبه لنا هنا.`, "",
    "سعداء بخدمتك 🤍",
  ].filter((l, i, a) => l !== "" || (a[i - 1] !== "" && i > 0)).join("\n");
}
