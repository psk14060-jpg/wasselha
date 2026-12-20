// «اطلب نفس طلبك» (Hassan 2026-12-21, «ابدا كل شي»): customers whose last order was 7–21 days ago get a WhatsApp message from the
// shop with that order. The board never sends by itself: the owner's report lists them and a tap opens WhatsApp with the text
// ready (as the return gift does); the tap is recorded so nobody is asked twice in 14 days, and the list shows who came back.
// The message goes out only once Hassan has approved its text (board_settings «reorder_text_ok»).
import { customerKey } from "./reports.mjs";
import { keyOf } from "./blacklist.mjs";

const DAY = 864e5;
export const REORDER = { minDays: 7, maxDays: 21, quietDays: 14, backDays: 7 };
const LIVE = "status NOT IN ('cancelled','dismissed','pending') AND source NOT IN ('chefz','hunger','keeta','ninja')";

export async function migrateReorder(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS reorder_nudges (
    id BIGSERIAL PRIMARY KEY, key TEXT NOT NULL, order_id BIGINT, at BIGINT NOT NULL, by_dev TEXT)`);
  await pool.query("CREATE INDEX IF NOT EXISTS reorder_nudges_key ON reorder_nudges (key, at)");
}

// the message: the customer's own last order, no offer (offers are the marketing agent's)
export function reorderText(name, items) {
  const lines = String(items || "").split("\n").map(l => l.replace(/\s*—\s*[\d.]+\s*ريال\s*$/, "").trim()).filter(Boolean).slice(0, 6);
  const hi = name && !/^بدون/.test(name) ? `هلا ${name}` : "هلا والله";
  return `${hi} 👋\nاشتقنا لك في مينيقيش!\nآخر طلب لك كان:\n${lines.map(l => "• " + l).join("\n")}\nتبي نجهز لك نفس الطلب؟ رد علينا بـ «نفس الطلب» ونرتب معك الوقت.`;
}

// pure (tested): who to message today, and how the messages sent so far did
export function pickReorder(orders, nudges, black, now) {
  const by = new Map();
  for (const o of orders) {
    const k = customerKey(o); if (!k) continue;
    const c = by.get(k) || { key: k, name: "", orders: 0, last: null };
    c.orders++; if (o.name && !/^بدون/.test(o.name)) c.name = o.name;
    if (!c.last || Number(o.due) > Number(c.last.due)) c.last = o;
    by.set(k, c);
  }
  const lastNudge = new Map(); for (const n of nudges) lastNudge.set(n.key, Math.max(lastNudge.get(n.key) || 0, Number(n.at)));
  const list = [];
  for (const c of by.values()) {
    const days = Math.floor((now - Number(c.last.due)) / DAY);
    if (days < REORDER.minDays || days > REORDER.maxDays || black.has(c.key)) continue;
    if (now - (lastNudge.get(c.key) || 0) < REORDER.quietDays * DAY) continue;
    list.push({ key: c.key, name: c.name, orders: c.orders, daysSince: days, lastId: String(c.last.id), lastItems: c.last.items || "", lastTotal: c.last.total == null ? null : Number(c.last.total),
      text: reorderText(c.name, c.last.items) });
  }
  list.sort((a, b) => (b.lastTotal || 0) - (a.lastTotal || 0) || a.daysSince - b.daysSince);
  // effect: a message counts as answered when the customer ordered within 7 days after it
  const sent = nudges.map(n => ({ key: n.key, at: Number(n.at), back: orders.some(o => customerKey(o) === n.key && Number(o.created) > Number(n.at) && Number(o.created) - Number(n.at) <= REORDER.backDays * DAY) }));
  const settled = sent.filter(s => s.back || now - s.at > REORDER.backDays * DAY);
  return { list: list.slice(0, 40), sent: sent.length, back: sent.filter(s => s.back).length, settled: settled.length };
}

export async function reorderState(pool, now = Date.now()) {
  const since = now - (REORDER.maxDays + 60) * DAY;
  const orders = (await pool.query(`SELECT id, name, phone, wa_from, total, items, due, created FROM orders WHERE ${LIVE} AND due >= $1`, [since])).rows;
  const nudges = (await pool.query("SELECT key, at FROM reorder_nudges WHERE at >= $1", [since])).rows;
  const black = new Set((await pool.query("SELECT key FROM blacklist")).rows.map(r => r.key));
  const ok = (await pool.query("SELECT value FROM board_settings WHERE key='reorder_text_ok'")).rows[0];
  const on = !!ok && (ok.value === true || ok.value === "true");
  return { on, rule: REORDER, ...pickReorder(orders, nudges, black, now) };
}

export async function recordNudge(pool, b) {
  const key = keyOf(null, b.key);
  if (!key) return { error: "key" };
  const ok = (await pool.query("SELECT value FROM board_settings WHERE key='reorder_text_ok'")).rows[0];
  if (!ok || !(ok.value === true || ok.value === "true")) return { error: "not_approved" };
  const recent = await pool.query("SELECT 1 FROM reorder_nudges WHERE key=$1 AND at > $2", [key, Date.now() - REORDER.quietDays * DAY]);
  if (recent.rows.length) return { ok: true, again: true };
  await pool.query("INSERT INTO reorder_nudges (key, order_id, at, by_dev) VALUES ($1,$2,$3,$4)", [key, /^\d+$/.test(String(b.orderId || "")) ? b.orderId : null, Date.now(), String(b.dev || "").slice(0, 60)]);
  console.log(`reorder: nudge …${key.slice(-4)}`);
  return { ok: true };
}
