// Customer location → delivery time and fee, the same way the website does it:
// road distance from the shop (OSRM), else straight line × factor at a set speed; the fee comes from the distance zones.
import { getMenu, isFreeArea, normArea } from "./menu.mjs";

const DEFAULTS = { shop: { lat: 25.3287496, lng: 49.5631309 }, maxKm: 20, fallbackFactor: 1.35, fallbackSpeed: 30, timeFactor: 1.4,
  zones: [{ name: "قريب جدًا", maxKm: 3.5, fee: 5 }, { name: "قريب", maxKm: 7, fee: 5 }, { name: "متوسط", maxKm: 10, fee: 10 }, { name: "بعيد", maxKm: 13, fee: 15 }, { name: "أبعد", maxKm: 20, fee: 20 }] };

const inSaudi = (lat, lng) => lat > 15 && lat < 33 && lng > 34 && lng < 56;

// "[موقع] lat,lng", a Google Maps link (long or short), or "lat, lng" typed by hand
export async function findPoint(text) {
  const t = String(text || "");
  const pick = s => {
    const m = String(s).match(/(?:@|q=|query=|ll=|destination=|\[موقع\]\s*|^|\s)(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/);
    if (!m) return null;
    const lat = +m[1], lng = +m[2];
    return inSaudi(lat, lng) ? { lat, lng } : null;
  };
  const direct = pick(t);
  if (direct) return direct;
  const short = t.match(/https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs)\/[A-Za-z0-9_\-/?=&.]+/);
  if (!short) return null;
  let url = short[0];
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(6000), headers: { "user-agent": "minigeesh-orders" } });
      const loc = r.headers.get("location");
      const hit = pick(decodeURIComponent(loc || ""));
      if (hit) return hit;
      if (!loc) { const body = await r.text(); return pick(decodeURIComponent(body.slice(0, 20000))); }
      url = new URL(loc, url).href;
    } catch { return null; }
  }
  return null;
}

