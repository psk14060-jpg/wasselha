// Daily app statements typed on the board (Hassan 2026-12-21, «ابدا كل شي»): the shop writes each platform's sales for a day
// from the platform's own report, so /admin knows the branch's real day. Kept in the board's database: the sheet tab
// «مبيعات_التطبيقات» stays as it is (monthly statements and the executive's reviewed rows win over a typed day).
import { PLATFORMS } from "./decisions.mjs";

export async function migrateAppSales(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS app_sales (
    op_day DATE NOT NULL, platform TEXT NOT NULL, orders INT, sales NUMERIC NOT NULL, by_name TEXT, at BIGINT NOT NULL,
    PRIMARY KEY (op_day, platform))`);
}

const num = v => { const s = String(v ?? "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[٫,]/g, ".").trim(); return s === "" || isNaN(+s) ? null : +s; };

// pure (tested): the sheet's rows win; a typed day joins only where no sheet row covers that platform and day
export function mergeApps(sheet, typed) {
  if (!sheet && !typed) return null;
  const out = [...(sheet || [])];
  for (const t of typed || []) {
    if (out.some(a => a.platform === t.platform && a.from <= t.d && a.to >= t.d)) continue;
    out.push({ platform: t.platform, from: t.d, to: t.d, orders: t.orders || 0, ordersKnown: t.orders != null, sales: t.sales, typed: true });
  }
  return out;
}

export async function typedApps(pool) {
  return (await pool.query("SELECT op_day::text AS d, platform, orders, sales::float AS sales FROM app_sales")).rows;
}

export async function appSalesState(pool, today) {
  const from = new Date(Date.parse(today) - 14 * 864e5).toISOString().slice(0, 10);
  const rows = (await pool.query("SELECT op_day::text AS d, platform, orders, sales::float AS sales, by_name AS by, at FROM app_sales WHERE op_day >= $1 ORDER BY op_day DESC", [from])).rows;
  return { platforms: PLATFORMS, from, today, rows };
}

export async function saveAppSales(pool, b, today) {
  const d = String(b.d || "");
  if (!/^\d{4}-\d\d-\d\d$/.test(d) || d >= today || d < "2026-10-31") return { error: "اختر يومًا مقفلًا (أمس أو قبل)" };
  if (!PLATFORMS.includes(b.platform)) return { error: "platform" };
  const sales = num(b.sales), orders = num(b.orders);
  if (sales == null || sales < 0 || sales > 100000) return { error: "اكتب المبيعات" };
  if (orders != null && (orders < 0 || orders > 2000 || !Number.isInteger(orders))) return { error: "عدد الطلبات غير صحيح" };
  await pool.query(`INSERT INTO app_sales (op_day, platform, orders, sales, by_name, at) VALUES ($1,$2,$3,$4::numeric,$5,$6)
    ON CONFLICT (op_day, platform) DO UPDATE SET orders=$3, sales=$4::numeric, by_name=$5, at=$6`,
    [d, b.platform, orders, sales, String(b.by || "").slice(0, 40), Date.now()]);
  console.log(`appsales: ${d} ${b.platform} ${sales}${orders != null ? " · " + orders + " طلب" : ""}`);
  return { ok: true };
}
