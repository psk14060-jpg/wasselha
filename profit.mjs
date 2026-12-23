// «المحاسبة» for the owner (Hassan 2026-12-21: «ارفعها الى ١٠ من ١٠»): the period's estimated profit from what the board already
// knows, the moment the page opens. Everything here is pure and tested. Profit is counted without VAT (VAT is the state's money,
// not income); sales are shown with VAT as everywhere else. A missing number never becomes zero: a missing monthly cost stops the
// profit (it would make it look bigger), an estimate is labelled as one, and anything left out is named under «ما دخل في الحساب».
import { fixed, variable } from "./expenses.mjs";

const r2 = x => Math.round((x + Number.EPSILON) * 100) / 100;
const num = x => { const s = String(x ?? "").trim().replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/٫/g, ".").replace(/[٬,]/g, ""); return /^-?\d+(\.\d+)?$/.test(s) ? +s : null; };
// Used until Hassan saves his own on the page, or a statement brings the real figure (pricing agent, «ملاحظات» 2026-12-21, rows 203 and 209):
// The Chefz keeps 34% (its statement of 1–15 Nov against the transfer); the card machine averages 1.0% with VAT (mada and credit mixed)
export const DEFAULT_TAKE = { "ذا شفز": 0.34 };
export const DEFAULT_CARD = 1;

// «تكلفة_البضاعة»: the unit costs agreed there. Table 4 (with VAT, new boxes) wins over «المنيو والتكاليف», whose sets are too low;
// table 2 fills names the menu tab does not price. Found by their headers, not by row numbers.
export function unitCosts(rows) {
  const agreed = new Map(), extra = new Map(); let mode = 0;
  for (const r of rows || []) {
    const a = String(r?.[0] ?? "").trim(), h = String(r?.[2] ?? "").trim();
    if (a === "الصنف") { mode = h === "التكلفة (منتج + تغليف)" ? 4 : h === "قبل الضريبة" ? 2 : 0; continue; }
    if (!a || /^جدول/.test(a)) { mode = 0; continue; }
    const v = num(r[2]); if (!mode || !(v > 0)) continue;
    if (mode === 4) agreed.set(a, r2(v / 1.15)); else extra.set(a, v);
  }
  return { agreed, extra };
}
export const agreedMenu = (menu, agreed) => menu && menu.map(r => agreed.has(r[0]) ? Object.assign([...r], { 4: agreed.get(r[0]) }) : r);

export const LABELS = { ...fixed, gas: "الغاز", utilities: "الكهرباء والماء", ads: "التسويق", other: "مصاريف أخرى وصيانة" };

// Food cost as a share of menu price (without VAT), from the recipe costs in «المنيو والتكاليف», line by line: a line whose cost is
// unknown leaves only that line out (before 2026-12-21 one unknown line dropped the whole order). A single unpriced line takes the
// rest of its order's value, as in «الأكثر مبيعًا».
export function foodRatio(sold, costs, matchName, feeOf) {
  let cost = 0, value = 0, gross = 0; const unmatched = new Map();
  for (const o of sold) {
    const total = Math.max(0, Number(o.total) - feeOf(o)); gross += total;
    const lines = String(o.items || "").split("\n").map(raw => {
      const t = raw.trim().replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
      const m = t.match(/^(\d+)\s*×\s*(.+)$/); if (!m || !+m[1]) return null;
      const pm = m[2].match(/[—-]\s*(\d+(?:\.\d+)?)\s*(?:ريال|ر)\s*$/);
      const label = m[2].replace(/\s*—.*$/, "").trim();
      const name = costs.has(label) ? label : matchName(label);
      return { qty: +m[1], label, cost: costs.has(name) ? costs.get(name) : null, price: pm ? +pm[1] : null };
    }).filter(Boolean);
    const priced = lines.filter(l => l.price != null), un = lines.filter(l => l.price == null);
    const rest = Math.max(0, total - priced.reduce((t, l) => t + l.price, 0));
    for (const l of lines) {
      const price = l.price != null ? l.price : un.length === 1 ? rest : null;
      if (l.cost == null) { unmatched.set(l.label, (unmatched.get(l.label) || 0) + 1); continue; }
      if (price == null || price <= 0) continue;
      cost += l.cost * l.qty; value += price;
    }
  }
  return { ratio: value > 0 ? Math.round(1e4 * cost / (value / 1.15)) / 1e4 : null, coverage: gross > 0 ? r2(100 * value / gross) : null,
    unmatched: [...unmatched].sort((a, b) => b[1] - a[1]).slice(0, 12) };
}

// What a platform keeps of each riyal sold at menu price: discounts on the restaurant + commission and every fee (marketing, delivery,
// waiting, extras), from the whole history of statements that carry both. «المبلغ اللي يحوّل» is not used: it carries opening
// balances and cash orders. Used only for days whose statement has no fees yet (daily reports, typed days).
export function takeRates(rows) {
  const t = {};
  for (const r of rows || []) {
    const name = String(r[1] || "").trim(), sales = num(r[3]), disc = num(r[4]), fees = num(r[5]);
    if (!name || sales == null || disc == null || fees == null || sales <= 0 || disc < 0 || fees < 0) continue;
    const x = t[name] ||= { sales: 0, take: 0 }; x.sales += sales; x.take += disc + fees;
  }
  return Object.fromEntries(Object.entries(t).map(([k, x]) => [k, x.sales > 0 ? Math.round(1e4 * x.take / x.sales) / 1e4 : null]));
}

