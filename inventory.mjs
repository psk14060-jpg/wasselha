// Immutable counts and recipe versions. No writes to orders, stock_moves or cash.
import {normItemLines} from './itemlines.mjs';
const round=x=>Math.round(x*1e6)/1e6;
const label=x=>typeof x==='string'?x.trim():'';
const valid=(x,n=80)=>label(x).length>0 && x.length<=n && !/[\x00-\x1f]/.test(x);
const positive=x=>Number.isFinite(x)&&x>0&&x<=1e9&&round(x)>0;
export function project(records,ins,events){
  const materials=new Map(), recipes=new Map(), issues=new Map();
  const warn=x=>issues.set(x,(issues.get(x)||0)+1);
  for(const row of records){
    const r=row.data;
    if(r.kind==='recipe'){
      if(!recipes.has(r.name))recipes.set(r.name,[]);
      recipes.get(r.name).push(r);
    }else if(r.kind==='count'){
      materials.set(r.name,{...r,incoming:0,used:0,waste:0});
    }else if(r.kind==='waste') materials.get(r.name).waste+=r.qty;
  }
  for(const line of ins){
    const m=materials.get(line.item);
    if(!m){warn('مادة بلا جرد افتتاحي • '+line.item);continue;}
    if(+line.id<=m.stock)continue;
    if(line.base!==m.unit){warn('اختلاف وحدة • '+line.item+' / '+line.base);continue;}
    m.incoming+=+line.qty;
  }
  for(const event of events){
    for(const raw of normItemLines(event.items).split('\n')){
      const match=raw.match(/^(\d+) × (.+)$/);
      const product=match?.[2].replace(/\s*—\s*[\d.]+\s*ريال$/,'').trim();
      if(!product || !Number.isSafeInteger(+match[1]) || !(+match[1]>0)){
        warn('راجع بنود الطلب الداخلي '+event.order_id);continue;
      }
      const recipe=recipes.get(product)?.findLast(x=>x.event<+event.id);
      if(!recipe){warn('دون وصفة وقت التجهيز • '+product);continue;}
      for(const l of recipe.lines){
        const m=materials.get(l.name);
        if(m && +event.id>m.event)m.used+=l.qty*Number(match[1]);
      }
    }
  }
  return {materials:[...materials.values()].map(m=>({...m,incoming:round(m.incoming),used:round(m.used),
    waste:round(m.waste),balance:round(m.qty+m.incoming-m.used-m.waste)})),
    recipes:[...recipes.values()].map(x=>x.at(-1)),issues:[...issues]};
}
export async function inventory(pool,b=null){
  const db=await pool.connect();
  try{
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(13405243)');
    await db.query('CREATE TABLE IF NOT EXISTS mg_inventory_log(id bigserial primary key, data jsonb not null, recorded timestamptz default now())');
    const rows=async(sql,args=[])=>(await db.query(sql,args)).rows;
    const records=await rows('SELECT * FROM mg_inventory_log ORDER BY id');
    if(b) {
      // Hold a stable boundary only while recording a count/version.
      await db.query("SET LOCAL lock_timeout = '1500ms'");
      await db.query('LOCK TABLE order_events,stock_moves IN SHARE MODE');
    }
    const [mark]=await rows('SELECT coalesce(max(id),0) AS event,(SELECT coalesce(max(id),0) FROM stock_moves) AS stock FROM order_events');
    const event=+mark.event,stock=+mark.stock;
    const version=String(records.at(-1)?.id||0);
    const first=records[0]?.data;
    const ins=await rows('SELECT id,item,base,qty FROM stock_moves WHERE id>$1 AND id<=$2',[first?.stock??stock,stock]);
    const events=await rows(`SELECT DISTINCT ON (e.order_id) e.id,e.order_id,e.items FROM order_events e
      WHERE e.id>$1 AND e.id<=$2 AND e.kind IN ('created','status') AND e.to_status IN ('ready','out','done')
      AND NOT EXISTS(SELECT 1 FROM order_events p WHERE p.order_id=e.order_id AND p.id<=$1
      AND p.kind IN ('created','status') AND p.to_status IN ('ready','out','done')) ORDER BY e.order_id,e.id`,[first?.event??event,event]);
    const state=project(records,ins,events);
    const fail=message=>{throw Object.assign(new Error(message),{userMessage:message})};
    if(b){
      if(b.version!==version)fail('تغير السجل، حدّث الصفحة قبل الحفظ');
      const name=label(b.name),kind=b.kind;
      const find=n=>state.materials.find(m=>m.name===n);
      const prev=find(name);
      if(!valid(name,180))fail('راجع الاسم');
      const data={name,kind,stock,event};
      if(kind==='recipe'){
        if(!Array.isArray(b.lines)||!b.lines.length||b.lines.length>60||
          new Set(b.lines.map(l=>l.name)).size!==b.lines.length||
          b.lines.some(l=>!find(l.name)||!positive(l.qty)))fail('راجع المكونات والكميات ولا تكرر المادة');
        data.lines=b.lines.map(({name,qty})=>({name,qty:round(qty)}));
      }else if(kind==='count'||kind==='waste'){
        if(!valid(name)||(!positive(b.qty)&&!(kind==='count'&&b.qty===0)))fail('راجع الكمية');
        if(kind==='waste'&&(!prev||!valid(b.note,160)))fail('حدد المادة وسبب الهدر');
        data.qty=round(b.qty);data.unit=prev?.unit||label(b.unit);
        if(!valid(data.unit,20)||b.unit!==data.unit)fail('راجع وحدة المادة');
        if(kind==='count'&&((prev&&b.expected!==prev.balance)||b.event!==event||b.stock!==stock))fail('تغيّرت الحركة، حدّث الرصيد وأعد العد');
        data.note=label(b.note).slice(0,160);
        data.expected=prev?.balance??null;
        data.diff=prev&&kind==='count'?round(b.qty-prev.balance):null;
      }else fail('إجراء غير معروف');
      await db.query('INSERT INTO mg_inventory_log(data) VALUES($1)',[JSON.stringify(data)]);
      await db.query('COMMIT');return {ok:true};
    }
    if(first){
      const gaps=await rows("SELECT id FROM pinvoices WHERE status='done' AND approved_at >= $1 AND jsonb_array_length(lines)=0 ORDER BY id DESC LIMIT 30",[new Date(records[0].recorded).getTime()]);
      for(const g of gaps)state.issues.push(['فاتورة دون تفصيل • P'+g.id,1]);
    }
    const choices=await rows('SELECT DISTINCT item,base FROM stock_moves ORDER BY item');
    await db.query('COMMIT');
    return {...state,version,event,stock,choices,history:records.slice(-30).reverse()};
  }catch(e){
    await db.query('ROLLBACK');
    if(e.userMessage)return {error:e.userMessage};
    throw e;
  }finally{db.release()}
}
