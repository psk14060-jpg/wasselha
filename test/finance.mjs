// Integration test: npm install --no-save @electric-sql/pglite@0.6.3
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {finance,fields} from '../finance.mjs';
const db=new PGlite();
const pool={connect:async()=>pool,release(){},query:(...a)=>db.query(...a)};
const d='2026-11-01';
await db.exec(`create table orders(id bigint,num int,op_day date,source text,type text,status text,total numeric,delivery_fee numeric,area text,items text,created bigint,due bigint,travel_min numeric);
insert into orders values(1,1,'2026-11-01','web','del','done',135,10,'','1 × كب',1,null,null),(2,2,'2026-11-01','hunger','del','done',115,0,'','',1,null,null);
create table returns_waste(id int,op_day date,order_id bigint,order_num int,amount numeric,at bigint,kind text);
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
await db.exec("update orders set total=145 where id=1");
assert.equal((await run()).stale,true);
await db.close();console.log('finance integration passed')
