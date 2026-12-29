import fs from "node:fs";
// Every real mistake on the board becomes a check here. Run before every deploy: npm test
import { subsidyFor as subsidyForReal, unifiedName, SUBSIDY_RULE as RULE0 } from "../subsidy.mjs";
import assert from "node:assert/strict";
process.env.SITE_URL = "http://127.0.0.1:1"; // use the built-in menu snapshot
const { fixSamosa, shopQuote, priceOrder, dayHint } = await import("../wa.mjs");
const { getMenu } = await import("../menu.mjs");
const { findPoint } = await import("../location.mjs");
const { keyOf } = await import("../blacklist.mjs");
const { placeUnknown } = await import("../reader.mjs");
const menu = await getMenu();
// async checks are awaited before the summary (2026-12-02: an async check printed ✓ before failing, and grep hid the exit code)
let n = 0; const pending = [];
const t = (name, fn) => { n++; const r = fn(); if (r && r.then) pending.push(r.then(() => console.log("✓", name))); else console.log("✓", name); };

const { normItemLines, linesSum, unpricedLines } = await import("../itemlines.mjs");
t("2026-11-08 #21: بوكس مضاف بسعر مكتوب بأي شكل يدخل الإجمالي", () => {
  const base = "1 × فطائر مثلثة 20 قطعة — 35 ريال";
  for (const add of ["1 × بوكس تشكيلة العائلة ٦٩ ريال", "١ × بوكس تشكيلة العائلة - 69 ر", "1 x بوكس تشكيلة العائلة 69ريال", "1 × بوكس تشكيلة العائلة — ٦٩ ريال"]) {
    const s = normItemLines(base + "\n" + add);
    assert.equal(linesSum(s), 104, add);
    assert.match(s.split("\n")[1], /^1 × بوكس تشكيلة العائلة — 69 ريال$/, add);
  }
  assert.equal(normItemLines("1 × كباجي 10 قطع\n— 20 ريال"), "1 × كباجي 10 قطع — 20 ريال");
  assert.equal(normItemLines("2 × فطائر مثلثة 20 قطعة"), "2 × فطائر مثلثة 20 قطعة");
  assert.deepEqual(unpricedLines(base + "\n1 × بوكس تشكيلة العائلة"), ["1 × بوكس تشكيلة العائلة"]);
});

