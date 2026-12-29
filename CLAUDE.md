# Minigeesh kitchen board — working rules and lessons

Owner: Hassan (Riyadh); restaurant in Hofuf, Al-Ahsa. Talk to him in Arabic. Brand: «مينيقيش».
Live: https://minigeesh-orders.onrender.com (Render service srv-dbipv0etlv9c73bdfvug, workspace tea-daiqbo9594qs739pn74g).
Deploy: push branch `minigeesh-orders`, then trigger the deploy (Render shows auto-deploy on, but pushes still do not deploy — checked 2026-11-05). Never push untested work there.

## Before every deploy
1. `node build.mjs` then `npm test` — every real mistake is a check in `test/regressions.mjs`. A new mistake gets a new check first.
2. UI changes: screenshot at phone (400px) and desktop (1280px) widths before shipping (layout broke once with too many buttons).
3. Sound changes: test with the browser's default autoplay policy and a real tap (touch), not with autoplay forced on.
4. After deploy: read the startup log lines (`day:`, `chat:`, `fix:`, `sound:`, `screen:`) to confirm.

## The reader (WhatsApp → order)
- Model: `READER_MODEL` (default claude-sonnet-5-5). Prompt in `wa.mjs` `askClaude`.
- After the reader, code decides: `placeUnknown` (glossary in `reader.mjs`), `fixSamosa`, `dayHint`, exact size composition, shop-quote check, no blank cards.
- Every time the shop edits the items of a WhatsApp order, `recordCorrection` saves (chat → right items) in `reader_examples`; the 8 latest are given to the reader as examples.
- On each deploy that changes `wa.mjs`/`reader.mjs`, `evalReader` re-reads the last 20 corrected chats and logs `reader-eval: X/Y` plus each miss. A drop means the change made the reader worse.

