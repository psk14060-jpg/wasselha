// The guard (Hassan 2026-12-27: «لا اريد تكرار مثل هذه الاخطاء»). Every minute it compares what the shop told customers in WhatsApp with
// the cards on the board, whatever path the order took. It does not depend on the reading or matching rules, so it also catches a bug in them.
//   lost  an approval in a chat that has no order        (27 Dec #20 swallowed MG-HD9KP and nobody saw it for 40 minutes)
//   dup   two open cards of one customer, same items
//   fee   the shop wrote a delivery fee, the card carries another
//   pin   the chat has a location, the open delivery has none: added to the card, the agreed fee stays (27 Dec #9 and #21)
import { statedFee, APPROVAL } from "./wa.mjs";
import { findPoint, applyLocation } from "./location.mjs";

const GRACE = 90e3, SHOW = 90 * 60e3;
const last9 = v => String(v || "").replace(/\D/g, "").slice(-9);
const same = t => String(t || "").split("\n").map(x => x.replace(/\s*—.*$/, "").replace(/\s+/g, " ").trim()).filter(Boolean).sort().join("|");

// pure: messages = [{wa_from, name, dir, body, at, result}] by time, orders = rows
export function guardFindings(messages, orders, now) {
  const out = [], chats = new Map();
  for (const m of messages) (chats.get(m.wa_from) || chats.set(m.wa_from, []).get(m.wa_from)).push(m);
  const of = w => orders.filter(o => (o.wa_from && last9(o.wa_from) === last9(w)) || (last9(o.phone).length === 9 && last9(o.phone) === last9(w)));
  for (const [w, ms] of chats) {
    const mine = of(w), appr = ms.filter(m => m.dir === "out" && APPROVAL.test(m.body) && now - Number(m.at) > GRACE);
    const a = appr[appr.length - 1];
    if (a) {
      const at = Number(a.at), refs = ms.map(m => (String(m.body).match(/MG-[A-Z0-9]{4,8}/i) || [""])[0].toUpperCase()).filter(Boolean);
      const has = mine.some(o => o.status !== "pending" && (Number(o.confirmed_at || o.created) > at - 24 * 3600e3 || Number(o.due) > at));
      const elsewhere = refs.some(r => orders.some(o => o.ref === r && o.status !== "pending" && /رقم ثاني/.test(o.note || ""))) && !/same_as|approved_website/.test(a.result || "");
      if (!has && !elsewhere) out.push({ kind: "lost", key: "lost:" + a.wa_from + ":" + at, wa: w, at, name: ms.map(m => m.name).filter(Boolean).pop() || "", result: a.result || "" });
    }
    const open = mine.filter(o => ["new", "prep"].includes(o.status));
    for (const o of open) for (const p of open) if (Number(o.id) < Number(p.id) && String(o.op_day) === String(p.op_day) && same(o.items) === same(p.items) && Math.abs(Number(o.created) - Number(p.created)) < 2 * 3600e3)
      out.push({ kind: "dup", key: `dup:${o.id}:${p.id}`, wa: w, at: Number(p.created), nums: [o.num, p.num] });
    for (const o of mine.filter(o => o.type === "del" && ["new", "prep", "ready"].includes(o.status))) {
      const said = ms.filter(m => Number(m.at) > Number(o.created) - 3 * 3600e3), fee = mine.filter(x => ["new", "prep", "ready", "out"].includes(x.status)).length === 1 ? statedFee(said) : null;
      if (fee != null && Number(o.delivery_fee || 0) !== fee) out.push({ kind: "fee", key: `fee:${o.id}:${fee}`, wa: w, at: now, num: o.num, said: fee, card: Number(o.delivery_fee || 0) });
      if (!o.dest) { const pin = said.filter(m => m.dir === "in" && /^\[موقع\]|maps|goo\.gl/i.test(m.body)).pop(); if (pin) out.push({ kind: "pin", key: `pin:${o.id}`, wa: w, at: now, id: o.id, num: o.num, body: pin.body }); }
    }
  }
  return out;
}
export function guardText(f) {
  const who = "0" + last9(f.wa) + (f.name ? ` (${f.name})` : "");
  if (f.kind === "lost") return `اعتمدتوا طلب ${who} وما له بطاقة في اللوحة. افتحوا محادثته وأضيفوه من «+ طلب جديد»`;
  if (f.kind === "dup") return `#${f.nums[0]} و#${f.nums[1]} لنفس العميل ونفس الأصناف. إذا هو طلب واحد ألغوا واحد`;
  if (f.kind === "fee") return `#${f.num}: كتبتوا للعميل التوصيل ${f.said} ر وفي اللوحة ${f.card} ر`;
  return "";
}

let current = [];
export const guardNow = () => current.map(f => ({ key: f.key, kind: f.kind, text: guardText(f) }));
export async function guardLoad(pool, from) {
  const messages = (await pool.query("SELECT wa_from, dir, body, at, result FROM wa_messages WHERE at > $1::bigint AND wa_from IN (SELECT wa_from FROM wa_messages WHERE at > $1::bigint AND dir='out') ORDER BY at, id", [from])).rows;
  const orders = (await pool.query("SELECT id, num, op_day::text AS op_day, ref, source, type, status, phone, wa_from, items, note, delivery_fee, total, area, dest, due, created, confirmed_at FROM orders WHERE created > $1::bigint OR due > $1::bigint", [from - 3 * 864e5])).rows;
  return { messages, orders };
}
export async function runGuard(pool, log = console.log) {
  const now = Date.now(), { messages, orders } = await guardLoad(pool, now - 6 * 3600e3);
  const found = guardFindings(messages, orders, now);
  for (const f of found.filter(f => f.kind === "pin")) {
    const pt = await findPoint(f.body).catch(() => null), o = orders.find(x => x.id === f.id); if (!pt) continue;
    await applyLocation(pool, o.id, pt, log);
    if (o.delivery_fee != null) await pool.query("UPDATE orders SET delivery_fee=$2, total=$3, area=$4 WHERE id=$1", [o.id, o.delivery_fee, o.total, o.area || ""]);
  }
  current = found.filter(f => f.kind !== "pin" && now - f.at < SHOW);
  for (const f of found) { const r = await pool.query("INSERT INTO guard_log (key, kind, at, info) VALUES ($1,$2,$3,$4) ON CONFLICT (key) DO NOTHING", [f.key, f.kind, now, f.kind === "pin" ? "#" + f.num : guardText({ ...f, wa: "…" + last9(f.wa).slice(-4), name: "" })]);
    if (r.rowCount) log(`guard: ${f.kind} …${last9(f.wa).slice(-4)} ${f.num ? "#" + f.num : f.nums ? f.nums.join("/") : f.result}`); }
  return found;
}
export async function startGuard(pool) {
  await pool.query("CREATE TABLE IF NOT EXISTS guard_log (key TEXT PRIMARY KEY, kind TEXT NOT NULL, at BIGINT NOT NULL, info TEXT)");
  const tick = () => runGuard(pool).catch(e => console.log("guard: " + e.message));
  setTimeout(tick, 5e3); setInterval(tick, 60e3).unref();
}