t("2026-11-03 #12: «سمبوسة مشكل ٢٠» = فطائر مثلثة ٢٠", () => {
  const p = { items: [{ id: "samosa", tag: "20 قطعة", qty: 1, flavor: "مشكل" }] };
  fixSamosa(p, "ابي سمبوسه مشكل ٢٠ قطع", menu);
  assert.deepEqual(p.items.map(i => [i.id, i.tag, i.qty]), [["triangles", "20 قطعة", 1]]);
});
t("2026-11-04 #13: «٣٠ سمبوسة بالفرن جبن ودجاج» = بوكس فطائر ٣٠ (مو ٥٠ سمبوسة جنوبية)", () => {
  const p = { items: [{ id: "samosa", tag: "20 قطعة", qty: 1, flavor: "جبن" }, { id: "samosa", tag: "10 قطع", qty: 1, flavor: "جبن" }, { id: "samosa", tag: "20 قطعة", qty: 1, flavor: "دجاج" }] };
  fixSamosa(p, "٣٠ حبه سمبوسة بالفرن جبن و دجاج", menu);
  assert.deepEqual(p.items.map(i => [i.id, i.tag, i.qty]), [["triangles", "30 قطعة", 1]]);
});
t("السمبوسة الجنوبية / المقلية / بالبر تبقى سمبوسة جنوبية", () => {
  for (const said of ["سمبوسة جنوبية دجاج ٢٠", "سمبوسة مقلية ١٠", "سميوسه البر ١٠ حبات"]) {
    const p = { items: [{ id: "samosa", tag: "10 قطع", qty: 1 }] };
    fixSamosa(p, said, menu); assert.equal(p.items[0].id, "samosa", said);
  }
});
t("2026-11-03 #8: كباجي ٢٠ + ١٠ يتسعّر ٥٨ (مو ٢ × ٢٠ = ٧٦)", () => {
  const b = priceOrder({ items: [{ id: "kabajiSugar", tag: "20 قطعة", qty: 1 }, { id: "kabajiSugar", tag: "10 قطع", qty: 1 }] }, menu);
  assert.equal(b.total, 58);
});
t("2026-11-02: كباجي نوتيلا موجود ومسعّر مثل الكباجي", () => {
  const b = priceOrder({ items: [{ id: "kabajiNutella", tag: "20 قطعة", qty: 1 }] }, menu);
  assert.equal(b.total, 38);
});
t("2026-11-03: بيتزا ٥ قطع ١٢، غازي ٣، ماء ١", () => {
  const b = priceOrder({ items: [{ id: "pizza", tag: "5 قطع", qty: 1 }, { id: "softDrink", tag: "علبة", qty: 2 }, { id: "water", tag: "قارورة", qty: 1 }] }, menu);
  assert.equal(b.total, 12 + 6 + 1);
});
t("2026-11-04: سعر المحل في المحادثة يُقرأ للمقارنة", () => {
  assert.equal(shopQuote([{ dir: "out", body: "125 مع التوصيل" }, { dir: "out", body: "اجهز الطلب" }]), 125);
  assert.equal(shopQuote([{ dir: "out", body: "الحساب 82 ريال" }]), 82);
  assert.equal(shopQuote([{ dir: "out", body: "تم اعتماد طلبك" }]), null);
});
const pin = await findPoint("[موقع] 25.383210,49.586400 البيت");
assert.deepEqual(pin, { lat: 25.38321, lng: 49.5864 }); n++; console.log("✓ دبوس الموقع يُقرأ");
const link = await findPoint("https://www.google.com/maps?q=25.3550,49.5900");
assert.deepEqual(link, { lat: 25.355, lng: 49.59 }); n++; console.log("✓ رابط قوقل ماب يُقرأ");
t("2026-11-04: رقم العميل نفسه بأي صيغة (05 / 966 / أرقام عربية)", () => {
  assert.equal(keyOf(null, "0501112223"), "966501112223");
  assert.equal(keyOf("966501112223"), "966501112223");
  assert.equal(keyOf(null, "٠٥٠١١١٢٢٢٣"), "966501112223");
});
t("2026-11-05 #3: «طلبك اليوم او بكرة» ← «بكرى الجمعه» = بكرة (مو اليوم)", () => {
  const thu = Date.parse("2026-11-05T10:04:00+03:00"); // Thursday
  assert.equal(dayHint(["أرجو تأكيد الطلب", "بكرى الجمعه", "هذا"], thu), 1);
  assert.equal(dayHint(["ابيه بكرة"], thu), 1);
  assert.equal(dayHint(["بعد بكرة العصر"], thu), 2);
  assert.equal(dayHint(["ابيه اليوم"], thu), 0);
  assert.equal(dayHint(["الأحد الساعة ٥"], thu), 3);
  assert.equal(dayHint(["ابي ٢٠ كباجي"], thu), null);
});
t("القاموس: كلمات العملاء اللي ما عرفها القارئ تتحول لأصناف المنيو", () => {
  const cases = [["كباجا 20 حبه", "kabajiSugar", "20 قطعة"], ["٤٢ حبة مني معجنات كب", "cupPizza", "42 قطعة"], ["30 فطاير", "triangles", "30 قطعة"],
    ["١٠ نوتيلا", "kabajiNutella", "10 قطع"], ["قوارب مسخن", "musakhanBoats18", "18 قطعة"], ["ميني كباجي كراميل", "miniCaramel", "35 قطعة"]];
  for (const [text, id, tag] of cases) {
    const p = { items: [{ text }] }; placeUnknown(p, menu);
    assert.equal(p.items[0].id, id, text); assert.equal(p.items[0].tag, tag, text);
  }
});
t("أسماء الكاشير في رواء: بوكس التذوق/الوجبة/الحفلات = ميني بيتزا 5/10/20، بوكس اللمة = 30 فطاير", () => {
  for (const [text, id, tag] of [["بوكس التذوق", "pizza", "5 قطع"], ["2 بوكس الوجبة", "pizza", "10 قطع"], ["بوكس الحفلات", "pizza", "20 قطعة"], ["بوكس اللمة", "triangles", "30 قطعة"]]) {
    const p = { items: [{ text }] }; placeUnknown(p, menu);
    assert.equal(p.items[0].id, id, text); assert.equal(p.items[0].tag, tag, text);
  }
  const p = { items: [{ text: "2 بوكس الوجبة" }] }; placeUnknown(p, menu); assert.equal(p.items[0].qty, 2);
});
t("2026-11-05 دعم التوصيل: أحد–أربعاء ومن ٦٠ ر، ٥ ر أساسي ويزيد إذا الهامش يسمح، لا دعم الخميس/الجمعة ٣–٩", () => {
  const sun = Date.parse("2026-11-08T19:00:00+03:00"), thu = Date.parse("2026-11-12T17:00:00+03:00"), sat = Date.parse("2026-11-07T12:00:00+03:00");
  const o = (items, total, due, extra = {}) => ({ type: "del", source: "call", deliveryFee: 10, total, due, created: Date.now(), items, ...extra });
  const R = { ...RULE0, active: true }; // the rule as it worked while on (cancelled by Hassan 2026-11-08)
  const subsidyFor = (x) => subsidyForReal(x, R);
  assert.equal(subsidyFor(o("1 × كب بيتزا 42 قطعة — 65 ريال", 75, sun)).amount, 5);          // cost unknown: base only
  assert.equal(subsidyFor(o("1 × كباجي جبن سائل برشة سكر 20 قطعة — 38 ريال\n1 × قوارب 18 قطعة — 35 ريال", 83, sun)).amount, 8); // margin allows more
  assert.equal(subsidyFor(o("1 × قوارب 18 قطعة — 35 ريال", 45, sun)).amount, 0);            // under 60
  assert.equal(subsidyFor(o("1 × كب بيتزا 42 قطعة — 65 ريال", 75, thu)).amount, 0);           // Thursday 5 pm
  assert.equal(subsidyFor(o("1 × كب بيتزا 42 قطعة — 65 ريال", 75, sat)).amount, 0);           // Saturday
  assert.equal(subsidyFor(o("1 × كب بيتزا 42 قطعة — 65 ريال", 65, sun, { type: "pick", deliveryFee: null })).amount, 0);
  assert.equal(subsidyFor(o("1 × كب بيتزا 42 قطعة — 65 ريال", 75, sun, { source: "chefz" })).amount, 0);
  assert.equal(subsidyFor(o("1 × كب بيتزا 42 قطعة — 65 ريال", 75, sun, { created: Date.parse("2026-11-01") })).amount, 0);
});
t("الملف المشترك: أصناف اللوحة تتحول للاسم الموحد في «المنيو والتكاليف»", () => {
  const names = ["كب بيتزا (42 حبة)", "كباجي جبن سايل (20 حبة)", "بوكس اللمة – فطاير مثلثة (30 حبة)", "قوارب أجبان مشكلة (18 حبة)", "قوارب مسخن (18 حبة)",
    "قوارب مشكلة أجبان ومسخن (22 حبة)", "ميني بيتزا (5 حبات)", "تشكيلة (48 حبة)", "ببسي (صغير)", "ميني كباجي كراميل مملح (35 حبة)"];
  for (const [t, want] of [["كب بيتزا 42 قطعة", names[0]], ["كباجي جبن سائل برشة سكر 20 قطعة", names[1]], ["فطائر مثلثة 30 قطعة (رانش)", names[2]],
    ["قوارب 18 قطعة", names[3]], ["قوارب المسخن 18 قطعة", names[4]], ["تشكيلة قوارب أجبان ومسخن تشكيلة", names[5]], ["بيتزا 5 قطع", names[6]],
    ["تشكيلة 48 تكفي 8–10", names[7]], ["مشروب غازي علبة", names[8]], ["ميني كباجي بالكراميل 35 قطعة", names[9]], ["كباجي نوتيلا 10 قطع", null]])
    assert.equal(unifiedName(t, names), want, t);
});
t("2026-11-05: أنماط التقارير ما تغيّر شكل اللوحة (رأس اللوحة .bar وأزرار الأصناف .tile)", () => {
  const css = fs.readFileSync(new URL("../src/board.style.css", import.meta.url), "utf8") + fs.readFileSync(new URL("../src/board.template.html", import.meta.url), "utf8");
  for (const cls of ["bar", "tiles", "tile", "card", "muted"]) {
    const bare = css.split("}").filter(r => new RegExp("(^|,)\\s*\\." + cls + "\\s*$").test(r.split("{")[0].trim())).length;
    assert.ok(bare <= 1, "." + cls + " معرّف أكثر من مرة بدون نطاق");
  }
});
await (async () => {
  // 2026-11-05 one courier for close deliveries: suggest only when every customer gets it within 10 minutes of the promised time
  const { suggestBatches } = await import("../batch.mjs");
  const realFetch = globalThis.fetch; globalThis.fetch = async () => { throw new Error("offline"); };
  const T = Date.parse("2026-11-05T18:00:00+03:00"), now = T - 60 * 60e3;
  const row = (id, num, due, dest, extra = {}) => ({ id, num, type: "del", source: "wa", status: "new", due, dest, travel_min: 10, area: "", ...extra });
  const tips = await suggestBatches([
    row(1, 4, T, "25.3400,49.5800"), row(2, 6, T + 5 * 60e3, "25.3460,49.5850"),
    row(3, 7, T + 90 * 60e3, "25.3410,49.5810"),                    // too late in the day to join
    row(4, 8, T, "25.3400,49.5800", { type: "pick" }),               // pickup
    row(5, 9, T, "25.4500,49.7000"),                                 // far away
  ], now);
  globalThis.fetch = realFetch;
  n++; assert.equal(tips.length, 1, "one suggestion"); assert.deepEqual(tips[0].nums.slice().sort(), [4, 6]);
  assert.ok(tips[0].late.every(x => x <= 10 && x >= -15), "every customer within 10 minutes");
  console.log("  ✓ مندوب واحد: يقترح #4 و#6 فقط، وكل عميل يوصله خلال ١٠ دقائق");
})();
const { isFreeArea } = await import("../menu.mjs");
t("2026-11-05: النايفية والعزيزية توصيل مجاني بأي صيغة للاسم", () => {
  for (const x of ["النايفية", "حي النايفيه", "📍 العزيزية · 3.2 كم (توصيل 10 ر)", "العزيزيه (توصيل 5 ر)"]) assert.ok(isFreeArea(x), x);
  for (const x of ["المهندسين", "السلمانية", ""]) assert.ok(!isFreeArea(x), x);
});
const { canonArea } = await import("../sheets.mjs");
t("2026-11-06 الملف المشترك: اسم واحد لكل حي (المطرفي)", () => {
  for (const x of ["المطيرفي", "حي المطرفي", "المطرفى", "📍 المطيرفي · 2.3 كم (توصيل 10 ر)"]) assert.equal(canonArea(x), "المطرفي", x);
  assert.equal(canonArea("📍 حي النايفية · 1.1 كم (توصيل مجاني)"), "النايفية");
  assert.equal(canonArea("📍 1.1 كم (توصيل 5 ر)"), "");
});
const cap = await import("../capacity.mjs");
t("2026-11-06 «أقرب وقت»: فرن وقلي يشتغلون بنفس الوقت، القلي يكبر مع عدد الحبات", () => {
  const M = { oven: { lanes: 2, min: 14 }, fry: { lanes: 1, base: 6, per10: 3 } }, T = Date.parse("2026-11-06T17:00:00+03:00");
  const hm = ms => new Date(ms + 3 * 3600e3).toISOString().slice(11, 16), open = cap.openOf(T), none = { oven: [], fry: [] };
  assert.deepEqual(cap.stationsOf("1 × كب بيتزا 42 قطعة\n2 × كباجي جبن سائل برشة سكر 20 قطعة"), { oven: true, fryPcs: 40 });
  assert.equal(hm(cap.nextReady(none, T, "1 × قوارب 18 قطعة", M, open)), "17:14");                         // oven only
  assert.equal(hm(cap.nextReady(none, T, "1 × كباجي جبن سائل برشة سكر 20 قطعة", M, open)), "17:12");       // 6 + 3×2
  assert.equal(hm(cap.nextReady(none, T, "1 × قوارب 18 قطعة\n1 × كباجي جبن سائل برشة سكر 40 قطعة", M, open)), "17:18"); // max(14, 18)
  const fryBusy = cap.kitchenJobs([{ status: "prep", prepAt: T, items: "1 × كباجي جبن سائل برشة سكر 20 قطعة" }], T, M);
  assert.equal(hm(cap.nextReady(fryBusy, T, "1 × قوارب 18 قطعة", M, open)), "17:14");                      // fryer busy does not slow the oven
  assert.equal(hm(cap.nextReady(fryBusy, T, "1 × كباجي جبن سائل برشة سكر 20 قطعة", M, open)), "17:24");    // waits for the fryer
  const noon = Date.parse("2026-11-06T12:30:00+03:00");
  assert.equal(hm(cap.nextReady(none, noon, "1 × قوارب 18 قطعة", M, cap.openOf(noon))), "15:30");
});
t("2026-11-06: صفحة اللوحة المبنية تشتغل (ملفات مشتركة بنفس أسماء المتغيرات كسرت الصفحة كاملة)", () => {
  const h = fs.readFileSync(new URL("../public/board.html", import.meta.url), "utf8");
  for (const [, code] of h.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(code);
});
{ const { typeHint } = await import("../wa.mjs");
  t("typeHint: آخر كلام العميل عن الاستلام أو التوصيل هو اللي يحكم", () => {
    assert.equal(typeHint(["فيه توصيل اليوم للسلمانيه الجنوبيه ؟", "قبل 5", "تمام حطه استلام", "ممتاز"]), "pick");
    assert.equal(typeHint(["ابي استلام", "لا خلاص ابي توصيل"]), "del");
    assert.equal(typeHint(["بجي اخذه الساعة 6"]), "pick");
    for (const t of ["اريده توصيل", "انا ابغاه توصيل وفي تعبئة الرابط مكتوب موعد الاستلام"]) assert.equal(typeHint([t]), "del"); // #3 of 2026-12-22
    assert.equal(typeHint(["فيه توصيل للمطرفي؟"]), null);      // a question is not a choice
    assert.equal(typeHint(["20 قطعة فطاير"]), null);
  }); }
t("2026-11-07 #35: سطر صنف انكسر بـ Enter ما يصفّر الإجمالي", () => {
  const h = fs.readFileSync(new URL("../public/board.html", import.meta.url), "utf8");
  assert.match(h, /const joinItemLines=normItemLines/); assert.match(h, /function normItemLines/);
  const [join, sum] = [normItemLines, linesSum];
  const broken = "1 × كباجي جبن سائل برشة سكر 10\nقطعة — 20\n ريال";
  assert.equal(join(broken), "1 × كباجي جبن سائل برشة سكر 10 قطعة — 20 ريال");
  assert.equal(sum(broken), 20);
  assert.equal(sum("1 × قوارب 18 قطعة — 35 ريال\n2 × كب بيتزا 28 قطعة — 94 ريال"), 129);
});

// the subsidy is off now (Hassan 2026-11-08)
assert.equal(subsidyForReal({ type: "del", source: "call", deliveryFee: 10, total: 75, due: Date.parse("2026-11-08T19:00:00+03:00"), created: Date.now(), items: "1 × كب بيتزا 42 قطعة — 65 ريال" }).amount, 0);
t("CSS كله داخل <style> (ما فيه شي بعد </style>)", () => {
  const css = fs.readFileSync(new URL("../src/board.style.css", import.meta.url), "utf8");
  assert.equal(css.trim().endsWith("</style>"), true);
});
t("2026-11-09 مندوب التوصيل المجاني: «تم توصيل الطلب» تُفهم، والكلام العادي لا", async () => {
  const { DELIVERED, isCourier } = await import("../courier.mjs");
  for (const s of ["تم توصيل الطلب", "تم تسليم اطلب", "تم تسليم الطلب ✅", "سلمت الطلب", "وصلته", "تم", "تمت التوصيل #12"]) assert.ok(DELIVERED.test(s), s);
  for (const s of ["وين الموقع؟", "العميل ما يرد", "بطلع الحين", "كم الحساب"]) assert.ok(!DELIVERED.test(s), s);
  const keep = process.env.COURIER_PHONES; process.env.COURIER_PHONES = "0500000001";
  assert.ok(isCourier("966500000001")); assert.ok(isCourier("0500000001")); assert.ok(!isCourier("966553214828"));
  delete process.env.COURIER_PHONES; assert.ok(!isCourier("966500000001")); if (keep) process.env.COURIER_PHONES = keep;
  assert.ok(!/\b5\d{8}\b/.test(fs.readFileSync(new URL("../courier.mjs", import.meta.url), "utf8")), "no phone number in courier.mjs (public repo)");
});
t("2026-11-11 فصل الفواتير عن صور العملاء: صورة عميل ما تصير فاتورة، وفاتورة ما تروح للقارئ", async () => {
  const src = fs.readFileSync(new URL("../purchases.mjs", import.meta.url), "utf8");
  assert.ok(src.includes("if (!who) {") && src.includes("return null; } // only Hassan and Suleiman"), "purchases only from allowed senders");
  const wa = fs.readFileSync(new URL("../wa.mjs", import.meta.url), "utf8");
  assert.ok(wa.includes("isPurchaseSender(pool, m.from)") && wa.includes("!invoiceIds.has(r.id)"), "reader skips invoices");
});
t("2026-11-12 #3: «30 سمبوسة جنوبية بر» = سمبوسة جنوبية 20 + 10 (مو فطائر 30)", async () => {
  const { fixSamosa } = await import("../wa.mjs");
  const menu = { products: [
    { id: "samosa", variants: [{ tag: "10 قطع", price: 20 }, { tag: "20 قطعة", price: 38 }] },
    { id: "triangles", variants: [{ tag: "10 قطع", price: 20 }, { tag: "20 قطعة", price: 35 }, { tag: "30 قطعة", price: 45 }] }] };
  const p = { items: [{ id: "triangles", tag: "30 قطعة", qty: 1, flavor: "" }] };
  fixSamosa(p, "ابي ٣٠ قطعه سمبوسة جنوبية بر", menu);
  assert.deepEqual(p.items.map(i => i.id + ":" + i.tag + "x" + i.qty).sort(), ["samosa:10 قطعx1", "samosa:20 قطعةx1"]);
  const q = { items: [{ id: "triangles", tag: "20 قطعة", qty: 1, flavor: "" }] };
  const r = { items: [{ id: "triangles", tag: "30 قطعة", qty: 1, flavor: "جبن ودجاج" }] };
  fixSamosa(r, "لا\n30 حبه مكس بر عكاوي دجاج\nخلاص كباجي", menu); // the real #3 chat: no «سمبوسة» word, «بر» alone
  assert.equal(r.items.filter(i => i.id === "samosa").length, 2);
  fixSamosa(q, "20 سمبوسة دجاج", menu); // plain «سمبوسة» stays triangles
  assert.equal(q.items[0].id, "triangles");
});
t("2026-11-15 قائمة مرسلي المشتريات تُقرأ سواء رجعت نص أو كائن (عمود json)", async () => {
  const src = fs.readFileSync(new URL("../purchases.mjs", import.meta.url), "utf8");
  assert.ok(src.includes('typeof r.value === "string"'), "senders() handles a parsed json value");
});
t("2026-11-15 #13: إجمالي طلب الواتساب = الأصناف + التوصيل (كان 16 والصحيح 26)", async () => {
  const { expectedTotal } = await import("../totals.mjs");
  assert.equal(expectedTotal({ source: "wa", type: "del", items: "1 × مناقيش 10 قطع — 21 ريال", delivery_fee: 5, total: 16 }), 26);
  assert.equal(expectedTotal({ source: "wa", type: "pick", items: "1 × مناقيش 10 قطع — 21 ريال\n2 × كب بيتزا — 30 ريال", delivery_fee: 5 }), 51);
  assert.equal(expectedTotal({ source: "call", type: "del", items: "1 × فطائر ٣٠ قطعة ٤٥ ريال", delivery_fee: 0 }), 45);
  assert.equal(expectedTotal({ source: "web", type: "del", items: "1 × مناقيش 10 قطع — 21 ريال", delivery_fee: 5 }), null); // website keeps its own total
  assert.equal(expectedTotal({ source: "chefz", type: "pick", items: "1 × مناقيش 10 قطع — 21 ريال" }), null);
  assert.equal(expectedTotal({ source: "wa", type: "del", items: "1 × مناقيش 10 قطع — 21 ريال\n1 × صوص", delivery_fee: 5 }), null); // unpriced line: keep
  assert.equal(expectedTotal({ source: "wa", type: "del", items: "1 × مناقيش 10 قطع — 21 ريال", note: "خصم 5", delivery_fee: 5 }), null); // typed discount: keep
  const srv = fs.readFileSync(new URL("../server.mjs", import.meta.url), "utf8");
  assert.ok(srv.includes("fixOpenTotals(pool)") && (srv.match(/fixTotal\(pool/g) || []).length >= 2, "checked on insert, edit and every minute");
});
t("2026-11-16 الملخص التنفيذي: سطر اليوم من كل القنوات (المحل محسوب، ذا شيفز والتوصيل والملغي برا المبيعات)", async () => {
  const { execRow, HEADERS } = await import("../execsummary.mjs");
  const due = Date.parse("2026-11-15T18:00:00+03:00");
  const orders = [
    { id: 1, source: "shop", type: "pick", status: "done", total: 50, due, phone: "0501111111" },
    { id: 2, source: "wa", type: "del", status: "done", total: 26, delivery_fee: 5, due, wa_from: "966502222222" },
    { id: 3, source: "chefz", type: "pick", status: "done", total: 67.5, due },
    { id: 4, source: "call", type: "pick", status: "cancelled", total: 30, due, phone: "0503333333" },
  ];
  const events = [{ order_id: 1, to_status: "prep", at: due - 20 * 60e3 }, { order_id: 1, to_status: "ready", at: due - 8 * 60e3 },
    { order_id: 2, to_status: "prep", at: due - 30 * 60e3 }, { order_id: 2, to_status: "ready", at: due - 22 * 60e3 }, { order_id: 2, to_status: "out", at: due + 10 * 60e3 }];
  const row = execRow("2026-11-15", { orders, returns: [{ amount: 10 }], waste: [{ cost: 10 }], events, seenBefore: new Set(["966501111111"]) });
  const col = n => row[HEADERS.indexOf(n)];
  assert.equal(col("اليوم"), "الأحد");
  assert.equal(col("عدد الطلبات"), 2);
  assert.equal(col("المبيعات (بدون التوصيل وذا شيفز، بعد المرتجع)"), 50 + 21 - 10);
  assert.equal(col("المحل"), 50); assert.equal(col("واتساب"), 21); assert.equal(col("ذا شيفز"), 67.5);
  assert.equal(col("رسوم التوصيل المحصلة"), 5);
  assert.equal(col("طلبات ملغية"), 1); assert.equal(col("قيمة الملغي"), 30);
  assert.equal(col("الهدر بالتكلفة شامل الضريبة"), 11.5);
  assert.equal(col("متوسط التحضير (دقيقة)"), 10);
  assert.equal(col("طلبات متأخرة"), 1); // the delivery left after its departure time
  assert.equal(col("عملاء جدد"), 1); assert.equal(col("عملاء متكررون"), 1);
  assert.equal(col("طلبات مسعّرة"), 2); assert.equal(col("طلبات التطبيقات"), 1);
  assert.equal(col("متوسط الطلب"), 30.5); // sales ÷ priced direct orders, apps without a price do not pull it down
  assert.equal(row.length, HEADERS.indexOf("أُعدّ في")); // «أُعدّ في» and the payment columns are added when written
});
t("2026-11-17 /tv و/admin: جمع الأسبوع، الأسبوع الناقص، والرموز منفصلة", async () => {
  const { sumDays, codeOk, weekStart } = await import("../dash.mjs");
  const day = (d, sales, priced, keys) => ({ d, orders: priced, sales, priced, apps: 0, ch: { shop: 0, call: sales, wa: 0, web: 0, chefz: 0 }, fees: 0, cancelled: 0, cancelledValue: 0, returns: 0, waste: 0, preps: [10, 14], lateOut: 1, latePrep: 0, keys });
  const s = sumDays([day("2026-11-08", 100, 2, [["A", "2026-11-01"]]), day("2026-11-09", 200, 3, [["B", "2026-11-09"], ["A", "2026-11-01"]]), day("2026-11-20", 999, 1, [])], "2026-11-08", "2026-11-14");
  assert.equal(s.sales, 300); assert.equal(s.avg, 60); assert.equal(s.prep, 12); assert.equal(s.late, 2);
  assert.equal(s.newCust, 1); assert.equal(s.retCust, 1); // a customer counted once per week
  assert.equal(weekStart("2026-11-17"), "2026-11-15");
  const old = [process.env.TV_CODE, process.env.OWNER_CODE];
  process.env.TV_CODE = "1111"; process.env.OWNER_CODE = "2222";
  assert.ok(codeOk("tv", "1111") && !codeOk("admin", "1111") && codeOk("admin", "2222") && !codeOk("tv", "2222"));
  delete process.env.OWNER_CODE; process.env.SUPERVISOR_CODE = "2222";
  assert.ok(!codeOk("admin", "2222"), "admin never falls back to the supervisor code");
  [process.env.TV_CODE, process.env.OWNER_CODE] = old; if (old[0] === undefined) delete process.env.TV_CODE; if (old[1] === undefined) delete process.env.OWNER_CODE; delete process.env.SUPERVISOR_CODE;
  const tv = fs.readFileSync(new URL("../src/tv.template.html", import.meta.url), "utf8");
  for (const bad of ["رصيد", "أرباح", "عمولة", "phone", "wa_from"]) assert.ok(!tv.includes(bad), "TV page must not show " + bad);
  const srv = fs.readFileSync(new URL("../server.mjs", import.meta.url), "utf8");
  assert.ok(/kind === "tv"\) \{ if \(!tvAuthed\(req\)\)/.test(srv), "/tv data needs Hassan's code (TV session), not the cashier's board login");
  assert.ok(/\["\/api\/board\/reports", "\/api\/board\/customers", "\/api\/board\/taste", "\/api\/board\/reorder", "\/api\/board\/reorder\/sent"\]\.includes\(p\)[\s\S]{0,400}ownerOk\(req\.headers\["x-owner-code"\]\)/.test(srv), "reports need the owner's code (the board is open at the cashier)");
});

t("2026-11-17 طلبات المدير التنفيذي: محادثات واتساب، الدفع، وقت التوصيل، ولا أرقام جوال في الكود", async () => {
  const { waRow, dayWindow } = await import("../wastats.mjs");
  const [f] = dayWindow("2026-11-16"); const min = 60e3;
  const msgs = [
    { wa_from: "966500000011", dir: "in", at: f + 60 * min }, { wa_from: "966500000011", dir: "out", at: f + 64 * min },
    { wa_from: "966500000022", dir: "in", at: f + 120 * min }, { wa_from: "966500000022", dir: "in", at: f + 121 * min }, { wa_from: "966500000022", dir: "out", at: f + 130 * min },
    { wa_from: "966500000033", dir: "in", at: f + 200 * min },                       // never answered
    { wa_from: "966500000099", dir: "in", at: f + 10 * min },                        // the courier: not a customer
    { wa_from: "966500000044", dir: "in", at: f - 30 * min },                        // the day before
  ];
  const orders = [{ wa_from: "966500000011", phone: "", status: "done", created: f + 70 * min }, { wa_from: "", phone: "0500000033", status: "cancelled", created: f + 210 * min }];
  const r = waRow("2026-11-16", { msgs, orders, exclude: new Set(["500000099"]) });
  assert.deepEqual(r.slice(2), [3, 1, 0.33, 7, 7, 1]); // 3 conversations, 1 order (the cancelled one not counted), replies 4 and 10 min, 1 without reply
  const { payCols, HEADERS } = await import("../execsummary.mjs");
  assert.deepEqual(payCols([{ status: "done", source: "wa", total: 50, pay: "cash" }, { status: "done", source: "call", total: 30, pay: "card" },
    { status: "done", source: "shop", total: 20, pay: null }, { status: "cancelled", source: "wa", total: 99, pay: "cash" }, { status: "done", source: "hunger", total: 40, pay: "app" }]), [50, 30, 0, 20]);
  assert.equal(HEADERS[HEADERS.indexOf("أُعدّ في") + 1], "كاش (المحصّل)"); // new columns go after the old last one
  const { deliveryMore } = await import("../sheets.mjs");
  assert.deepEqual(deliveryMore({ type: "del", source: "wa", note: "· سلّمه المندوب (واتساب)" }, [{ to_status: "out", at: 1000 }, { to_status: "done", at: 1000 + 18 * min }]), [18, "مندوب التوصيل المجاني"]);
  assert.deepEqual(deliveryMore({ type: "pick", source: "wa" }, []), ["", ""]);
  for (const f of ["server.mjs", "courier.mjs", "sheets.mjs", "wa.mjs", "purchases.mjs"]) {
    const src = fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
    assert.ok(!/["'](?:966|0)?5\d{8}["']/.test(src), "phone number in " + f + " (the repository is public)");
  }
});
t("2026-11-17 تعريف واحد للعملاء والتأخير بين التقرير والشيت، وعدّ الطلبات بدون رقم", async () => {
  const { weekCustomers } = await import("../reports.mjs");
  const pool = { query: async () => ({ rows: [
    { wa_from: "966500000011", phone: "", d: "2026-11-01" }, { wa_from: "", phone: "0500000011", d: "2026-11-16" }, // same customer in two formats
    { wa_from: "", phone: "٠٥٠٠٠٠٠٠٢٢", d: "2026-11-17" }, { wa_from: "966500000022", phone: "", d: "2026-11-18" },   // new this week, twice
    { wa_from: "", phone: "", d: "2026-11-17" } ] }) };
  assert.deepEqual(await weekCustomers(pool, "2026-11-15", "2026-11-22"), { newCustomers: 1, returning: 1 });
  const { noPhone } = await import("../execsummary.mjs");
  assert.equal(noPhone([{ status: "done", source: "shop", phone: "" }, { status: "done", source: "call", phone: "0500000011" },
    { status: "done", source: "hunger", phone: "" }, { status: "cancelled", source: "shop", phone: "" }, { status: "done", source: "wa", wa_from: "966500000033" }]), 1);
  const rep = fs.readFileSync(new URL("../reports.mjs", import.meta.url), "utf8");
  assert.ok(rep.includes("(Number(o.travel_min) || 15) * 60e3") && rep.includes(">= 60e3) late++"), "report lateness = execRow lateness");
  assert.ok(rep.includes("canonArea(o.area)"), "delivery areas in the report use the sheet's one spelling");
});
t("2026-11-17 #23: طلب واتساب أو اتصال لازم فيه رقم جوال", () => {
  const b = fs.readFileSync(new URL("../src/board.template.html", import.meta.url), "utf8");
  assert.ok(/\["wa","call"\]\.includes\(segVal\("srcSeg"\)\)&&\$\("phone"\)\.value/.test(b), "the form refuses a WhatsApp/phone order without a number");
});
t("2026-11-18 فواتير المشتريات تنحفظ PDF (صورة الجوال تصير صفحة)", async () => {
  const { toPdf, paperBox } = await import("../purchases.mjs");
  const { default: sharp } = await import("sharp");
  // a white «paper» on a dark «table», like a receipt photo
  const paper = await sharp({ create: { width: 300, height: 500, channels: 3, background: "#f2f2f2" } }).png().toBuffer();
  const photo = await sharp({ create: { width: 600, height: 900, channels: 3, background: "#1a1a1a" } }).composite([{ input: paper, left: 150, top: 200 }]).jpeg().toBuffer();
  const box = await paperBox(sharp, photo);
  assert.ok(box.left > 100 && box.left < 150 && box.width < 400 && box.top > 150 && box.height < 600, "crops to the paper: " + JSON.stringify(box));
  const r = await toPdf(photo, "image/jpeg");
  assert.equal(r.type, "application/pdf"); assert.equal(r.bytes.subarray(0, 5).toString(), "%PDF-");
  const pdf = Buffer.from("%PDF-1.4 test"); assert.equal((await toPdf(pdf, "application/pdf")).bytes, pdf); // a PDF stays as sent
  const plain = await sharp({ create: { width: 400, height: 400, channels: 3, background: "#ffffff" } }).jpeg().toBuffer();
  assert.deepEqual(await paperBox(sharp, plain), { left: 0, top: 0, width: 400, height: 400 }); // no table: whole photo
});
t("2026-11-18 رسوم الموقع الجديدة تنطبق على الطلبات المفتوحة (siteFee)", async () => {
  const { siteFee, hoodOf } = await import("../menu.mjs");
  const areas = [{ name: "الجوهرة", fee: 5 }, { name: "حي المحمدية", fee: 10 }];
  assert.equal(hoodOf("📍 الجوهرة · 4 كم (توصيل 10 ر)"), "الجوهرة");
  assert.equal(siteFee(areas, "الجوهرة (توصيل 10 ر)"), 5);
  assert.equal(siteFee(areas, "المحمدية (توصيل 15 ر)"), 10);
  assert.equal(siteFee(areas, "النايفية (توصيل 10 ر)"), 0);
  assert.equal(siteFee(areas, "حي غير موجود (توصيل 20 ر)"), null);
  const srv = fs.readFileSync(new URL("../server.mjs", import.meta.url), "utf8");
  assert.ok(/if \(fee >= old\)[^\n]*kept/.test(srv), "a confirmed fee is never raised");
});
t("2026-11-18 «شفت إعلانكم» يسجّل المصدر", async () => {
  const { adSource } = await import("../admention.mjs");
  assert.equal(adSource("مرحبا، شفت إعلانكم في إنستقرام وأبي أطلب"), "إنستقرام");
  assert.equal(adSource("شفت اعلانكم بالانستا"), "إنستقرام");
  assert.equal(adSource("هلا شفت اعلانكم في التيك توك"), "تيك توك");
  assert.equal(adSource("شفت إعلانكم"), "إعلان غير محدد");
  assert.equal(adSource("ابي اطلب 20 فطاير"), null);
  const srv = fs.readFileSync(new URL("../server.mjs", import.meta.url), "utf8");
  assert.ok(srv.includes("if (!o.heard && o.waFrom) o.heard = await heardFromAd(pool, o.waFrom)"), "a new WhatsApp order takes the ad source");
});
t("2026-11-19 أسماء مكتوبة باليد تتوحد (20-قطعة، 30قطعة، 10 حبه، مثلث)", async () => {
  const { unifiedName } = await import("../subsidy.mjs");
  const names = ["فطاير مثلثة 20 قطعة", "فطاير مثلثة 30 قطعة", "كباجي جبن سائل برشة سكر 10 قطع", "كباجي جبن سائل برشة سكر 30 قطعة"];
  assert.equal(unifiedName("فطائر مثلثة 20-قطعة", names), "فطاير مثلثة 20 قطعة");
  assert.equal(unifiedName("فطائر مثلث 30قطعة", names), "فطاير مثلثة 30 قطعة");
  assert.equal(unifiedName("كباجي جبن سائل برشة سكر 10 حبه", names), "كباجي جبن سائل برشة سكر 10 قطع");
  assert.equal(unifiedName("كباجي جبن سائل برشة سكر30 قطعة", names), "كباجي جبن سائل برشة سكر 30 قطعة");
});
t("2026-11-19 الدفع ومن وين عرفتنا إلزامية، وإقفال الطلب يسأل كيف دفع", () => {
  const b = fs.readFileSync(new URL("../src/board.template.html", import.meta.url), "utf8");
  assert.ok(!/data-v="" aria-pressed="true">(بعدين|ما سألت)/.test(b), "no ready-made «بعدين» / «ما سألت»");
  assert.ok(b.includes('!isApp(segVal("srcSeg"))&&!segVal("paySeg")'), "form requires the payment");
  assert.ok(!b.includes('!segVal("heardSeg")'), "«من وين عرفتنا» stays optional (Hassan 2026-11-19 13:26: most customers do not answer)");
  assert.ok(b.includes('a==="go"&&b.dataset.to==="done"&&!isApp(o.source)&&!o.pay'), "done asks for the payment");
});
t("2026-11-20 #4 MG-6SYX2: اعتماد في محادثة ثانية فيها رقم طلب الموقع يعتمده", () => {
  const w = fs.readFileSync(new URL("../wa.mjs", import.meta.url), "utf8");
  assert.ok(w.includes("dir='out' AND at > $2 AND at <= $3 AND body ~* 'MG-[A-Z0-9]{4,8}'"), "approval looks for a website order number the shop wrote in this chat");
});

t("2026-11-20 #20/#21: طلب موقع انرسل من رقم ثاني + اعتماد في محادثة العميل = نفس الطلب", () => {
  const w = fs.readFileSync(new URL("../wa.mjs", import.meta.url), "utf8");
  assert.ok(w.includes("linked_to_relayed_website_order") && w.indexOf("linked_to_relayed_website_order") < w.indexOf("const o = await insertOrder({ ref: null, source: \"wa\""), "checked before a new WhatsApp order is created");
});
t("2026-11-20 تجربة 1: سطر الإضافات يعرض بيتزا/مناقيش 5 قطع والمشروب والماء", () => {
  const b = fs.readFileSync(new URL("../src/board.template.html", import.meta.url), "utf8");
  assert.ok(b.includes("const isAddonLine=l=>ADDON.test(l.name)||/^5\\s/.test(l.tag||\"\")"), "a 5-piece line counts as the add-on");
});
t("2026-11-21 #28 الخالدية بدون رسوم: الحي يُطابق بـ normArea، وطلب واتساب/اتصال مفتوح برسوم 0 ياخذ رسوم الموقع", () => {
  const loc = fs.readFileSync(new URL("../location.mjs", import.meta.url), "utf8");
  assert.ok(loc.includes("normArea(a.name) === normArea(areaName)"), "neighbourhood matched like the website list");
  const srv = fs.readFileSync(new URL("../server.mjs", import.meta.url), "utf8");
  assert.ok(srv.includes("fee-fix:") && srv.includes("source IN ('wa','call')"), "open WhatsApp/phone deliveries with fee 0 get the website fee");
});

const SUP = await import("../supplies.mjs");
t("2026-11-26 المشتريات: الضريبة 15٪ من الإجمالي للمورد المسجّل، وصفر لغير المسجّل", () => {
  assert.equal(SUP.vatOf(5000, true), 652.17);
  assert.equal(SUP.vatOf("1,150", true), 150);
  assert.equal(SUP.vatOf(10, false), 0);
});
t("2026-11-26 المشتريات: مثال ثلاجة المدينة — 12 صنف مجموعها 4,950، والطحين 9 من 10 يدخل 405 كيلو وكيس ناقص", () => {
  const prices = [207, 42.55, 310, 477.25, 174.8, 239.65, 190, 245, 98, 185, 230, 120], qty = [6, 10, 3, 1, 2, 1, 1, 1, 2, 1, 1, 2];
  const lines = SUP.cleanLines(prices.map((p, i) => ({ name: "صنف " + i, unit: i === 1 ? "كيس" : "كرتون", factor: i === 1 ? 45 : 10, base: "كيلو", billed: qty[i], received: i === 1 ? 9 : qty[i], price: p })));
  assert.equal(SUP.linesSum(lines), 4950);
  const { stock, short } = SUP.receipt(lines);
  assert.equal(stock.find(s => s.item === "صنف 1").qty, 405);
  assert.deepEqual(short, ["1 كيس صنف 1"]);
});
t("2026-11-26 المشتريات: صرف الدرج له مفتاح ثابت لكل فاتورة (ما يتكرر بالحفظ المرتين) والاعتماد مرة وحدة", () => {
  const src = fs.readFileSync(new URL("../supplies.mjs", import.meta.url), "utf8");
  assert.ok(src.includes("key TEXT NOT NULL UNIQUE") && src.includes("`pinv-${i.id}-cash`") && src.includes("ON CONFLICT (key) DO NOTHING"), "drawer move keyed per invoice");
  assert.ok(src.includes("WHERE id=$1 AND status='draft' RETURNING id"), "approve only moves a draft");
  assert.ok(src.includes("UNIQUE (inv_id, item)"), "stock enters once per invoice line");
  const board = fs.readFileSync(new URL("../public/board.html", import.meta.url), "utf8");
  assert.ok(board.includes('href="/supplies"') && board.includes('id="weekChip"'), "header link to المشتريات, weekly sales kept in ⋯");
});
t("2026-11-26 23:03 «مبيعات اليوم» ما تظهر في شريط اللوحة (للمالك فقط)", () => {
  const board = fs.readFileSync(new URL("../public/board.html", import.meta.url), "utf8");
  assert.ok(!board.includes("مبيعات اليوم <b>"), "no today-sales chip on the kitchen screen");
});
const { priceKiosk } = await import("../kiosk.mjs");
t("2026-11-26 شاشة العميل: السعر من المنيو مو من الصفحة، والصنف الغلط ينرفض", () => {
  const r = priceKiosk(menu, [{ id: "triangles", tag: "20 قطعة", qty: 2, flavor: "رانش", price: 1 }, { id: "boats18", tag: "18 قطعة", qty: 1 }]);
  assert.equal(r.items, "2 × فطائر مثلثة 20 قطعة (رانش) — 70 ريال\n1 × قوارب 18 قطعة — 35 ريال");
  assert.equal(r.total, 105);
  assert.ok(priceKiosk(menu, [{ id: "x", tag: "1", qty: 1 }]).error);
  assert.ok(priceKiosk(menu, []).error);
  const board = fs.readFileSync(new URL("../public/board.html", import.meta.url), "utf8");
  assert.ok(board.includes('data-act="kioskpay"'), "the cashier sends a paid customer-screen order to the kitchen");
});
t("2026-11-28 #4 موقع طلب سابق ينستخدم بس لما العميل يطلب توصيل في المحادثة نفسها", () => {
  const src = fs.readFileSync(new URL("../wa.mjs", import.meta.url), "utf8");
  assert.ok(!src.includes('wantDelivery: p.type !== "pick"'), "an unknown type must not pull an old location");
  assert.ok(src.includes('wantDelivery: saidType === "del"'));
});
const dec = await import("../decisions.mjs");
t("2026-11-30 لوحة الإدارة: هدف الفرع من الأيام المكتملة فقط، وسطر هنقرستيشن اليومي بتاريخ واحد ينقرأ", () => {
  const apps = dec.parseApps([
    ["2026-11-01", "هنقرستيشن", "43", "3٬555٫50", "", "", "", "2026-11-01 إلى 2026-11-09", ""],
    ["2026-11-10", "هنقرستيشن", "6", "846٫00", "", "", "", "2026-11-10", ""],
    ["2026-11-10", "ذا شفز", "1", "147٫50", "", "", "", "2026-11-10 إلى 2026-11-10", ""],
    ["2026-10-18", "ذا شفز", "غير متوفر", "غير متوفر", "", "", "", "2026-10-18 إلى 2026-10-21", "ناقص"],
  ]);
  assert.equal(apps.length, 3, "a daily row with one date counts; a row without numbers does not");
  const days = ["2026-11-09", "2026-11-10", "2026-11-11"].map(d => ({ d, sales: 1000, priced: 20, orders: 20, keys: [] }));
  const b = dec.branchMonth(days, apps, "2026-11-12");
  assert.equal(b.completeTo, "2026-11-10");
  assert.equal(b.completeDays, 10); assert.equal(b.openDays, 1);
  assert.equal(b.avg, Math.round((2000 + 3555.5 + 846 + 147.5) / 10 * 100) / 100, "missing board days count 0, apps through the last complete day");
  assert.deepEqual(b.missing.map(m => m.from), ["2026-11-11", "2026-11-11"]);
  assert.equal(dec.status(26, 43.6, 39), "warn", "one day under target with the 7-day average above = no decision");
  assert.equal(dec.status(26, 30, 39), "bad");
  const admin = fs.readFileSync(new URL("../public/admin.html", import.meta.url), "utf8");
  assert.ok(admin.includes('id="dec"') && admin.includes("monthChart") && admin.includes("trendChart"));
});
const drw = await import("../drawer.mjs");
t("2026-12-01 الدرج: المفروض = البداية + كاش الطلبات − مشتريات الدرج − السحب، والفرق = العدّ − المفروض", () => {
  const d = drw.dayDrawer({ base: 2185, cash: 410, purchases: 75, withdrawals: 200, count: 2300 });
  assert.equal(d.expected, 2320); assert.equal(d.diff, -20);
  assert.equal(drw.dayDrawer({ base: 0, cash: 0, purchases: 0, withdrawals: 0, count: null }).diff, null);
  assert.deepEqual(drw.START, { day: "2026-12-01", amount: 2185 });
  assert.deepEqual(drw.REASONS, ["رسوم توصيل", "رسوم خدمات (تصليح وغيره)", "أخرى"], "Hassan 2026-12-02");
  const sup = fs.readFileSync(new URL("../supplies.mjs", import.meta.url), "utf8");
  assert.ok(/export async function payCash[\s\S]{0,700}inv\.due/.test(sup), "the drawer never pays more than is still due (P25 أجاويد 74273 paid twice)");
  const sh = fs.readFileSync(new URL("../sheets.mjs", import.meta.url), "utf8");
  assert.ok(sh.includes("max(created) FROM pinvoices"), "the purchase-gap note counts invoices entered on the board");
  const ex = fs.readFileSync(new URL("../execsummary.mjs", import.meta.url), "utf8");
  assert.ok(ex.indexOf('"طلبات مباشرة بدون رقم جوال"') < ex.indexOf('"سحب من الدرج"'), "new columns go at the end");
});
t("2026-12-01 #16 «38يال» يُقرأ سعر، وسطر بدون سعر في طلب ياخذ باقي الإجمالي في الشيت", async () => {
  const il = await import("../itemlines.mjs");
  assert.equal(il.normItemLines("1 × كباجي جبن سائل برشة سكر 20 قطع — 38يال"), "1 × كباجي جبن سائل برشة سكر 20 قطع — 38 ريال");
  const sh = fs.readFileSync(new URL("../sheets.mjs", import.meta.url), "utf8");
  assert.ok(sh.includes("open.length === 1 && o.total != null"));
});
t("2026-12-01 الشاشة المركزة: 3 قرارات بالأكثر، الأخطر أول، وبدون قرار لما كل شي على الهدف", () => {
  const branch = { missing: [{ platform: "هنقرستيشن", from: "2026-11-16" }], completeTo: "2026-11-14", gap: 145, avg: 2855, pace7: null };
  const w = { cur: { orders: 30, avg: 45, late: 0.2, lateOut: 8, latePrep: 2, lateN: 10, all: 50, reply: 7 }, prev: { orders: 40, avg: 50, late: 0.1, reply: 1 } };
  const f = dec.decide({ branch, w, drawer: { count: 900, expected: 1000, diff: -100, cash: 0, purchases: 0, withdrawals: 0 }, drawerStarted: true });
  assert.equal(f.cards.length, 3); assert.ok(f.more > 0);
  assert.equal(f.cards[0].level, "bad");
  assert.ok(f.cards.some(c => /ما نعرف هل الفرع/.test(c.title)));
  const ok = dec.decide({ branch: { missing: [], gap: -50, avg: 3050 }, w: { cur: { orders: 45, avg: 55, late: 0.05, lateOut: 1, latePrep: 1, lateN: 2, all: 40, reply: 1 }, prev: {} }, drawer: null, drawerStarted: false });
  assert.equal(ok.cards.length, 0);
  assert.equal(ok.tiles.length, 4);
});
t("2026-12-01 مبيعات اليوم ظاهرة في أعلى الشاشة المركزة ومقارنة بنفس الوقت الأسبوع الماضي", () => {
  const admin = fs.readFileSync(new URL("../public/admin.html", import.meta.url), "utf8");
  assert.ok(admin.includes("اليوم حتى الآن") && admin.includes("dayLastWeekSoFar"));
  const d = fs.readFileSync(new URL("../dash.mjs", import.meta.url), "utf8");
  assert.ok(d.includes("created <= $3::bigint") && d.includes("dayLastWeekSoFar"));
});
t("2026-12-02 صورة اليوم: أعلى صنف، والتأخير والإلغاء واللخبطة برقم الطلب", async () => {
  const td = await import("../today.mjs");
  const T = h => Date.parse("2026-12-02T" + h + ":00+03:00");
  const orders = [
    { id: 1, num: 1, source: "wa", type: "del", status: "done", total: 99, items: "2 × كب بيتزا 28 قطعة (رانش) — 94 ريال", note: "", due: T("16:30"), travel_min: 10, created: T("15:00"), pay: "cash" },
    { id: 2, num: 2, source: "shop", type: "pick", status: "done", total: 38, items: "1 × كباجي جبن سائل 20 قطعة — 38 ريال\n1 × ماء", note: "⚠ ناقص: الوقت · x", due: T("16:00"), created: T("15:50"), pay: null },
    { id: 3, num: 3, source: "call", type: "pick", status: "cancelled", total: 45, items: "1 × فطائر مثلثة 30 قطعة — 45 ريال", cancel_reason: "العميل ما رد", due: T("17:00"), created: T("16:00") },
    { id: 4, num: 4, source: "chefz", type: "del", status: "done", total: 67.5, items: "1 × كب بيتزا 28 قطعة — 47 ريال", due: T("17:00"), created: T("16:00") },
  ];
  const events = [
    { order_id: 1, kind: "status", to_status: "prep", at: T("15:10") }, { order_id: 1, kind: "status", to_status: "ready", at: T("16:05") },
    { order_id: 1, kind: "status", to_status: "out", at: T("16:31") }, { order_id: 1, kind: "edited", at: T("15:20") },
    { order_id: 2, kind: "status", to_status: "prep", at: T("15:52") }, { order_id: 2, kind: "status", to_status: "ready", at: T("15:58") },
    { order_id: 2, kind: "status", to_status: "prep", at: T("15:59") }, { order_id: 2, kind: "status", to_status: "ready", at: T("16:02") },
  ];
  const p = td.picture(orders, events, [{ kind: "return", amount: 20, reason: "محروق" }], [{ name: "كب بيتزا" }, { name: "كباجي جبن سائل" }], T("23:00"));
  assert.equal(p.top[0].product, "كب بيتزا"); assert.equal(p.top[0].qty, 2, "The Chefz is not counted in best sellers");
  assert.equal(p.late.length, 1); assert.ok(p.late[0].text.startsWith("#1") && p.late[0].text.includes("انتظر المندوب 26 د"));
  assert.equal(p.gone.length, 2); assert.ok(p.gone[0].text.includes("العميل ما رد"));
  const m = p.mess.map(x => x.text).join(" | ");
  for (const w of ["#1 تعدّلت أصنافه", "#2 رجع من جاهز", "#2 ناقصه معلومة: الوقت", "#2 فيه صنف بدون سعر", "#2 انقفل بدون طريقة دفع"]) assert.ok(m.includes(w), w);
});
t("2026-12-04 إدارة الجوال: المتوسط على الأيام المقفلة، الناقص خارج الحساب، والتطبيقات بس لما تكتمل كشوفها", async () => {
  const dv = await import("../dayview.mjs");
  const days = [{ d: "2026-12-01", orders: 40, sales: 3000 }, { d: "2026-12-02", orders: 0, sales: 0 }, { d: "2026-12-03", orders: 56, sales: 3026 }];
  const apps = [{ platform: "هنقرستيشن", from: "2026-12-01", to: "2026-12-01", orders: 5, sales: 400 }, { platform: "ذا شفز", from: "2026-12-01", to: "2026-12-01", orders: 2, sales: 150 }];
  const m = dv.monthAvg(days, apps, new Set(), "2026-12-03");
  assert.deepEqual(m.missing, ["2026-12-02"], "a day with nothing recorded is missing, not zero");
  assert.equal(m.closed, 2); assert.equal(m.withApps, false, "apps cover only one of two days → direct average");
  assert.equal(m.avg, 3013); assert.equal(m.gap, 13);
  const z = dv.monthAvg(days, null, new Set(["2026-12-02"]), "2026-12-03");
  assert.equal(z.closed, 3, "a counted drawer with no sales is a real zero day"); assert.deepEqual(z.zero, ["2026-12-02"]);
  assert.equal(dv.appsFor(apps, "2026-12-01").sales, 550); assert.equal(dv.appsFor(apps, "2026-12-03").status, "pending");
  assert.equal(dv.appsFor([apps[0]], "2026-12-01").sales, null, "one platform alone is not added to the total");
  const o = [{ id: 1, num: 1, status: "done", source: "shop", total: 100, created: 2 }, { id: 2, num: 2, status: "done", source: "wa", total: 60, delivery_fee: 10, type: "del", created: 1 },
    { id: 3, num: 3, status: "cancelled", source: "shop", total: 50, created: 3 }, { id: 4, num: 4, status: "done", source: "hunger", total: null, created: 4 }];
  const c = dv.ledger(o, []).curve; assert.equal(c.length, 2); assert.equal(c[1][1], 150, "cumulative, without fees, cancelled and apps");
  const pre = dv.ledger([{ id: 9, status: "done", source: "wa", total: 50, op_day: "2026-12-03", created: Date.parse("2026-12-02T20:00:00Z"), due: Date.parse("2026-12-03T13:00:00Z") }], []).curve;
  assert.equal(pre[0][0], Date.parse("2026-12-03T13:00:00Z"), "an order booked the night before sits at its requested time");
  const R = hm => Date.parse("2026-12-04T" + hm + ":00Z") - 3 * 3600e3; // Riyadh clock
  assert.equal(dv.shiftState(R("10:04"), false), "before", "Friday 10 am with bookings only = before the shift");
  assert.equal(dv.shiftState(R("13:10"), true), "live", "a counter sale starts the shift early");
  assert.equal(dv.shiftState(R("16:00"), false), "live"); assert.equal(dv.shiftState(R("23:50"), false), "live");
  assert.equal(dv.shiftState(Date.parse("2026-12-04T22:20:00Z"), false), "ended", "01:20 Riyadh = shift ended, waiting for the count");
  const mm = dv.monthMeter((1996 + 1959 + 3026) / 3); // 1–3 Dec 2026 from «الملخص_التنفيذي»
  assert.deepEqual([mm.avg, mm.target, mm.left, mm.pct], [2327, 3000, 673, 78], "٢٬٣٢٧ من ٣٬٠٠٠ · المتبقي ٦٧٣ · تحقق ٧٨٪");
  assert.ok(Math.abs(mm.fill - 77.57) < 0.01, "the bar matches the share of the target");
  assert.equal(dv.monthMeter(3300).over, 300); assert.equal(dv.monthMeter(3300).fill, 100); assert.equal(dv.monthMeter(null), null);
});
t("2026-12-04 إدارة الجوال: تعريف واحد للمبيعات المنفّذة، المرتجع يطابق الرسم والقنوات، والتعذّر ما يطلع صفر", async () => {
  const dv = await import("../dayview.mjs");
  const R = (d, hm) => Date.parse(`${d}T${hm}:00Z`) - 3 * 3600e3;
  // Friday 4 Dec: two bookings worth 240 that stayed open — 0 sold, 240 «تحتاج مطابقة», live or closed alike
  const fri = [{ id: 1, num: 1, op_day: "2026-12-04", status: "new", source: "shop", type: "pick", total: 135, created: R("2026-12-03", "18:38"), due: R("2026-12-04", "18:00") },
    { id: 2, num: 2, op_day: "2026-12-04", status: "new", source: "web", type: "pick", total: 105, created: R("2026-12-03", "23:05"), due: R("2026-12-04", "16:30") }];
  const L = dv.ledger(fri, []); assert.equal(L.net, 0); assert.equal(L.count, 0); assert.equal(L.openValue, 240); assert.equal(L.curve.length, 0);
  // the month counts the same day the same way
  const md = dv.monthDays([...fri, { id: 3, num: 3, op_day: "2026-12-03", status: "done", source: "shop", total: 300, created: R("2026-12-03", "16:00") }], [{ op_day: "2026-12-03", order_id: 3, amount: 50 }]);
  assert.deepEqual(md.find(x => x.d === "2026-12-04"), { d: "2026-12-04", orders: 2, sales: 0, open: 2 }, "open bookings add nothing to the month");
  assert.equal(md.find(x => x.d === "2026-12-03").sales, 250, "the month takes returns off too");
  // a day with items of 300 and a return of 50: the big number, the curve's end, the channels and the hours all show 250
  const day = [{ id: 10, num: 10, op_day: "2026-12-05", status: "done", source: "shop", total: 200, created: R("2026-12-05", "16:10") },
    { id: 11, num: 11, op_day: "2026-12-05", status: "done", source: "wa", type: "del", delivery_fee: 10, total: 110, created: R("2026-12-05", "19:05") }];
  for (const [ret, tied] of [[{ order_id: 10, order_num: 10, amount: 50, at: R("2026-12-05", "20:00") }, true], [{ order_id: null, order_num: null, amount: 50, at: R("2026-12-05", "20:00") }, false]]) {
    const D = dv.ledger(day, [ret]);
    assert.equal(D.gross, 300); assert.equal(D.returns, 50); assert.equal(D.net, 250); assert.equal(D.avg, 125);
    assert.equal(D.curve.at(-1)[1], 250, "the curve ends at the big number");
    const sum = xs => xs.reduce((s, x) => s + x.sales, 0);
    assert.equal(sum(D.channels) - D.looseReturns, 250, "channels (+ the reconciliation line) = the big number");
    assert.equal(sum(D.hours) - D.looseReturns, 250, "hours (+ the reconciliation line) = the big number");
    assert.equal(D.looseReturns, tied ? 0 : 50, tied ? "a return tied to its order comes off its channel" : "an untied return is its own reconciliation line");
    if (tied) assert.equal(D.channels.find(c => c.key === "shop").sales, 150);
  }
  assert.equal(dv.ledger(day, null).returns, null, "returns that could not be read are not zero");
  // an app statement with an amount and no order count: amount shown, count and average «غير متوفر»
  const ap = dv.appsFor([{ platform: "هنقرستيشن", from: "2026-12-05", to: "2026-12-05", orders: 0, ordersKnown: false, sales: 410 }, { platform: "ذا شفز", from: "2026-12-05", to: "2026-12-05", orders: 3, ordersKnown: true, sales: 150 }], "2026-12-05");
  assert.deepEqual([ap.rows[0].sales, ap.rows[0].orders, ap.rows[0].avg], [410, null, null]); assert.equal(ap.rows[1].avg, 50); assert.equal(ap.sales, 560);
  const dec = await import("../decisions.mjs");
  assert.equal(dec.parseApps([["", "هنقرستيشن", "", "410", "", "", "", "2026-12-05"]])[0].ordersKnown, false);
  // dayView end to end on a fake database: a closed Friday with its two bookings still open, and failed reads
  const mk = fail => ({ query: async (sql, p) => {
    if (fail && fail.test(sql)) throw new Error("boom");
    if (/FROM orders WHERE op_day=\$1 AND status NOT IN/.test(sql)) return { rows: p[0] === "2026-12-04" ? fri : [] };
    if (/FROM orders\s+WHERE op_day BETWEEN/.test(sql)) return { rows: fri };
    if (/drawer_start/.test(sql)) return { rows: [{ value: { day: "2026-12-01", amount: 2185 } }] };
    if (/sum\(amount\) FILTER/.test(sql)) return { rows: [{ p: 0, w: 0 }] };
    return { rows: [] };
  } });
  const sat = R("2026-12-05", "11:00");
  const V = await dv.dayView(mk(), "2026-12-04", [], sat);
  assert.equal(V.live, false); assert.equal(V.sales.net, 0); assert.equal(V.sales.orders, 0);
  assert.deepEqual([V.pending.kind, V.pending.value, V.pending.orders], ["match", 240, 2], "«طلبات تحتاج مطابقة» 240");
  assert.equal(V.total, null); assert.deepEqual(V.unread, []);
  const F = await dv.dayView(mk(/returns_waste WHERE op_day=\$1/), "2026-12-04", [], sat);
  assert.ok(F.unread.includes("returns") && F.unread.includes("late") && F.sales.returns === null, "a failed returns read is «تعذّر التحقق», not 0");
  const G = await dv.dayView(mk(/FROM drawer_counts WHERE op_day=\$1|FROM cash_moves/), "2026-12-04", [], sat);
  assert.equal(G.drawer.state, "unread", "a failed drawer read is never «مطابق»"); assert.ok(G.unread.includes("drawer"));
  const H = await dv.dayView(mk(/FROM orders WHERE op_day=\$1 AND status NOT IN/), "2026-12-04", [], sat);
  assert.equal(H.sales, null, "failed orders read: no «ما فيه مبيعات»"); assert.ok(H.unread.includes("sales"));
  const M = await dv.dayView(mk(/op_day BETWEEN/), "2026-12-04", null, sat);
  assert.equal(M.month, null); assert.ok(M.unread.includes("month") && M.unread.includes("apps"));
});
t("2026-12-04 صفحة /admin2 تنبني وسكربتها يترجم (تعليق // في نص سطر عطّل الصفحة كلها والاختبارات نجحت)", async () => {
  const fs = await import("node:fs"), vm = await import("node:vm");
  const html = fs.readFileSync(new URL("../public/admin2.html", import.meta.url), "utf8");
  const js = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join("\n");
  assert.ok(js.length > 1000); new vm.Script(js);
  for (const w of ["drawChart", "openCase", "lateBody", "render"]) assert.ok(js.includes("function " + w), w);
  const ctx = { document: { getElementById: () => ({ set onclick(v) {}, set onsubmit(v) {}, addEventListener() {}, focus() {}, innerHTML: "" }), addEventListener() {}, body: { classList: { contains: () => false } } },
    sessionStorage: { getItem: () => "" }, localStorage: { getItem: () => "" }, fetch: () => new Promise(() => {}), Intl, setInterval, clearInterval, console };
  vm.runInNewContext(js + "\n;globalThis.__X = typeof drawChart;", ctx); assert.equal(ctx.__X, "function");
  const shown = html.replace(/<script>[\s\S]*?<\/script>/g, m => m.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "")).replace(/<style>[\s\S]*?<\/style>/g, "");
  for (const w of ["/admin", "معاينة", "API", "op_day"]) assert.ok(!shown.includes(w), "no technical words on the owner's screen: " + w);
  for (const w of ["قبل بدء الوردية", "الدرج بانتظار عدّ الإقفال", "وقت تسجيل الطلب", "يوميًا", "المتبقي", "تحقق"]) assert.ok(js.includes(w), w);
});
t("2026-12-04 لوحة تفاعلية: الأسبوع من الأحد والشهر من أوله، والمجاميع تجمع القنوات والساعات صح", async () => {
  const dv = await import("../dayview.mjs");
  assert.deepEqual(dv.rangeOf("week", "2026-12-03"), { from: "2026-11-29", to: "2026-12-05", prevFrom: "2026-11-22" });
  assert.deepEqual(dv.rangeOf("month", "2026-12-03"), { from: "2026-12-01", to: "2026-12-31", prevFrom: "2026-11-01" });
  assert.equal(dv.rangeOf("month", "2027-01-15").prevFrom, "2026-12-01");
  const o = (id, src, total, day) => ({ id, num: id, op_day: day, source: src, status: "done", total, created: Date.parse(day + "T15:00:00Z"), due: Date.parse(day + "T15:30:00Z") });
  const a = dv.ledger([o(1, "shop", 100, "2026-12-01"), o(2, "wa", 50, "2026-12-01")], []), b = dv.ledger([o(3, "shop", 30, "2026-12-02")], [{ order_id: 3, amount: 10 }]);
  const T = dv.sumLedgers([a, b]);
  assert.equal(T.net, 170); assert.equal(T.count, 3);
  assert.equal(T.channels.reduce((s, c) => s + c.sales, 0), 170, "channels add up to the period total");
  assert.equal(T.hours.reduce((s, h) => s + h.sales, 0), 170, "hours add up to the period total");
});
t("2026-12-04 حسن اعتمد الشاشة الجديدة: /admin تفتح شاشة الجوال، والقديمة على /admin-old", async () => {
  const fs = await import("node:fs"); const src = fs.readFileSync(new URL("../server.mjs", import.meta.url), "utf8");
  assert.ok(/p === "\/admin" \|\| p === "\/admin2"\) && req.method === "GET"\) \{[^\n]*admin2\.html/.test(src), "/admin serves admin2.html");
  assert.ok(/p === "\/admin-old"[^\n]*"admin\.html"/.test(src), "the old page stays reachable");
});
t("2026-12-08 الأكثر مبيعًا: من الطلبات المسلّمة بس، بالقيمة، والسطر الوحيد بدون سعر ياخذ باقي طلبه", async () => {
  const dv = await import("../dayview.mjs");
  const P = [{ name: "كباجي جبن سائل" }, { name: "فطائر مثلثة" }];
  const sold = [{ id: 1, status: "done", source: "shop", total: 94, items: "2 × فطائر مثلثة 20 قطعة — 60 ريال\n1 × كباجي جبن سائل 20 قطعة — 34 ريال" },
    { id: 2, status: "done", source: "wa", total: 45, delivery_fee: 5, type: "del", items: "1 × كباجي جبن سائل 20 قطعة" }];
  const T = dv.topItems(sold, P);
  assert.equal(T.list[0].name, "كباجي جبن سائل"); assert.equal(T.list[0].sales, 74, "34 + the unpriced line takes 45 − 5 delivery = 40");
  assert.equal(T.list[0].boxes, 2); assert.equal(T.list[1].name, "فطائر مثلثة"); assert.equal(T.list[1].boxes, 2);
  assert.equal(T.kinds, 2); assert.equal(T.sales, 134);
});
t("2026-12-08 طلبات الموقع المعلّقة ما تاخذ رقم إلا بعد الاعتماد (#2 و#3 و#12 تركت فجوات)", async () => {
  const fs = await import("node:fs"); const src = fs.readFileSync(new URL("../server.mjs", import.meta.url), "utf8");
  assert.ok(/waiting = o\.status === "pending" && o\.source === "web"/.test(src), "waiting website orders get a temporary number");
  assert.ok(src.includes("LEAST(COALESCE(MIN(num),0),0)-1"), "temporary numbers are negative");
  assert.ok(src.includes("CREATE TRIGGER orders_live_num") && src.includes("NEW.num < 0 AND NEW.status NOT IN ('pending','dismissed')"), "approval by any path gives the next real number");
  assert.ok(!/COALESCE\(MAX\(num\),0\)\+1/.test(src), "every live number skips the negative ones (GREATEST)");
});
import {project} from "../inventory.mjs";
t("المخزون: قراءة الكسور العربية والمحافظة على صفر الاستلام",()=>{
 const lines=SUP.cleanLines([{name:"طحين",factor:"١٠٠٠",billed:"٢٫٥",received:"١٫٢٥"},{name:"ماء",billed:1,received:0}]);
 assert.equal(lines[0].billed,2.5);
 assert.equal(SUP.receipt(lines).stock[0].qty,1250);
 assert.equal(SUP.receipt(lines).stock.length,1);
});
t("المخزون: الوصفة تسري مستقبلاً ولا يخلط وحدات الشراء",()=>{
 const result=project([{data:{kind:"count",name:"طحين",qty:1000,unit:"غ",event:3,stock:2}},
 {data:{kind:"recipe",name:"كب",event:5,lines:[{name:"طحين",qty:10}]}}],
 [{id:4,item:"طحين",base:"كيس",qty:2}],[{id:4,items:"1 × كب"},{id:6,items:"2 × كب"}]);
 assert.equal(result.materials[0].balance,980);
 assert.equal(result.issues.length,2);
});
import {calculate,statements} from '../finance.mjs';
t('المالية: لا يتحول النقص إلى صفر ولا يخصم المخزون مرتين',()=>{
 assert.equal(calculate({},115).profit,null);
 const a=calculate({apps:0,start:30,buys:25,end:10,appFees:0,directFees:0},115);
 assert.equal(a.contribution,55);assert.equal(a.vat,null);assert.equal(a.profit,null);
});
t('المالية: استبعاد التداخل والتمييز بين كشف صفري وكشف ناقص',()=>{
 const d='2026-11-10',r=[d,'هنقرستيشن',0,0,0,0,0,d];
 assert.equal(statements([r],d,d)[0].sales,0);
 assert.equal(statements([],d,d)[0].sales,null);
 assert.equal(statements([r,r],d,d)[0].conflict,true);
});
t('المالية: لا يظهر ربح مع استهلاك سالب، والتحصيل لا يدخل المبيعات',()=>{
 const a=calculate({apps:115,start:0,buys:50,end:60,bank:100,due:120,appFees:20,directFees:0},115);
 assert.equal(a.revenue,200);assert.equal(a.gap,20);assert.equal(a.contribution,null);
});
await Promise.all(pending);
console.log(`\n${n} checks passed`);



import {plan} from '../expenses.mjs';
{
 const hist=Object.fromEntries([9,10,11].map((n,i)=>['2026-'+String(n).padStart(2,'0'),{gas:{amount:100*i}}]));
 const read=(d,e)=>plan('2026-12-'+d,'2026-12-'+e,[[],['البند','2026-11'],['الرواتب',10200]],hist);
 const p=read('01','31');
 assert.equal(p.values.gas,100);assert.equal(p.values.salaries,10200);
 assert.equal(p.values.utilities,undefined);
 hist['2026-12']={gas:{amount:310,ref:'bill'}};
 assert.equal(read('01','13').values.gas,130);
 assert.equal(read('14','31').values.gas,180);
 assert.equal(plan('2026-11-30','2026-12-01',[],hist).values.gas,16.67);
}

// 2026-12-15 #3: a website order sent with fee 0 for an unlisted neighbourhood (الغسانية، 15 كم) went out free
import { pickFee } from "../location.mjs";
{
  assert.equal(pickFee({ free: false, listedFee: null, source: "web", sentFee: 0, zoneFee: 20 }), 20);
  assert.equal(pickFee({ free: false, listedFee: null, source: "web", sentFee: 10, zoneFee: 20 }), 10);
  assert.equal(pickFee({ free: true, listedFee: null, source: "web", sentFee: 15, zoneFee: 20 }), 0);
  assert.equal(pickFee({ free: false, listedFee: 15, source: "wa", sentFee: null, zoneFee: 5 }), 15);
  assert.equal(pickFee({ free: false, listedFee: null, source: "web", sentFee: 0, zoneFee: null }), null);
  console.log("✓ website fee 0 for an unlisted neighbourhood is not free delivery");
}

// Hassan 2026-12-17: from 2026-12-18 free and 5-SAR deliveries need 60 SAR of items
import { withBoardMin } from "../menu.mjs";
{
  const site = { minSubtotal: 30, midMinSubtotal: 60, midMinFee: 10 };
  assert.equal(withBoardMin(site, Date.parse("2026-12-17T20:00:00+03:00")).minSubtotal, 30);
  assert.equal(withBoardMin(site, Date.parse("2026-12-18T05:30:00+03:00")).minSubtotal, 30); // still Thursday's shift
  assert.equal(withBoardMin(site, Date.parse("2026-12-18T15:00:00+03:00")).minSubtotal, 60);
  assert.equal(withBoardMin({ minSubtotal: 80 }, Date.parse("2026-12-19T15:00:00+03:00")).minSubtotal, 80);
  assert.equal(withBoardMin({}, Date.parse("2026-12-19T15:00:00+03:00")).minSubtotal, 60);
  assert.equal(withBoardMin(site, Date.parse("2026-12-18T15:00:00+03:00")).midMinSubtotal, 60);
  console.log("✓ delivery minimum 60 for free and 5-SAR areas from 2026-12-18");
}

// 2026-12-18 #8: «العزيزية الأول» (1.3 km) got the 5 SAR zone fee — numbered parts of a free neighbourhood are free too
import { isFreeArea as isFree2 } from "../menu.mjs";
{
  assert.equal(isFree2("📍 العزيزية الأول · 1.3 كم"), true);
  assert.equal(isFree2("حي العزيزية الثاني"), true);
  assert.equal(isFree2("العزيزيه"), true);
  assert.equal(isFree2("النايفية (توصيل مجاني)"), true);
  assert.equal(isFree2("العزيزيات"), false);
  assert.equal(isFree2("الخالدية"), false);
  assert.equal(isFree2(""), false);
  console.log("✓ numbered parts of a free neighbourhood are free");
}

// Hassan 2026-12-21: website orders that never finished show as a case on /admin (live day: after 10 minutes)
import { lostWeb } from "../dayview.mjs";
{
  const now = Date.parse("2026-12-21T20:00:00+03:00");
  const rows = [{ num: -1, ref: "MG-A", status: "pending", total: "47", created: now - 15 * 60e3 },
    { num: -2, ref: "MG-B", status: "pending", total: "17", created: now - 3 * 60e3 },
    { num: -3, ref: "MG-C", status: "dismissed", total: null, created: now - 2 * 60e3 }];
  assert.deepEqual(lostWeb(rows, now, true).map(o => o.num), ["MG-A", "MG-C"]);
  assert.equal(lostWeb(rows, now, false).length, 3);
  assert.equal(lostWeb(rows, now, true)[0].amount, 47);
  console.log("✓ unfinished website orders listed for /admin");
}

// Hassan 2026-12-21: quiet hours = average per weekday × hour over closed days that had orders
import { quietGrid } from "../dayview.mjs";
{
  const L = (hours) => ({ count: hours.reduce((t, h) => t + h.orders, 0), hours });
  const g = quietGrid([
    { d: "2026-12-13", L: L([{ h: 17, orders: 2, sales: 100 }, { h: 21, orders: 6, sales: 400 }]) }, // Sunday
    { d: "2026-12-20", L: L([{ h: 17, orders: 0, sales: 0 }, { h: 21, orders: 4, sales: 200 }]) },   // Sunday
    { d: "2026-12-14", L: L([]) },                                                                     // Monday, no orders: not counted
  ]);
  const c = (w, h) => g.cells.find(x => x.w === w && x.h === h);
  assert.equal(c(0, 17).sales, 50); assert.equal(c(0, 21).orders, 5); assert.equal(c(0, 18).sales, 0);
  assert.equal(c(1, 17).sales, null);
  assert.deepEqual([g.lowest[0].w, g.lowest[0].h], [0, 16]);
  assert.ok(g.lowest.every(x => x.h !== 15 && x.h !== 0));
  console.log("✓ quiet hours grid");
}

// Hassan 2026-12-21: «اطلب نفس طلبك» — last order 7–21 days ago, not messaged in 14 days, not blacklisted; effect = ordered within 7 days
import { pickReorder, reorderText } from "../reorder.mjs";
{
  const D = 864e5, now = Date.parse("2026-12-21T20:00:00+03:00");
  const o = (id, phone, daysAgo, items, total, name = "") => ({ id, phone, wa_from: null, name, items, total, due: now - daysAgo * D, created: now - daysAgo * D });
  const orders = [o(1, "0551112222", 10, "1 × كب بيتزا 28 قطعة — 47 ريال", 47, "سارة"), o(2, "966551112222", 30, "x", 20),
    o(3, "0553334444", 3, "y", 30), o(4, "0555556666", 12, "z", 90), o(5, "0557778888", 9, "w", 60), o(6, "0559990000", 25, "v", 70)];
  const r = pickReorder(orders, [{ key: "966555556666", at: now - 5 * D }], new Set(["966557778888"]), now);
  assert.deepEqual(r.list.map(x => x.key), ["966551112222"]); // 4 messaged 5 days ago, 5 blacklisted, 3 too recent, 6 too old
  assert.equal(r.list[0].orders, 2); assert.equal(r.list[0].lastTotal, 47);
  assert.ok(r.list[0].text.includes("هلا سارة") && r.list[0].text.includes("• 1 × كب بيتزا 28 قطعة") && !r.list[0].text.includes("47 ريال"));
  const back = pickReorder([...orders, { ...o(7, "0555556666", 2, "z", 90) }], [{ key: "966555556666", at: now - 5 * D }], new Set(), now);
  assert.equal(back.back, 1); assert.equal(back.sent, 1);
  assert.ok(reorderText("", "a").startsWith("هلا والله"));
  console.log("✓ reorder nudges: who, text and effect");
}

// Hassan 2026-12-21: app days typed on the board fill the gaps; the sheet's rows (monthly statements, reviewed days) win
import { mergeApps } from "../appsales.mjs";
{
  const sheet = [{ platform: "هنقرستيشن", from: "2026-11-01", to: "2026-11-30", orders: 139, ordersKnown: true, sales: 11711 }];
  const typed = [{ d: "2026-11-15", platform: "هنقرستيشن", orders: 4, sales: 300 }, { d: "2026-12-05", platform: "هنقرستيشن", orders: null, sales: 410 },
    { d: "2026-12-05", platform: "ذا شفز", orders: 2, sales: 129.5 }];
  const m = mergeApps(sheet, typed);
  assert.equal(m.length, 3);
  assert.ok(!m.some(a => a.from === "2026-11-15"));
  assert.deepEqual(m.find(a => a.platform === "هنقرستيشن" && a.from === "2026-12-05"), { platform: "هنقرستيشن", from: "2026-12-05", to: "2026-12-05", orders: 0, ordersKnown: false, sales: 410, typed: true });
  assert.equal(mergeApps(null, null), null);
  assert.equal(mergeApps(null, typed).length, 3);
  console.log("✓ typed app days merge under the sheet");
}

// 2026-12-21 المحاسبة «١٠ من ١٠»: food cost line by line, platform take from past statements, missing monthly cost stops the profit
import { foodRatio, takeRates, estimate } from "../profit.mjs";
{
  const costs = new Map([["كب بيتزا", 10]]);
  const f = foodRatio([{ total: 92, delivery_fee: 0, items: "1 × كب بيتزا — 46 ريال\n1 × شي جديد — 46 ريال" }], costs, () => null, () => 0);
  assert.equal(f.ratio, Math.round(1e4 * 10 / 40) / 1e4);
  assert.equal(f.coverage, 50);
  assert.deepEqual(f.unmatched, [["شي جديد", 1]]);
  assert.deepEqual(takeRates([["x", "هنقرستيشن", 1, 100, 10, 15, 30, "x"], ["x", "هنقرستيشن", 1, 100, "غير متوفر", null, null, "x"]]), { "هنقرستيشن": 0.25 });
  const base = { days: 1, directSales: 115, statement: [], rates: {}, food: { ratio: 0.3, coverage: 90 }, waste: { cost: 0, count: 0, missing: 0 }, cardRate: null, cardSales: 0 };
  const noRent = estimate({ ...base, plan: { values: {}, rows: [] } });
  assert.equal(noRent.profit, null);
  assert.ok(noRent.missing.some(m => m.key === "salaries"));
  const keys = ["salaries", "rent", "housing", "owner", "net", "permits", "subs"];
  const all = estimate({ ...base, plan: { values: Object.fromEntries(keys.map(k => [k, k === "rent" ? 20 : 0])), rows: [] } });
  assert.equal(all.profit, 100 - 30 - 20);
  assert.ok(all.left.some(m => m.key === "gas"));
  assert.equal(all.breakEven, Math.round(20 / ((100 - 30) / 115) * 100) / 100);
  const chefz = estimate({ ...base, plan: { values: Object.fromEntries(keys.map(k => [k, 0])), rows: [] }, statement: [{ name: "ذا شفز", days: 1, sales: 115, withTake: 0, takeSum: 0, noTake: 115 }] });
  assert.equal(chefz.profit, 100 - 30);
  assert.ok(chefz.left.some(m => m.rate === "ذا شفز"));
  const withRate = estimate({ ...base, rates: { "ذا شفز": 0.3 }, plan: { values: Object.fromEntries(keys.map(k => [k, 0])), rows: [] }, statement: [{ name: "ذا شفز", days: 1, sales: 115, withTake: 0, takeSum: 0, noTake: 115 }] });
  assert.equal(withRate.lines.find(l => l.key === "take").amount, 34.5);
  console.log("✓ finance estimate: line costs, platform take, missing stops profit");
}

// Hassan 2026-12-22 «اذا كتبت تم تعديل الطلب فالواتس عدله في اللوحة» (#1 of 2026-12-21 stayed at 14:30, the customer had asked 17:00)
import { EDIT, pickTarget, mergeItems, planEdit, editNote, opStart } from "../edits.mjs";
{
  for (const t of ["تم تعديل الطلب", "تم تعديل طلبك", "تم التعديل على الطلب", "ابشر تم تعديل الطلب رقم ٧"]) assert.ok(EDIT.test(t), t);
  for (const t of ["تم اعتماد طلبك", "ممكن تعديل الطلب", "تم توصيل الطلب", "تغير الوقت صحيح"]) assert.ok(!EDIT.test(t), t);
  assert.equal(pickTarget([{ num: 1 }], "تم تعديل الطلب 5 العصر").order.num, 1);
  assert.equal(pickTarget([{ num: 1 }, { num: 7 }], "تم تعديل الطلب رقم ٧").order.num, 7);
  assert.ok(pickTarget([{ num: 1 }, { num: 7 }], "تم تعديل الطلب").why);
  assert.ok(pickTarget([{ num: 1 }], "تم تعديل الطلب #9").why);
  const ms = t => Date.parse(t + ":00+03:00"), now = ms("2026-12-21T10:45");
  const o = { num: 1, status: "new", type: "del", area: "العزيزية (توصيل مجاني)", delivery_fee: 0, total: 58, due: ms("2026-12-21T14:30"), note: "كاش",
    items: "1 × كباجي جبن سائل برشة سكر 20 قطعة — 38 ريال\n1 × كباجي جبن سائل برشة سكر 10 قطع — 20 ريال" };
  const none = { items: "(راجع المحادثة)", total: null, fee: 0, areaLabel: "" };
  // time only: nothing else moves
  let r = planEdit(o, { type: "unknown", time: "17:00", day: 0, items: [] }, none, { day: null, type: null }, now);
  assert.deepEqual(r.set, { due: ms("2026-12-21T17:00") }); assert.deepEqual(r.warn, []);
  assert.ok(editNote(o, r).startsWith("✏️ من الواتساب: الوقت 5:00 م (كان 2:30 م)")); assert.ok(editNote(o, r).endsWith("كاش"));
  assert.ok(editNote({ ...o, status: "prep" }, r).startsWith("⚠ تعدّل بعد بدء التحضير"));
  assert.equal(editNote({ ...o, note: editNote({ ...o, status: "prep" }, r) }, r), editNote(o, r)); // edits do not pile up and push «كاش» out
  // the same items said again (other order of lines) are not a change
  assert.equal(mergeItems(o.items, o.items.split("\n").reverse().join("\n")), null);
  // one line added: the old lines keep their exact price, the total moves by the difference (a discount in it stays)
  const two = o.items + "\n1 × كب بيتزا 28 قطعة — 47 ريال";
  r = planEdit({ ...o, total: 50 }, { type: "unknown", time: "", items: [{}] }, { ...none, items: two }, { day: null, type: null }, now);
  assert.equal(r.set.items, two); assert.equal(r.set.total, 97); assert.equal(r.set.due, undefined);
  assert.equal(mergeItems("1 × صينية خاصة — 120 ريال", "؟ 1 × صينية خاصة\n1 × ماء — 1 ريال"), "1 × صينية خاصة — 120 ريال\n1 × ماء — 1 ريال");
  // the day moves only on the customer's word; the reader alone gives a warning
  const tm = opStart(now) + 864e5;
  r = planEdit(o, { type: "unknown", time: "20:00", day: 1, items: [] }, none, { day: tm, type: null }, now); assert.equal(r.set.due, ms("2026-12-22T20:00"));
  r = planEdit(o, { type: "unknown", time: "20:00", day: 1, items: [] }, none, { day: null, type: null }, now); assert.equal(r.set.due, ms("2026-12-21T20:00")); assert.equal(r.warn.length, 1);
  r = planEdit(o, { type: "unknown", time: "00:15", day: 0, items: [] }, none, { day: null, type: null }, now); assert.equal(r.set.due, ms("2026-12-22T00:15"));
  // delivery with a fee → pickup: the fee leaves the total; new area: its fee
  r = planEdit({ ...o, delivery_fee: 10, total: 68, area: "المبرز" }, { type: "pick", time: "", items: [] }, none, { day: null, type: "pick" }, now);
  { const d = planEdit({ ...o, type: "pick", area: "" }, { type: "del", time: "", items: [] }, none, { day: null, type: "del" }, now); assert.equal(d.set.delivery_fee, null); assert.deepEqual(d.warn, ["ناقص: الحي"]); }
  assert.equal(r.set.type, "pick"); assert.equal(r.set.total, 58); assert.equal(r.set.delivery_fee, null);
  r = planEdit(o, { type: "del", area: "الخالدية", time: "", items: [] }, { ...none, fee: 5, areaLabel: "الخالدية (توصيل 5 ر)" }, { day: null, type: null }, now);
  assert.equal(r.set.total, 63); assert.equal(r.set.delivery_fee, 5);
  assert.equal(planEdit(o, { type: "del", area: "العزيزيه", time: "", items: [] }, { ...none, areaLabel: "العزيزية (توصيل مجاني)" }, { day: null, type: null }, now).changed, false);
  assert.ok(planEdit(o, { type: "unknown", time: "09:00", items: [] }, none, { day: null, type: null }, now).warn[0].includes("فات"));
  console.log("✓ «تم تعديل الطلب»: only what the chat changed moves");
}

// #3 of 2026-12-22: a place link carries a name and an address, no coordinates
import { placeOf } from "../location.mjs";
{
  const u = "https://maps.google.com?q=" + encodeURIComponent("جامع الشيخ، 7051 الصلاح، حي الجامعيين، الهفوف\u200e 36442 3760،").replace(/%20/g, "+") + "&ftid=0x1:0x2";
  assert.deepEqual(placeOf(u), { name: "جامع الشيخ", hood: "الجامعيين" });
  assert.equal(placeOf("https://maps.google.com?q=25.31,49.58"), null); assert.equal(placeOf(""), null);
  console.log("✓ a named place link gives its neighbourhood");
}

// pricing agent 2026-12-21 («ملاحظات» 203–209): sheet bills with VAT are counted without it; table 4 is the agreed unit cost
import { unitCosts, agreedMenu } from "../profit.mjs"; import { plan as costPlan } from "../expenses.mjs";
{
  const t = [["t"], ["البند", "2026-11"], ["الرواتب", "11٬000"], ["الغاز", "2٬452"], ["الإنترنت", "240"], ["إيجار المحل", "2٬083"]];
  const p = costPlan("2026-12-01", "2026-12-20", t, {});
  assert.equal(p.values.salaries, 7096.77); assert.equal(p.values.gas, 1375.59); assert.equal(p.values.rent, 1343.87);
  assert.equal(costPlan("2026-12-01", "2026-12-31", t, { "2026-12": { gas: { amount: 2000, ref: "x" } } }).values.gas, 2000); // a bill saved on the page is already without VAT
  const u = unitCosts([["جدول 2"], ["الصنف", "شامل", "قبل الضريبة"], ["فطاير (10)", "7٫29", "6٫34"], ["مناقيش 5", "غير متوفر", "غير متوفر"], [], ["جدول 4"], ["الصنف", "سعر", "التكلفة (منتج + تغليف)"], ["تشكيلة (48 حبة)", "72", "21٫69"], ["طريقة الحساب"], [], ["الفترة", "a", "9788"]]);
  assert.deepEqual([...u.agreed], [["تشكيلة (48 حبة)", 18.86]]); assert.deepEqual([...u.extra], [["فطاير (10)", 6.34]]);
  assert.equal(agreedMenu([["تشكيلة (48 حبة)", "", "72", "", "15٫57"], ["كب", "", "", "", "8"]], u.agreed)[0][4], 18.86);
  console.log("✓ finance: bills without VAT, agreed unit costs");
}

// Hassan 2026-12-23: one ready text, with a suggestion that completes the order, for any website order that was not finished
import { webReminder, reminderChoice, reminderPicks } from "../webremind.mjs";
{
  const P = [{ id: "kabajiSugar", name: "كباجي جبن سائل برشة سكر", variants: [{ tag: "10 قطع", price: 20 }, { tag: "20 قطعة", price: 38 }] }, { id: "miniSugar", name: "ميني كباجي بالسكر", variants: [{ tag: "35 قطعة", price: 35 }] },
    { id: "cupPizza", name: "كب بيتزا", variants: [{ tag: "28 قطعة", price: 47 }, { tag: "42 قطعة", price: 65 }] }, { id: "triangles", name: "فطائر مثلثة", variants: [{ tag: "10 قطع", price: 20 }, { tag: "20 قطعة", price: 35 }, { tag: "30 قطعة", price: 45 }] }, { id: "boats18", name: "قوارب", variants: [{ tag: "18 قطعة", price: 35 }] }];
  const o = { ref: "MG-AAAAA", type: "del", name: "سارة", area: "اسكان الحرس الوطني", items: "1 × كب بيتزا 28 قطعة — 47 ريال", total: 47, deliveryFee: null };
  const a = webReminder(o, "اليوم", "6:30 مساءً", 80, false, P);
  for (const x of ["MG-AAAAA", "سارة", "47 ريال + رسوم التوصيل 20 ريال", "1️⃣ كباجي جبن سائل برشة سكر، 20 قطعة بـ 38 ريال ⭐", "48 قطعة بـ 85 ريال، و105 مع التوصيل", "2️⃣ ميني كباجي بالسكر، 35 قطعة بـ 35 ريال", "3️⃣ استلام من المحل", "(80 ريال)", "1 أو 2 أو 3"]) assert.ok(a.includes(x), x);
  assert.ok(!/null|undefined|NaN|\n\n\n/.test(a));
  assert.deepEqual(reminderChoice(a, ["السلام عليكم", "١"]), { fee: 20, reply: 1, line: "1 × كباجي جبن سائل برشة سكر 20 قطعة — 38 ريال", price: 38 });
  assert.equal(reminderChoice(a, ["2️⃣"]).price, 35); assert.equal(reminderChoice(a, ["الثالث"]).pickup, true);
  assert.equal(reminderChoice(a, ["الساعة 1", "بكم 2؟", "أكّد"]).line, undefined); assert.deepEqual(reminderChoice(a, ["1", "لا خليها 2"]), { fee: 20, unclear: true });
  const free = webReminder({ ...o, area: "النايفية (توصيل مجاني)", deliveryFee: 0, total: 92, items: o.items + "\n1 × فطائر مثلثة 30 قطعة — 45 ريال" }, "بكرة", "4:00 مساءً", 60, false, P);
  assert.ok(free.includes("(التوصيل مجاني)") && free.includes("«أكّد»") && !free.includes("حد التوصيل") && free.includes("10 قطع بـ 20 ريال") && !free.includes("3️⃣"));
  const unk = webReminder({ ...o, area: "حي بعيد", deliveryFee: 0 }, "اليوم", "4:00 مساءً", 60, false, P); assert.ok(unk.includes("حسب موقعك") && !/مجاني|حد التوصيل/.test(unk));
  const pick = webReminder({ ...o, type: "pick", area: "", name: "", deliveryFee: 0, items: "1 × كباجي نوتيلا 20 قطعة — 38 ريال", total: 38 }, "", "", 60, true, P);
  assert.ok(pick.includes("كله حلا") && !pick.includes("موقعك") && !pick.includes("رسوم") && pick.includes("الوقت اللي يناسبك"));
  assert.ok(webReminder({ ...o, deliveryFee: 5, area: "الخالدية (توصيل 5 ر)", total: 52 }, "اليوم", "4:00 مساءً", 60, false, []).includes("وباقي لك 13 ريال")); // no menu loaded
  assert.equal(reminderPicks("1 × مناقيش 5 قطع — 12 ريال", P, 68).list[0].qty, 2);
  console.log("✓ website reminder text and its answers");
}

// 2026-12-23: a tap that landed on another button because the page moved under the finger (MG-UT5RR confirmed instead of WhatsApp)
{
  const b = fs.readFileSync(new URL("../src/board.template.html", import.meta.url), "utf8");
  assert.ok(b.indexOf('window.addEventListener("pointerdown"') > 0 && b.includes("if(el===was||(el&&was&&pressKey(el)===key))return;"));
  assert.ok(!/S\.unlocked=true;syncSound\(\)/.test(b), "the sound bar must not leave between the touch and the click");
  console.log("✓ a press runs the button that was touched");
}

// Hassan 2026-12-25: unfinished website orders never show on the shop's board
{
  const b = fs.readFileSync(new URL("../src/board.template.html", import.meta.url), "utf8");
  assert.ok(b.includes('!(o.source==="web"&&(o.status==="pending"||o.status==="dismissed"))') && !b.includes("webReminder") && !b.includes("راسلناهم"));
  console.log("✓ unfinished website orders stay off the board");
}

// 2026-12-27: two customers, the same box: the second approval opens its own card; the fee the shop wrote is read
{
  const { statedFee } = await import("../wa.mjs");
  const o = b => [{ dir: "out", body: b }];
  assert.equal(statedFee(o("رسوم التوصيل ٢٠ ريال")), 20); assert.equal(statedFee(o("في توصيل")), null); assert.equal(statedFee(o("الحساب مع التوصيل ٦٥ ريال")), null);
  assert.equal(statedFee([{ dir: "in", body: "التوصيل 5 ريال" }]), null);
  assert.ok(fs.readFileSync(new URL("../wa.mjs", import.meta.url), "utf8").includes("twin.names >= 2"));
  console.log("✓ same items from two customers stay two orders");
}

// 2026-12-27 the guard: replays the evening #20 swallowed MG-HD9KP, and the clean cases it must stay silent on
{
  const { guardFindings } = await import("../guard.mjs");
  const T = Date.parse("2026-12-27T18:00:00+03:00"), ok = "تم اعتماد طلبك";
  const msg = (w, dir, body, min, result = "") => ({ wa_from: w, dir, body, at: T - min * 60e3, result });
  const ord = o => ({ id: 1, num: 20, op_day: "2026-12-27", ref: null, type: "del", status: "prep", phone: "", items: "1 × كب بيتزا 42 قطعة — 65 ريال", note: "", delivery_fee: 0, dest: "1,1", due: T + 18e5, created: T - 20 * 60e3, confirmed_at: T - 17 * 60e3, ...o });
  const A = "966500000001", B = "966500000002", kinds = (m, o) => guardFindings(m, o, T).map(f => f.kind + ":" + f.wa.slice(-1));
  assert.deepEqual(kinds([msg(A, "in", "رقم الطلب: MG-HD9KP", 20), msg(A, "out", ok, 17, "same_as_website_order #20"), msg(B, "in", "ابغا بوكس", 16), msg(B, "out", ok, 12)],
    [ord({ ref: "MG-HD9KP", wa_from: B, note: "طلب الموقع انرسل من رقم ثاني" })]), ["lost:1"]);
  assert.deepEqual(kinds([msg(A, "out", ok, 17)], [ord({ wa_from: A })]), []);
  assert.deepEqual(kinds([msg(A, "out", ok, 17)], [ord({ source: "call", phone: "0500000001" })]), []); // typed by hand
  assert.deepEqual(kinds([msg(A, "out", ok, 1)], []), []); // still being read
  assert.deepEqual(kinds([msg(A, "out", ok, 17)], [ord({ wa_from: A }), ord({ id: 2, num: 21, wa_from: A })]), ["dup:1"]);
  assert.deepEqual(kinds([msg(A, "out", "رسوم التوصيل ٢٠ ريال", 18), msg(A, "out", ok, 17)], [ord({ wa_from: A, delivery_fee: 10 })]), ["fee:1"]);
  assert.deepEqual(kinds([msg(A, "in", "[موقع] 25.4,49.5", 18), msg(A, "out", ok, 17)], [ord({ wa_from: A, dest: null })]), ["pin:1"]);
  console.log("✓ guard: lost, duplicate, fee and pin");
}

// 2026-12-29 /tv2: yesterday until the shop opens, the running total, and never customer data
{
  const { showDay, curveOf, guardForTv } = await import("../livetv.mjs");
  const at = s => Date.parse(s + "+03:00");
  assert.deepEqual(showDay(at("2026-12-29T13:40:00")), { today: "2026-12-29", closed: true, day: "2026-12-28" });
  assert.deepEqual(showDay(at("2026-12-29T15:00:00")), { today: "2026-12-29", closed: false, day: "2026-12-29" });
  assert.deepEqual(showDay(at("2026-12-30T00:40:00")), { today: "2026-12-29", closed: false, day: "2026-12-29" });
  assert.deepEqual(curveOf([{ type: "del", source: "wa", created: at("2026-12-28T20:00:00"), total: 50, area: "الحمراء (توصيل 10 ر)" }, { created: at("2026-12-29T16:00:00"), total: 65 }], [{ at: at("2026-12-29T17:00:00"), amount: 20 }], "2026-12-29"), [[0, 40], [600, 105], [660, 85]]);
  assert.ok(!/\d{7}|سارة/.test(JSON.stringify(guardForTv([{ kind: "lost", text: "اعتمدتوا طلب 0500000001 (سارة)" }]))));
  console.log("✓ live screen: day shown, running total, no customer data");
}
