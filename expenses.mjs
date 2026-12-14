const fixed={salaries:'الرواتب',rent:'إيجار المحل',housing:'سكن العمال',owner:'راتب المالك',net:'الإنترنت',permits:'الإقامات والتأمين',subs:'الاشتراكات'};
export const variable=['gas','utilities','ads','other'];
const month=(m,i)=>new Date(Date.UTC(+m.slice(0,4),+m.slice(5)-1+i,1)).toISOString().slice(0,7);
const day=x=>typeof x==='number'?new Date((x-25569)*86400000).toISOString().slice(0,7):String(x).trim();
function number(x){
 const s=String(x??'').trim().replace(/[٬,]/g,'').replace('٫','.');
 return /^\d+(\.\d+)?$/.test(s)&&+s<=1e9?+s:null;
}
export function plan(from,to,table,actual){
 const columns=(table?.[1]||[]).map((x,i)=>[day(x),i]).filter(([m])=>/^20\d\d-(0[1-9]|1[012])$/.test(m)).sort(([a],[b])=>b.localeCompare(a));
 const rows=[],values={},missing=new Set();
 for(let m=from.slice(0,7);m<=to.slice(0,7);m=month(m,1)){
  const n=new Date(Date.parse(month(m,1)+'-01')-86400000).getUTCDate();
  const first=from.startsWith(m)?+from.slice(-2):1,last=to.startsWith(m)?+to.slice(-2):n;
  for(const key of [...Object.keys(fixed),...variable]){
   let total=null,source='ناقص',confirmed=false;
   if(fixed[key]){
    const row=table?.find(r=>String(r[0]).startsWith(fixed[key]));
    const col=columns.find(([d])=>d<=m);
    if(col&&row){
     total=number(row[col[1]]);
     if(total!=null)source='شهري من الشيت '+col[0];
    }
   }else{
    const at=d=>actual[d]?.[key]?.amount;
    if(Number.isFinite(at(m))){
     total=at(m);confirmed=true;source='فعلي للشهر • '+actual[m][key].ref;
    }else{
     const previous=[-3,-2,-1].map(i=>at(month(m,i)));
     const count=previous.filter(Number.isFinite).length;
     if(count===3){total=Math.round(previous.reduce((a,b)=>a+b)*100/3)/100;source='تقدير من ٣ أشهر فعلية'}
     else source='ناقص • متاح '+count+' من ٣ أشهر فعلية';
    }
   }
   const cents=d=>Math.round(total*100*d/n);
   const share=total==null?null:(cents(last)-cents(first-1))/100;
   rows.push({m,key,total,share,source,confirmed,partial:first!==1||last!==n});
   if(share==null)missing.add(key);
   else values[key]=Math.round(((values[key]||0)+share)*100)/100;
  }
 }
 for(const k of missing)delete values[k];
 return {rows,values,variable,actual,readable:!!columns.length};
}
