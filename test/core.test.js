const {D,plan,sample,dupSector,prune}=require('../core.js'),A=require('assert');
let S=sample(),P=plan(S);A(P);
const check=(S,P)=>{for(const n of P.N.values())if(!n.e.fix)for(const p of n.preds)for(const id of p.on){const m=P.N.get(id);
 if(p.type==='FS')A(n.st>=m.en+p.lag,n.id+'<'+id);if(p.type==='SS')A(n.st>=m.st+p.lag)}A(![...P.N.values()].some(n=>n.conf),'conflict')};
check(S,P);const e0=P.end;
console.log('nodes',P.N.size,'fin',D.iso(P.end),'crit',[...P.N.values()].filter(n=>n.crit).map(n=>n.id).join(' '));
console.log('states',S.tasks.flatMap(t=>t.stages).reduce((a,e)=>(a[e.state]=(a[e.state]||0)+1,a),{}));
const c=[...P.N.values()].find(n=>n.crit&&n.e.state==='pend');c.e.dur+=5;let Q=plan(S);check(S,Q);A(Q.end>e0);
let i=0;dupSector(S,'s3',p=>p+'x'+i++);prune(S);Q=plan(S);check(S,Q);
S.obra.nivelar=false;Q=plan(S);A([...Q.N.values()].some(n=>n.conf));
S.tasks[0].stages[0].deps.push({on:'tent',type:'FS',lag:0});A(plan(S)===null);console.log('ok');

{const {drift,setBase}=require('../core.js');let S=sample(),P=plan(S),R=drift(S,P);A.equal(R.rows.length,40);A.equal(R.gone,0);
console.log('desvio',R.dz,R.secs.map(s=>s.s.name+' '+s.dz).join(', '),'| propios',R.rows.filter(r=>r.own).map(r=>r.n.id+' '+r.own).join(', '));
setBase(S,P,'2026-01-01');R=drift(S,plan(S));A(R.rows.every(r=>!r.ds&&!r.dz&&!r.own)&&!R.dz);
// un día de lluvia: nadie "dura más", pero lo posterior se corre un día hábil
const f=[...P.N.values()].filter(n=>!n.e.fix).sort((a,b)=>a.st-b.st)[0];S.obra.feriados.push(D.iso(f.a));P=plan(S);R=drift(S,P);A(R.rows.every(r=>!r.own));A.equal(R.dz,1);A.equal(R.rows.find(r=>r.n.id===f.id).ds,1);console.log('desvios ok')}
{ // paralelas
const mk=(...st)=>({obra:{start:'2027-02-01',feriados:[],nivelar:true},sectors:[{id:'s1',name:'x',o:0}],contractors:[{id:'c1',cap:1}],tasks:[{id:'tp',sector:'s1',name:'p',stages:[{id:'ep',name:'p',dur:3,deps:[]}]},{id:'ta',sector:'s1',name:'a',stages:st},{id:'tz',sector:'s1',name:'z',stages:[{id:'ez',name:'z',dur:1,deps:[{on:'ta',type:'FS',lag:0}]}]}]});
const D1={on:'tp',type:'FS',lag:0},g=(S,i)=>plan(S).N.get(i).st;
let S=mk({id:'e1',name:'1',dur:2,deps:[D1]},{id:'e2',name:'2',dur:5,par:true,deps:[]},{id:'e3',name:'3',dur:1,deps:[]});
A.equal(g(S,'e1'),3);A.equal(g(S,'e2'),3);A.equal(g(S,'e3'),8);A.equal(g(S,'ez'),9);
S=mk({id:'e1',name:'1',dur:2,deps:[]},{id:'e2',name:'2',dur:5,deps:[]},{id:'e3',name:'3',dur:9,par:true,deps:[]});A.equal(g(S,'e3'),2);A.equal(g(S,'ez'),11);
S=mk({id:'e1',name:'1',dur:2,deps:[],con:'c1'},{id:'e2',name:'2',dur:5,par:true,deps:[],con:'c1'});A(Math.abs(g(S,'e1')-g(S,'e2'))>=2);
S=mk({id:'e1',name:'1',dur:2,deps:[{on:'e2',type:'FS',lag:0}]},{id:'e2',name:'2',dur:5,par:true,deps:[]});A.equal(g(S,'e1'),5);console.log('paralelas ok')}
{const {parseTask,addLines,copyTasks}=require('../core.js');let i=0;const u=p=>p+'q'+i++;
for(const [l,e] of [['Contrapiso, 3, Albañilería',['Contrapiso',3,'Albañilería']],['Durlock\t11\tJuan SA',['Durlock',11,'Juan SA']],['Pintura 5 días',['Pintura',5,'']],['Baño 2',['Baño 2',5,'']],['Losa; Hormigón',['Losa',5,'Hormigón']],['Pisos, 4 dias',['Pisos',4,'']],[', 3, Pintura',['',3,'Pintura']]]){const r=parseTask(l);A.deepEqual([r.name,r.dur,r.con],e,l)}
const S=sample();S.sectors.push({id:'s9',name:'Piso 3',o:9});
let r=copyTasks(S,['tdur1','tcan1'],['s9','s2'],true,u);A.deepEqual(r,{n:2,skipped:2,cut:2});let P=plan(S);A(P);
const d=S.tasks.find(t=>t.sector==='s9'&&t.name==='Durlock'),k=S.tasks.find(t=>t.sector==='s9'&&t.name==='Cañerías');
A(d.stages[1].deps.some(x=>x.on===k.id));A.equal(k.stages[0].deps[0].on,d.stages[0].id);A(d.stages.every(e=>!e.fix&&!e.base&&!e.com&&e.state==='pend'));
r=copyTasks(S,['tele1'],['s9'],true,u);A.equal(r.cut,0);A.equal(S.tasks.at(-1).stages[0].deps[0].on,d.stages[0].id);
r=copyTasks(S,['tcon1'],['s9'],true,u);A.equal(S.tasks.at(-1).stages[0].deps[0].on,'tcim');A(plan(S));
const n=S.contractors.length;A.equal(addLines(S,'s9','Zócalos, 2, pintura\nEspejos, 1, Vidriero\n\n',true,u),2);A.equal(S.contractors.length,n+1);A.equal(S.tasks.at(-1).stages[0].deps[0].on,S.tasks.at(-2).id);console.log('copia ok')}
