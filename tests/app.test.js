'use strict';
// Выполняем именно сборку GitHub Pages. Эмулируем только DOM, файлы и хранение проекта.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'),{test}=require('node:test');
function app(){
  const nodes=new Map();
  function element(){
    return {classList:{add(){},remove(){}},style:{},firstChild:{},dataset:{},setAttribute(){},addEventListener(){},insertBefore(){},focus(){},
      getBoundingClientRect:()=>({width:800,height:480})};
  }
  for(const id of ['app','toast','picker'])nodes.set(id,element());
  const root=nodes.get('app');
  Object.defineProperty(root,'innerHTML',{set(html){
    this.html=html;
    for(const id of nodes.keys())if(!['app','toast','picker'].includes(id))nodes.delete(id);
    for(const [,id] of html.matchAll(/ id="([^"]+)"/g))nodes.set(id,element());
  }});
  const document={querySelector:s=>nodes.get(s.slice(1))||null,
    querySelectorAll:()=>[],addEventListener(){},createElementNS:element,createElement:element};
  const store=new Map(),files=new Map(),local=new Map();
  const window={addEventListener(){}};
  const ctx=vm.createContext({window,document,crypto:require('node:crypto').webcrypto,atob,URL,Blob,TextDecoder,TextEncoder,Uint8Array,DataView,
    clearTimeout(){},setTimeout(){},console,
    localStorage:{setItem:(k,v)=>local.set(k,v),getItem:k=>local.get(k),removeItem:k=>local.delete(k)}});
  const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
  for(const [,script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)){
    vm.runInContext(script.replace(/\nrender\(\);\nrefreshJobs\(\)/,
      '\nwindow.api={S,DB,openDemo,openLineDemo,addSurvey,loadProjDXF,loadGeo,openFile,compute,render,jobRec,closeJob,openJob,saveJobNow,downloadLine,renamePole,exportJob,rebuild,toggleLink,importJob};'+
      'download=(bytes,name,type)=>{window.saved={bytes,name,type}};render();return;\nrefreshJobs()'),ctx);
  }
  Object.assign(window.api.DB,{
    put:async rec=>store.set(rec.id,structuredClone(rec)),get:async id=>structuredClone(store.get(id)),
    all:async()=>structuredClone([...store.values()]),fput:async(k,f)=>files.set(k,f),fget:async k=>files.get(k)});
  return {window,api:window.api,S:window.api.S,I:window.ICH,root,nodes,document};
}
test('Пример НО. Дополнение 20 до 40 м, возврат и сдвиг проекта. Выгрузка и контроль',()=>{
  const {window:w,api:a,S,I,root,nodes}=app();
  nodes.get('lineDemo').onclick();
  assert.equal(S.err,null);
  assert.equal(S.res.m.trench,20);
  assert.equal(S.res.check.pending.length,1);
  assert.equal(I.uniqueLength(S.res.check.rest),20);
  const old=S.res.m.pickets.map(p=>p.pk);
  nodes.get('demoStage').onclick();
  assert.equal(S.res.m.trench,40);
  assert.equal(S.res.m.joined,1);
  assert.deepEqual(S.res.m.pickets.slice(0,3).map(p=>p.pk),old);
  assert.equal(S.res.check.rest.length,0);
  assert.equal(S.res.check.rows.filter(r=>r.dh==null).length,0);
  assert.equal(S.res.m.poles[1].name,'Оп.111');
  nodes.get('demoShift').onclick();
  assert.equal(S.res.check.excess.length,6);
  assert.match(root.html,/пересогласования/);
  S.tab='review';a.render();
  assert.match(root.html,/Δ план/);
  assert.equal(S.res.check.control.filter(r=>r.badXY||r.badH).length,0);
  nodes.get('demoShift').onclick();
  assert.equal(S.res.check.excess.length,0);
  nodes.get('allSheets').onclick();
  assert.ok(w.saved,nodes.get('toast').textContent);
  assert.equal(w.saved.type,'application/zip');
  assert.match(Buffer.from(w.saved.bytes).toString('utf8'),/Сверка\.csv/);
  assert.match(Buffer.from(w.saved.bytes).toString('utf8'),/каталог\.xlsx/);
  nodes.get('demoStage').onclick();
  assert.equal(S.res.m.trench,20);
  a.openDemo();
  assert.equal(S.err,null);
  assert.equal(S.geo,null);
  assert.equal(S.proj.rd,undefined);
});
const survey=(x,H=149)=>[
  {x,y:500,num:'1',txt:'491_1d110',H},
  {x:x+10,y:500,num:'2',txt:'491.._1d110',H:149}
];
const dxf=(layer,y=500)=>[0,'SECTION',2,'ENTITIES',0,'LINE',8,layer,10,1000,20,y,30,149,11,1040,21,y,31,149,0,'ENDSEC',0,'EOF'].join('\n');
test('РД до съёмки, дубликат, одно имя, выключение этапа, сохранение, открытие, независимый проект',async()=>{
  const {window:w,api:a,S,I,nodes}=app();
  a.loadProjDXF('Проект.dxf',dxf('ЭС'));
  a.addSurvey('1.dxf',survey(1000));
  const id=S.job.id;
  assert.equal(S.proj.rd.name,'Проект.dxf');
  a.addSurvey('1.dxf',survey(1010));
  a.addSurvey('повтор.dxf',survey(1010));
  assert.equal(S.job.surveys.length,2);
  assert.equal(S.job.surveys[1].name,'1 (2).dxf');
  assert.equal(S.res.m.trench,20);
  S.obj.kind='кабеля наружного электроснабжения';
  const last=S.res.m.pickets.at(-1).pk;
  S.job.surveys[0].on=false;
  a.rebuild();a.compute();
  assert.equal(S.res.m.trench,10);
  assert.equal(S.res.m.pickets.at(-1).pk,last);
  S.job.surveys[0].on=true;
  a.rebuild();a.compute();a.render();
  a.exportJob();
  const backup=JSON.parse(new TextDecoder().decode(w.saved.bytes));
  assert.equal(backup.surveys.length,2);assert.equal(backup.proj.rd.segments.length,1);
  await a.closeJob();await a.openJob(id);
  assert.equal(S.res.m.trench,20);assert.equal(S.res.m.pickets.at(-1).pk,last);
  assert.equal(S.res.check.axes[0],'ЭС');
  assert.equal(S.obj.kind,'кабеля наружного электроснабжения');
  a.addSurvey('этап 3.dxf',survey(1020));
  assert.equal(S.res.m.trench,30);
  assert.equal(I.uniqueLength(S.res.check.rest),10);
  await a.closeJob();
  a.addSurvey('Новый.dxf',survey(2000));
  assert.equal(S.proj.rd,undefined);
  assert.equal(S.res.m.pickets[0].pk,1);
  w.saved=null;a.downloadLine(true);
  assert.equal(w.saved,null);assert.match(nodes.get('toast').textContent,/геоподосновы/);
});
test('Разная высота на стыке. ИЧ выходит за допуск только у второго файла и блокирует выдачу',()=>{
  const {window:w,api:a,S,nodes}=app();
  a.addSurvey('А.dxf',survey(1000));a.addSurvey('Б.dxf',survey(1010,149.11));
  a.loadProjDXF('Проект.dxf',dxf('ЭС'));
  a.loadGeo('Основа.dxf',dxf('Дорога',495));
  const bad=S.res.check.control.filter(r=>r.badH);
  assert.equal(bad.length,1);assert.equal(bad[0].p.sname,'Б.dxf');
  assert.equal(S.res.check.excess.length,0);
  nodes.get('allSheets').onclick();
  assert.ok(!w.saved);assert.equal(S.tab,'review');assert.equal(S.filter,'ИЧ / КГС');
  assert.match(nodes.get('toast').textContent,/10 см/);
});

