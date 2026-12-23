// Integration test: npm install --no-save @electric-sql/pglite@0.6.3
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {finance,fields} from '../finance.mjs';
const db=new PGlite();
const pool={connect:async()=>pool,release(){},query:(...a)=>db.query(...a)};
const d='2026-11-01';
await db.exec(`create table orders(id bigint,num int,op_day date,source text,type text,status text,total numeric,delivery_fee numeric,area text,items text,created bigint,due bigint,travel_min numeric,pay text);
insert into orders values(1,1,'2026-11-01','web','del','done',135,10,'','1 × كب',1,null,null),(2,2,'2026-11-01','hunger','del','done',115,0,'','',1,null,null);
create table returns_waste(id int,op_day date,order_id bigint,order_num int,amount numeric,at bigint,kind text,cost numeric);
insert into returns_waste values(1,'2026-11-01',1,1,10,2,'return');
create table drawer_counts(op_day date,amount numeric);insert into drawer_counts values('2026-11-01',100);
create table suppliers(id int,name text);insert into suppliers values(1,'مورد');
create table pinvoices(id int,inv_no text,supplier_id int,status text,total numeric,vat numeric,inv_date date);
insert into pinvoices values(1,'A',1,'done',115,15,'2026-11-01');
create table cash_moves(inv_id int,amount numeric);insert into cash_moves values(1,-50);
create table pinv_payments(inv_id int,amount numeric);insert into pinv_payments values(1,40);`);
const run=b=>finance(pool,d,d,b,async t=>t==='المنيو والتكاليف'?[['كب',null,null,null,15]]:[]);
const r=await run();assert.equal(r.sales,115);assert.equal(r.theory,15);assert.equal(r.due,25);assert.equal(r.calc.profit,null);
const b={version:0,fingerprint:r.fingerprint,closed:true,confirmed:true,note:'test',values:{}};
assert.ok((await run(b)).error);
b.values={...Object.fromEntries(Object.keys(fields).map(k=>[k,0])),apps:115,appFees:25,start:50,buys:100,end:90,rent:30,inputVat:15,due:90,bank:80};
const rr=await run(b);
assert.equal(rr.calc.profit,85);assert.equal(rr.calc.vat,15);assert.equal(rr.calc.gap,10);
assert.ok((await run(b)).error);
assert.equal((await run()).stale,false);
const bill={month:'2026-11',item:'gas',amount:'300',ref:'test'};
const result=await run({bill,version:1,fingerprint:rr.fingerprint});
assert.equal(result.plan.values.gas,10);assert.equal(result.stale,true);assert.equal(result.calc.profit,85);
assert.ok((await run({bill,version:1,fingerprint:rr.fingerprint})).error);
await db.exec("update orders set total=145 where id=1");
assert.equal((await run()).stale,true);
// 2026-12-21 «ارفعها الى ١٠»: the estimate from what the board knows; fixed costs saved once carry forward
{
 await db.exec("update orders set total=135,pay='card' where id=1;create table app_sales(op_day date,platform text,orders int,sales numeric);insert into app_sales values('2026-11-01','هنقرستيشن',3,200);insert into returns_waste values(2,'2026-11-01',null,null,null,3,'waste',6)");
 const run2=b=>finance(pool,d,d,b,async t=>t==='المنيو والتكاليف'?[['كب',null,null,null,15]]:t==='مبيعات_التطبيقات'?[['2026-10-31','هنقرستيشن',5,100,5,15,30,'2026-10-31']]:[]);
 const a=await run2();
 assert.equal(a.statement.find(s=>s.name==='هنقرستيشن').sales,200);
 assert.equal(a.rates['هنقرستيشن'],0.2);
 assert.equal(a.est.profit,null);
 assert.ok(a.est.missing.some(m=>m.key==='rent'));
 assert.equal(a.est.lines.find(l=>l.key==='card').est,true); // 1% default until his own rate is saved
 const bills=a.fixedKeys.map(k=>({month:'2026-11',item:k,amount:k==='rent'?'3000':'0',ref:'حسن'}));
 const v=a.history[0]?.version||0;
 const b2=await run2({bills,version:v,fingerprint:a.fingerprint});
 assert.ok(!b2.error,b2.error);
 const e=b2.est,food=Math.round(1e4*15/(125/1.15))/1e4,rev=Math.round((115/1.15+200/1.15)*100)/100;
 assert.equal(e.lines.find(l=>l.key==='take').amount,40);
 assert.equal(e.lines.find(l=>l.key==='waste').amount,6);
 assert.equal(e.lines.find(l=>l.key==='rent').amount,100);
 assert.equal(e.lines.find(l=>l.key==="gas").amount,10);
 assert.equal(e.profit,Math.round((rev-40-Math.round(food*rev*100)/100-6-100-10-1.25)*100)/100);
 assert.ok(e.breakEven>0);
 const c=await run2({bills:[{month:'2026-11',item:'cardRate',amount:'2',ref:'mada'}],version:v,fingerprint:b2.fingerprint});
 assert.equal(c.est.lines.find(l=>l.key==='card').amount,2.5);
 const dec=await finance(pool,'2026-12-01','2026-12-01',null,async()=>[]);
 assert.equal(dec.plan.values.rent,Math.round(3000/31*100)/100);
 assert.ok(dec.plan.rows.find(x=>x.key==='rent').source.includes('2026-11'));
}
await db.close();console.log('finance integration passed')