function haversineKm(a, b) {
  const R = 6371, d = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * d / 2) ** 2 + Math.cos(a.lat * d) * Math.cos(b.lat * d) * Math.sin((b.lng - a.lng) * d / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export async function deliveryFor(point) {
  const r = { ...DEFAULTS, ...((await getMenu()).rules || {}) };
  const shop = r.shop || DEFAULTS.shop, zones = r.zones?.length ? r.zones : DEFAULTS.zones;
  let km, minutes, approx = false;
  try {
    const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${shop.lng},${shop.lat};${point.lng},${point.lat}?overview=false`,
      { signal: AbortSignal.timeout(6000), headers: { "user-agent": "minigeesh-orders" } });
    const j = await res.json();
    km = j.routes[0].distance / 1000; minutes = j.routes[0].duration / 60;
    if (!isFinite(km) || !isFinite(minutes)) throw new Error("osrm");
  } catch {
    km = haversineKm(shop, point) * (r.fallbackFactor || 1.35); minutes = km / (r.fallbackSpeed || 30) * 60; approx = true;
  }
  const zone = zones.find(z => km <= z.maxKm);
  return { km: Math.round(km * 10) / 10, minutes: Math.ceil(minutes), approx, // plain map time; the board adds 5 minutes for the road
    zone: zone ? zone.name : null, fee: zone ? zone.fee : null, inRange: !!zone && km <= (r.maxKm || 20),
    mapsUrl: `https://www.google.com/maps?q=${point.lat.toFixed(6)},${point.lng.toFixed(6)}` };
}

export async function migrateLocation(pool) {
  await pool.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS travel_min INT");
  await pool.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS dest TEXT");
}

// Neighbourhood of a map point (OpenStreetMap), so a location without a typed neighbourhood still gets its rules (free areas).
const hoodCache = new Map();
export async function neighbourhoodOf(point) {
  const k = point.lat.toFixed(4) + "," + point.lng.toFixed(4);
  if (hoodCache.has(k)) return hoodCache.get(k);
  let name = "";
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&accept-language=ar&lat=${point.lat}&lon=${point.lng}`,
      { headers: { "user-agent": "minigeesh-kitchen-board/1.0" }, signal: AbortSignal.timeout(6000) });
    const a = (await r.json()).address || {};
    name = String(a.neighbourhood || a.suburb || a.quarter || a.city_district || "").trim();
  } catch {}
  if (hoodCache.size > 1000) hoodCache.clear();
  hoodCache.set(k, name);
  return name;
}

// Which delivery fee an order gets once its map point is known. A website order keeps a fee it was sent with only when it is a real
// fee (> 0): the website sends 0 for a neighbourhood it does not list, and #3 of 2026-12-15 (الغسانية، 15 كم) went out «مجاني» that way.
// Free only for the free neighbourhoods (Hassan 2026-11-05).
export function pickFee({ free, listedFee, source, sentFee, zoneFee }) {
  if (free) return 0;
  if (listedFee != null) return Number(listedFee);
  if (source === "web" && sentFee != null && Number(sentFee) > 0) return Number(sentFee);
  return zoneFee ?? null;
}

// Put the drive on the order: delivery, area label with distance, fee from the zone, total adjusted, map link for the driver.
export async function applyLocation(pool, orderId, point, log = console.log, sourceNote = "") {
  const d = await deliveryFor(point);
  const { rows: [o] } = await pool.query("SELECT id, num, source, total, delivery_fee, note, area FROM orders WHERE id=$1", [orderId]);
  if (!o) return null;
  const oldFee = Number(o.delivery_fee) || 0;
  // the fee of a neighbourhood from the website's list wins (as on the website); a website order keeps the fee it was sent with.
  // The map point then only sets the drive time and the driver's link.
  const areaName = String(o.area || "").replace(/^📍\s*/, "").replace(/\s*·.*$/, "").replace(/\s*\(.*\)\s*$/, "").trim();
  // matched the way the website list is read everywhere else (normArea: «حي», ة/ه, spaces) — an exact match missed some (#28 2026-11-21 الخالدية got no fee)
  const listed = ((await getMenu()).areas || []).find(a => normArea(a.name) === normArea(areaName));
  const hood = listed || isFreeArea(areaName) ? "" : await neighbourhoodOf(point);
  const fee = pickFee({ free: isFreeArea(areaName) || isFreeArea(hood), listedFee: listed ? listed.fee : null, source: o.source, sentFee: o.delivery_fee, zoneFee: d.inRange ? d.fee : null });
  const total = o.total == null ? null : Number(o.total) - oldFee + (fee || 0);
  const keepArea = (/unknown|غير معروف|غير مذكور|^-$/i.test(areaName) ? "" : areaName) || hood.replace(/^حي\s+/, "");
  const area = `📍 ${keepArea ? keepArea + " · " : ""}${d.km} كم${fee === 0 ? " (توصيل مجاني)" : fee != null ? ` (توصيل ${fee} ر)` : " (خارج النطاق)"}`;
  const note = String(o.note || "")
    .replace(/\s*·?\s*📍 الموقع: \S+/g, "")
    .split("·").map(x => x.trim()).filter(x => x && !/^(?:الحي|العنوان|الموقع)\s+غير\s+(?:مذكور|محدد)|^المسافة تقريبية$|^⚠ الموقع أبعد/.test(x)).join(" · ")
    .replace(/(⚠ ناقص: [^·]*?)(?:،\s*)?(?:الحي|رسوم الحي)(?=،|\s*·|$)/g, "$1").replace(/⚠ ناقص:\s*(?:·|$)/g, "").replace(/^\s*·\s*|\s*·\s*$/g, "").trim();
  const note2 = [note.replace(/\s*·?\s*📍 الموقع من طلب سابق[^·]*/g, ""), `📍 الموقع: ${d.mapsUrl}`, sourceNote, d.inRange ? "" : `⚠ الموقع أبعد من نطاق التوصيل (${d.km} كم)`, d.approx ? "المسافة تقريبية" : ""].filter(Boolean).join(" · ").slice(0, 300);
  await pool.query(`UPDATE orders SET type='del', area=$1, delivery_fee=$2, total=$3, note=$4, travel_min=$5, dest=$6, updated=$7 WHERE id=$8`,
    [area.slice(0, 80), fee, total, note2, d.minutes, `${point.lat},${point.lng}`, Date.now(), orderId]);
  log(`wa: location on #${o.num}: ${d.km} km, ${d.minutes} min, fee ${fee}${hood ? " hood=" + hood : ""}${d.approx ? " (approx)" : ""}`);
  return d;
}

// A shared place («جامع …، حي الجامعيين، الهفوف») comes as a short link to its name and address, with no coordinates in it
// (#3 of 2026-12-22 lost its location that way; the place id in the link is off by ~2 km). Its neighbourhood gives the fee, and the
// customer's own link goes to the driver.
export function placeOf(target) {
  let q = ""; try { const u = new URL(target); q = u.searchParams.get("q") || (u.pathname.match(/\/maps\/place\/([^/@]+)/) || [])[1] || ""; q = decodeURIComponent(q.replace(/\+/g, " ")); } catch { return null; }
  if (!/\p{L}/u.test(q)) return null;
  const hood = (q.match(/(?:^|[\s،,])حي\s+([^،,\d]+)/) || [])[1] || "";
  return { name: q.split(/[،,]/)[0].trim().slice(0, 60), hood: hood.replace(/[\u200e\u200f]/g, "").trim().slice(0, 40) };
}
export async function findPlace(text) {
  const short = String(text || "").match(/https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps)\/[A-Za-z0-9_\-]+/);
  if (!short) return null;
  try {
    const r = await fetch(short[0], { redirect: "manual", signal: AbortSignal.timeout(6000), headers: { "user-agent": "minigeesh-orders" } });
    const p = placeOf(r.headers.get("location") || ""); return p && { ...p, url: short[0] };
  } catch { return null; }
}
export async function applyPlace(pool, orderId, place, log = console.log) {
  const { rows: [o] } = await pool.query("SELECT id, num, total, delivery_fee, note, area FROM orders WHERE id=$1", [orderId]);
  if (!o) return null;
  const set = { type: "del", updated: Date.now() }; let known = !!String(o.area || "").trim(), note = String(o.note || "").replace(/\s*·?\s*📍 الموقع: \S+/g, "");
  if (!known && place.hood) {
    const listed = ((await getMenu()).areas || []).find(a => normArea(a.name) === normArea(place.hood));
    const fee = isFreeArea(place.hood) ? 0 : listed ? Number(listed.fee) : null;
    set.area = `${listed ? listed.name : place.hood}${fee === 0 ? " (توصيل مجاني)" : fee != null ? ` (توصيل ${fee} ر)` : ""}`;
    set.delivery_fee = fee; if (o.total != null) set.total = Number(o.total) - (Number(o.delivery_fee) || 0) + (fee || 0);
    note = note.replace(/\s*·?\s*⚠ ناقص: الحي(?=\s*·|$)/, fee == null ? " · ⚠ ناقص: رسوم الحي" : "").replace(/^\s*·\s*/, "");
  }
  else if (!known && !(Number(o.delivery_fee) > 0)) set.delivery_fee = null; // unknown, not free
  const link = `📍 الموقع: ${place.url} (${place.name})`;
  set.note = (note.slice(0, 297 - link.length) + " · " + link).replace(/^ · /, "");
  const k = Object.keys(set);
  await pool.query(`UPDATE orders SET ${k.map((c, i) => `${c}=$${i + 2}`).join(", ")} WHERE id=$1`, [orderId, ...k.map(c => set[c])]);
  log(`wa: place on #${o.num}: hood=${place.hood || "-"} fee=${set.delivery_fee ?? "-"}`);
  return set;
}
