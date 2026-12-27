// WhatsApp intake: Meta Cloud API webhook payloads (direct, or forwarded by a coexistence provider).
// - A message that carries a website order number (MG-XXXXX) confirms that pending order automatically.
// - Other customer text is read by Claude; if it is an order, it becomes a "review and confirm" card.
// - Several messages from the same customer within 20 minutes update one card instead of creating many.

import { reminderChoice } from "./webremind.mjs";
import { EDIT, pickTarget, planEdit, editNote, opStart, bareArea } from "./edits.mjs";
import { recordAdMention } from "./admention.mjs";
import { getMenu } from "./menu.mjs";
import { customerLines } from "./gifts.mjs";
import { findPoint, applyLocation, findPlace, applyPlace } from "./location.mjs";
import { keyOf, notePing } from "./blacklist.mjs";
import { isCourier, courierDelivered } from "./courier.mjs";
import { onPurchaseMessage, download, isPurchaseSender } from "./purchases.mjs";
import { recentExamples, examplesText, placeUnknown } from "./reader.mjs";
import { subsidyFor } from "./subsidy.mjs";
import { nextReady, openOf, kitchenJobs } from "./capacity.mjs";
import { kitchenModel } from "./kitchenstats.mjs";

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
// the same message reader the board uses, for when Claude is unavailable
const { parseOrder } = new Function(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "src", "parser.js"), "utf8") + "\nreturn { parseOrder };")();

const MODEL = process.env.ANTHROPIC_MODEL || "claude-haiku-5-5";
// the order reader uses a stronger model: a wrong order costs far more than the few halalas per read
const READER_MODEL = process.env.READER_MODEL || "claude-sonnet-5-5";

const localPhone = waId => {
  const d = String(waId || "").replace(/\D/g, "");
  return d.startsWith("966") ? "0" + d.slice(3) : d;
};

export async function migrateWa(pool) {
  await pool.query(`
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS wa_from TEXT;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS raw_text TEXT;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS needs_review BOOLEAN NOT NULL DEFAULT FALSE;
    CREATE TABLE IF NOT EXISTS wa_messages (
      id TEXT PRIMARY KEY,
      wa_from TEXT,
      kind TEXT,
      body TEXT,
      at BIGINT NOT NULL,
      result TEXT
    );
    CREATE INDEX IF NOT EXISTS wa_messages_from_idx ON wa_messages (wa_from, at);
    ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS dir TEXT NOT NULL DEFAULT 'in';
  `);
}

const msgText = m => {
  if (m.type === "text") return m.text?.body || "";
  if (m.type === "button") return m.button?.text || "";
  if (m.type === "interactive") return m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || "";
  if (m.type === "image" || m.type === "video" || m.type === "document")
    return (m.type === "image" ? "[صورة]" : m.type === "video" ? "[فيديو]" : "[ملف]") + (m[m.type]?.caption ? " " + m[m.type].caption : "");
  if (m.type === "location" && m.location) {
    const l = m.location;
    return `[موقع] ${Number(l.latitude).toFixed(6)},${Number(l.longitude).toFixed(6)}${l.name || l.address ? " " + [l.name, l.address].filter(Boolean).join(" - ") : ""}`;
  }
  return "";
};

// Pull messages out of a webhook body: customer messages (dir "in") and, with coexistence,
// the replies the business sent from the WhatsApp Business app (smb_message_echoes, dir "out").
// `from` is always the customer's number, so one conversation shares one key.
// Diagnostic (2026-11-09, purchases group question): can the board download a WhatsApp image? Logs HTTP status only, keeps nothing.
const WA_TOKEN_NAMES = Object.keys(process.env).filter(k => /WA|WHATSAPP|META|GRAPH|FB/i.test(k));
console.log("wa-probe: env names " + (WA_TOKEN_NAMES.join(",") || "(none)"));
async function probeMedia(img, log) {
  try {
    const r = await fetch(img.url, { method: "GET", redirect: "manual" });
    log(`wa-probe: media without token status=${r.status} type=${r.headers.get("content-type")} len=${r.headers.get("content-length")} host=${new URL(img.url).host}`);
  } catch (e) { log("wa-probe: media fetch error " + e.message); }
}
export function extractMessages(body) {
  for (const e of body?.entry || []) for (const c of e.changes || []) if (c.field && !["messages", "smb_message_echoes"].includes(c.field)) console.log(`wa-probe: field ${c.field} keys=${Object.keys(c.value || {}).join(",")}`);
  const out = [];
  for (const entry of body?.entry || []) {
    for (const ch of entry?.changes || []) {
      const v = ch.value || {};
      if (!ch.field || ch.field === "messages") {
        const names = Object.fromEntries((v.contacts || []).map(c => [c.wa_id, c.profile?.name || ""]));
        for (const m of v.messages || []) {
          console.log(`wa-probe: in keys=${Object.keys(m).join(",")} value_keys=${Object.keys(v).join(",")}${m.group_id || m.group ? " GROUP" : ""}`);
          out.push({ id: m.id, from: m.from, name: names[m.from] || "", type: m.type, dir: "in", raw: m.type === "image" ? m.image : m.type === "document" ? m.document : undefined,
            text: String(msgText(m)).slice(0, 4000), ts: Number(m.timestamp) * 1000 || Date.now() });
        }
      } else if (ch.field === "smb_message_echoes") {
        console.log(`wa-probe: echo value_keys=${Object.keys(v).join(",")}`);
        for (const m of v.message_echoes || v.messages || []) {
          if (!m.to) continue;
          out.push({ id: m.id, from: m.to, name: "", type: m.type, dir: "out",
            text: String(msgText(m)).slice(0, 4000), ts: Number(m.timestamp) * 1000 || Date.now() });
        }
      }
    }
  }
  return out;
}

