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
  const ctx=vm.createContext({window,document,URL,Blob,TextDecoder,TextEncoder,Uint8Array,DataView,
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
  return {window,api:window.api,S:window.api.S,I:window.ICH,root,nodes};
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