export function estimate({ days, directSales, statement, rates, rateSrc, food, waste, plan, cardRate, cardDefault, cardSales, target = 3000 }) {
  const missing = [], left = [], notes = [];
  const lines = [];
  const add = (key, label, amount, kind, note = "", est = false) => lines.push({ key, label, amount: r2(amount), kind, note, est });
  add("direct", "مبيعات المحل والطلبات المباشرة", directSales / 1.15, "in", "بعد المرتجع، بدون التوصيل");
  let appSales = 0, take = 0, takeEst = false;
  for (const s of statement || []) {
    if (s.conflict) { left.push({ key: "app:" + s.name, text: s.name + ": كشف متداخل أو يتعدى الفترة، ما دخل" }); continue; }
    if (s.days < days) left.push({ key: "app:" + s.name, text: s.name + ": " + (s.days ? "مكتوب " + s.days + " من " + days + " يوم" : "ما فيه كشف للفترة"), app: true });
    if (!s.days || s.sales == null) continue;
    appSales += s.withTake || 0; take += s.takeSum || 0;
    if (s.noTake > 0) {
      const rate = rates?.[s.name];
      // no fees in the statement and no rate: its sales stay out (counting them without the platform's cut would inflate the profit)
      if (rate == null) { left.push({ key: "rate:" + s.name, text: s.name + ": نسبة خصم المنصة ما انسجلت، فمبيعاته (" + r2(s.noTake) + " ريال) ما دخلت", rate: s.name }); continue; }
      appSales += s.noTake; take += rate * s.noTake; takeEst = true;
      notes.push(s.name + ": خصم المنصة " + r2(rate * 100) + "٪ " + (rateSrc?.[s.name] || "من كشوفك الشهرية السابقة") + " (خصومات على المطعم + العمولة وكل الرسوم)");
    }
  }
  if (appSales) add("apps", "مبيعات التطبيقات", appSales / 1.15, "in", "بسعر المنيو");
  const revenue = r2(directSales / 1.15 + appSales / 1.15), salesVat = r2(directSales + appSales);
  if (appSales) add("take", "خصم المنصات", take, "out", "عروض وعمولة ورسوم", takeEst);
  if (food?.ratio == null) missing.push({ key: "food", text: "تكلفة الأكل: ما في أصناف لها تكلفة في «المنيو والتكاليف»" });
  else {
    add("food", "تكلفة الأكل والتغليف", food.ratio * revenue, "out", r2(food.ratio * 100) + "٪ من سعر البيع بدون الضريبة", true);
    if (food.coverage < 60) notes.push("نسبة تكلفة الأكل محسوبة من " + r2(food.coverage) + "٪ من قيمة الطلبات (الباقي أصناف بدون تكلفة)");
  }
  if (waste?.cost) add("waste", "الهدر", waste.cost, "out", waste.count + " تسجيل بالتكلفة");
  if (waste?.missing) left.push({ key: "waste", text: "هدر بدون تكلفة: " + waste.missing + " تسجيل" });
  if (cardRate != null && cardSales) add("card", "رسوم الشبكة", cardRate / 100 * cardSales, "out", cardRate + "٪ من مبيعات الشبكة" + (cardDefault ? " (متوسط تسويات الراجحي)" : ""), !!cardDefault);
  else if (cardSales) left.push({ key: "card", text: "رسوم الشبكة: النسبة ما انسجلت" });
  let monthly = 0;
  for (const k of [...Object.keys(fixed), ...variable]) {
    const share = plan?.values?.[k], rows = (plan?.rows || []).filter(x => x.key === k);
    if (share == null) {
      if (fixed[k]) missing.push({ key: k, text: LABELS[k] + ": المبلغ الشهري ما انسجل", fixed: true });
      else left.push({ key: k, text: LABELS[k] + ": ما فيه فاتورة شهر مسجلة", bill: true });
      continue;
    }
    if (!share) continue;
    monthly += share;
    const est = rows.some(x => !x.confirmed && !fixed[k]);
    add(k, LABELS[k], share, "out", rows.map(x => x.source).filter((v, i, a) => a.indexOf(v) === i).join(" · "), est);
  }
  const outs = lines.filter(l => l.kind === "out"), variableCost = r2(outs.filter(l => !variable.includes(l.key) && !fixed[l.key]).reduce((t, l) => t + l.amount, 0));
  const profit = missing.length ? null : r2(revenue - outs.reduce((t, l) => t + l.amount, 0));
  // break-even: the branch's daily sales with VAT that pay the monthly costs, at this period's food, platform and waste share
  const keep = salesVat > 0 ? (revenue - variableCost) / salesVat : null;
  const breakEven = !missing.length && keep > 0 ? r2(monthly / days / keep) : null;
  const top = outs.slice().sort((a, b) => b.amount - a.amount).slice(0, 3).map(l => ({ label: l.label, amount: l.amount, share: revenue > 0 ? r2(100 * l.amount / revenue) : null }));
  return { lines, revenue, salesVat, profit, margin: profit != null && revenue > 0 ? r2(100 * profit / revenue) : null,
    daily: days ? r2(salesVat / days) : null, breakEven, target, top, missing, left, notes, monthly: r2(monthly) };
}