async function askClaude(apiKey, transcript, nowMs, previous, menu, examples = "", images = [], edit = null) {
  const MENU = menu.products.map(p => `${p.id} | ${p.name}${p.flavors.length ? " | حشوات: " + p.flavors.join("، ") : ""} | الأحجام: ` +
    p.variants.map(v => `«${v.tag}» ${v.price} ريال`).join("، ")).join("\n");
  const AREAS = menu.areas.map(a => a.name).join("، ");
  const riyadh = new Date(nowMs + 3 * 3600e3);
  const nowTxt = riyadh.toISOString().slice(0, 16).replace("T", " ") + " (" + ["الأحد","الإثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"][riyadh.getUTCDay()] + ")";
  const system = `أنت تقرأ محادثة واتساب بين عميل ومطعم مينيقيش للمعجنات في الهفوف. المحل اعتمد الطلب للتو برسالة مثل «تم اعتماد طلبك» أو «تم تأكيد الطلب»، ومهمتك استخراج الطلب الذي اعتُمد.
السطور التي تبدأ بـ [العميل] كتبها العميل، والتي تبدأ بـ [المحل] ردود المطعم.
الوقت الآن في الرياض: ${nowTxt}. ساعات الطلب من 3:30 عصرًا حتى 12:30 بعد منتصف الليل، فأي ساعة بلا ص/م تعني مساءً، و12 تعني منتصف الليل.
المنيو (المعرّف | الاسم | الأحجام):
${MENU}
أحياء التوصيل: ${AREAS}
${edit ? `تنبيه مهم: هذي ليست رسالة اعتماد. المحل كتب «تم تعديل الطلب»، يعني غيّر طلبًا موجودًا في اللوحة، ومهمتك استخراج التعديل فقط من الرسائل.
الطلب الحالي (#${edit.num}): ${edit.type === "del" ? "توصيل" + (edit.area ? " إلى " + edit.area : "") : "استلام"}، موعده ${edit.when}، أصنافه:
${edit.items}
اجعل is_change=true، وأي شي لم يتغير اتركه هكذا: time فارغ، type=unknown، area فارغ، items قائمة فارغة، note فارغ. day هو يوم التسليم بعد التعديل.
إذا تغيرت الأصناف (زيادة أو حذف أو استبدال) فاكتب في items الطلب كاملًا بعد التعديل، مع كل الأصناف القديمة الباقية؛ والسطر القديم الذي لا يطابق المنيو انسخه حرفيًا في text. إعادة ذكر العميل لنفس الأصناف ليست تعديلًا. السؤال الذي لم يستقر عليه الطرفان ليس تعديلًا.` : previous ? `ملاحظة: هذا العميل عنده طلب معتمد سابقًا (#${previous.num}) أصنافه: ${previous.items.replace(/\n/g, "، ")}. إذا كانت الرسائل الجديدة تعدّل ذلك الطلب أو تضيف عليه فاجعل is_change=true واكتب في items الطلب كاملًا بعد التعديل.` : ""}
سجّل الطلب بأداة save_order.
قواعد:
- العملاء يكتبون بالعامية وعلى عدة رسائل، ويسألون قبل أن يطلبوا. استخرج ما استقر عليه العميل في النهاية: إذا غيّر رأيه فخذ الأخير.
- رسالة الاعتماد من [المحل] هي المرجع الأقوى: إذا كتب فيها ملخصًا للأصناف أو الوقت فخذ به.
- items: لكل صنف id و tag مطابقين حرفيًا لما في المنيو أعلاه، و qty عدد البوكسات، و flavor الحشوة إن ذُكرت (وإلا ""). إذا طلب حشوتين لنفس الصنف فاجعل كل حشوة عنصرًا مستقلًا.
- «نوتيلا» وحدها تعني دائمًا كباجي نوتيلا: 10 أو 20 حبة = kabajiNutella، و35 حبة = miniNutella. وإذا قال «ميني» فهي miniNutella.
- «بوكس المشاركة» أو «المشاركة» = shareBox (عرض اليوم إن كان في المنيو).
- صور العميل مرفقة مرقّمة بنفس ترتيب [صورة 1] و[صورة 2] في المحادثة: اقرأها. غالبًا لقطة من المنيو أو الموقع أو طلب سابق؛ خذ منها الأصناف والأحجام والكميات الظاهرة، وما يقوله العميل في الكلام يغلب الصورة. إذا كانت [صورة] بدون رقم (لم تُرفق) أو الصورة غير واضحة ولم يتضح الصنف من الكلام، فلا تخمّن: اكتب في unclear «العميل طلب مثل الصورة — شوف الصورة في المحادثة».
- «سمبوسة» أو «سمبوسك» عند العملاء تعني الفطائر المثلثة (triangles)، حتى لو ذكر حشوة دجاج أو جبن أو قال «بالفرن»، إلا إذا قال «جنوبية» أو «مقلية» أو «بالبر» فهي السمبوسة الجنوبية (samosa). «سمبوسة مشكل 20» = فطائر مثلثة «20 قطعة» flavor=مشكل.
- المشروبات: «بيبسي، كولا، سفن، ميرندا، حمضيات، غازي» = softDrink (qty بعدد العلب)، و«ماء، موية، مويه» = water (qty بعدد القوارير).
- العدد قد يكون بالقطع: «10 بيتزا» = بيتزا بحجم «10 قطع» qty=1، و«20 فطاير» = فطائر مثلثة «20 قطعة» qty=1، و«40 فطاير» = «20 قطعة» qty=2.
- إذا كان عدد القطع غير موجود كحجم واحد فركّبه من الأحجام المتاحة ليساوي العدد بالضبط، بأقل عدد بوكسات: «30 كباجي» = حجم «20 قطعة» qty=1 + حجم «10 قطع» qty=1 (وليس 2 × 20)، و«50 فطاير» = «30 قطعة» + «20 قطعة». لا تقرّب للأعلى. إن تعذّر المجموع بالضبط فاكتب ذلك في unclear.
- إذا تعذّرت مطابقة صنف مع المنيو فاكتبه في text مختصرًا (اسم الصنف وعدده فقط) بدل id.
- items أصناف فقط: لا تضع فيها كلام الدفع (شبكة، سحب، تحويل) ولا الحشوات الزائدة ولا الأسئلة؛ طلبات التحضير مثل «حمّرها زيادة» تذهب إلى note.
- area: اسم الحي مطابقًا حرفيًا لقائمة الأحياء إن أمكن، وإلا كما قاله العميل.
- day: عدد الأيام من اليوم إلى يوم التسليم: 0 اليوم، 1 بكرة أو غدًا، ولحجز يوم محدد (مثل «الجمعة» أو «٦ نوفمبر») احسب الأيام من تاريخ اليوم أعلاه. type=del إذا طلب توصيل أو ذكر حيًا للتوصيل، وpick إذا قال استلام أو يمر يأخذه، وunknown إن لم يتضح.
- note: ملاحظة التحضير والدفع باختصار (مثل: حمّرها زيادة · الدفع شبكة عند الاستلام).
- unclear: ما ينقص فعلًا لتجهيز الطلب في أقل من 10 كلمات، أو فارغ. لا تشرح افتراضاتك.
- لا تخترع شيئًا لم يُذكر.${examples}`;
  const r = await fetch((process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com") + "/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    // a forced tool call: the answer always comes back as structured fields, never as prose
    // some models refuse a forced tool call: ask for it ("auto") and insist in the prompt; a reply without the call is retried
    body: JSON.stringify({ model: READER_MODEL, max_tokens: 1500, system: system + "\nيجب أن تكون إجابتك استدعاء أداة save_order فقط، بدون أي نص.", tools: [ORDER_TOOL], tool_choice: { type: "auto" },
      messages: [{ role: "user", content: images.length ? [...images.flatMap((im, i) => [{ type: "text", text: `صورة ${i + 1}:` }, { type: "image", source: { type: "base64", media_type: im.mime, data: im.b64 } }]), { type: "text", text: transcript }] : transcript }] }),
    signal: AbortSignal.timeout(images.length ? 60000 : 30000),
  });
  if (!r.ok) throw new Error("claude_http_" + r.status + " " + (await r.text()).slice(0, 200));
  const j = await r.json();
  const call = (j.content || []).find(c => c.type === "tool_use" && c.name === "save_order");
  if (!call || !call.input || !Array.isArray(call.input.items)) throw new Error("claude_no_order " + JSON.stringify(j.content || []).slice(0, 160));
  return call.input;
}
const ORDER_TOOL = {
  name: "save_order",
  description: "يسجّل الطلب المعتمد في لوحة المطبخ.",
  input_schema: {
    type: "object",
    properties: {
      is_change: { type: "boolean" },
      name: { type: "string" },
      type: { type: "string", enum: ["del", "pick", "unknown"] },
      area: { type: "string" },
      day: { type: "integer", minimum: 0, maximum: 60 },
      time: { type: "string", description: "HH:MM بنظام 24 ساعة، أو asap، أو فارغ إن لم يُذكر" },
      items: { type: "array", items: { type: "object", properties: {
        id: { type: "string", description: "معرّف الصنف من المنيو" }, tag: { type: "string", description: "الحجم حرفيًا من المنيو" },
        qty: { type: "integer", minimum: 1 }, flavor: { type: "string" },
        text: { type: "string", description: "فقط لصنف لا يطابق المنيو" } } } },
      note: { type: "string" },
      unclear: { type: "string" },
    },
    required: ["is_change", "type", "time", "items", "note", "unclear"],
  },
};

// "As soon as possible" (or no time said): pickup in 30 minutes; delivery after preparation plus the drive,
// using the same numbers as the board (25 min prep, the area's map minutes + 5 for the road; unknown area 20).
// «أقرب وقت»: the first moment a kitchen lane is free long enough for this order (measured prep times, capacity.mjs),
// after the orders already waiting or in preparation; plus the drive for a delivery
function asapDue(p, nowMs, menu, jobs) {
  const ready = nextReady(jobs || { oven: [], fry: [] }, nowMs, p?.itemsText || "", kitchenModel(), openOf(nowMs));
  if (!p || p.type !== "del") return ready;
  const norm = x => String(x || "").replace(/\s+/g, " ").trim();
  const a = menu && menu.areas.find(x => norm(x.name) === norm(p.area));
  const drive = a && a.minutes != null ? Math.ceil(a.minutes) + 5 : 20;
  return ready + drive * 60e3;
}
// what the kitchen is committed to today: orders waiting (to be ready by their time) or in preparation
export async function busyReady(pool, nowMs, menu) {
  const day = new Date(nowMs + 3 * 3600e3 - 6 * 3600e3).toISOString().slice(0, 10);
  const { rows } = await pool.query(`SELECT o.type, o.source, o.area, o.due, o.travel_min, o.status, o.items,
      (SELECT min(e.at) FROM order_events e WHERE e.order_id=o.id AND e.to_status='prep') AS prep_at
    FROM orders o WHERE o.op_day=$1 AND o.status IN ('new','prep')`, [day]);
  const norm = x => String(x || "").replace(/\s*\(.*\)\s*$/, "").replace(/\s+/g, " ").trim();
  return kitchenJobs(rows.map(o => {
    let readyAt = Number(o.due);
    if (o.type === "del" && !["chefz", "hunger", "keeta", "ninja"].includes(o.source)) {
      const a = menu && menu.areas.find(x => norm(x.name) === norm(o.area));
      readyAt -= (o.travel_min != null ? Number(o.travel_min) + 5 : a && a.minutes != null ? Math.ceil(a.minutes) + 5 : 20) * 60e3;
    }
    return { status: o.status, prepAt: o.prep_at == null ? null : Number(o.prep_at), readyAt, items: o.items };
  }), nowMs, kitchenModel());
}
function dueFromParsed(p, nowMs, menu, jobs) {
  const ahead = Math.max(0, Math.min(60, parseInt(p?.day, 10) || 0));
  if (ahead > 0 && (!p.time || p.time === "asap")) {
    const d = new Date(nowMs + 3 * 3600e3 - 6 * 3600e3);
    return { due: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + ahead, 16, 0) - 3 * 3600e3, timeKnown: false };
  }
  if (!p || !p.time || p.time === "asap") return { due: asapDue(p, nowMs, menu, jobs), timeKnown: p?.time === "asap" };
  const mm = String(p.time).match(/^(\d{1,2}):(\d{2})$/);
  if (!mm) return { due: asapDue(p, nowMs, menu, jobs), timeKnown: false };
  const h = +mm[1], mi = +mm[2];
  const opDay = new Date(nowMs + 3 * 3600e3 - 6 * 3600e3);          // Riyadh operating day
  let ms = Date.UTC(opDay.getUTCFullYear(), opDay.getUTCMonth(), opDay.getUTCDate() + Math.max(0, Math.min(60, parseInt(p.day, 10) || 0)), h, mi) - 3 * 3600e3;
  if (h * 60 + mi < 6 * 60) ms += 864e5;
  return { due: ms, timeKnown: true };
}

// approved chats with nothing to cook: shown on every board for an hour so someone opens the chat
const reviews = new Map();
function noteReview(from, phone, name, text) { reviews.set(from, { phone, name, text, at: Date.now() }); }
export function recentReviews() { const out = []; for (const [k, v] of reviews) { if (Date.now() - v.at > 3600e3) reviews.delete(k); else out.push(v); } return out; }

// The owner's approval phrase. Only a message from the business containing it turns a chat into a kitchen order.
export const APPROVAL = /تم\s*(ال)?([اأ]عتماد|تأكيد|تاكيد)\s*(ال)?طلب/;
const APPROVAL_WINDOW = 3 * 3600e3; // how far back a chat is read when it is approved
const SESSION_GAP = 90 * 60e3;      // a silence this long starts a new conversation

// Turn the reader's structured items into kitchen lines with prices from the live website menu,
// and add the delivery fee of the matched area.
const norm = t => String(t || "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();
function priceOrder(p, menu) {
  const lines = []; const missing = []; let sum = 0, unknown = 0;
  for (const it of (Array.isArray(p.items) ? p.items : []).slice(0, 30)) {
    if (it && typeof it === "object" && it.id) {
      const prod = menu.products.find(x => x.id === it.id);
      const v = prod && (prod.variants.find(x => x.tag === it.tag) || prod.variants.find(x => norm(x.tag) === norm(it.tag)) || (prod.variants.length === 1 ? prod.variants[0] : null));
      const qty = Math.max(1, Math.min(99, parseInt(it.qty, 10) || 1));
      const flavor = it.flavor ? ` (${String(it.flavor).slice(0, 30)})` : "";
      if (prod && v) { lines.push(`${qty} × ${prod.name} ${v.tag}${flavor} — ${v.price * qty} ريال`); sum += v.price * qty; continue; }
      if (prod) { lines.push(`${qty} × ${prod.name}${flavor} — ؟ (الحجم غير محدد)`); unknown++; missing.push("حجم " + prod.name); continue; }
    }
    const text = typeof it === "string" ? it : (it && (it.text || it.name)) || "";
    if (text) { lines.push(`؟ ${String(text).slice(0, 120)}`); unknown++; }
  }
  if (!lines.length) { lines.push("(راجع المحادثة)"); missing.push("الأصناف"); }
  else if (unknown && !missing.length) missing.push("صنف غير مطابق للمنيو");
  let fee = null, areaLabel = "";
  if (p.type === "del") {
    const a = menu.areas.find(x => norm(x.name) === norm(p.area)) || menu.areas.find(x => p.area && (norm(p.area).includes(norm(x.name)) || norm(x.name).includes(norm(p.area))));
    if (a) { fee = a.fee; areaLabel = `${a.name}${a.fee ? ` (توصيل ${a.fee} ر)` : " (توصيل مجاني)"}`; }
    else if (p.area) { areaLabel = String(p.area).slice(0, 80); missing.push("رسوم الحي"); }
    else missing.push("الحي");
  }
  return { items: lines.join("\n"), total: sum ? sum + (fee || 0) : null, fee, areaLabel, missing };
}

// Build the order from this customer's chat, triggered by the owner's approval message.
// The day the customer said in the chat ("بكرة", "الجمعة", "بعد بكرة", "اليوم"); the last mention wins. null if none.
const WEEKDAYS = [/الأحد|الاحد/, /الإثنين|الاثنين|الاثنينن/, /الثلاثاء|الثلاثا|الثلوث/, /الأربعاء|الاربعاء|الاربعا/, /الخميس/, /الجمعة|الجمعه|جمعة|جمعه/, /السبت/];
// Pickup or delivery from the customer's own last word on it (2026-11-06 #24: shop offered pickup, customer «تمام حطه استلام»,
// the reader kept delivery to a neighbourhood). The latest customer line that says one of them decides.
export function typeHint(lines) {
  const PICK = /(?:حط(?:ه|ها|و)?|خل(?:ه|يه|ها)|ابي|ابغى|ابغي|نبي|بكون|بيكون|يكون|خلاص|تمام)\s*(?:\S+\s+)?استلام|استلام\s*(?:من\s*المحل|ممتاز|احسن|افضل)|\bبستلم|بجي\s*(?:اخذه|آخذه|اخذها|استلم)|بمر\s*(?:عليكم|اخذه)|^\s*استلام\s*$/;
  const DEL = /(?:ابي(?:ه|ها)?|[اأ]بغ(?:ى|ي|اه|اها|يه)|نبي(?:ه)?|[اأ]ريد(?:ه|ها)?|حط(?:ه|ها)?|خل(?:ه|يه))\s*(?:\S+\s+)?توصيل|^\s*توصيل\s*$|وصلوه|وصّلوه|ارسلوه\s*(?:لي|على)/;
  let found = null;
  for (const raw of lines) { const t = String(raw || ""); if (PICK.test(t)) found = "pick"; else if (DEL.test(t)) found = "del"; }
  return found;
}

export function dayHint(lines, nowMs) {
  const today = new Date(nowMs + 3 * 3600e3 - 6 * 3600e3).getUTCDay();
  let found = null;
  for (const raw of lines) {
    const t = String(raw || "");
    const hits = [];
    const push = (re, d) => { const m = t.match(re); if (m) hits.push([m.index, d]); };
    push(/بعد\s*(?:بكرة|بكره|بكرا|بكرى|باكر|غد)/, 2);
    if (!/بعد\s*(?:بكرة|بكره|بكرا|بكرى|باكر|غد)/.test(t)) push(/بكرة|بكره|بكرا|بكرى|باكر|باچر|غدا|غداً|بالغد/, 1);
    push(/اليوم|الحين|الحين|الآن|الان/, 0);
    WEEKDAYS.forEach((re, wd) => push(re, (wd - today + 7) % 7));
    if (hits.length) found = hits.sort((a, b) => a[0] - b[0])[hits.length - 1][1];
  }
  return found;
}

// «سمبوسة» in a customer's mouth means the baked triangles; only fried / southern / whole-wheat means the southern samosa.
// The pieces asked for are rebuilt from the triangle sizes (30 pieces = one box of 30), with the fillings kept as one note.
// the reverse (Hassan 2026-11-12, #3): «30 سمبوسة جنوبية بر» was read as triangles 30 (45). Southern samosa only comes as
// 10 and 20: rebuild the asked pieces from those sizes (30 = 20 + 10).
// «بر» alone is the southern samosa's dough (#3: «30 حبه مكس بر عكاوي دجاج»); \b does not work on Arabic letters, so spaces are matched
const SOUTH = /جنوب|مقلي|مقليه|مقليّة|قلي|(?:^|[\s،,.])بر(?:$|[\s،,.])|بالبر|البر/;
function fixSouthern(p, customerText, menu) {
  if (!p || !Array.isArray(p.items) || !SOUTH.test(customerText)) return;
  const sam = menu.products.find(x => x.id === "samosa");
  const tri = p.items.filter(it => it && it.id === "triangles");
  if (!sam || !tri.length || /فطا[يئ]ر|مثلث/.test(customerText)) return; // he also asked for triangles: leave both
  const lat = String(customerText).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
  const asked = (lat.match(/(\d+)\s*(?:حبه|حبة|قطعه|قطعة|قطع|حبات)?\s*(?:سمبوس)/) || lat.match(/سمبوس\S*\s*(?:\S+\s*){0,3}?(\d+)/) || [])[1];
  const want = asked ? Number(asked) : tri.reduce((n, it) => n + (parseInt(String(it.tag), 10) || 10) * (parseInt(it.qty, 10) || 1), 0);
  const sizes = sam.variants.map(v => ({ v, n: parseInt(v.tag, 10) || 0 })).filter(x => x.n).sort((a, b) => b.n - a.n);
  const out = []; let left = want;
  for (const x of sizes) while (left >= x.n) { out.push(x.v.tag); left -= x.n; }
  if (left > 0 || !out.length) return;
  const flavors = [...new Set(tri.map(it => it.flavor).filter(Boolean))].join(" و");
  const counts = out.reduce((m, t) => (m[t] = (m[t] || 0) + 1, m), {});
  p.items = p.items.filter(it => !(it && it.id === "triangles"))
    .concat(Object.entries(counts).map(([tag, qty]) => ({ id: "samosa", tag, qty, flavor: flavors })));
}
function fixSamosa(p, customerText, menu) {
  fixSouthern(p, customerText, menu);
  if (!p || !Array.isArray(p.items) || SOUTH.test(customerText)) return;
  const sam = p.items.filter(it => it && it.id === "samosa");
  const tri = menu.products.find(x => x.id === "triangles");
  if (!sam.length || !tri) return;
  const pieces = sam.reduce((n, it) => n + (parseInt(String(it.tag), 10) || 10) * (parseInt(it.qty, 10) || 1), 0);
  const asked = (customerText.match(/(\d+|[٠-٩]+)\s*(?:حبه|حبة|قطعه|قطعة|حبات)?\s*(?:سمبوس)/) || [])[1];
  const want = asked ? Number(String(asked).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d))) : pieces;
  const flavors = [...new Set(sam.map(it => it.flavor).filter(Boolean))].join(" و");
  const sizes = tri.variants.map(v => ({ v, n: parseInt(v.tag, 10) || 0 })).filter(x => x.n).sort((a, b) => b.n - a.n);
  const out = []; let left = want;
  for (const x of sizes) while (left >= x.n) { out.push(x.v.tag); left -= x.n; }
  if (left > 0 || !out.length) return; // cannot be built exactly: leave it for the kitchen to check
  const counts = out.reduce((m, t) => (m[t] = (m[t] || 0) + 1, m), {});
  p.items = p.items.filter(it => !(it && it.id === "samosa"))
    .concat(Object.entries(counts).map(([tag, qty]) => ({ id: "triangles", tag, qty, flavor: flavors })));
}

// the last total the shop wrote in the chat ("125 مع التوصيل", "الحساب 82 ريال")
function shopQuote(rows) {
  for (const r of rows.slice().reverse()) {
    if (r.dir !== "out") continue;
    const t = String(r.body).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
    const m = t.match(/(\d{2,4})\s*(?:ريال|ر\b|رس|مع التوصيل|شامل)/) || t.match(/^(?:الحساب|المجموع|الاجمالي|الإجمالي|المبلغ)\D{0,6}(\d{2,4})/);
    if (m) return Number(m[1]);
  }
  return null;
}

// the latest location the customer sent in the conversation (map pin or maps link) sets the drive and fee.
// A returning customer who did not send one this time (and did not ask for pickup) gets the last location they used before.
async function locationFromChat(pool, orderId, customerRows, log, opts = {}) {
  for (const r of customerRows.slice().reverse()) {
    const pt = await findPoint(r.body).catch(() => null);
    if (pt) { await applyLocation(pool, orderId, pt, log).catch(e => log("wa: location " + e.message)); return; }
    const place = await findPlace(r.body).catch(() => null); // a named place without coordinates
    if (place) { await applyPlace(pool, orderId, place, log).catch(e => log("wa: place " + e.message)); return; }
  }
  if (!opts.wantDelivery || !opts.waFrom) return;
  const known = await lastKnownPoint(pool, opts.waFrom, orderId).catch(() => null);
  if (known) await applyLocation(pool, orderId, known.point, log, `📍 الموقع من طلب سابق (${known.when}) — تأكد مع العميل إذا تغيّر`).catch(e => log("wa: location " + e.message));
}

export async function lastKnownPoint(pool, waFrom, exceptId) {
  const fmt = ms => new Date(Number(ms) + 3 * 3600e3).toISOString().slice(0, 10);
  const o = (await pool.query(
    "SELECT dest, updated FROM orders WHERE wa_from=$1 AND id<>$2 AND dest IS NOT NULL ORDER BY updated DESC LIMIT 1", [waFrom, exceptId])).rows[0];
  if (o) { const [lat, lng] = String(o.dest).split(",").map(Number); if (isFinite(lat) && isFinite(lng)) return { point: { lat, lng }, when: fmt(o.updated) }; }
  const msgs = (await pool.query(
    `SELECT body, at FROM wa_messages WHERE wa_from=$1 AND dir='in' AND (body LIKE '[موقع]%' OR body ~* 'maps|goo\.gl') ORDER BY at DESC LIMIT 5`, [waFrom])).rows;
  for (const m of msgs) { const pt = await findPoint(m.body).catch(() => null); if (pt) return { point: pt, when: fmt(m.at) }; }
  return null;
}

// the delivery fee the shop wrote to the customer («رسوم التوصيل ٢٠ ريال»): what the customer agreed to wins over the computed one
export function statedFee(rows) {
  for (const r of rows.slice().reverse()) {
    if (r.dir !== "out") continue;
    const t = String(r.body).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
    if (/(?:مع|شامل|ومع)\s+التوصيل/.test(t)) continue; // that figure is the whole bill
    const m = t.match(/(?:رسوم\s+)?التوصيل\s*:?\s*(?:ب\s*)?(\d{1,2})\s*(?:ريال|ر(?:\s|$))/);
    if (m) return Number(m[1]);
  }
  return null;
}
async function setFee(pool, id, fee, log) {
  const o = (await pool.query("SELECT num, total, delivery_fee, area FROM orders WHERE id=$1", [id])).rows[0];
  if (!o || (o.delivery_fee != null && Number(o.delivery_fee) === fee)) return;
  const area = `${String(o.area || "").replace(/\s*\((?:توصيل|خارج)[^)]*\)/g, "").trim()} (${fee ? `توصيل ${fee} ر` : "توصيل مجاني"})`.trim().slice(0, 80);
  await pool.query("UPDATE orders SET delivery_fee=$2, total=$3, area=$4 WHERE id=$1", [id, fee, o.total == null ? null : Number(o.total) - (Number(o.delivery_fee) || 0) + fee, area]);
  log(`wa: fee on #${o.num} set to ${fee} as told to the customer`);
}

async function approveFromConversation(m, phone, ctx, apiKey) {
  const { pool, insertOrder, log } = ctx;
  const now = Date.now();
  // an order the shop already typed on the board for this customer's phone (call/shop) is the same order:
  // link the chat to it and add what the chat brings (delivery, location, payment) instead of opening a second one
  const manual = (await pool.query(
    `SELECT id, num, note FROM orders WHERE wa_from IS NULL AND phone=$1 AND source IN ('call','shop') AND status IN ('new','prep')
       AND created > $2 ORDER BY created DESC LIMIT 1`, [phone, now - 12 * 3600e3])).rows[0];
  if (manual) {
    await pool.query(`UPDATE orders SET wa_from=$2, updated=$3 WHERE id=$1`, [manual.id, m.from, now]);
    log(`wa: chat linked to board order #${manual.num}`);
  }
  let pendingWeb = (await pool.query(
    `SELECT id, num FROM orders WHERE wa_from=$1 AND source='web' AND status='pending' AND created > $2 ORDER BY created DESC LIMIT 1`,
    [m.from, now - 24 * 3600e3])).rows[0];
  // 2026-11-20 #4 (MG-6SYX2): the shop copied the customer's website message into another chat and approved there.
  // A website order number the shop itself wrote in this chat in the last 30 minutes points to the order being approved.
  if (!pendingWeb) {
    // 2026-12-23: the reminder for an unfinished order carries its number too, and the customer may answer hours later: then the order's
    // own phone must be this chat's.
    const outs = (await pool.query(
      `SELECT body, at FROM wa_messages WHERE wa_from=$1 AND dir='out' AND at > $2 AND at <= $3 AND body ~* 'MG-[A-Z0-9]{4,8}' ORDER BY at DESC LIMIT 5`,
      [m.from, now - 72 * 3600e3, m.ts + 1000])).rows;
    for (const x of outs) {
      const ref = x.body.match(/MG-[A-Z0-9]{4,8}/i)[0].toUpperCase();
      pendingWeb = (await pool.query(`SELECT id, num FROM orders WHERE ref=$1 AND source='web' AND status='pending' AND (created > $2 OR due > $3 OR reminded_at > $2)
        AND ($4 OR right(regexp_replace(phone,'\\D','','g'),9) = right($5,9))`, [ref, now - 24 * 3600e3, now, Number(x.at) > now - 30 * 60e3, m.from])).rows[0];
      if (pendingWeb) { log(`wa: approval by order number → website order ${ref} #${pendingWeb.num}`); break; }
    }
  }
  if (pendingWeb) {
    const nn = (await pool.query(`UPDATE orders SET status='new', confirmed_at=$2, updated=$2, wa_from=COALESCE(wa_from,$3) WHERE id=$1 RETURNING num, ref`, [pendingWeb.id, now, m.from])).rows[0];
    if (nn) pendingWeb.num = nn.num; // a waiting website order takes its real number at approval (trigger mg_live_num)
    log(`wa: website order #${pendingWeb.num} approved`);
    // the board's reminder offered numbered additions (webremind.mjs): «1» adds that line, «استلام» makes it pickup, and the stated fee is set
    const rem = nn && (await pool.query("SELECT body, at FROM wa_messages WHERE wa_from=$1 AND dir='out' AND at > $2 AND at <= $3 AND body LIKE '%' || $4 || '%' ORDER BY at DESC LIMIT 1",
      [m.from, now - 72 * 3600e3, m.ts + 1000, nn.ref || "—"])).rows[0];
    if (rem) {
      const ins = (await pool.query("SELECT id, body, at FROM wa_messages WHERE wa_from=$1 AND dir<>'out' AND at >= $2 AND at <= $3 ORDER BY at", [m.from, Number(rem.at) - 1000, m.ts + 1000])).rows;
      const c = reminderChoice(rem.body, ins.map(r => r.body)), o = (await pool.query("SELECT * FROM orders WHERE id=$1", [pendingWeb.id])).rows[0];
      const set = {}, fee0 = o.type === "del" ? Number(o.delivery_fee) || 0 : 0; let total = o.total == null ? null : Number(o.total);
      if (c.pickup) { Object.assign(set, { type: "pick", area: "", delivery_fee: null }); if (total != null) total -= fee0; }
      else if (o.type === "del" && !fee0 && c.fee) { set.delivery_fee = c.fee; if (total != null) total += c.fee; }
      if (c.line) { set.items = o.items + "\n" + c.line; if (total != null) total += c.price; }
      if (Object.keys(set).length) {
        set.total = total; set.note = ["✏️ من الواتساب: " + (c.line ? "أضاف " + c.line.replace(/ — .*$/, "") : c.pickup ? "صار استلام (كان توصيل)" : "رسوم التوصيل " + c.fee), o.note].filter(Boolean).join(" · ").slice(0, 300);
        const k = Object.keys(set); await pool.query(`UPDATE orders SET ${k.map((x, i) => `${x}=$${i + 2}`).join(", ")} WHERE id=$1`, [o.id, ...k.map(x => set[x])]);
        log(`wa: reminder answer on #${pendingWeb.num}: ${c.line ? "added " + c.line : c.pickup ? "pickup" : "fee " + c.fee}`);
      }
      if (c.unclear) await pool.query("UPDATE orders SET note=LEFT('⚠ العميل غيّر اختياره للإضافة، راجع المحادثة · ' || COALESCE(note,''), 300) WHERE id=$1", [o.id]);
      if (c.reply != null) { pendingWeb.answered = ins[c.reply].id; pendingWeb.pickup = !!c.pickup; }
      if (!c.pickup && o.type === "del") await locationFromChat(pool, o.id, ins, log); // a pin sent before the approval
    }
    // 2026-12-27 #9 and #21: the customer sent the pin after the website message and before the approval; it never reached the card
    if (!rem) {
      const d = (await pool.query("SELECT type FROM orders WHERE id=$1", [pendingWeb.id])).rows[0];
      if (d && d.type === "del") {
        const chat = (await pool.query("SELECT body, dir, at FROM wa_messages WHERE wa_from=$1 AND at > $2 AND at <= $3 ORDER BY at, id", [m.from, now - APPROVAL_WINDOW, m.ts + 1000])).rows;
        const from = chat.map(r => r.dir !== "out" && nn && nn.ref && r.body.toUpperCase().includes(nn.ref)).lastIndexOf(true) + 1;
        await locationFromChat(pool, pendingWeb.id, chat.slice(from).filter(r => r.dir === "in"), log);
        const fee = statedFee(chat.slice(from));
        if (fee != null) await setFee(pool, pendingWeb.id, fee, log);
      }
    }
    // 2026-12-22 #3: sent as pickup with the note «اريده توصيل» (and said so in the chat); the card stayed pickup
    const f = (await pool.query("SELECT type, note FROM orders WHERE id=$1", [pendingWeb.id])).rows[0];
    if (f && f.type === "pick" && !pendingWeb.pickup) {
      const said = (await pool.query("SELECT body, at FROM wa_messages WHERE wa_from=$1 AND dir='in' AND at > $2 AND at <= $3 ORDER BY at", [m.from, now - APPROVAL_WINDOW, m.ts + 1000])).rows.filter(r => !/MG-[A-Z0-9]{4,8}/i.test(r.body));
      if (typeHint([f.note, ...said.map(r => r.body)]) === "del") {
        await pool.query("UPDATE orders SET type='del', delivery_fee=NULL, note=LEFT(TRIM(BOTH ' ·' FROM '⚠ ناقص: الحي · العميل يبي توصيل (الموقع أرسله استلام) · ' || COALESCE(note,'')), 300), updated=$2 WHERE id=$1", [pendingWeb.id, now]);
        log(`wa: website order #${pendingWeb.num} pickup → delivery (customer's words)`);
        await locationFromChat(pool, pendingWeb.id, said, log);
      }
    }
    // the customer chose «أقرب وقت» on the website: the kitchen's first free 10-minute gap from now (it may have been sent hours ago)
    const w = (await pool.query("SELECT type, area, raw, items FROM orders WHERE id=$1", [pendingWeb.id])).rows[0];
    if (w && w.raw && w.raw.asap) {
      const menu0 = await getMenu();
      const d = asapDue({ type: w.type, area: String(w.area || "").replace(/\s*\(.*\)\s*$/, ""), itemsText: w.items }, now, menu0, await busyReady(pool, now, menu0));
      await pool.query("UPDATE orders SET due=$2 WHERE id=$1", [pendingWeb.id, d]);
      log(`wa: website order #${pendingWeb.num} «أقرب وقت» → ${new Date(d + 3 * 3600e3).toISOString().slice(11, 16)}`);
    }
  }
  // last order already approved for this customer (website or WhatsApp) that the kitchen has not finished
  const prev = (await pool.query(
    `SELECT id, num, items, source, ref, confirmed_at, status, type, area, due, note, delivery_fee FROM orders
      WHERE (wa_from=$1 OR (wa_from IS NULL AND $5 <> '' AND phone LIKE '%' || $5 || '%'))
        AND status IN ('new','prep','ready','out') AND (confirmed_at > $2 OR due > $3) AND id<>$4 ORDER BY confirmed_at DESC LIMIT 1`,
    [m.from, now - APPROVAL_WINDOW, now - 3 * 3600e3, manual ? manual.id : 0, String(phone || "").replace(/^0/, "")])).rows[0]; // also a booking approved earlier (e.g. last night) that is still to come
  const since = prev && !pendingWeb ? Math.max(Number(prev.confirmed_at) - 5000, now - 24 * 3600e3) : now - APPROVAL_WINDOW; // WhatsApp timestamps are whole seconds
  const all = (await pool.query(
    `SELECT id, dir, body, at, media_id, mime, result FROM wa_messages WHERE wa_from=$1 AND at >= $2 AND at <= $3 AND body<>'' ORDER BY at ASC, id ASC LIMIT 200`,
    [m.from, since, m.ts + 1000])).rows;
  // keep only the latest conversation: start after the previous approval, after a website order message,
  // or after a silence longer than SESSION_GAP
  let start = 0;
  for (let i = 0; i < all.length; i++) {
    const r = all[i];
    if (r.id === m.id) continue;
    if (r.dir === "out" && (APPROVAL.test(r.body) || /^order_edited/.test(r.result || ""))) start = i + 1;
    else if (r.dir !== "out" && /MG-[A-Z0-9]{4,8}/i.test(r.body)) start = i + 1;
    if (i > 0 && Number(r.at) - Number(all[i - 1].at) > SESSION_GAP) start = Math.max(start, i);
  }
  const rows = all.slice(start).filter(r => !/MG-[A-Z0-9]{4,8}/i.test(r.body) && !(pendingWeb && r.id === pendingWeb.answered));
  const customerRows = rows.filter(r => r.dir !== "out");
  if (pendingWeb && !customerRows.length) return `approved_website_order #${pendingWeb.num}`;
  if (prev && !customerRows.length) return `already_approved #${prev.num}`;
  if (!customerRows.length) return "approval_without_customer_text";
  // the customer's photos (screenshots of the menu, a past order…) are read too (Hassan 2026-11-11: #8905 sent only photos)
  // purchase invoices stay out: never from Hassan's / Suleiman's own chat, never a photo already kept as an invoice (Hassan 2026-11-11)
  const invoiceIds = new Set((await pool.query("SELECT msg_id FROM purchases WHERE wa_from=$1", [m.from])).rows.map(r => r.msg_id));
  const imgRows = (await isPurchaseSender(pool, m.from)) ? [] : customerRows.filter(r => r.media_id && /image/.test(r.mime || "image") && !invoiceIds.has(r.id)).slice(-4);
  const images = [];
  for (const [i, r] of imgRows.entries()) {
    try { const d = await download(r.media_id); if (/^image\/(jpeg|png|webp|gif)$/.test(d.type) && d.bytes.length < 4.5e6) { images.push({ b64: d.bytes.toString("base64"), mime: d.type }); r.body = r.body.replace("[صورة]", `[صورة ${images.length}]`); } }
    catch (e) { log("wa: photo not read " + String(e.message).slice(0, 80)); }
  }
  const transcript = rows.map(r => (r.dir === "out" ? "[المحل] " : "[العميل] ") + r.body).join("\n").slice(-7000);

  const menu = await getMenu();
  let p = null;
  if (apiKey) {
    for (let attempt = 1; attempt <= 2 && !p; attempt++) {
      try { p = await askClaude(apiKey, transcript, now, prev ? { num: prev.num, items: prev.items } : null, menu, examplesText(await recentExamples(pool, 8).catch(() => [])), images); }
      catch (e) { log(`wa: claude failed (try ${attempt}) ` + String(e.message || e).slice(0, 200)); }
    }
  }
  if (!p) {
    // no Claude: read time and type with the simple reader, keep the customer's words as the items
    let pr = {}; try { pr = parseOrder(customerRows.map(r => r.body).join("\n") + "\n" + m.text); } catch {}
    p = { type: pr.type || "unknown", area: pr.area, day: pr.day,
      time: pr.time ? `${String(pr.time.h).padStart(2, "0")}:${String(pr.time.m).padStart(2, "0")}` : (pr.asap ? "asap" : null),
      items: apiKey ? [{ text: "تعذّرت قراءة الأصناف — افتح المحادثة" }] : customerRows.map(r => ({ text: r.body })).slice(-6),
      unclear: apiKey ? "" : "راجع الأصناف في المحادثة" };
  }
  placeUnknown(p, menu);
  fixSamosa(p, customerRows.map(r => r.body).join("\n"), menu);
  const saidType = typeHint(customerRows.map(r => r.body));
  if (saidType && saidType !== p.type) { log(`wa: type set to ${saidType} from the customer's words (reader said ${p.type})`); p.type = saidType; if (saidType === "pick") p.area = ""; }
  const saidDay = dayHint(customerRows.map(r => r.body), now);
  if (saidDay != null && saidDay !== (parseInt(p.day, 10) || 0)) { log(`wa: day set to +${saidDay} from the customer's words (reader said +${p.day || 0})`); p.day = saidDay; }
  const built = priceOrder(p, menu);
  const quoted = shopQuote(rows);
  p.itemsText = built.items; // «أقرب وقت» depends on what is cooked (oven / fryer)
  const { due, timeKnown } = dueFromParsed(p, now, menu, await busyReady(pool, now, menu));
  // a time the customer said in the chat after the order was made (e.g. website order #3 of 2026-11-06: site 4:30, chat 3:30) wins
  const chatTime = async (o, why) => {
    if (!timeKnown || !p.time || p.time === "asap" || !["new", "prep"].includes(o.status) || Math.abs(due - Number(o.due)) < 5 * 60e3) return false;
    const hm = ms => new Date(ms + 3 * 3600e3).toISOString().slice(11, 16);
    await pool.query("UPDATE orders SET due=$2, note=TRIM(BOTH ' ·' FROM $3 || ' · ' || COALESCE(note,'')), updated=$4 WHERE id=$1",
      [o.id, due, `⏰ الوقت من الواتساب ${hm(due)} (كان ${hm(Number(o.due))})`, Date.now()]);
    log(`wa: #${o.num} time ${hm(Number(o.due))} → ${hm(due)} from the chat (${why})`);
    return true;
  };
  const matchedItems = (Array.isArray(p.items) ? p.items : []).filter(it => it && typeof it === "object" && it.id).length;
  if (prev && !matchedItems) {
    const timed = await chatTime(prev, "no new items");
    const extra = String(p.note || "").trim().slice(0, 160);
    if (!extra) return timed ? `time_changed #${prev.num}` : `nothing_new_for #${prev.num}`;
    await pool.query(`UPDATE orders SET note=TRIM(BOTH ' ·' FROM note || ' · واتساب: ' || $2), updated=$3 WHERE id=$1`, [prev.id, extra, Date.now()]);
    return `merged_note_into #${prev.num}`;
  }
  if (!prev && !matchedItems && !(Array.isArray(p.items) && p.items.some(it => it && it.text && !/تعذّرت/.test(it.text)))) {
    // nothing to cook: flag the chat for the shop instead of putting an empty card on the board
    noteReview(m.from, localPhone(m.from), m.name || "", customerRows.slice(-3).map(r => r.body).join(" · ").slice(0, 160));
    return "approved_without_items (flagged for review)";
  }
  if (prev && prev.source === "web") {
    // the same items as the website order already approved: nothing new
    const norm2 = x => String(x).replace(/\s*—.*$/, "").replace(/\s+/g, " ").trim();
    const a = built.items.split("\n").map(norm2).sort().join("|"), b = String(prev.items).split("\n").map(norm2).sort().join("|");
    if (a === b) { await chatTime(prev, "same items as the website"); return `same_as_website_order #${prev.num}`; }
  }
  // 2026-11-20 #20/#21: someone fills the website form for the customer and sends it from his own number (…6642 sent
  // MG-6SYX2 and MG-R2NTM for two different customers); the shop then approves in the customer's own chat. A website order
  // approved in the last 15 minutes, sent from another number, with the same items, is this customer's order: link the chat
  // to it (number, location) instead of opening a second card.
  // 2026-12-27 #20: two different customers asked for the same box within minutes and the second one swallowed the first one's order.
  // Only a number that sent website orders under two different names in the last day is such a sender; otherwise both cards stay.
  let sameItems = "";
  {
    const norm3 = x => String(x).replace(/\s*—.*$/, "").replace(/\s+/g, " ").trim();
    const mine = built.items.split("\n").map(norm3).sort().join("|");
    const cands = (await pool.query(
      `SELECT id, num, items, type, (SELECT count(DISTINCT x.name) FROM orders x WHERE x.source='web' AND x.wa_from=orders.wa_from AND x.created > $1::bigint - 86400000)::int AS names
         FROM orders WHERE source='web' AND status IN ('new','prep','ready','out') AND confirmed_at > $1::bigint
         AND wa_from IS DISTINCT FROM $2 ORDER BY confirmed_at DESC LIMIT 5`, [now - 15 * 60e3, m.from])).rows;
    const twin = cands.find(c => String(c.items).split("\n").map(norm3).sort().join("|") === mine);
    if (twin && twin.names < 2) sameItems = `نفس أصناف طلب الموقع #${twin.num} من رقم ثاني`;
    if (twin && twin.names >= 2) {
      await pool.query(`UPDATE orders SET wa_from=$2, phone=$3, note=TRIM(BOTH ' ·' FROM COALESCE(note,'') || ' · رقم العميل من محادثته (طلب الموقع انرسل من رقم ثاني)'), updated=$4 WHERE id=$1`,
        [twin.id, m.from, phone || "", now]);
      if (twin.type === "del") await locationFromChat(pool, twin.id, customerRows, log, { wantDelivery: true, waFrom: m.from });
      return `linked_to_relayed_website_order #${twin.num}`;
    }
  }
  if (manual) {
    // keep the items the shop typed; take delivery, notes and location from the chat
    const extra = [customerRows.some(r => /^\[صورة\]/.test(r.body)) ? "📷 العميل أرسل صورة" : "", p.note].filter(Boolean).join(" · ");
    await pool.query(`UPDATE orders SET type=CASE WHEN $2 THEN 'del' ELSE type END, note=TRIM(BOTH ' ·' FROM note || ' · ' || $3), updated=$4 WHERE id=$1`,
      [manual.id, p.type === "del", extra ? ("واتساب: " + extra).slice(0, 200) : "", Date.now()]);
    if (p.type === "del") await locationFromChat(pool, manual.id, customerRows, log, { wantDelivery: true, waFrom: m.from });
    return `merged_into_board_order #${manual.num}`;
  }
  const fields = {
    name: String(p.name || m.name || "").slice(0, 60), type: p.type === "del" ? "del" : "pick",
    area: built.areaLabel, items: built.items, total: built.total, deliveryFee: built.fee, due,
  };
  const missing = [...built.missing];
  if (!timeKnown) missing.push("الوقت");
  if (p.type !== "del" && p.type !== "pick") missing.push("استلام أو توصيل");
  // the shop told the customer a total in the chat: if the board's total differs, say so loudly
  // a quote that already takes off the shop's delivery subsidy is right too
  const sub = subsidyFor({ type: fields.type, source: "wa", deliveryFee: built.fee, total: built.total, due, created: Date.now(), items: built.items });
  const quoteWarn = quoted && built.total != null && Math.abs(quoted - built.total) >= 1 && Math.abs(quoted - sub.pay) >= 1
    ? `⚠ المحل قال للعميل ${quoted} ريال والنظام حسب ${sub.amount ? sub.pay + " (بعد دعم التوصيل " + sub.amount + ")" : built.total} — راجع الأصناف` : "";
  const photoNote = customerRows.some(r => /^\[صورة\]/.test(r.body)) ? "📷 العميل أرسل صورة — راجعها في المحادثة" : "";
  const baseNote = [quoteWarn, photoNote, missing.length ? "⚠ ناقص: " + missing.join("، ") : "", sameItems, p.note, p.unclear].filter(Boolean);

  // approved again before the kitchen finished: it is a change to that order, not a new one
  if (prev && p.is_change && ["new", "prep"].includes(prev.status) && ["wa", "web"].includes(prev.source)) {
    let note = ["عُدّل بعد الاعتماد", ...baseNote].join(" · ").slice(0, 300);
    if (prev.source === "web") {
      // a website order keeps what the customer filled in the form unless the chat says otherwise
      if (p.type !== "del" && p.type !== "pick") { fields.type = prev.type; fields.area = prev.area; fields.deliveryFee = prev.delivery_fee;
        if (fields.total != null && prev.delivery_fee) fields.total += Number(prev.delivery_fee); }
      if (!timeKnown) fields.due = Number(prev.due);
      note = ["عُدّل في الواتساب بعد طلب الموقع", prev.note, ...baseNote.filter(x => !/الوقت|استلام أو توصيل/.test(x))].filter(Boolean).join(" · ").slice(0, 300);
    }
    await pool.query(`UPDATE orders SET name=CASE WHEN $1<>'' THEN $1 ELSE name END,type=$2,area=$3,items=$4,total=$5,note=$6,due=$7,raw_text=$8,updated=$9,delivery_fee=$11 WHERE id=$10`,
      [fields.name, fields.type, fields.area, fields.items, fields.total, note, fields.due, transcript.slice(-3000), now, prev.id, fields.deliveryFee]);
    if (ctx.applyGift) await ctx.applyGift(pool, prev.id, customerLines(transcript)).catch(() => null);
    if (prev.source !== "web") await locationFromChat(pool, prev.id, customerRows, log, { wantDelivery: saidType === "del", waFrom: m.from });
    return `order_changed #${prev.num}`;
  }
  const note = [prev && p.is_change ? `تعديل على الطلب #${prev.num} وقد بدأ تجهيزه — راجعهما` : "", ...baseNote].filter(Boolean).join(" · ").slice(0, 300);
  const o = await insertOrder({ ref: null, source: "wa", status: "new", phone, ...fields, note,
    waFrom: m.from, rawText: transcript.slice(-3000), needsReview: false });
  if (ctx.applyGift) await ctx.applyGift(pool, o.id, customerLines(transcript)).catch(() => null);
  // 2026-11-28 #4: the customer never said pickup or delivery; the board took the location of his order of 22 Nov
  // (السلمانية الرابع, fee 10) while Hassan says the order was for النايفية (free). A past location is used only when he asked for delivery now.
  await locationFromChat(pool, o.id, customerRows, log, { wantDelivery: saidType === "del", waFrom: m.from });
  return `approved_order #${o.num}`;
}

// «تم تعديل الطلب» from the shop (Hassan 2026-12-22): read what changed in the chat since the order was approved (or last edited)
// and change that order on the board. Unclear cases change nothing: they show in the board's review bar.
export async function readEdit(apiKey, rows, o, now, menu, images = []) {
  const when = new Date(Number(o.due) + 3 * 3600e3).toISOString().slice(0, 16).replace("T", " ");
  const transcript = rows.map(r => (r.dir === "out" ? "[المحل] " : "[العميل] ") + r.body).join("\n").slice(-7000);
  let p = null, err;
  for (let i = 0; i < 2 && !p; i++) {
    try { p = await askClaude(apiKey, transcript, now, null, menu, "", images, { num: o.num, type: o.type, area: bareArea(o.area), when, items: o.items }); } catch (e) { err = e; }
  }
  if (!p) throw err;
  const mine = rows.filter(r => r.dir !== "out"), words = mine.map(r => r.body);
  placeUnknown(p, menu);
  if (p.items.length) fixSamosa(p, words.join("\n") + (/سمبوسة جنوبية/.test(o.items) ? "\nجنوبية" : ""), menu);
  // «بكرة» counts from the day it was written
  let day = null;
  for (const r of mine) { const d = dayHint([r.body], Number(r.at)); if (d != null) day = opStart(Number(r.at)) + d * 864e5; }
  const type = typeHint(words);
  const built = priceOrder({ ...p, type: type || (p.type === "unknown" ? o.type : p.type) }, menu);
  return { p, built, said: { day, type }, transcript };
}

async function editFromConversation(m, phone, ctx, apiKey) {
  const { pool, log } = ctx, now = Date.now();
  const review = why => { reviews.set(m.from, { phone, name: m.name || "", text: "", edit: why, at: now }); return "edit_not_applied: " + why; };
  const open = (await pool.query(
    `SELECT id, num, items, source, status, type, area, due, note, total, delivery_fee, confirmed_at, created FROM orders
      WHERE (wa_from=$1 OR (wa_from IS NULL AND $2 <> '' AND phone LIKE '%' || $2)) AND status IN ('new','prep','ready','out') AND due > $3 ORDER BY due`,
    [m.from, String(phone || "").replace(/^0/, ""), now - 6 * 3600e3])).rows;
  const { order: o, why } = pickTarget(open, m.text);
  if (!o) return review(why);
  const since = Math.max(Number(o.confirmed_at || o.created) - 5000, now - 48 * 3600e3);
  const all = (await pool.query(
    `SELECT id, dir, body, at, media_id, mime, result FROM wa_messages WHERE wa_from=$1 AND at >= $2 AND at <= $3 AND body<>'' ORDER BY at ASC, id ASC LIMIT 200`,
    [m.from, since, m.ts + 1000])).rows;
  let start = 0;
  all.forEach((r, i) => { if (r.id !== m.id && r.dir === "out" && (APPROVAL.test(r.body) || /^order_edited/.test(r.result || ""))) start = i + 1; });
  const rows = all.slice(start).filter(r => !/MG-[A-Z0-9]{4,8}/i.test(r.body));
  const own = m.text.replace(EDIT, "").replace(/و?[اأ]عتماد\S*/g, "").replace(/[^\p{L}\p{N}]/gu, "");
  if (!rows.some(r => r.id !== m.id) && own.length < 2) return review("ما فيه رسالة توضح التعديل");
  if (!apiKey) return review("قراءة المحادثة متوقفة، عدّلوه من البطاقة");
  const mine = rows.filter(r => r.dir !== "out"), images = [];
  if (!(await isPurchaseSender(pool, m.from))) for (const r of mine.filter(r => r.media_id && /image/.test(r.mime || "image")).slice(-4)) {
    try { const d = await download(r.media_id); if (/^image\/(jpeg|png|webp|gif)$/.test(d.type) && d.bytes.length < 4.5e6) { images.push({ b64: d.bytes.toString("base64"), mime: d.type }); r.body = r.body.replace("[صورة]", `[صورة ${images.length}]`); } }
    catch (e) { log("wa: photo not read " + String(e.message).slice(0, 80)); }
  }
  const menu = await getMenu();
  let read; try { read = await readEdit(apiKey, rows, o, now, menu, images); }
  catch (e) { log("wa: edit read failed " + String(e.message || e).slice(0, 160)); return review("تعذّرت قراءة المحادثة، عدّلوه من البطاقة"); }
  const { p, built, said, transcript } = read;
  const plan = planEdit(o, p, built, said, now, p.time === "asap" ? asapDue({ type: said.type || o.type, area: bareArea(o.area), itemsText: o.items }, now, menu, await busyReady(pool, now, menu)) : null);
  const pin = mine.some(r => r.result !== "location_applied" && /\[موقع\]|maps|goo\.gl/.test(r.body)) && (plan.set.type || o.type) === "del";
  const extra = [p.note, p.unclear ? "⚠ " + p.unclear : ""].filter(Boolean).join(" · ").slice(0, 120);
  if (!plan.changed && !pin && !p.note) return review([`#${o.num}: ما لقيت تعديل واضح في المحادثة`, ...plan.warn, p.unclear].filter(Boolean).join("، ").slice(0, 160));
  if (!plan.log.length) plan.log.push(pin ? "الموقع" : "ملاحظة");
  if (plan.set.due) await ctx.moveDay(o.id, plan.set.due); // another day: it takes that day's next number, as an edit on the board does
  const cols = { ...plan.set, note: editNote(o, plan, extra), updated: Date.now(), wa_from: m.from };
  const keys = Object.keys(cols);
  await pool.query(`UPDATE orders SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(", ")} WHERE id=$1`, [o.id, ...keys.map(k => cols[k])]);
  if (pin) {
    await locationFromChat(pool, o.id, mine, log);
    // the pin sets the fee: the note says the final total
    await pool.query("UPDATE orders SET note=regexp_replace(note, 'الإجمالي [0-9.]+ \\(كان', 'الإجمالي ' || trim_scale(total) || ' (كان') WHERE id=$1 AND total IS NOT NULL", [o.id]);
  }
  if (ctx.applyGift) await ctx.applyGift(pool, o.id, customerLines(transcript)).catch(() => null);
  reviews.delete(m.from);
  const num = (await pool.query("SELECT num FROM orders WHERE id=$1", [o.id])).rows[0].num;
  return `order_edited #${num}: ${Object.keys(plan.set).join(",") || (pin ? "location" : "note")}`;
}

// ctx: { pool, insertOrder, opDayOf, moveDay, log }
export async function handleWebhook(body, ctx) {
  const { pool, log } = ctx;
  const apiKey = process.env.ANTHROPIC_API_KEY || "";
  const msgs = extractMessages(body);
  const fields = (body?.entry || []).flatMap(e => (e.changes || []).map(c => c.field)).join(",");
  log(`wa: webhook received fields=${fields || "-"} messages=${msgs.length}`);
  for (const m of msgs) {
    if (!m.text && (m.type === "audio" || m.type === "voice")) m.text = "[رسالة صوتية]";
    if (m.type === "image" && m.raw) { log("wa: image fields " + Object.keys(m.raw).join(",")); probeMedia(m.raw, log); }
    // de-duplicate (providers retry)
    const ins = await pool.query("INSERT INTO wa_messages (id, wa_from, kind, body, at, dir) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING RETURNING id",
      [m.id, m.from, m.type, m.text, m.ts, m.dir]);
    if (!ins.rows.length) continue;
    const phone = localPhone(m.from);
    if (m.dir === "in") {
      const k = keyOf(m.from);
      if (k && (await pool.query("SELECT 1 FROM blacklist WHERE key=$1", [k])).rows.length) notePing(k, m.name);
    }
    let result = "stored";
    try {
      if (m.dir === "out") {
        // the owner's reply from the WhatsApp Business app: the approval phrase turns the chat into a kitchen order
        log(`wa: owner reply len=${m.text.length} approval=${APPROVAL.test(m.text)}`);
        if (APPROVAL.test(m.text)) { result = await approveFromConversation(m, phone, ctx, apiKey); log("wa: " + result); }
        else if (EDIT.test(m.text)) { result = await editFromConversation(m, phone, ctx, apiKey); log("wa: " + result); }
        continue;
      }
      // purchase invoices sent to the board number («مشتريات …», Hassan 2026-11-09): kept as they are, never an order
      { const pr = await onPurchaseMessage(pool, m); if (pr) { result = pr; log("wa: " + pr); continue; } }
      await recordAdMention(pool, m, log).catch(e => log("ad-mention: " + e.message));
      // the free-delivery courier: «تم توصيل الطلب» closes his order; he is never a customer (Hassan 2026-11-09)
      if (isCourier(m.from)) { result = await courierDelivered(pool, m.text); log("wa: " + result); continue; }
      // a customer message carrying a website order number links that order to this chat.
      // It stays off the board (pending) until the shop writes its approval phrase in the chat (Hassan, 2026-11-03).
      const ref = (m.text.match(/MG-[A-Z0-9]{4,8}/i) || [])[0];
      if (ref) {
        const up = await pool.query(
          `UPDATE orders SET status=CASE WHEN status='dismissed' THEN 'pending' ELSE status END,
             phone=CASE WHEN phone='' THEN $3 ELSE phone END, wa_from=$4, updated=$2
           WHERE ref=$1 RETURNING id, num, status`, [ref.toUpperCase(), Date.now(), phone, m.from]);
        result = up.rows.length ? `linked ${ref} #${up.rows[0].num} (${up.rows[0].status})` : `ref_not_found ${ref}`;
        if (up.rows.length) {
          // the customer sent the website form again: the older unapproved one is replaced
          const older = (await pool.query(
            `SELECT id, num FROM orders WHERE wa_from=$1 AND id<>$2 AND source='web' AND status='pending' AND created > $3`,
            [m.from, up.rows[0].id, Date.now() - 24 * 3600e3])).rows;
          for (const o of older) {
            await pool.query(`UPDATE orders SET status='cancelled', note=TRIM(BOTH ' ·' FROM note || ' · استُبدل بالطلب #' || $2), updated=$3 WHERE id=$1`, [o.id, up.rows[0].num, Date.now()]);
            result += ` replaced #${o.num}`;
          }
        }
        log(`wa: ${result}`);
      }
      // a location sent after the shop approved the order: put it on that order
      const pt = !ref && /\[موقع\]|maps|goo\.gl|\d{2}\.\d{3,}\s*,\s*\d{2}\.\d{3,}/.test(m.text) ? await findPoint(m.text).catch(() => null) : null;
      const place = !ref && !pt ? await findPlace(m.text).catch(() => null) : null;
      if (pt || place) {
        const o = (await pool.query(
          `SELECT id FROM orders WHERE wa_from=$1 AND status IN ('new','prep','ready') AND (confirmed_at > $2 OR due > $3) ORDER BY confirmed_at DESC LIMIT 1`,
          [m.from, Date.now() - 6 * 3600e3, Date.now()])).rows[0]; // a booking approved last night counts too (#3 of 2026-12-22)
        if (o) { await (pt ? applyLocation(pool, o.id, pt, log) : applyPlace(pool, o.id, place, log)); result = "location_applied"; }
      }
      // anything else from the customer is only stored until the owner approves
    } catch (e) {
      result = "error " + String(e.message || e).slice(0, 180);
      log(`wa: ${result}`);
    } finally {
      await pool.query("UPDATE wa_messages SET result=$1 WHERE id=$2", [result, m.id]).catch(() => {});
    }
  }
  return msgs.length;
}
export { editFromConversation, askClaude, fixSamosa, shopQuote, priceOrder, approveFromConversation, localPhone };

// Read a stored transcript the way an approval does (used to score the reader against past corrections).
export async function readTranscript(pool, transcript, orderId) {
  const menu = await getMenu();
  const ex = examplesText(await recentExamples(pool, 8, orderId));
  const p = await askClaude(process.env.ANTHROPIC_API_KEY, transcript, Date.now(), null, menu, ex);
  placeUnknown(p, menu);
  fixSamosa(p, String(transcript).split("\n").filter(l => !l.startsWith("[المحل]")).join("\n"), menu);
  return priceOrder(p, menu).items;
}
