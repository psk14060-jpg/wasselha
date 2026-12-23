import {plan,variable} from './expenses.mjs';
import {createHash} from 'node:crypto';
import {ledger} from './dayview.mjs';
import {feeOf} from './weeksales.mjs';
import {opDayOf,addDays} from './dash.mjs';
import {read} from './sheets.mjs';
import {PLATFORMS} from './decisions.mjs';
import {unifiedName} from './subsidy.mjs';
import {estimate,foodRatio,takeRates,unitCosts,agreedMenu,DEFAULT_TAKE,DEFAULT_CARD,LABELS} from './profit.mjs';
import {fixed as fixedCosts} from './expenses.mjs';
const channels={hunger:'هنقرستيشن',chefz:'ذا شفز',keeta:'كيتا',ninja:'نينجا'};
const money=x=>Math.round((x+Number.EPSILON)*100)/100;
const sum=(a,f)=>money(a.reduce((t,v)=>t+f(v),0));
const num=x=>{const s=String(x??'').trim().replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g,'.').replace(/٬/g,'');
 return /^-?\d+(\.\d+)?$/.test(s)&&Number.isFinite(+s)?+s:null};
const good=d=>/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const dateText=x=>typeof x==='number'&&x>30000&&x<80000?new Date((x-25569)*86400000).toISOString().slice(0,10):String(x??'');
export function statements(rows,from,to,extra=[]){
 const dates=[];for(let d=from;d<=to;d=addDays(d,1))dates.push(d);
 const parsed=(rows||[]).map(r=>{
  const m=dateText(r[7]).trim().match(/^(\d{4}-\d\d-\d\d)(?:\s*إلى\s*(\d{4}-\d\d-\d\d))?$/);
  if(!m||!good(m[1])||!good(m[2]||m[1]))return null;
  const disc=num(r[4]),fees=num(r[5]);
  return {name:String(r[1]||'').trim(),start:m[1],end:m[2]||m[1],sales:num(r[3]),deposit:num(r[6]),take:disc!=null&&fees!=null?disc+fees:null};
 }).filter(x=>x&&x.start<=to&&x.end>=from&&x.name);
 return [...new Set([...PLATFORMS,...extra,...parsed.map(x=>x.name)])].map(name=>{
  const a=parsed.filter(x=>x.name===name), seen=new Set();let conflict=false;
  for(const r of a){
   if(r.start<from||r.end>to||r.end<r.start||r.sales==null){conflict=true;break}
   for(const d of dates)if(d>=r.start&&d<=r.end){if(seen.has(d))conflict=true;seen.add(d)}
  }
  const ok=!conflict&&seen.size;
  return {name,days:seen.size,conflict,sales:ok?sum(a,x=>x.sales):null,
  deposit:ok&&a.every(x=>x.deposit!=null)?sum(a,x=>x.deposit):null,
  // what the platform kept = discounts on the restaurant + commission and every fee (not «paid to us», which carries opening balances)
  withTake:ok?sum(a.filter(x=>x.take!=null),x=>x.sales):0,takeSum:ok?sum(a.filter(x=>x.take!=null),x=>x.take):0,noTake:ok?sum(a.filter(x=>x.take==null),x=>x.sales):0};
 });
}
export const fields={
 apps:'مبيعات التطبيقات بعد خصومات المطعم والمرتجعات شاملة الضريبة دون التوصيل',
 appFees:'عمولات ورسوم التطبيقات دون خصم العروض مرة ثانية',due:'صافي مستحق التطبيقات في الكشوف',bank:'المحصّل بنكيًا لنفس الكشوف',
 start:'قيمة مخزون أول الفترة',buys:'صافي مشتريات المخزون فقط',end:'قيمة مخزون آخر الفترة',
 directFees:'رسوم الدفع وتكلفة التوصيل الصافية بعد تحصيل رسومه',
 salaries:'رواتب العاملين',rent:'إيجار المحل',housing:'السكن',gas:'الغاز المستهلك',utilities:'الكهرباء والماء',net:'الإنترنت',
 ads:'التسويق خارج استقطاعات المنصات',owner:'راتب المالك الإداري دون المسحوبات',subs:'الاشتراكات',permits:'الإقامات والتأمين',other:'باقي المصاريف والاستهلاك',inputVat:'ضريبة المدخلات المراجعة القابلة للخصم'};