## Lessons (each cost Hassan a wrong order or a broken screen)
- A global text replace turned the audio helper into a function calling itself: every sound failed silently for a day. Never mass-replace code; re-read the result.
- Media files Hassan sends are used whole. Do not cut "noise" out of a clip without asking (the airport clip's speech was cut).
- The reader (Claude) does not reliably follow menu rules written in its prompt. Rules that matter go in code after the reader: `fixSamosa` (baked «سمبوسة» = triangles), sizes composed exactly (30 = 20 + 10), shop-quoted total compared with the board total.
- Customer words: «سمبوسة/سمبوسك» = فطائر مثلثة unless «جنوبية / مقلية / بالبر». «نوتيلا» = كباجي نوتيلا. Drinks names → softDrink / water.
- Free delivery: النايفية and العزيزية (Hassan 2026-11-05), `FREE_AREAS` in `menu.mjs` — fee 0 in the menu areas, map locations and WhatsApp pricing.
- Neighbourhood fee from the website list wins over distance zones; a website order keeps the fee it was sent with.
- Drive time = map minutes + 5. No ×1.4, no extra courier minutes.
- One customer = one phone number in any format (05…, 9665…, Arabic digits). Before creating an order, look for the same customer's open order (WhatsApp, website, or typed on the board) and update it instead.
- Pickup or delivery the customer chooses in his words («حطه استلام», «ابي توصيل») is taken in code (`typeHint`), not from the reader (#24 of 2026-11-06 stayed delivery to a wrong neighbourhood).
- The day the customer says («بكرة / الجمعة / بعد بكرة») is taken in code (`dayHint`), not from the reader; a future day without a time defaults to 16:00 with the time marked missing.
- An approval with nothing to cook never becomes a blank card: it shows a review notice; a confirmation of an existing booking (matched by WhatsApp number or the phone on the order) updates that booking.
- Pickup orders that are ready wait on the customer: no late alarm.
- Card time (Hassan 2026-11-06): for our own deliveries the big time is when the order leaves the shop with the courier; the customer's time is the small line «يوصل العميل …».
- «أقرب وقت» (Hassan 2026-11-06: build it on data, not on his guess of 10 min): `capacity.mjs` — two stations working at once: OVEN (triangles frozen, cup pizza and boats ready-made: tray → oven → box, time ~fixed) and FRY (kabaji rolled, filled, fried; 2 min per 10 pieces; southern samosa and mini kabaji too). Order ready when its slower station is. Lanes and minutes measured from order_events (`kitchenstats.mjs`: oven-only p75, fry-only line against pieces, never under 2/10; rebuilt at start and nightly, logged `kitchen-model:`). Used by the board form, WhatsApp «asap», and website «أقرب وقت» orders at approval.
- Shared files built into the board (`subsidy.mjs`, `capacity.mjs`) live in one page scope: no two may declare the same top-level name (a duplicate `latin` broke the whole page in testing). `npm test` compiles the built page.
- A time the customer says in the chat after a website order (or with no new items) moves that order (`chatTime` in `wa.mjs`; #3 of 2026-11-06 stayed at the website's 4:30 while the customer asked 3:30).
- The order form always offers «أقرب وقت» for today, also after the 12:30 am last slot (2026-11-06 00:35 Hassan could not add an order). Test the form at late-night and early-morning clock times.
- «ابدأ التحضير الآن» clip plays twice per order only (at start time, and once a minute later), counted per device across reloads (Hassan 2026-11-05).
- Items text typed or edited on the board: a line that does not start with «N ×» joins the line above (`joinItemLines`); an Enter inside #35 of 2026-11-07 split the price off and its total became 0.
- Cancelled orders and delivery fees are not sales. The Chefz orders are not sales either (Hassan 2026-11-06): out of the board's sales chip, the weekly report and «المبيعات اليومية»; they still show on the board for the kitchen.
- Website orders stay hidden until the shop writes the approval phrase in WhatsApp.
- Ask before building when Hassan says "discuss first".
- 2026-11-05: report styles merged from another branch used bare class names (`.bar`, `.tile`) and broke the board header and the item tiles. Styles for a panel are always scoped under that panel (`.rep …`); a check in `npm test` fails on a class defined twice without scope. Compare screenshots with the previous build after any merge.

## Who decides what (Hassan, 2026-11-05)
- The marketing agent decides prices, offers, loyalty and delivery subsidy; this agent builds them. Rule changes come from there.
- Delivery subsidy CANCELLED by Hassan 2026-11-08 16:13 (`subsidy_off_hassan` in board_settings forces it off whatever the sheet says; delete that row only if Hassan turns it back on).
- Delivery subsidy (`subsidy.mjs`, shared with the board): Sun–Wed, items ≥ 60 SAR, shop pays 5 SAR, more while the margin after delivery stays ≥ 65% (price without VAT, food + box cost), never above the fee. None Thu/Fri 3–9 pm (and, as written, none Thu/Fri/Sat at all). Unknown item costs → base 5 only.
- Loyalty: paused until the marketing agent sends the design. Do not build.
- Rewaa stopped when the board started (early Nov 2026); the shop now uses Kasheerk, not linked. Hassan 2026-11-16: ALL sales go on the board (shop, phone, website, WhatsApp, apps), so the «المحل» source is visible again and counted everywhere. Rewaa history (opening → early Nov) is with the pricing agent.
- Weekly report every Sunday 08:00 (`reports.mjs`, board ⋯ → التقارير): sales by item/channel/hour without delivery fees, average order, repeat and lapsed customers, cancelled and reasons (picked when cancelling), subsidy paid. Taste report: 2026-11-18.
- Kitchen alert (⋯ → 📢 تنبيه للمطبخ, table `kitchen_alerts`): written message shown on every screen with «تنبيه تنبيه» every minute until «تم»; not played on the sending device; sender sees heard/done. Sound file `public/sounds/kitchen-alert.mp3` (Hassan's recording, used whole) — until it exists a two-tone sound plays.
- One courier for close deliveries (`batch.mjs`, Hassan 2026-11-05): board suggests pairs of our own deliveries leaving within 20 min, customers ≤ 6 km apart (or same neighbourhood without map points), every customer within 10 min late / 15 min early. Kitchen presses «دمج»: same batch_id, both prepared for the group departure (batch_out), one «خرج» moves the group, card shows drop order and a Google Maps route. Courier is paid by each customer, so fees do not change.
- The Chefz names (Hassan 2026-11-06): «مثلثات فطائر مشكلة» 67.50 = فطائر مثلثة 30 قطعة; «Mix Boat Pastries / معجنات قوارب مشكلة» 49.50 = قوارب 18; «مشكل قوارب أجبان ومسخن دجاج» 59 = تشكيلة قوارب أجبان ومسخن.
- Returns and waste (⋯ → ↩ مرتجع وهدر, `rw.mjs`, table `returns_waste`, Hassan 2026-11-06): a return needs the supervisor code (Render env `SUPERVISOR_CODE`, never in chat logs or code) and a reason; it comes off the day's sales (board chip, weekly report, a negative «مرتجع» line in «المبيعات اليومية»). Waste = item + boxes or pieces + reason, counted at cost (sheet costs, else `itemsCost`).
- Rewaa cashier names in the reader: `CASHIER_NAMES` in `reader.mjs`.

## Shared sheet between the agents (`sheets.mjs`, Hassan 2026-11-05)
- Google Sheet 1TTXbWtikFPDkTN_2GJPpMwdOCsNOZCowbRsJodXEm1U, service account key in Render env `GOOGLE_SA_JSON`.
- «المبيعات اليومية» columns (Hassan 2026-11-06): «الساعة» = time the order came in (created), column K «وقت الاستلام المطلوب» = requested time (due). Neighbourhoods written with one spelling (`canonArea`: website list name, «حي» dropped, «المطيرفي» → «المطرفي»).
- Write only «المبيعات اليومية» (02:00 nightly, one row per item line + a negative «دعم توصيل من المحل» line), «الإلغاء والتأخير» (same run), «العملاء» (Sundays, whole tab rewritten). Same columns as the sheet. A day is deleted and rewritten, never appended twice.
- Read «القواعد المعتمدة» (subsidy on/off from its status/dates; any rule change → log + note) and «المنيو والتكاليف» (unified names via `unifiedName`, costs for the subsidy margin) every 10 minutes.
- Mistakes in other agents' tabs → a row in «ملاحظات», never an edit. Phones: last 4 digits only.
- Do not add header buttons; secondary tools go in the ⋯ menu, card extras in their own row.

## 2026-11-08 #21 — سعر مكتوب بشكل حر ما حرّك الإجمالي
- `itemlines.mjs` (مشترك بين السيرفر واللوحة عبر `{{ITEMLINES}}`): يوحّد أي سعر آخر السطر («٦٩ ريال»، «- 69 ر»، «69ريال») إلى «— 69 ريال» ويجمع السطور المكسورة.
- التعديل يحرك الإجمالي بفرق الأسعار؛ سطر بدون سعر يطلع تحته تنبيه أحمر «بدون سعر (ما دخل في الإجمالي)».
- درس متكرر: أي CSS جديد يُضاف قبل `</style>` (فيه اختبار الحين).
- البطاقة تعرض تحت الإجمالي «طلب X + توصيل Y» لطلبات توصيلنا (الإجمالي = اللي يستلمه المندوب من العميل).

## 2026-11-09 مندوب التوصيل المجاني (courier.mjs)
- كل طلبات التوصيل المجاني (النايفية، العزيزية) مع مندوب واحد رقمه آخره 0218. رسالته «تم توصيل الطلب» تقفل طلبه في اللوحة (تم التسليم).
- الطلب: رقم مكتوب في رسالته، وإلا أول طلب مجاني «خرج»، وإلا أقدم طلب مجاني «جاهز». الطلبات المدفوعة ما تنلمس. رسائله ما تُعامل كعميل.

## 2026-11-09 فواتير المشتريات (purchases.mjs)
- القروبات ما توصل (رقم Coexistence عبر Dualhook، وDualhook ما يقدم Groups API). البديل: صورة لرقم اللوحة مع سطر يبدأ «مشتريات» + كاش/تحويل/آجل، أو نص «مشتريات …» خلال 3 دقائق من الصور.
- 02:00 كل ليلة (مع جوب الشيت): تنزيل الصورة من Dualhook runtime (`DUALHOOK_KEY`، يضيفه حسن بنفسه)، رفعها لدرايف «فواتير المشتريات/YYYY-MM/DATE_SENDER_N.jpg»، وسطر في تبويب «فواتير_المشتريات» بالحالة «جديدة».
- ما نقرأ الفاتورة ولا نستخرج أرقامها. المرسلون المسموحون: board_settings «purchase_senders» (فاضية = أي أحد يكتب «مشتريات»).
- تعديل: حساب الخدمة ما يقدر يملك ملفات في درايف شخصي (Service Accounts do not have storage quota). الحفظ في درايف يسويه Apps Script في حساب حسن (tools/purchases-apps-script) يسحب من `/api/purchases/pending` ويرجع الرابط لـ `/api/purchases/saved`؛ التحقق بـ Google identity token لإيميل مالك المجلد، بدون سر مشترك. اللوحة تضيف سطر الشيت لما يوصلها الرابط.

## 2026-11-11 قراءة صور العملاء
- عند الاعتماد، صور العميل في المحادثة (آخر 4) تنزل من Dualhook وتُرسل للقارئ مرقّمة [صورة 1]… مع النص. كلام العميل يغلب الصورة. (#8905 أرسل صورتين بس، وطلع approved_without_items).
- media_id/mime يتخزنون في wa_messages لكل صورة واردة (onPurchaseMessage).
- فصل صارم (حسن 2026-11-11): فواتير المشتريات من حسن وسليمان بس (قائمة فاضية = ولا أحد)، والقارئ ما يقرأ صور محادثة حسن/سليمان ولا أي صورة محفوظة كفاتورة.

## 2026-11-12 #3 سمبوسة جنوبية
- «30 حبه مكس بر عكاوي دجاج» انقرت فطائر مثلثة 30 (45). fixSouthern: إذا قال جنوبية أو «بر» لحالها أو مقلية وما ذكر فطائر، تتحول لسمبوسة جنوبية من أحجامها (10 و20): 30 = 20 + 10 = 58.

## 2026-11-13 مبيعات الأسبوع (weeksales.mjs)
- خانة «مبيعات الأسبوع» في شريط اللوحة: من الأحد لين نهاية دوام السبت (أيام التشغيل). نفس حساب «مبيعات اليوم» (بدون الملغي وذا شفز والتوصيل، والمرتجع مخصوم). الضغط عليها يفتح الأيام السبعة والمقارنة بنفس الأيام من الأسبوع الماضي. كاش 60 ثانية.
- للمالك فقط (حسن 2026-11-13): الأرقام ما تنرسل مع تحديث اللوحة؛ تنفتح من `/api/board/week` بالرقم السري `OWNER_CODE` (يحطه حسن في Render، وإذا ما انحط يُستخدم `SUPERVISOR_CODE`). تنقفل لما تنسكر أو بعد 3 دقايق. 10 محاولات كل 15 دقيقة.
- 2026-11-15 درس: board_settings.value يرجع كائن (json) مو نص؛ JSON.parse كان يرمي فالقائمة تطلع فاضية، ومع قاعدة «فاضية = ولا أحد» ضاعت كل فواتير 12–15 نوفمبر بصمت. أي إعداد يُقرأ يُعامل بالنوعين، وأي فلتر «ولا أحد» يحتاج تسجيل لما يرفض.

## 2026-11-15 ملف المحاسب: مشتريات الشهر (إكسل)
- حسن يبي ملف إكسل شهري تتفرغ فيه فواتير المشتريات (المورد، رقمه الضريبي، رقم الفاتورة، الأصناف، قبل الضريبة، الضريبة، الإجمالي، طريقة الدفع، رابط الصورة). مكانه: درايف psk14060 ← «فواتير المشتريات» ← «مشتريات_نوفمبر_2026.xlsx» (يتزامن على لابتوبه عبر Google Drive for desktop). ما يُرسل في المحادثة.
- التحديث: إعادة بناء الملف (سكربت build.py في scratchpad/xl، ينسخ بنفس البيانات) ورفعه بنفس الاسم، وحذف النسخة القديمة (Drive MCP ما يستبدل المحتوى).

## 2026-11-15 #13 إجمالي غلط (16 بدل 26)
- «1 × مناقيش 10 قطع — 21 ريال» + توصيل 5 انحفظ 16. ما انعرف أي طريق كتبه (ما فيه حدث تعديل، والقارئ يعطي 26).
- `totals.mjs`: طلبات الواتساب والاتصال: الإجمالي = مجموع أسعار السطور + التوصيل (للتوصيل فقط). يُفحص بعد كل إضافة وتعديل وكل دقيقة للطلبات المفتوحة وآخر 12 ساعة؛ التصحيح يكتب في الملاحظة «صُحّح الإجمالي تلقائيًا (كان X)» وفي اللوق `total-fix:`.
- ما يلمس: طلبات الموقع والتطبيقات، سطر بدون سعر، أو كلمة خصم/هدية/مجانا في الأصناف أو الملاحظة.

## 2026-11-16 الملخص التنفيذي (execsummary.mjs) للوكيل التنفيذي
- تبويب «الملخص_التنفيذي» في الشيت المشترك: سطر لكل يوم تشغيل (القنوات، الملغي، المرتجع، الهدر شامل الضريبة، متوسط التحضير، المتأخر، العملاء الجدد والمتكررين). يُكتب مع جوب الساعة 2 فجرًا وعند التشغيل، وتعبئة الأيام الماضية مرة وحدة (`exec_backfill_v1`). أول يوم في اللوحة 2026-10-31.
- تبويب «أرقام_الإدارة» يعبيه حسن شهريًا؛ اللوحة تكتب العناوين وسطر المثال بس.
- مهارة الوكيل التنفيذي (minigeesh-executive) نسختها في tools/executive-agent/SKILL.md؛ تقرأ ولا تكتب في اللوحة.
- طلبات التطبيقات (هنقر، كيتا، نينجا) في اللوحة بدون أسعار: مبيعاتها مو في اللوحة.

## 2026-11-17 طلبات المدير التنفيذي
- «الإلغاء والتأخير»: أعمدة G–I = ساعة الطلب، توصيل/استلام، القناة.
- «الملخص_التنفيذي»: «طلبات مسعّرة» (مباشرة لها سعر) و«طلبات التطبيقات»؛ متوسط الطلب = المبيعات ÷ الطلبات المسعّرة. الهيدر يُعاد كتابته لو تغيّرت الأعمدة. إعادة كتابة كل الأيام مرة وحدة (`sheet_resync_v2`) مع 5 ثواني بين الأيام (حد Sheets في الدقيقة).
- `purchaseGap`: كل ليلة، إذا ما وصلت فاتورة مشتريات من 3 أيام، سطر في «ملاحظات» مرة وحدة لكل فجوة. اللوحة ما تقرأ الفواتير فما تعرف التصنيف.
- تذكير سليمان بالواتساب: ينتظر موافقة حسن (رسالة باسم المحل).
- درس (2026-11-17): كتبت للمدير التنفيذي متوسط 37.6 بدون ما أحسبه، والصحيح من الشيت 38.9. أي رقم أكتبه لوكيل أو لحسن يُقرأ من الشيت أو قاعدة البيانات أولًا.
- أعمدة جديدة في أي تبويب تُضاف في آخره، وتُكتب في «ملاحظات» قبل التنفيذ (المدير التنفيذي: الوكلاء يقرؤون بالترتيب).

## 2026-11-17 /tv و/admin (dash.mjs) والشعار
- /tv بدون رمز خاص (حسن 2026-11-17: «التلفزيون انا الي استخدمه»): الجهاز المسجّل في اللوحة يفتحها، وإلا دخول اللوحة مرة وحدة ويرجع لـ /tv. ما تنفتح لأي أحد عنده الرابط. /admin لحسن بس (رمز `OWNER_CODE` فقط، بدون رجوع لرمز المشرف). يحطهم حسن في Render. بدون الرمز الصفحة تقول ما انضبط.
- الأرقام من execRow نفسه (نفس «الملخص_التنفيذي»)، والأسبوع من الأحد للسبت، والناقص معلّم. هنقرستيشن وذا شفز في /admin من «مبيعات_التطبيقات» (السطور اليومية فقط). صفحة /tv ممنوع فيها رصيد أو أرباح أو عمولات أو بيانات عملاء (اختبار).
- الشعار (Mini Geesh، src/brand/logo.jpg مقصوص من الأصل بدون تشويه) في كل الصفحات على خلفية بيضاء، عن طريق {{LOGO}} في build.mjs (حسن: «استخدم شعاري mini في كل الصفحات»).

## 2026-11-17 15:32 من يفتح ماذا (حسن)
- شاشة المطبخ (اللوحة) تنفتح عند الكاشير برمز اللوحة اللي عطاه حسن. فدخول اللوحة ما يكفي لأي شي فيه أرقام المالك.
- /tv و«مبيعات الأسبوع» و«التقارير» (والعملاء والأذواق) برمز حسن (`ownerOk`: OWNER_CODE، وإلا SUPERVISOR_CODE). /tv: الرمز مرة وحدة لكل جهاز (كوكي mg_tv ستة شهور)، والصفحة نفسها ما فيها أرقام. التقارير: الرمز في ذاكرة الصفحة بس، ينمسح بالإغلاق أو بعد 3 دقائق.
- طلبات المدير التنفيذي الثانية: تعريف واحد للعميل الجديد/الراجع/المتأخر/متوسط الطلب بين التقرير والشيت و/admin؛ «طلبات مباشرة بدون رقم جوال» في الملخص؛ تبويب «ضاعت_مبيعة» وعمودها في «محادثات_واتساب»؛ الأحياء في التقرير باسم واحد (canonArea).
- مقترحات شاشة الموظف تنتظر حسن في فرع ui-exec-1117 (الدفع، من وين عرفتنا، اسم المدخل، تذكير الإضافات، المصدر بدون اختيار جاهز، كيتا ونينجا مخفية، حصة التطبيقات «غير متوفرة»، بدون مربع دعم التوصيل).
- 2026-11-17 #23: سليمان كتب طلب «واتساب» بيده بدون رقم. الحين نموذج الطلب يرفض طلب واتساب أو اتصال بدون رقم جوال. درس: عمود نص الرسالة في wa_messages اسمه body (مو text) — اقرأ تعريف الجدول قبل أي استعلام.

## 2026-11-18 فواتير المشتريات PDF (حسن)
- `toPdf` في purchases.mjs: صورة الفاتورة تتعدل اتجاهها، تنقص على الورقة (`paperBox`: عتبة Otsu، الصفوف والأعمدة اللي أغلبها ورق)، رمادي بتباين ممدود وحدّة خفيفة، أطول ضلع 2400 بكسل، صفحة PDF بحجم الصورة (200 dpi). PDF مرسل يبقى كما هو. إذا فشل التحويل تنحفظ الصورة.
- درس: جربت تبييض الطاولة حول الورقة المايلة (تعبئة من الأطراف) ومسح نص في الظل. فاتورة ما تخسر رقم أبدًا: لا تعديل يمسح بكسلات داخل الورقة.
- مكتبات: sharp و pdf-lib (أرقام ثابتة في package.json).
- 2026-11-18 درس: باراميتر pg مستخدم كرقم وكنص في نفس الاستعلام (`$2` في SET وفي `||`) يرمي «inconsistent types deduced». اكتب النوع صريح (`$2::numeric`, `$2::text`) وجرّب الاستعلام على قاعدة محلية قبل النشر.

## 2026-11-19 الدفع ومن وين عرفتنا إلزامية (حسن)
- نموذج الطلب: الدفع (كاش/شبكة/تحويل/عند الاستلام) لازم للطلبات المباشرة الجديدة. «من وين عرفتنا» اختياري (حسن 13:26: أغلب العملاء ما يجاوبون)، بدون اختيار جاهز وفيه «أخرى». تعديل طلب قديم بدون دفع يطلع «عند الاستلام» عشان ما ينقفل.
- «تم» على طلب مباشر بدون دفع يعرض «كيف دفع؟» (S.payAsk يحفظه مع التحديث). خيار «مدفوع مقدمًا» = orders.prepaid، وفي الشيت «(مدفوع مقدمًا)» بعد طريقة الدفع.
- درس اختبار: على الجوال الكروت في تبويبات؛ زر في تبويب ثاني ارتفاعه 0. اختار التبويب قبل الضغط.

## 2026-11-20 #4 MG-6SYX2 ما ظهر بعد «تم تاكيد الطلب»
- الموظف نسخ رسالة طلب الموقع من محادثة العميل ولصقها في محادثة رقم ثاني، وكتب الاعتماد هناك. اللوحة دوّرت على طلب موقع معلّق لنفس المحادثة وما لقت (approval_without_customer_text).
- الحين: إذا ما فيه طلب موقع معلّق للمحادثة، رقم طلب موقع (MG-…) كتبه المحل في نفس المحادثة خلال 30 دقيقة يحدد الطلب المعتمد. اعتمدت #4 يدويًا.

## 2026-11-20 #20 و#21 نفس العميل
- رقم …6642 يعبّي نموذج الموقع للعملاء ويرسل رسالة الطلب من جواله (MG-6SYX2 وMG-R2NTM لعميلين مختلفين)، والمحل يعتمد في محادثة العميل الحقيقي. الاعتماد الثاني صنع طلب واتساب جديد بنفس الأصناف (#21).
- الحين: قبل إنشاء طلب واتساب جديد، طلب موقع اعتُمد خلال 15 دقيقة من رقم ثاني وبنفس الأصناف = نفس الطلب؛ تنربط المحادثة به (رقم العميل والموقع) بدل بطاقة ثانية.

## 2026-11-21 رسوم التوصيل اليوم (حسن شك في 45)
- #28 (واتساب، الخالدية 4.7 كم) انقفل برسوم 0 والموقع يقول 5. #26 (موقع، البطالية) رسوم 0 لأن البطالية مو في قائمة الموقع.
- applyLocation صار يطابق الحي بـ normArea بدل المطابقة الحرفية. وكل دقيقة: طلب واتساب/اتصال مفتوح (قبل الخروج) رسومه 0 وحيه في قائمة الموقع برسوم → ياخذها (`fee-fix:`). الموقع والأحياء المجانية ما تنلمس.

## 2026-11-26 المشتريات من اللوحة (supplies.mjs، /supplies)
- حسن: بدل صور المشتريات بالواتساب، أيقونة «🧾 مشتريات» ظاهرة في شريط اللوحة مكان «مبيعات الأسبوع» (اللي انتقلت لقائمة ⋯). الصفحة للجوال، بنفس دخول اللوحة. اللي يدخلها سليمان.
- المورد (12 من فواتير نوفمبر، `suppliers_seed_v1`، ويضيفون الباقي) + رقم الفاتورة + الإجمالي؛ الضريبة = الإجمالي × 15 ÷ 115 للمسجّل، وتتعدل لو الفاتورة غير. الأصناف والصورة اختيارية (الصورة تمشي مع Apps Script الليلي: purchases.bytes، msg_id «sup-<id>-<n>»).
- الدرج له مصدر واحد: `cash_moves` بمفتاح فريد (`pinv-<id>-cash`، صرف درج واحد لكل فاتورة). شبكة/تحويل/بنك في `pinv_payments` بمفتاح من الصفحة وما يتجاوز الباقي. الاعتماد UPDATE … WHERE status='draft' (مرة وحدة)، والمخزون `stock_moves` UNIQUE (inv_id, item).
- تبويب «مشتريات_اللوحة» في الشيت: سطر لكل فاتورة معتمدة، اليوم ينكتب من جديد بعد أي اعتماد/دفع/صورة (بعد 8 ثواني).
- المرحلة الثانية (إقفال الوردية: افتتاح، مقبوضات كاش، مرتجع نقدي، سحب/إيداع، الجرد والفرق) تقرأ نفس cash_moves. واتساب «مشتريات» يبقى أسبوع بالتوازي ثم يوقف.

## 2026-11-30 لوحة الإدارة: مؤشرات القرار (decisions.mjs)
- أعلى /admin: متوسط مبيعات الفرع اليومية في الشهر (المباشر + كشوف التطبيقات) مقابل 3,000 من الأيام المكتملة فقط. اليوم مكتمل لما كل منصة (هنقرستيشن، ذا شفز) مكتوبة لين ذاك اليوم؛ الأيام قبل آخر يوم مكتوب وبدون سطر = صفر. الكشوف الناقصة تظهر بالاسم وآخر يوم.
- آخر يوم مقفل مقابل الأهداف (39 طلب، 50 ريال، تأخير ≤10٪، أول رد ≤5 د) مع متوسط 7 أيام: يوم تحت الهدف والمتوسط فوقه = «لا قرار». «أول ما يُفحص» فرضية لا سبب.
- درس: سطور هنقرستيشن اليومية عمود الفترة فيها تاريخ واحد («2026-11-10») والفلتر القديم كان يرميها كلها.
- ⚠️ ينتظر حسن: هل 3,000 شاملة الضريبة؟ ومن يكتب كشوف التطبيقات.

## 2026-12-01 الدرج (drawer.mjs) وملاحظات الوكلاء
- موافقة حسن 12:25 (عن طريق وكيل التسعير): «⋯ → 💵 الدرج» أو زر «الدرج» في /supplies: «سحب من الدرج» (المبلغ + السبب: رسوم توصيل/رسوم خدمات (تصليح وغيره)/أخرى — حسن 2026-12-02، ورسوم المندوب تنصرف من الدرج + من سحب، وقت السحب، cash_moves type='withdraw' بمفتاح من الصفحة) و«عدّ الدرج عند الإقفال» (drawer_counts، مرة لكل يوم تشغيل، العدّ الجديد يحل محله والقديم في prev). العدّ أعمى: المفروض والفرق يطلعون بعد الحفظ.
- المفروض = عدّ أمس (وإلا مفروض أمس) + كاش الطلبات (نفس عمود Z «كاش (المحصّل)»، شامل التوصيل) − مشتريات من الدرج − السحب. البداية 2,185 يوم 2026-12-01 قبل الفتح (board_settings drawer_start).
- «الملخص_التنفيذي» أعمدة في الآخر: سحب من الدرج، الدرج المحسوب، عدّ الدرج، الفرق. أي سحب/عدّ/صرف كاش يعيد كتابة سطر اليوم بعد 10 ثواني.
- payCash ما يصرف من الدرج أكثر من الباقي (P25 أجاويد 74273 انصرفت كاش وشبكة مرتين). purchaseGap يحسب فواتير صفحة المشتريات بعد (التنبيه طلع غلط 30 نوفمبر).
- import1201: 8 فواتير 23–25 نوفمبر من صور سليمان (أرقام وكيل التسعير)، الكاش من الدرج بتاريخها (قبل بداية الدرج)، أجاويد وسلة مكان باقية آجل.
- درس: Render MCP ما يوصل لقاعدة البيانات (قائمة IP فاضية)؛ القراءة من الإنتاج بلوق مؤقت عند التشغيل يُشال في الكومت اللي بعده.

## 2026-12-01 لوحة الإدارة المركزة (حسن: «مزدحمة… نريد شاشة مركزة تساعدني على اتخاذ القرار»)
- /admin الحين ثلاث أشياء بس: (1) متوسط الفرع اليومي في الشهر مقابل 3,000 + «آخر 7 أيام» (pace7، المباشر + التطبيقات لما الكشوف تغطيها) + أعمدة الشهر. (2) «يحتاج قرارك اليوم»: 3 قرارات بالأكثر من decide() في decisions.mjs (كشوف ناقصة، فرق/عدّ الدرج، تأخير 7 أيام، طلبات أو متوسط تحت الهدف، أول رد، الفرع تحت الهدف في آخر 7 أيام). كل قرار: المشكلة برقمها، القرار، المسؤول. (3) أربع أرقام لآخر 7 أيام مع اتجاهها عن الأسبوع اللي قبله.
- كل الأقسام القديمة مطوية تحت «كل الأرقام والتفاصيل». فجوة الشهر ما تصير قرار إذا آخر 7 أيام فوق الهدف.

## 2026-12-02 لوحة الإدارة = صورة اليوم (today.mjs)
- حسن: «يظهر أعلى صنف مبيعًا في نفس اليوم، المشاكل في ذلك اليوم أو اللخبطة أو التأخير؛ لا أهتم للأسبوع». أعلى /admin الحين: زر اليوم/أمس (قبل 3 العصر ومافيه طلبات اليوم → أمس)، المبيعات مقابل 3,000 ومقارنة بنفس اليوم الأسبوع الماضي (اليوم: لنفس الساعة)، الأكثر مبيعًا (أعلى 5 بالقيمة، بدون التطبيقات)، ومشاكل اليوم برقم الطلب: التأخير (نفس قاعدة الملخص، مع انتظار المندوب والموعد القريب)، الإلغاء والمرتجع (مع السبب)، اللخبطة (تعديل بعد التحضير، رجوع من جاهز، معلومة ناقصة، إجمالي تصحّح، صنف بدون سعر، انقفل بدون دفع، مفتوح ساعتين بعد موعده) + سطر الدرج.
- الشهر والأسابيع والقرارات القديمة كلها تحت «كل الأرقام والتفاصيل».
- درس: `npm test` كان يطبع «24 checks passed» قبل الاختبارات اللي بعده، والاختبار async يطبع ✓ قبل ما يفشل. الحين ينتظرها ويطبع العدد بالأخير. شيك exit code مو بس grep.

## التقرير اليومي في /admin (2026-12-02)
- Hassan: «بنفس ستايل التقارير في لوحة المطبخ لكن تقارير يومية». renderDecision in admin.template.html draws `.drep`: seg اليوم/أمس, tiles, «مشاكل اليوم» card, grid2 bars (صنف، قناة، ساعة، طلبات بالساعة، الملغى، الأحياء).
- Data: pics.today/yest.rep = weekFigures(d, d+1) from reports.mjs (now exported) + cust from weekCustomers. Errors log as "dayrep:".
- CSS is the board's .rep rules copied under `.drep` with --ok/--late/--accent mapped to admin's --good/--bad/--olive.
- Lesson 2026-12-02: «عملاء جدد» on the daily report = phone numbers with no earlier order in the board (board data starts 2026-10-31; the shop opened Oct 2025). On 1 Dec 16 of them: 8 calls, 4 shop, 2 wa, 2 web; walk-ins/callers often gave no number before. Labelled «أرقام أول مرة» with that caveat — never call it new customers.
- «درج الكاشير» on the daily report (Hassan 2026-12-04): drawerDetail(pool, day) in drawer.mjs = drawerOf + every direct sale (pay كاش/شبكة/تحويل/بدون) + purchases and withdrawals from cash_moves, time-ordered, with totals by payment way. Apps excluded. Admin's global `table{min-width:900px;white-space:nowrap}` must be overridden inside `.drw`.

## 2026-12-04 «إدارة مينيقيش» للجوال — معاينة /admin2 (dayview.mjs)
- Hassan's brief: one day (any day since 2026-10-31) — date picker, dark-olive sales field with the cumulative curve from order times, the top open case as a big tappable line with a bottom sheet (drawer diff, uncounted drawer, done without payment, still open), «متوسط الشهر اليومي» on closed days vs 3,000 (missing day ≠ zero day; «متوسط المباشر» unless the app statements cover every closed day), three questions (channels, peak hour, late orders with stages).
- /api/dash/day?d= behind OWNER_CODE. APPROVED by Hassan 2026-12-04 11:27: /admin (and /admin2) serve admin2.html; the old page is /admin-old (still on /api/dash/admin).
- Cases are observations, never blame: the reason shows only when recorded.
- Redesign (Hassan 2026-12-04, 2nd brief): 390px phone = 16px sides, sales 44px, text 16px; orders and average invoice under the number; no technical words on screen (test). Today counts only «تم» as sold (`executed`); bookings and open orders sit in their own card (`booked`); `shiftState` by Riyadh clock (before 15:30 with nothing sold = «قبل بدء الوردية»). Curve caption: time = when the order was typed (booked the night before = its due time); ≤4 orders → a list of time + value instead of the curve. Month line from `monthMeter`: «٢٬٣٢٧ من ٣٬٠٠٠ ريال يوميًا · المتبقي ٦٧٣ · تحقق ٧٨٪», the bar = that share. Today not counted yet → «الدرج بانتظار عدّ الإقفال».
- Check day: Thu 2026-12-03 in «الملخص_التنفيذي» = 3,026 · 56 orders · avg 54.04 · drawer 610 vs 238 = +372. Screenshots come from a fixture rebuilt from «المبيعات اليومية» rows (no DB access from here).
- 3rd brief (Hassan 2026-12-04): ONE definition of a sale, live or closed and in the month — `ledger()` in dayview.mjs: only «تم» direct orders, minus that day's returns. Open orders: «حجوزات وطلبات مفتوحة» during the shift, «طلبات تحتاج مطابقة» after it; never sales («المجموع مع التطبيقات» = net + statements). Test: Friday's two bookings (240) stay open → 0 sold, 240 to reconcile.
- A failed read is «تعذّر التحقق» for that section (sales, returns, drawer, month, late, apps), never zero: dayview's q() returns null and marks `unread`; drawerDetail errors no longer read as «مطابق». «الدرج انعدّ ومطابق» only with a count and |diff| < 0.5. Late orders come from today.mjs `picture()` on dayview's own checked reads (dayPicture swallows errors).
- Returns: tied to a sold order of the day (order_id, else order_num) → off its channel and hour; untied → a «تسوية» line in channels and hours. The curve takes a return off at its time, so curve end = channels + تسوية = hours + تسوية = the big number (test: 300 − 50 = 250).
- App statement with an amount and no order count: `parseApps` adds `ordersKnown` (/admin unchanged); /admin2 shows the amount, count and average «غير متوفر».
- Interactive (Hassan 2026-12-04 «تطوير /admin2 نفسها»): يوم / أسبوع / شهر switch (sessionStorage mg_admin2_mode). `/api/dash/day?range=week|month&d=` → `rangeView`: same `ledger()` per day, `sumLedgers` (channels/hours add up), week Sun→Sat, comparison = closed days vs the same number of days of the period before (today's open shift left out). Each day is a bar (dashed line = 3,000); a tap opens that day. Day view: `ref` = same weekday last week (live: orders typed by the same clock time).
- «الأكثر مبيعًا» (Hassan 2026-12-08): `topItems(sold, products)` in dayview.mjs — items of «تم» orders only, by menu product name (sizes merged = the kind), ranked by value incl. VAT; a single unpriced line takes the rest of its order; returns not split by item. Day view `items`; range view `items` + each day's `top` («الأول كل يوم», a tap opens the day).
- 2026-12-08: website orders take a number when they arrive as `pending` (MAX(num)+1 over all statuses), so unapproved ones leave gaps on the board (#2, #3, #12 that day). Their raw payload holds only asap/dayText/timeLabel: no phone until the customer's WhatsApp message comes. Proposal to number them only at approval waits for Hassan (staff screen).
- FIXED by Hassan's order 2026-12-08 21:18 («اصلح هذه الثغرة»): a waiting website order (`pending`, source web) gets a temporary negative number (MIN−1); trigger `mg_live_num` gives it the day's next real number the moment it leaves pending/dismissed, by any path. Every live number = GREATEST(MAX,0)+1. The kiosk's pending order keeps a real number (shown to the customer). `/api/web-order` returns `num: null` while waiting. Tested on the local DB: shop 1, web −1, web −2, wa 2, web −2 approved → 3, next 4.

## 2026-12-15 #3 توصيل مجاني بالغلط
- طلب موقع لحي مو في قائمة الموقع (الغسانية .حي الضباب، 15 كم) وصل برسوم 0، و`applyLocation` كان يحتفظ برسوم الموقع حتى لو صفر، فطلع «توصيل مجاني» (المفروض 20 حسب مسافة «أبعد»).
- الحين `pickFee` في location.mjs: رسوم الموقع تنحفظ بس إذا أكبر من صفر؛ المجاني للأحياء المجانية فقط، وإلا رسوم المسافة. الطلب #3 نفسه ما انلمس (سعر شافه العميل) — القرار لحسن.

## 2026-12-17 حد أدنى 60 للتوصيل المجاني وأبو 5 (حسن 19:41)
- من الجمعة 2026-12-18 (يوم التشغيل يبدأ 6 الصبح): توصيل برسوم 0 (النايفية، العزيزية) أو 5 يحتاج أصناف بـ60 ريال فأكثر (شامل الضريبة، بدون التوصيل).
- `withBoardMin` في menu.mjs يرفع `rules.minSubtotal` (فئة الرسوم الأقل من MID_MIN_FEE) إلى الأعلى بين قيمة الموقع و60؛ نموذج الطلب في اللوحة يعرض «أقل من حد التوصيل 60 ر». لوق `delivery-min:` يطبع حدود الموقع.
- الموقع نفسه (MIN_SUBTOTAL) عند وكيل الموقع: كتبت له في «ملاحظات».

## 2026-12-18 #8 العزيزية الأول انحسبت 5 ريال
- طلب سليمان على اللوحة، الحي «العزيزية الأول» (1.3 كم): `isFreeArea` كان يطابق الاسم بالضبط، فما اعتبرها مجانية وطلعت رسوم المسافة 5. الطلب انحفظ في الأخير برسوم 0 (إجمالي 104 = الأصناف).
- الحين: الحي المجاني يشمل أقسامه («العزيزية الأول/الثاني»)، و`normArea` يحوّل ة→ه في آخر كل كلمة مو آخر الاسم بس. لوق `free-areas:` يطبع أحياء الموقع اللي تنحسب مجانية.

## 2026-12-21 «ابدا كل شي» (حسن 00:11): خمس تحسينات للمبيعات
- طلبات الموقع المعلّقة: اللوحة تعرض طلب الموقع اللي بقى pending 10 دقائق في «بانتظار تأكيدك» مع رقم العميل ورابط «راسله بالواتساب» (waLink). ما يدخل S.known، فاعتماده بعدين يعلن طلب جديد عادي. /admin فيه حالة «طلبات موقع ما اكتملت» (`lostWeb` في dayview.mjs: dismissed + pending بعد 10 دقائق اليوم الجاري).
- تذكير الإضافات (كان من تجربة التسويق 18 نوفمبر): يعرض كباجي (أصغر بوكس) إذا الطلب ما فيه كباجي، وتحت حد التوصيل يكتب «باقي X ر على حد التوصيل» ويقترح أرخص 3 بوكسات تكمّل الفرق. يظهر في وضع الأصناف بس (مو وضع النص).
- ساعات الهدوء: عرض «شهر» في /admin فيه «أهدأ الأوقات · آخر 4 أسابيع» (`quietGrid`/`quietHours` في dayview.mjs، نفس ledger()): خريطة يوم × ساعة (3م–12ص) بلون زيتوني واحد، وأهدأ 3 ساعات كاملة (بدون 3م و12ص لأنها نص ساعة). المتوسط على الأيام اللي فيها طلبات بس. العرض نفسه يقرره الوكيل التسويقي.
- «اطلب نفس طلبك» (reorder.mjs): التقارير ← تبويب «اطلب نفس طلبك» (برمز المالك): العملاء اللي آخر طلب لهم قبل 7–21 يوم، ما انرسل لهم من 14 يوم، ومو في القائمة السوداء. الضغط يفتح واتساب بنص فيه آخر طلب العميل (بدون عرض) وينسجل في reorder_nudges؛ «رجعوا خلال 7 أيام» = طلب بعد الرسالة. الإرسال مقفل لين board_settings «reorder_text_ok» = true (حسن يوافق على النص). اللوحة ما ترسل شي بنفسها.
- كشوف التطبيقات (⋯ → 📱 كشوف التطبيقات، appsales.mjs، جدول app_sales): المحل يكتب مبيعات كل منصة ليوم مقفل (أمس أو قبل) من تقرير المنصة بسعر المنيو شامل الضريبة، وعدد الطلبات اختياري. `appsRows(pool)` في dash.mjs يدمجها مع تبويب «مبيعات_التطبيقات» (`mergeApps`: سطر الشيت يغلب أي يوم مكتوب يغطيه). اللوحة ما تكتب في الشيت.

## 2026-12-21 المحاسبة «١٠ من ١٠» (/finance، profit.mjs)
- الصفحة الحين من src/finance.template.html (build.mjs، بالشعار وبنفس شكل /admin). أول ما تنفتح: «الربح التقديري» للفترة (الشهر حتى أمس افتراضيًا)، متوسط البيع اليومي مقابل «تحتاج يوميًا عشان تغطي مصاريفك»، «وين راحت فلوس المبيعات» (البنود تحت ٢٪ تنجمع «بنود صغيرة»)، أكبر ٣ مصاريف، و«ناقص عشان تكتمل الصورة» مع زر لكل نقص. الإقفال الشهري القديم (fields/calculate/mg_finance) باقي كما هو مطوي تحت «الإقفال الشهري (للمحاسب)».
- `estimate()` في profit.mjs: الربح بدون الضريبة. المباشر من ledger. التطبيقات = كشوف الشيت + الأيام المكتوبة في اللوحة (app_sales، الشيت يغلب). خصم المنصة = خصومات على المطعم + العمولة والرسوم (أعمدة E+F)، مو «المبلغ اللي يحوّل» (فيه أرصدة افتتاحية). يوم بدون رسوم: نسبة العقد المسجّلة (take:<المنصة>) وإلا نسبة الكشوف الشهرية السابقة (`takeRates`، هنقرستيشن ≈٤٠٪)، وإلا مبيعات المنصة ما تدخل (تنكتب في «ما دخل»).
- تكلفة الأكل: `foodRatio` سطر بسطر من «المنيو والتكاليف» (سطر بدون تكلفة يطلع لحاله، مو الطلب كله)، ونفس النسبة على مبيعات التطبيقات. الهدر بالتكلفة من returns_waste. رسوم الشبكة = النسبة المسجّلة × مبيعات pay='card'.
- المصاريف الثابتة والنسب تنسجل مرة وتستمر (mg_month_cost، أحدث شهر ≤ الشهر يغلب، وإلا شيت «الأرباح_والخسائر»). الغاز/الكهرباء/التسويق: الفاتورة الفعلية، وإلا متوسط ١–٣ أشهر مسجلة، وإلا رقم الشيت كتقدير. مصروف ثابت ناقص = الربح «ناقص» (ما يصير صفر).
- ملاحظة للتسعير: شيت الأرباح والخسائر يحسب استقطاعات هنقرستيشن ٥٤٪ (نوفمبر) وكشوفها تعطي ٤٠٪ (خصومات + رسوم). الفرق ما انعرف.
- تجربة محلية: DEV_ALLOW_LOCAL + DEV_SHEETS_DIR (ملفات JSON للتبويبات) — ما ينحط في Render. اختبار التكامل: `npm install --no-save @electric-sql/pglite@0.6.3 && node test/finance.mjs`.
- 2026-12-21 الجرد: صفحة /inventory ما فيها ولا عدّ (mg_inventory_log فاضي). الجرد الوحيد: تبويب «الجرد_التاريخي» (1 ديسمبر، 32 مادة بالكغ، 7 «مراجعة»). سطور فواتير اللوحة ما تصلح لتسعير المواد (أجبان P38 بسعر 0، سعر = مبلغ السطر، فواتير بدون أصناف). بتوجيه حسن كتبت لقسم المحاسبة والتكاليف (ملاحظات صف 202): تبويب جديد «أسعار_المواد» = المادة | الوحدة | سعر الوحدة بدون ضريبة | تاريخ الفاتورة | رقم الفاتورة أو المصدر | ملاحظة، وقائمة جرد 31 ديسمبر، ومطابقة خصم هنقرستيشن (54٪ مقابل 40٪)، وعمولة ذا شفز ورسوم الشبكة. لما يجهز التبويب: اللوحة تقيّم الجرد (الكمية × السعر) وتعبي مخزون أول وآخر الشهر في الإقفال.
- 2026-12-21 #1 (واتساب، سليمان، …2283): العميل كتب الصباح «جيبو طلب 5 … اي خمس العصر» والمحل رد «ابشر» بدون عبارة اعتماد، فالبطاقة بقت 14:30. الوقت ما يتحرك من المحادثة إلا مع اعتماد (chatTime داخل مسار الاعتماد). نقلته لـ17:00 بطلب حسن (تحديث مرة وحدة عند التشغيل، WHERE على الوقت القديم).

## 2026-12-22 «تم تعديل الطلب» في الواتساب يعدّل اللوحة (حسن 12:12، edits.mjs)
- المحل يكتب «تم تعديل الطلب» (أو «تم تعديل طلبك») في محادثة العميل → `editFromConversation` في wa.mjs يقرأ الرسائل من بعد آخر اعتماد أو تعديل مطبّق، ويغيّر بس اللي تغيّر: الوقت/اليوم، الأصناف (السطر اللي ما تغيّر يبقى بنصه وسعره)، استلام/توصيل، الحي ورسومه. الإجمالي يتحرك بالفرق (الخصم يبقى). أي مصدر (واتساب، موقع، اتصال، محل) بشرط نفس رقم العميل.
- البطاقة تكتب «✏️ من الواتساب: الوقت … (كان …)»، ومعها «⚠ تعدّل بعد بدء التحضير/ما جهز/ما خرج». يوم ثاني = رقم جديد لذاك اليوم (`moveDay` في server.mjs، مشترك مع تعديل البطاقة).
- ما يتعدّل شي ويطلع في الشريط العلوي (revBar): أكثر من طلب مفتوح بدون «رقم N»، ما فيه تعديل واضح، ما له طلب معتمد مفتوح، فشل القراءة. اليوم ما يتغير إلا بكلمة العميل (بكرة/الجمعة)، وتنحسب من يوم الرسالة.
- 2026-12-22 #3 (موقع، …9996): أُرسل «استلام» وملاحظته «اريده توصيل» وقالتها في المحادثة، والبطاقة بقت استلام. الحين عند اعتماد طلب موقع استلام، كلام العميل أو ملاحظة النموذج يحوّله توصيل مع «⚠ ناقص: الحي» (ويطبّق موقعه لو أرسله). وموقع العميل ينحط على حجز معتمد من أمس بعد (كان يشترط اعتماد خلال 6 ساعات). رسالة «تم تعديل الطلب واعتمادة» انكتبت 12:11 قبل نشر الميزة، فانطبقت مرة وحدة عند التشغيل.
- رابط مكان باسمه (جامع…، حي الجامعيين) ما فيه إحداثيات، ورقم المكان ftid يبعد ~2 كم (جُرّب، لا يُستخدم). `findPlace/applyPlace` في location.mjs: الحي من نص الرابط → رسوم قائمة الموقع، ورابط العميل نفسه للمندوب. رسوم غير معروفة = null (مو 0 «مجاني»).

## 2026-12-23 المحاسبة: تصحيحات وكيل التسعير (ملاحظات 203–209)
- شيت «الأرباح_والخسائر» شامل الضريبة: الغاز والكهرباء والإنترنت والتسويق تنقسم على 1.15 (`exVat` في expenses.mjs)؛ الرواتب والسكن والإيجار كما هي. فاتورة مسجلة من الصفحة = بدون ضريبة أصلًا.
- تكلفة الوحدة: جدول 4 في «تكلفة_البضاعة» يغلب «المنيو والتكاليف»، وجدول 2 يكمّل الناقص (`unitCosts` بالعناوين مو بأرقام الصفوف).
- افتراضيات لين يسجل حسن نسبته: ذا شفز 34٪، الشبكة 1٪ (`DEFAULT_TAKE`, `DEFAULT_CARD`).
- ملاحظته إن الرواتب والمالك ناقصين 500 كانت قراءة غلط من الصورة (٥ قُرئت ٠): الصفحة تحسب 6,581 و2,581.
- جرد 1 ديسمبر ناقص مواد رئيسية؛ أول شهر دقيق بالجرد = يناير.
- 2026-12-23 رسالة تذكير لأي طلب موقع ما اكتمل (حسن 14:32): `webReminder` في webremind.mjs، تتعبّى في رابط «راسله بالواتساب» بتفاصيل الطلب (الإرسال بيد الموظف). رسوم غير معروفة = «حسب موقعك» (ما تنقال مجاني)، وتحت الحد يكتب الباقي. الاعتماد يعرف الطلب من رقم MG اللي كتبه المحل: خلال 30 دقيقة لأي محادثة، أو خلال 72 ساعة إذا جوال الطلب هو رقم المحادثة.
- 2026-12-23 MG-UT5RR: «راسله بالواتساب» كان ينزّل الطلب للمطبخ. أول لمسة (touchend) تشغّل الصوت وتخفي شريط «الصوت مقفل»، فترتفع الصفحة قبل وصول click وتقع الضغطة على زر ثاني (أي زر في اللوحة، بعد كل فتح أو تحديث للصفحة). الحل: `PRESS` في اللوحة (الضغطة للزر الملموس) + الشريط يختفي بعد 600ms. درس: أي تجربة زر على اللوحة تكون بلمس حقيقي على صفحة توها مفتوحة، مو بقراءة الرابط بس. لومت الموظف قبل ما أجرب الزر: جرّب أول.
- 2026-12-23 أسلوب البيع على أي طلب معلق (حسن 15:06): `webReminder` يرشح إضافتين تكمّل الطلب (مالح ← حلا، حلا ← مالح)، وتحت حد التوصيل أصغر حجم يغطي الفرق + خيار استلام. بدون خصم ولا استعجال مزيّف ولا ادعاء ما له رقم. «راسله بالواتساب» صار الزر الكبير، و«أكّد للمطبخ» صغير.
- رد العميل «1/2/3» يُطبّق وقت «تم اعتماد طلبك» (`reminderChoice`): يضيف السطر ويحرك الإجمالي، أو يحوّله استلام، ويحط رسوم التوصيل المكتوبة، والموقع اللي أرسله قبل الاعتماد. غيّر رأيه («1» ثم «لا») = ⚠ راجع المحادثة.
- الحرس الوطني (مو في قائمة الموقع): رسوم 20 وحد 80 في `FAR_UNLISTED`.

- 2026-12-24 (Hassan): pressing «راسله بالواتساب» on a waiting website order sets `reminded_at` and takes the card off the board; status stays `pending`. «تم اعتماد طلبك» in WhatsApp sets it to `new`, so it returns as a new order. The press does not prove the message was sent, so these orders stay listed in the finished panel («راسلناهم وننتظر ردهم») with a link to message again. The hand return button was removed the same evening (both orders were put back with it); only the approval returns an order. /admin still counts them as unfinished.
- 2026-12-24: a one-off UPDATE for "the orders on the screen" hit 82 rows because it had no `op_day` limit (the board shows one day). Any one-off about what is on the screen must filter by `op_day`, and count the rows with a SELECT first.
- 2026-12-25 (Hassan): unfinished website orders were REMOVED from the board completely (waiting card, WhatsApp reminder, «راسلناهم» list): everyone who was messaged declined. Do not bring them back unless he asks. «تم اعتماد طلبك» still brings a website order in as new; /admin still counts unfinished ones. This replaces the 2026-12-21 and 2026-12-24 rules above.
- 2026-12-27 (Hassan: «الطلبات ملخبطه اليوم»): #20 swallowed a second customer's order. The "relayed website order" rule matched only items + 15 minutes. It now also needs a sender who sent website orders under two different names in 24 h; otherwise both cards stay, with a note. A visible duplicate is safer than a lost order. Also: a pin sent between the website message and the approval is now applied, and the fee the shop wrote to the customer wins.
- In SQL, `$1 - 86400000` makes Postgres type $1 as integer and epoch-ms values fail: write `$1::bigint`. Only the e2e run caught it, not npm test.
- 2026-12-27 standing order (Hassan): mistakes must not repeat, and the board keeps improving from past ones. For every new kind of mix-up: fix the cause, add a check to guard.mjs that would have caught it whatever the cause, replay it on past days (0 false alarms on 273 approvals, 13-26 Dec) before it shows on the shop's screen, and add the regression test. `guard_log` keeps every finding: read it when Hassan reports trouble.
- «جاهز» more than 40 minutes before the hand-over time needs a second press (27 Dec #16).
- 2026-12-29 /tv2 (livetv.mjs, src/tv2.template.html): live TV screen, preview beside /tv until Hassan approves; same TV session and same sales definition; refresh 15 s; compares with the same weekday last week up to the same minute; 06:00-15:00 shows yesterday. No customer data, balance or profit.
- 2026-12-29 Hassan approved the live screen («اعتمدها»): /tv = public/tv2.html (livetv.mjs), the earlier page is at /tv-old.