function cableJob(length=40) {
  const t=app(),{api:a,S}=t;
  const points=Array.from({length:1+length/10},(_,i)=>({x:1000+i*10,y:500,num:String(i+1),H:149,txt:(i?'491..':'491')+'_1d110'}));
  a.addSurvey('Выезд.dxf',points);
  const design=(name,y)=>dxf(name,y).replace('1040',String(1000+length));
  a.loadGeo('Основа.dxf',design('Борт',495));
  a.loadProjDXF('Проект.dxf',design('ЭС',500));
  Object.assign(S.obj,{kind:'кабеля наружного электроснабжения',org:'Тест',object:'Испытание ЭС',ks:'1',author:'Автор',designer:'Тест',device:'TS15',
    projNo:'12',depth:'0.8',trenchW:'0.4',post1:'Инженер',name1:'Тест',cable:'ВБШв 4х16',pipe:'ПЭ Ø110',ncab:'1'});
  S.set.marks=false;S.set.fmt='A2';a.compute();a.render();
  return t;
}
const submit=(pdf,more={})=>({pdf,date:'2027-01-19',scope:'ПК 1–5',kgs:'КГС 1',conclusion:'ТЗ 2',
  profile:'na',reason:'Условия теста',method:'package',checked:true,approved:true,...more});