const expenses=Object.keys(fields).slice(8,-1);
export function calculate(v,gross){
 const have=keys=>keys.every(k=>Number.isFinite(v[k]));
 const sales=have(['apps'])?money(gross+v.apps):null;
 const revenue=sales===null?null:money(sales/1.15);
 const output=revenue===null?null:money(sales-revenue);
 const vat=output!==null&&have(['inputVat'])?money(output-v.inputVat):null;
 const cost=have(['start','buys','end'])?money(v.start+v.buys-v.end):null;
 const fixed=have(expenses)?sum(expenses,k=>v[k]):null;
 const contribution=revenue!==null&&cost!==null&&cost>=0&&have(['appFees','directFees'])?money(revenue-cost-v.appFees-v.directFees):null;
 const profit=fixed!==null&&contribution!==null?money(contribution-fixed):null;
 return {sales,revenue,output,vat,cost,fixed,contribution,profit,margin:profit!==null&&revenue>0?money(profit*100/revenue):null,
 target:fixed!==null&&contribution>0&&revenue>0?money(fixed*sales/contribution):null,
 gap:have(['due','bank'])?money(v.due-v.bank):null};
}
export function review({orders,returns,invoices,counts,apps,menu,fallback,from,to}){
 const days=1+(Date.parse(to)-Date.parse(from))/86400000;
 const direct=ledger(orders,returns);
 const daily=[];
 for(let d=from;d<=to;d=addDays(d,1)){
  const a=ledger(orders.filter(o=>o.op_day===d),returns.filter(r=>r.op_day===d));
  daily.push({date:d,count:a.count,sales:a.net,loose:a.looseReturns});
 }
 const costs=new Map();
 for(const [n,,,,c] of menu||[])if(n&&num(c)>0)costs.set(n,num(c));
 for(const [n,,c] of fallback||[])if(n&&!costs.has(n)&&num(c)>0)costs.set(n,num(c));
 let theory=0,covered=0,valued=0;const unmatched=new Map();
 const names=[...costs.keys()];
 for(const o of direct.sold){
  let c=0,valid=true;
  for(const raw of String(o.items||'').trim().split('\n')){
   const m=raw.trim().replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).match(/^(\d+)\s*×\s*(.+)$/);
   if(!m||!+m[1]){valid=false;unmatched.set('كمية أو بند غير واضح',(unmatched.get('كمية أو بند غير واضح')||0)+1);continue}
   const label=m[2].replace(/\s*—.*$/,'').trim();
   const name=costs.has(label)?label:unifiedName(label,names);
   if(!costs.has(name)){valid=false;unmatched.set(label,(unmatched.get(label)||0)+1);continue}
   c+=costs.get(name)*Number(m[1]);
  }
  if(valid){theory+=c;covered++;valued+=Math.max(0,+o.total-feeOf(o))}
 }
 const posted=invoices.filter(i=>i.status==='done');
 const supplier=posted.map(i=>({id:i.id,name:i.name,no:i.inv_no,total:+i.total,paid:+i.paid,balance:money(i.total-i.paid)}));
 const extra=orders.filter(o=>o.status==='done'&&channels[o.source]).map(o=>channels[o.source]);
 const pending=orders.filter(o=>['new','prep','ready','out'].includes(o.status)).length;
 const issues=[];
 if(counts.length!==days)issues.push('عدّ الدرج غير مكتمل');
 if(pending)issues.push('طلبات مفتوحة '+pending);
 if(orders.some(o=>o.status==='done'&&o.total==null&&!channels[o.source]))issues.push('بيع دون سعر');
 if(returns.some(r=>r.amount==null)||daily.some(d=>d.loose))issues.push('مرتجع يحتاج مطابقة');
 if(posted.length<invoices.length)issues.push('فواتير مسودة '+(invoices.length-posted.length));
 if(supplier.some(i=>i.balance<0))issues.push('دفع زائد لمورد');
 const statement=statements(apps,from,to,extra);
 const fingerprint=createHash('sha256').update(JSON.stringify([orders,returns,invoices,counts,statement])).digest('hex');
 return {from,to,days,daily,issues,fingerprint,counted:counts.length,count:direct.count,gross:direct.gross,returns:direct.returns,sales:direct.net,net:money(direct.net/1.15),
  covered,unmatched:[...unmatched].sort((a,b)=>b[1]-a[1]).slice(0,15),unpriced:money(direct.gross-valued),
  coverage:direct.gross>0?money(100*valued/direct.gross):null,
  theoryMargin:valued>0&&!direct.returns?money(100-115*theory/valued):null,
  theory:covered?money(theory):null,appReadable:apps!==null,statement,
  purchases:sum(posted,i=>+i.total),invoiceVat:posted.every(i=>i.vat!=null)?sum(posted,i=>+i.vat):null,
  due:sum(supplier,i=>Math.max(0,i.balance)),supplier};
}
const invalid=error=>({error});
export async function finance(pool,from,to,b=null,reader=read){
 const today=opDayOf(Date.now());
 if(!good(from)||!good(to)||from<'2026-10-31'||from>to||to>today||Date.parse(to)-Date.parse(from)>365*86400000)return invalid('اختر فترة صحيحة من بداية تشغيل اللوحة حتى يوم التشغيل الحالي، بحد أقصى ٣٦٦ يومًا');
 const [table,apps,menuTab,costTab]=await Promise.all([['الأرباح_والخسائر','1:24'],['مبيعات_التطبيقات','A2:I'],['المنيو والتكاليف','A2:E200'],['تكلفة_البضاعة','A1:C200']].map(a=>reader(...a).catch(()=>null)));
 const unit=unitCosts(costTab),menu=agreedMenu(menuTab,unit.agreed),fallback=[...unit.extra].map(([n,v])=>[n,null,v]);
 await pool.query('CREATE TABLE IF NOT EXISTS mg_finance (id BIGSERIAL PRIMARY KEY, first_day date NOT NULL,last_day date NOT NULL, data jsonb NOT NULL, saved timestamptz DEFAULT now(), version int NOT NULL, UNIQUE(first_day,last_day,version))');
 await pool.query('CREATE TABLE IF NOT EXISTS mg_month_cost (id BIGSERIAL PRIMARY KEY, month text NOT NULL, item text NOT NULL, amount numeric, ref text NOT NULL, saved timestamptz DEFAULT now())');
 const db=await pool.connect();
 try{
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
  if(b)await db.query('LOCK TABLE mg_month_cost IN SHARE ROW EXCLUSIVE MODE');
  const rows=async q=>(await db.query(q,[from,to])).rows;
  const orders=await rows("SELECT id,num,op_day::text,source,type,status,total,delivery_fee,area,items,created,due,travel_min FROM orders WHERE op_day BETWEEN $1 AND $2 AND status NOT IN ('pending','dismissed','cancelled') ORDER BY id");
  const returns=await rows("SELECT id,op_day::text,order_id,order_num,amount,at FROM returns_waste WHERE op_day BETWEEN $1 AND $2 AND kind='return' ORDER BY id");
  const counts=await rows('SELECT op_day,amount FROM drawer_counts WHERE op_day BETWEEN $1 AND $2 ORDER BY op_day');
  const invoices=await rows(`SELECT i.id,i.inv_no,s.name,i.status,i.total,i.vat,
    COALESCE((SELECT -sum(amount) FROM cash_moves WHERE inv_id=i.id),0)+
    COALESCE((SELECT sum(amount) FROM pinv_payments WHERE inv_id=i.id),0) AS paid
    FROM pinvoices i JOIN suppliers s ON i.supplier_id=s.id WHERE i.inv_date BETWEEN $1 AND $2 ORDER BY i.id`);
  // 2026-12-21: app days typed on the board (⋯ → كشوف التطبيقات) join where no sheet statement covers that platform and day
  const typed=(await db.query("SELECT to_regclass('public.app_sales') AS t")).rows[0].t?await rows("SELECT op_day::text AS d,platform,orders,sales::float AS sales FROM app_sales WHERE op_day BETWEEN $1 AND $2 ORDER BY op_day"):[];
  const covers=(x,t)=>{const m=dateText(x[7]).trim().match(/^(\d{4}-\d\d-\d\d)(?:\s*إلى\s*(\d{4}-\d\d-\d\d))?$/);return m&&String(x[1]||'').trim()===t.platform&&m[1]<=t.d&&(m[2]||m[1])>=t.d};
  const extraApps=typed.filter(t=>!(apps||[]).some(x=>covers(x,t))).map(t=>[t.d,t.platform,t.orders,t.sales,null,null,null,t.d]);
  const allApps=apps===null&&!extraApps.length?null:[...(apps||[]),...extraApps];
  const waste=(await rows("SELECT count(*)::int AS n,count(*) FILTER (WHERE cost IS NULL)::int AS miss,COALESCE(sum(cost),0)::float AS s FROM returns_waste WHERE kind='waste' AND op_day BETWEEN $1 AND $2"))[0];
  const cardSales=sum((await rows("SELECT total,delivery_fee,type,source FROM orders WHERE op_day BETWEEN $1 AND $2 AND status='done' AND pay='card'")).filter(o=>!channels[o.source]),o=>Math.max(0,+o.total-feeOf(o)));
  const r=review({orders,returns,invoices,counts,apps:allApps,menu,fallback,from,to});
  r.appReadable=apps!==null;r.appTyped=extraApps.length;
  const records=async()=>{const a={};
   for(const x of (await db.query("SELECT DISTINCT ON (month,item) month,item,amount,ref,id FROM mg_month_cost WHERE month<=to_char($1::date,'YYYY-MM') ORDER BY month,item,id DESC",[to])).rows)
    (a[x.month]??={})[x.item]={amount:x.amount==null?null:Number(x.amount),ref:x.ref,id:x.id};
   return a};
  const base=r.fingerprint;
  const costs=new Map();
  for(const [n,,,,c] of menu||[])if(n&&num(c)>0)costs.set(n,num(c));
  for(const [n,,c] of fallback||[])if(n&&!costs.has(n)&&num(c)>0)costs.set(n,num(c));
  const food=foodRatio(ledger(orders,returns).sold,costs,l=>unifiedName(l,[...costs.keys()]),feeOf);
  const rates=takeRates(apps);
  async function refresh(){
   r.plan=plan(from,to,table,await records());
   const cr=Object.keys(r.plan.actual).filter(m=>Number.isFinite(r.plan.actual[m]?.cardRate?.amount)).sort().pop();
   r.cardRate=cr?r.plan.actual[cr].cardRate.amount:null;
   // a platform's cut saved on the page (from its contract) wins over the history of its monthly statements
   const rateNow={...rates},rateSrc={};
   for(const [p,v] of Object.entries(DEFAULT_TAKE))if(rateNow[p]==null){rateNow[p]=v;rateSrc[p]='من كشف 1–15 نوفمبر وحوالته'}
   for(const p of r.statement.map(x=>x.name)){const k='take:'+p,mm=Object.keys(r.plan.actual).filter(m=>Number.isFinite(r.plan.actual[m]?.[k]?.amount)).sort().pop();
    if(mm){rateNow[p]=r.plan.actual[mm][k].amount/100;rateSrc[p]='من العقد (مسجّل '+mm+')'}}
   r.takeSaved=Object.fromEntries(Object.entries(rateSrc).filter(([,v])=>v.startsWith('من العقد')).map(([p])=>[p,Math.round(rateNow[p]*1e4)/100]));
   r.est=estimate({days:r.days,directSales:r.sales,statement:r.statement,rates:rateNow,rateSrc,food,waste:{cost:money(waste.s),count:waste.n,missing:waste.miss},plan:r.plan,cardRate:r.cardRate??DEFAULT_CARD,cardDefault:r.cardRate==null,cardSales});
   r.food=food;r.rates=rates;r.cardSales=cardSales;
   r.fingerprint=createHash('sha256').update(base+JSON.stringify(r.plan)).digest('hex');
  }
  await refresh();
  const history=await rows('SELECT data,version,saved FROM mg_finance WHERE first_day=$1 AND last_day=$2 ORDER BY version DESC LIMIT 12');
  const version=history[0]?.version||0;
  if(b){
   if(b.version!==version||b.fingerprint!==r.fingerprint)throw Error('stale');
   const bills=Array.isArray(b.bills)?b.bills:b.bill?[b.bill]:null;
   if(bills){
    // monthly bills (gas, power, ads, other) and, since 2026-12-21, the fixed monthly costs and the card fee rate saved once
    const takes=[...new Set([...PLATFORMS,...r.statement.map(x=>x.name)])].map(p=>'take:'+p);
    const items=[...variable,...Object.keys(fixedCosts),'cardRate',...takes];
    if(!bills.length||bills.length>12)throw Error('invalid');
    for(const x of bills){
     const {month,item,amount,ref}=x||{};
     const n=amount===null?null:num(amount);
     if(typeof month!=='string'||!good(month+'-01')||month>to.slice(0,7)||month<'2025-10'||!items.includes(item)||typeof ref!=='string'||!ref.trim()||ref.length>160||(amount!==null&&(n==null||n<0||n>(item==='cardRate'?10:takes.includes(item)?100:1e9))))throw Error('invalid');
     await db.query('INSERT INTO mg_month_cost(month,item,amount,ref) VALUES($1,$2,$3,$4)',[month,item,n==null?null:money(n),ref.trim()]);
    }
    await refresh();
   }else{
   const v={};
   for(const k of Object.keys(fields)){
    const x=b.values?.[k];if(x==null||x==='')continue;
    const n=num(x);if(n==null||Math.abs(n)>1e9||(n<0&&!['directFees','due','bank'].includes(k)))throw Error('invalid');
    v[k]=money(n);
   }
   const calc=calculate({...r.plan.values,...v},r.sales);
   if(b.closed&&r.plan.rows.some(x=>variable.includes(x.key)&&!x.confirmed&&v[x.key]==null))throw Error('unverified');
   const note=String(b.note||'').trim().slice(0,500);
   if(b.closed&&(to>new Date(Date.now()-21*3600e3).toISOString().slice(0,10)||r.issues.length||Object.keys(v).length!==Object.keys(fields).length||calc.profit===null||!note||!b.confirmed))throw Error('incomplete');
   const data={allocation:r.plan.rows,values:v,note,closed:!!b.closed,fingerprint:r.fingerprint,calc,sales:r.sales};
   await db.query('INSERT INTO mg_finance(first_day,last_day,version,data) VALUES($1,$2,$3,$4)',[from,to,version+1,JSON.stringify(data)]);
   history.unshift({data,version:version+1,saved:new Date()});
   }
  }
  await db.query('COMMIT');
  const last=history[0]?.data;
  const input=last?.values||{},merged={...r.plan.values,...input};
  const estimated=r.plan.rows.some(x=>variable.includes(x.key)&&!x.confirmed&&input[x.key]==null);
  return {...r,history,fields,labels:LABELS,fixedKeys:Object.keys(fixedCosts),today,estimated,missing:Object.keys(fields).filter(k=>merged[k]==null),
   stale:!!last&&last.fingerprint!==r.fingerprint,calc:calculate(merged,r.sales)};
 }catch(e){
  await db.query('ROLLBACK');
  if(e.code==='23505'||e.message==='stale')return invalid('تغيّرت البيانات. أعد تحميل الفترة وراجعها');
  if(e.message==='invalid')return invalid('راجع المبالغ المدخلة');
  if(e.message==='unverified')return invalid('لا يمكن إقفال مصروف متغير مقدّر أو ناقص. سجّل الفعلي في مصروفات الشهر أو تسوية الفترة');
  if(e.message==='incomplete')return invalid('الإقفال يتطلب فترة منتهية وحقولًا كاملة وتأكيد المطابقة ومرجعًا وحل الاستثناءات');
  throw e;
 }finally{db.release()}
}