test('Сдача ЭС не меняет настройки. В новом ZIP только ИЧ с каталогом и ведомостью',()=>{
  const {I,S,root}=cableJob();
  assert.match(root.html,/Сдача МГГТ/);
  const run=I.prepareSubmission(S);
  assert.equal(run.errors.join(' '),'');
  assert.equal(run.net,'ЭС');
  assert.equal(S.set.marks,false);
  assert.equal(run.pages.length,3);
  assert.equal(run.pages[0].D.e.filter(e=>e.t==='T'&&e.l===I.NO_LAYERS.otm).length,5);
  const table=run.pages[1].D.e.filter(e=>e.t==='T');
  const first=table.find(e=>e.s==='1');
  assert.equal(table.filter(e=>e.y===first.y).map(e=>e.s).join(' '),'1 500,0000 1000,0000 149,00 Трасса');
  const pdf=I.pdfNO(run.pages);I.checkPDF(pdf);
  const zip=I.packSubmission(run,submit(pdf)), buf=Buffer.from(zip);
  assert.equal(buf.readUInt16LE(buf.length-12),1);
  assert.equal(buf.subarray(30,30+buf.readUInt16LE(26)).toString(),'ИЧ_ЭС.pdf');
  assert.ok(buf.subarray(30+buf.readUInt16LE(26),30+buf.readUInt16LE(26)+pdf.length).equals(Buffer.from(pdf)));
  const text=Buffer.from(pdf).toString('latin1');
  assert.equal(text.match(/\/Type \/Page\b/g).length,3);assert.match(text,/\/FontFile2/);assert.match(text,/\/ToUnicode/);
});
test('Версия по дате, отдельный каталог, протокол ГНБ и внешние PDF',()=>{
  const {I,S}=cableJob(),run=I.prepareSubmission(S),pdf=I.pdfNO(run.pages);
  const pack=more=>I.packSubmission(run,submit(pdf,more));
  assert.throws(()=>pack({date:'2027-02-29'}),/дату/);
  assert.throws(()=>pack({date:'2027-01-18'}),/каталог/);
  assert.ok(pack({date:'2027-01-18',catalog:true}));
  assert.throws(()=>pack({bore:true}),/ГНБ/);
  assert.throws(()=>pack({method:'signed'}),/подписями/);
  assert.throws(()=>pack({profile:'attached'}),/профиль/);
  assert.throws(()=>pack({profile:'included'}),/профилем/);
  assert.throws(()=>pack({method:'stamps',external:I.zip([])}),/настоящий PDF/);
  assert.throws(()=>pack({extra:pdf.slice(0,200)}),/структура/);
  assert.throws(()=>pack({conclusion:' '}),/заключение/);
  assert.throws(()=>pack({approved:false}),/согласований/);
  const extra=I.pdfNO(run.pages.slice(1));
  const zip=Buffer.from(pack({profile:'attached',extra,method:'signed',external:pdf,bore:true,protocol:true}));
  assert.equal(zip.readUInt16LE(zip.length-12),2);
  assert.ok(zip.includes(Buffer.from(extra))&&zip.includes(Buffer.from(pdf)));
});
test('Не выдаём ZIP при смещении РД, отсутствии H, неполной съёмке и в примере',()=>{
  const {I,S,api:a,nodes}=cableJob();
  a.loadProjDXF('Сдвиг.dxf',dxf('ЭС',502));
  const shifted=I.prepareSubmission(S);
  assert.match(shifted.errors.join(' '),/пересогласование/);
  assert.throws(()=>I.packSubmission(shifted,submit(null)));
  a.loadProjDXF('Длиннее.dxf',dxf('ЭС').replace('1040','1090'));
  assert.match(I.prepareSubmission(S).errors.join(' '),/Остаток/);
  S.job.surveys[0].raw[2].H=null;a.rebuild();a.compute();
  assert.match(I.prepareSubmission(S).errors.join(' '),/X, Y, H/);
  a.openLineDemo();nodes.get('demoStage').onclick();
  const demo=I.prepareSubmission(S);
  assert.match(demo.errors.join(' '),/Учебный/);
  assert.ok(demo.pages.every(p=>p.D.e.some(e=>e.s==='УЧЕБНЫЙ ПРИМЕР')));
});
test('Порог 10 см не заменяется сравнением по СП. Нет высоты не значит ноль',()=>{
  const {I}=app();
  const l=I.submissionLimits([{pk:1,d:0.25,dh:0.07},{pk:2,d:0.50,dh:0.10},{pk:3,d:0.501,dh:0.01},{pk:4,d:0,dh:null},{pk:5,d:0.1,dh:-0.101}]);
  assert.deepEqual([...l.office],[1,2,3,5]);assert.deepEqual([...l.standard],[3,5]);assert.deepEqual([...l.missing],[4]);
});
test('Несколько листов и пагинация. Проверка исчезнувшей подписи после обрезки',()=>{
  const {I,S}=cableJob(440),run=I.prepareSubmission(S);
  assert.equal(run.errors.join(' '),'');
  assert.ok(run.plans>=2);
  assert.equal(run.pages.length,run.plans+3);
  I.checkPDF(I.pdfNO(run.pages));
  for(const p of run.pages)p.D.e=p.D.e.filter(e=>!(e.pk===2&&e.l===I.NO_LAYERS.otm));
  assert.deepEqual([...I.missingLabels(S.res.m,run.pages)],[2]);
});

test('Окно сдачи в сборке. Подтверждения и история относятся к конкретному выпуску',async()=>{
  const {document,window:w,S,nodes}=cableJob();
  const fields={}, events={};
  const dialog={
    set innerHTML(html){
      for(const [,id] of html.matchAll(/ id="([^"]+)"/g))
        fields[id]={id,files:[],value:'',checked:false,dataset:{},querySelectorAll:()=>[]};
    },
    querySelector:key=>fields[key.slice(1)],querySelectorAll:()=>Object.values(fields),
    showModal(){this.open=true;}, addEventListener:(k,fn)=>{events[k]=fn;}
  };
  document.createElement=()=>dialog;
  document.body={appendChild(){}};
  nodes.get('issueLaunch').onclick();
  const f=fields, set=(k,v)=>{f[k].value=v;events.input({target:f[k]});};
  assert.ok(dialog.open&&f.issueZip.disabled);
  set('signMode','package');set('issueDate','2027-01-18');
  f.issuePDF.onclick();assert.equal(w.saved.type,'application/pdf');
  assert.match(f.zipHint.textContent,/отдельный каталог/);
  set('issueDate','2027-01-19');set('scope','ПК 1–5');set('conclusion','123');set('kgs','345');
  set('profileMode','na');set('reason','Тест');
  f.docsOK.checked=f.dataOK.checked=true;events.input({target:f.docsOK});
  assert.equal(f.issueZip.disabled,false);
  await f.issueZip.onclick();
  assert.equal(w.saved.type,'application/zip',f.issueResult.textContent);
  assert.equal(S.proj.releases.length,1);
  assert.equal(S.proj.releases[0].hash,require('node:crypto').createHash('sha256').update(w.saved.bytes).digest('hex'));
  await f.issueZip.onclick();assert.equal(S.proj.releases.length,1);
  set('issueDate','2027-01-20');assert.ok(f.issueZip.disabled&&!f.dataOK.checked);
  f.docsOK.checked=f.dataOK.checked=true;events.input({target:f.docsOK});
  await f.issueZip.onclick();assert.equal(S.proj.releases.length,2);
  assert.equal(S.proj.releases[1].date,'2027-01-20');
  set('scope','другой участок');assert.ok(f.issueZip.disabled&&!f.docsOK.checked);
});
