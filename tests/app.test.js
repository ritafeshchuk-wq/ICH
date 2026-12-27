'use strict';
// Выполняем именно сборку GitHub Pages. Эмулируем только DOM, файлы и хранение проекта.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'),{test}=require('node:test');
function app(clipboard){
  const nodes=new Map();
  function element(){
    const listeners=new Map();
    return {classList:{add(){},remove(){}},style:{},firstChild:{},dataset:{},setAttribute(k,v){this[k]=v;},insertBefore(){},focus(){},
      addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);},
      setPointerCapture(){},
      pointer(type,pointerId,clientX,clientY,extra={}){
        const event={type,pointerId,clientX,clientY,button:0,pointerType:'touch',target:this,currentTarget:this,...extra};
        for(const fn of listeners.get(type)||[])fn(event);
      },
      getBoundingClientRect:()=>({left:14,top:190,width:402,height:480})};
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
  const ctx=vm.createContext({window,document,navigator:{clipboard},crypto:require('node:crypto').webcrypto,atob,URL,Blob,TextDecoder,TextEncoder,Uint8Array,DataView,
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
test('Отпечаток d1sco. Нижняя строка, копирование и ручное выделение без доступа к буферу',async()=>{
  const mark='sha256:328908ed1181127a9f21b77d19d70a47e4ad0be284785c97777810ddff0d519a';
  let copied,selected=false;
  const clipboard={writeText:async text=>{copied=text;}};
  const {I,api,root,nodes}=app(clipboard);
  assert.equal(I.APP.authorMark,mark);
  assert.ok(I.APP.notice.includes(mark));
  assert.ok(fs.readFileSync(path.join(__dirname,'../index.html'),'utf8').includes('name="author-fingerprint" content="'+mark+'"'));
  assert.ok(root.html.includes(mark));
  api.openLineDemo();
  assert.ok(root.html.includes(mark));
  const dialog=nodes.get('authorInfo');
  dialog.showModal=()=>{dialog.open=true;};
  dialog.close=()=>{dialog.open=false;};
  nodes.get('authorMark').onclick();
  assert.ok(dialog.open);
  await nodes.get('copyMark').onclick();
  assert.equal(copied,mark);
  delete clipboard.writeText;
  nodes.get('authorValue').select=()=>{selected=true;};
  await nodes.get('copyMark').onclick();
  assert.ok(selected);
  nodes.get('closeMark').onclick();
  assert.equal(dialog.open,false);
});
test('ИЧ. Два пальца меняют масштаб у середины жеста, один продолжает сдвиг',()=>{
  const {api,S,nodes}=app();
  api.openLineDemo();
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, a+' ≠ '+b);
  for(const tab of ['table','sheet','plan']){
    S.tab=tab; S.view=null; api.render();
    const svg=nodes.get('svg'), initial=svg.viewBox;
    const world=(x,y)=>{
      const [vx,vy,w,h]=S.view, r=svg.getBoundingClientRect(), k=Math.max(w/r.width,h/r.height);
      return [vx+w/2+(x-r.left-r.width/2)*k,vy+h/2+(y-r.top-r.height/2)*k];
    };
    const w=S.view[2], [x,y]=world(165,360);
    svg.pointer('pointerdown',7,115,360);
    svg.pointer('pointerdown',9,215,360);
    svg.pointer('pointermove',7,95,380);
    svg.pointer('pointermove',9,295,380);
    near(S.view[2],w/2);
    near(world(195,380)[0],x); near(world(195,380)[1],y);
    svg.pointer('pointermove',7,115,360);
    svg.pointer('pointermove',9,215,360);
    assert.equal(svg.viewBox,initial);
    svg.pointer('pointerup',7,115,360);
    svg.pointer('pointermove',9,230,375);
    near(world(180,375)[0],x); near(world(180,375)[1],y);
    svg.pointer('pointercancel',9,230,375);
    const stopped=svg.viewBox;
    svg.pointer('pointermove',9,330,475);
    assert.equal(svg.viewBox,stopped);
    nodes.get('zfit').onclick();
    assert.equal(svg.viewBox,initial);
  }
});
test('Мышь. Масштаб под курсором, обе кнопки сдвига, двойной щелчок и кнопки масштаба на всех чертежах',()=>{
  const no=app(), tk=app(), gnb=app();
  no.api.openLineDemo(); tk.api.openDemo();
  gnb.api.addSurvey('ГНБ.dxf',['1','2-1.05','3'].map((num,i)=>({
    x:1000+120*i,y:500,num,H:99,txt:(i?'4028..':'4028')+'_1d110'
  })));
  assert.equal(gnb.S.res?.kind,'gnb',gnb.S.err);
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, a+' ≠ '+b);
  for(const [t,tabs] of [[no,['plan','sheet','table']], [cableJob(),['plan','sheet','table']],
    [tk,['plan','profile','table']], [gnb,['all','plan','profile','stamp']]]){
    const {S,api,nodes}=t;
    for(const tab of tabs){
      S.tab=tab; S.view=null; api.render();
      assert.equal(S.tab,tab);
      const svg=nodes.get('svg'), initial=svg.viewBox, w=S.view[2];
      svg.getBoundingClientRect=()=>({left:260,top:130,width:1120,height:800});
      const mouse=(type,x,y,extra)=>svg.pointer(type,1,x,y,{pointerType:'mouse',...extra});
      const world=(x,y)=>{
        const [vx,vy,w,h]=S.view, k=Math.max(w/1120,h/800);
        return [vx+w/2+(x-820)*k,vy+h/2+(y-530)*k];
      };
      const [x,y]=world(480,260);
      let blocked=false;
      mouse('wheel',480,260,{deltaY:-120,preventDefault(){blocked=true;}});
      assert.ok(blocked);
      near(S.view[2],w/1.25);
      near(world(480,260)[0],x); near(world(480,260)[1],y);
      mouse('wheel',480,260,{deltaY:120,preventDefault(){}});
      assert.equal(svg.viewBox,initial);
      for(const button of [0,1]){
        mouse('pointerdown',480,260,{button});
        mouse('pointermove',550,310);
        mouse('pointerup',550,310,{button});
        mouse('pointermove',560,320);
        near(world(550,310)[0],x); near(world(550,310)[1],y);
        nodes.get('zfit').onclick();
      }
      mouse('dblclick',480,260);
      near(S.view[2],w/2);
      near(world(480,260)[0],x); near(world(480,260)[1],y);
      nodes.get('zfit').onclick();
      nodes.get('zin').onclick();
      near(S.view[2],w/1.5);
      nodes.get('zout').onclick();
      assert.equal(svg.viewBox,initial);
    }
  }
});
test('Связи НО. После жеста двумя пальцами точку выбирает только отдельное касание',()=>{
  const {api,S,nodes}=app();
  api.openLineDemo();
  const p=S.res.m.points[0];
  S.view=[p.x-10,-p.y-10,20,20];
  nodes.get('lkb').onclick();
  const svg=nodes.get('svg');
  svg.pointer('pointerdown',1,135,430);
  svg.pointer('pointerdown',2,215,430);
  svg.pointer('pointermove',1,85,430);
  svg.pointer('pointerup',2,215,430);
  svg.pointer('pointerup',1,85,430);
  assert.equal(S.link.a,null);
  svg.pointer('pointerdown',3,215,430);
  svg.pointer('lostpointercapture',3,215,430);
  svg.pointer('pointerup',3,215,430);
  assert.equal(S.link.a,null);
  svg.pointer('pointerdown',4,215,430);
  svg.pointer('pointerup',4,215,430);
  assert.equal(S.link.a,p.x.toFixed(3)+','+p.y.toFixed(3));
});
test('Связи НО. Только щелчок левой кнопкой выбирает точку',()=>{
  const {api,S,nodes}=app();
  api.openLineDemo();
  const p=S.res.m.points[0];
  S.view=[p.x-10,-p.y-10,20,20];
  nodes.get('lkb').onclick();
  const svg=nodes.get('svg');
  const mouse=(type,x,button=0)=>svg.pointer(type,1,x,430,{pointerType:'mouse',button});
  for(const button of [2,1]){
    mouse('pointerdown',215,button); mouse('pointerup',215,button);
    assert.equal(S.link.a,null);
  }
  mouse('pointerdown',215); mouse('pointermove',265); mouse('pointermove',215); mouse('pointerup',215);
  assert.equal(S.link.a,null);
  mouse('pointerdown',215); mouse('pointerup',215);
  assert.equal(S.link.a,p.x.toFixed(3)+','+p.y.toFixed(3));
});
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
  const {I,S,root,api,window:w}=cableJob();
  api.exportJob();
  assert.ok(JSON.parse(new TextDecoder().decode(w.saved.bytes)).notice.includes(I.APP.authorMark));
  assert.ok(Buffer.from(I.toDXF(S.res.D)).includes(I.APP.authorMark));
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
  assert.ok(text.includes('/Producer (ICH '+I.APP.version+' - '+I.APP.author+' - '+I.APP.authorMark+')'));
  assert.equal(text.split(I.APP.authorMark).length,2);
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

function pipeSurvey() {
  return [10,9,8,9.5].map((H,i)=>({x:100+i*3,y:200+i*4,num:String(i+1),H,txt:i?'4028..':'4028'}));
}
test('4028 с абсолютными H даёт трубу, без ложного ГНБ и вымышленных глубин',()=>{
  const {api,S,I,root,nodes,window}=app();
  const raw=pipeSurvey(), before=JSON.stringify(raw);
  api.addSurvey('pipe.dxf',raw);
  const {m,D}=S.res;
  assert.equal(S.res.kind,'pipe',S.err);
  assert.match(root.html,/Характеристики трубы/);
  assert.doesNotMatch(root.html,/Не распознано ни одной сети/);
  assert.equal(m.Lplan,15);
  assert.deepEqual(Array.from(m.pts,p=>p.role),['top','bottom','bottom','top']);
  assert.deepEqual(Array.from(m.pts,p=>p.top),[10,9.2,8.2,9.5]);
  assert.ok(m.pts.every(p=>p.ground==null && p.depth==null));
  assert.ok(m.draft);
  assert.equal(m.segs.length,3);
  assert.ok(Math.abs(m.Lprof-(Math.hypot(5,.8)+Math.hypot(5,1)+Math.hypot(5,1.3)))<1e-8);
  assert.equal(JSON.stringify(raw),before);
  for(const tab of ['profile','plan','all','table']) {
    S.tab=tab; S.view=null; api.render();
    if(tab==='table') assert.match(root.html,/Принято H/);
    else assert.ok(S.view.every(Number.isFinite));
  }
  assert.ok(!D.e.some(e=>e.l==='ИЧ_Земля'));
  const dxf=I.decode(I.toDXF(D),true);
  assert.match(dxf,/Предварительный чертёж/);
  assert.doesNotMatch(dxf,/ГНБ|NaN|Infinity|undefined/);
  nodes.get('pipeExcel').onclick();
  const xml=Buffer.from(window.saved.bytes).toString('utf8');
  assert.match(xml,/H исход/);
  assert.match(xml,/r="H5"[^>]*><v>9.2</);
});
test('4028. Изменения диаметра, типа H, высоты и земли переживают повторное открытие',async()=>{
  const {api,S,I,nodes,document}=app();
  const editors=[
    {type:'text',dataset:{pipe:'diameter'},value:'320'},
    {type:'select-one',tagName:'SELECT',dataset:{point:'1',value:'role'},value:'axis'},
    {type:'text',dataset:{point:'1',value:'h'},value:'9,1'},
    {type:'text',dataset:{point:'1',value:'ground'},value:'10,5'},
    {type:'checkbox',dataset:{pipe:'reverse'},checked:true},
    {type:'select-one',tagName:'SELECT',dataset:{pipe:'pattern'},value:'top'}
  ];
  const undo={dataset:{undo:'1'}};
  document.querySelectorAll=s=>s==='[data-pipe],[data-point]'?editors:s==='[data-undo]'?[undo]:[];
  api.addSurvey('pipe.dxf',pipeSurvey());
  editors[0].oninput();editors[1].onchange();editors[2].oninput();editors[3].oninput();editors[4].onchange();
  const id=S.job.id;
  await api.saveJobNow(); await api.closeJob(); await api.openJob(id);
  const p=S.res.m.pts[2];
  assert.equal(p.n,2);
  assert.equal(p.H,9);
  assert.equal(p.h,9.1);
  assert.equal(p.role,'axis');
  assert.equal(I.rnd(p.top),9.26);
  assert.equal(I.rnd(p.depth),1.24);
  assert.equal(S.res.m.pts[1].top,8.32);
  assert.equal(S.job.surveys[0].raw[1].H,9);
  editors[5].onchange();
  assert.equal(S.res.m.pts[2].top,9.1);
  undo.onclick();assert.equal(S.res.m.pts[2].top,9);
  assert.equal(S.res.m.pts[2].ground,null);
  nodes.get('pipeReset').onclick();nodes.get('pipeReset').onclick();
  assert.equal(S.res.m.pts[1].top,9.2);
});
test('4028. Границы выездов, разрыв связи и точки ситуации не соединяются автоматически',()=>{
  const {I}=app();
  const parse=raw=>I.parsePoints(raw).pts;
  const a=pipeSurvey(), b=pipeSurvey().map(p=>({...p,x:p.x+50,s:1,txt:'4028..'}));
  const many=I.pipeRuns(parse(a.concat(b)));
  assert.deepEqual(Array.from(many.runs,r=>r.length),[4,4]);
  assert.ok(many.issues.length);
  a[1].txt='701';
  assert.deepEqual(Array.from(I.pipeRuns(parse(a)).runs,r=>r.length),[1,2]);
  a[2].txt='4028..1';
  assert.deepEqual(Array.from(I.pipeRuns(parse(a)).runs,r=>r.length),[3]);
  a[2].txt='4028..88';
  assert.ok(I.pipeRuns(parse(a)).issues.length);
});
test('4028 не меняет распознавание НО, ТК, ГНБ. Состав из кода имеет приоритет',()=>{
  const {I}=app(), kinds=raw=>Array.from(I.detectNets(I.parsePoints(raw).pts).found,f=>f.net.kind);
  const raw=pipeSurvey();
  raw[1].num='2-1.30';assert.deepEqual(kinds(raw),['gnb']);
  raw[1].num='2'; raw[0].txt='491';assert.deepEqual(kinds(raw),['line']);
  raw[0].txt='476';assert.deepEqual(kinds(raw),['wells']);
  raw[0].txt='4028_3d125';
  const pipe=I.buildPipe(I.parsePoints(raw).pts);
  assert.equal(pipe.cfg.count,3);assert.equal(pipe.pts[1].top,9.125);
});
test('4028. Пропущенная H, неверный диаметр и одиночная точка видны для исправления',()=>{
  const {api,S,I,root}=app(), raw=pipeSurvey();
  raw[1].H=null;api.addSurvey('pipe.dxf',raw);
  assert.ok(S.res.m.errors.length);assert.match(root.html,/Проверьте H в т. 2/);
  assert.ok(I.buildPipe(S.parsed.pts.slice(0,1)).errors.length);
  for(const diameter of [0,-15,'','21мм'])assert.ok(I.buildPipe(S.parsed.pts,{diameter,edits:{1:{h:9}}}).errors.length);
  const edits=Object.fromEntries(raw.map((p,i)=>[i,{ground:11}]));
  edits[1].h='9';
  const m=I.buildPipe(S.parsed.pts,{edits,confirmed:true});
  assert.equal(m.draft,false);assert.equal(m.errors.length,0);
  assert.equal(m.pts[0].depth,1);
});

test('Труба. Тип H из кода важнее положения точки. Ручная поправка имеет приоритет',()=>{
  const {api,S,I,root,document}=app();
  const chooser={tagName:'SELECT',dataset:{filecode:'0',option:'links'},value:'explicit'};
  document.querySelectorAll=s=>s==='[data-filecode]'?[chooser]:[];
  const codes=['1н.т.200','1в.т.200','ось_Ø200','пнд_лот200'];
  const raw=pipeSurvey().map((p,i)=>({...p,txt:codes[i]})), before=JSON.stringify(raw);
  api.addSurvey('sample.are',raw);
  assert.match(root.html,/Коды и связи/);
  assert.equal(S.res.kind,'pipe');
  const {m,cfg}=S.res;
  assert.equal(cfg.pattern,'codes');
  assert.equal(cfg.material,'ПНД');
  assert.deepEqual(Array.from(m.pts,p=>p.top),[10.2,9,8.1,null]);
  assert.match(m.errors.join(' '),/толщина стенки/);
  assert.equal(m.pts[3].role,'invert');
  assert.equal(I.buildPipe(S.parsed.pts,{wall:'10'}).pts[3].top,9.69);
  assert.equal(I.buildPipe(S.parsed.pts,{edits:{1:{role:'bottom'}}}).pts[1].top,9.2);
  chooser.onchange();
  assert.equal(S.res.runs.length,4);
  chooser.value='auto';chooser.onchange();
  assert.equal(S.res.runs.length,1);
  assert.equal(JSON.stringify(raw),before);
});

function codesDialog(nodes){
  const dlg=nodes.get('codesDialog');
  Object.defineProperty(dlg,'innerHTML',{set(html){
    for(const [,id] of html.matchAll(/ id="([^"]+)"/g))nodes.set(id,{value:'',querySelectorAll:()=>[]});
    const box=nodes.get('codeDraft');
    Object.defineProperty(box,'innerHTML',{set(html){
      box.rows=Array.from(html.matchAll(/class="codeEdit"/g),()=>{
        const controls=['key','type','name'].map(key=>({dataset:{key},focus(){}})), remove={};
        return {controls,querySelectorAll:()=>controls,querySelector:s=>s==='input'?controls[0]:remove};
      });
      box.querySelectorAll=()=>box.rows;box.lastElementChild=box.rows.at(-1);
    }});
  }});
  dlg.showModal=()=>{dlg.open=true;};dlg.close=()=>{dlg.open=false;};
  nodes.get('codesOpen').onclick();
  return dlg;
}
test('Кнопка «Коды». Добавление, проверка, перенос JSON, хранение в проекте и повторное использование',async()=>{
  const {api,S,nodes,window}=app();
  const raw=pipeSurvey().map(p=>({...p,txt:'1мв315'}));
  api.addSurvey('sample.dxf',raw);
  assert.equal(S.parsed.rejected.length,4);
  const dlg=codesDialog(nodes);
  assert.equal(dlg.open,true);
  nodes.get('codeAdd').onclick();
  const [key,type,name]=nodes.get('codeDraft').lastElementChild.controls;
  key.value='в.т.';key.oninput();nodes.get('codesSave').onclick();
  assert.match(nodes.get('codeMsg').textContent,/уже есть/);
  key.value='мв, mytop';key.oninput();type.value='top';type.onchange();name.value='Мой верх';name.oninput();
  const probe=nodes.get('codeProbe');probe.value='1мв315';probe.oninput();
  assert.match(nodes.get('codeAnswer').textContent,/Ø315 мм.*Мой верх/);
  nodes.get('codeOut').onclick();
  const json=new TextDecoder().decode(window.saved.bytes);
  assert.deepEqual(JSON.parse(json),{ichCodes:1,rows:[{key:'мв, mytop',type:'top',name:'Мой верх'}]});
  const file=nodes.get('codeFile');
  const load=async text=>{file.files=[{text:async()=>text}];await file.onchange({target:file});};
  await load(json);
  assert.equal(nodes.get('codeDraft').rows.length,1);
  await load(json.replace('"top"','"bottom"'));
  assert.match(nodes.get('codeMsg').textContent,/другое назначение/);
  await load(JSON.stringify({suffixes:[{key:'низ',aliases:'н,мн'}],wells:[{key:'ККС-3',aliases:'мтк,кой'}]}));
  assert.equal(nodes.get('codeDraft').rows.length,3);
  nodes.get('codesSave').onclick();
  assert.equal(dlg.open,false);
  assert.equal(S.res.m.pts[1].top,9);
  assert.equal(S.res.cfg.diameter,315);
  const id=S.job.id;
  api.exportJob();
  const rec=JSON.parse(new TextDecoder().decode(window.saved.bytes));
  assert.equal(rec.set.fieldCodes.length,3);
  assert.equal(rec.surveys[0].raw[0].txt,'1мв315');
  await api.closeJob();
  api.addSurvey('other.pco',raw.map(p=>({...p,txt:'1мн315'})));
  assert.equal(S.res.m.pts[0].top,10.315);
  await api.openJob(id);
  assert.equal(S.res.m.pts[1].top,9);
  assert.equal(S.set.fieldCodes.length,3);
});
test('Допкод при цифровом коде. Пересчёт по новому словарю сохраняет ручную правку',()=>{
  const {api,S,nodes,document}=app();
  const diameter={type:'text',dataset:{pipe:'diameter'},value:'400'};
  document.querySelectorAll=s=>s==='[data-pipe],[data-point]'?[diameter]:[];
  api.addSurvey('sample.dxf',pipeSurvey().map(p=>({...p,txt:p.txt+'_1мв315'})));
  assert.equal(S.res.cfg.pattern,'ends');
  diameter.oninput();
  codesDialog(nodes);
  nodes.get('codeAdd').onclick();
  const [key,type]=nodes.get('codeDraft').lastElementChild.controls;
  key.value='мв';key.oninput();type.value='top';type.onchange();
  nodes.get('codesSave').onclick();
  assert.equal(S.res.cfg.pattern,'codes');
  assert.equal(S.res.m.pts[1].top,9);
  assert.equal(S.res.cfg.diameter,'400');
});

const groundDxf=(...entities)=>[0,'SECTION',2,'ENTITIES',...entities.flat(),0,'ENDSEC',0,'EOF'].join('\n');
const spot=(x,y,H,layer='Рельеф')=>[0,'POINT',8,layer,10,x,20,y,30,H];
const label=(x,y,H,layer='Рельеф')=>[0,'TEXT',8,layer,10,x,20,y,40,.25,1,H];
test('Земля из DXF. Интерполяция плоскости, расстояние, край, разные слои и пропуски',()=>{
  const {I}=app();
  const G=I.readGeo(groundDxf(spot(0,0,10),spot(10,0,12),spot(0,10,14),spot(2,2,100,'Люки'),spot(3,3,0)));
  const points=[{x:2,y:2},{x:0,y:0},{x:5,y:5},{x:8,y:8}];
  const a=I.terrainFor(G,points,{});
  assert.equal(a.count,3);
  assert.equal(a.values[0].H,11.2);
  assert.equal(a.values[0].anchors.length,3);
  assert.equal(a.values[1].H,10);
  assert.equal(a.values[1].distance,0);
  assert.equal(a.values[2].H,13);
  assert.equal(a.values[2].anchors.length,2);
  assert.equal(a.values[3].H,undefined);
  assert.match(I.terrainFor(G,points,{terrainRadius:5}).values[0].reason,/дальше/);
  assert.equal(I.terrainFor(G,points,{terrainLayer:'Люки'}).values[0].H,100);
  assert.ok(I.terrainFor(G,points,{terrainRadius:'-5'}).warning);
  assert.equal(I.terrainFor(G,points,{terrainLayer:'Нет слоя'}).count,0);
});
test('Земля из DXF. Подпись относится к знаку, спорная пара исключается, источник без знаков помечается',()=>{
  const {I}=app(), l='План$0$Горизонтали', points=[{x:1,y:0},{x:5,y:0}];
  const G=I.readGeo(groundDxf(spot(1,0,0,l),label(1.1,0,'14,23',l),spot(5,0,0,l),
    label(5.1,0,'13.4',l),label(5.1,-.4,'13.9',l),label(1,0,'25.43','Водопровод')));
  const t=I.terrainFor(G,points,{});
  assert.equal(t.count,1);assert.equal(t.conflicts,1);
  assert.equal(t.values[0].H,14.23);assert.equal(t.values[0].anchors[0].x,1);
  assert.match(t.values[1].reason,/противоречивые/);
  const text=I.readGeo(groundDxf(label(1,0,'23.60')));
  assert.match(I.groundSource({autoGround:I.terrainFor(text,points,{}).values[0]}),/подписям/);
});
test('ГНБ от трубы. Пространственная длина, остаток, уклоны, разворот и блокировка неверного протокола',()=>{
  const {I}=app(), run=[{x:0,y:0,n:1,H:8},{x:3,y:0,n:2,H:4}];
  const G=I.readGeo(groundDxf(spot(0,0,12),spot(3,0,11)));
  const model=opts=>I.buildPipe(run,{pattern:'axis',terrainGnb:true,diameter:200,rod:'2,5',...opts},G);
  const m=model();
  assert.equal(m.Lprof,5);
  assert.equal(m.bore.rows.length,2);assert.equal(m.bore.rows[1].partial,false);
  const z=m.bore.rows[0];
  assert.equal(z.st,1.5);assert.equal(z.ground,11.5);assert.equal(z.depth,5.5);
  assert.equal(I.rnd(z.slope),-133.33);
  const rev=model({reverse:true,rod:3}).bore.rows;
  assert.equal(rev[1].length,2);assert.equal(rev[1].partial,true);
  assert.equal(rev[1].depth,4);assert.equal(I.rnd(rev[1].slope),133.33);
  for(const opts of [{rod:'0'},{rod:'x'},{diameter:0},{edits:{0:{ground:'ошибка'}}},{edits:{0:{ground:7}}}]){
    const bad=model(opts);
    assert.ok(bad.bore.message);assert.throws(()=>I.terrainWorkbook(bad));
  }
});
test('ГНБ от трубы. Смена подосновы, ручная земля, сброс, Excel и DXF из сборки',()=>{
  const {api,I,S,nodes,root,window,document}=app(), raw=pipeSurvey(), old=JSON.stringify(raw);
  const edit={dataset:{point:'1',value:'ground'},value:'14,36',type:'text'};
  document.querySelectorAll=s=>s==='[data-pipe],[data-point]'?[edit]:[];
  api.addSurvey('pipe.dxf',raw);
  assert.equal(S.res.m.terrain,null);
  nodes.get('boreMode').onclick();
  assert.equal(S.res.m.missing,4);assert.equal(S.res.m.bore.rows.length,0);
  assert.match(root.html,/id="boreExcel"[^>]+disabled/);
  const load=h=>api.loadGeo('geo.dxf',groundDxf(spot(98,198,h),spot(119,198,h),spot(98,217,h),spot(119,217,h)));
  load(13);
  const {m,D}=S.res;
  assert.equal(S.tab,'profile');assert.equal(m.missing,0);
  assert.equal(I.rnd(m.pts[1].depth),3.8);assert.equal(I.rnd(m.pts[1].axisDepth),3.9);
  assert.equal(I.rnd(m.pts[1].bottomDepth),4);
  assert.equal(m.pts[1].gmark,'Р');assert.ok(S.view[0]+S.view[2]>D.box.profile[2]);
  assert.match(I.decode(I.toDXF(D),true),/Глубина до оси/);
  edit.oninput();api.compute();api.render();
  assert.equal(S.res.m.pts[1].ground,14.36);assert.equal(S.res.m.pts[1].gmark,'В');
  S.res.cfg.confirmed=true;load(12);
  assert.equal(S.res.m.pts[1].ground,14.36);
  assert.equal(S.res.cfg.confirmed,false);assert.equal(S.res.m.pts[2].ground,12);
  nodes.get('boreExcel').onclick();
  const xml=Buffer.from(window.saved.bytes).toString('utf8');
  assert.match(xml,/name="Протокол"/);assert.match(xml,/name="Опорные пикеты"/);
  assert.match(xml,/Заменено вручную/);assert.match(xml,/r="J6"[^>]*><v>14.36</);
  assert.doesNotMatch(xml,/NaN|undefined|Infinity/);
  edit.value='';edit.oninput();api.compute();api.render();
  assert.equal(S.res.m.pts[1].ground,12);
  nodes.get('boreMode').onclick();
  assert.equal(S.res.m.missing,4);
  assert.equal(S.res.m.bore,undefined);
  assert.equal(JSON.stringify(raw),old);
});

const acRaw=(codes,s=0)=>codes.map((txt,i)=>({txt,s,num:String(i+1),H:100+i/10,x:i*10,y:200}));
test('Лоток и наружный низ различаются. Нет выдуманной толщины стенки в расчёте и в профиле',()=>{
  const {I}=app();
  const raw=acRaw(['4028_лоток200','4028.._низ200','4028.._н.т.','4028.._lot','4028.._нт']);
  const p=I.parsePoints(raw).pts;
  assert.deepEqual(Array.from(p,x=>x.heightRole),['invert','bottom','bottom','invert','bottom']);
  for(const wall of [null,0,100,500,-4,'12abc']){
    const m=I.buildPipe(p,{wall,confirmed:true});
    assert.ok(m.errors.length);assert.equal(m.pts[0].top,null);assert.equal(m.Lprof,null);
    assert.equal(m.segs[0].slope,null);assert.equal(m.pts[0].h,100);
  }
  const m=I.buildPipe(p,{wall:'12,5'});
  assert.equal(m.errors.length,0);
  assert.ok(Math.abs(m.pts[0].top-100.1875)<1e-8);
  assert.ok(Math.abs(m.pts[0].bottom-99.9875)<1e-8);
  assert.ok(Math.abs(m.pts[1].top-100.3)<1e-8);
  assert.equal(I.parsePoints(acRaw(['4051_низ_лоток'])).rejected.length,1);
  const tk=I.demo();tk[3].txt='478_лоток110';
  assert.throws(()=>I.build(I.parsePoints(tk).pts),/лоток/);
  const bore=acRaw(['4028_лоток','4028..','4028..']);bore[1].num='2-1.0';
  assert.throws(()=>I.buildGnb(I.parsePoints(bore).pts,I.GNB_DEFAULT),/Лоток/);
});
test('КК и НО. Изолированная обечайка не скрывает 491, связанная КК не попадает на план НО',()=>{
  const {I,api,S}=app();
  api.addSurvey('mixed.are',acRaw(['491','491..','4026','491','491..']));
  assert.deepEqual(Array.from(S.det.found,f=>f.net.id),['kk','no']);
  assert.deepEqual(Array.from(S.res.m.points,p=>p.n),[1,2,4,5]);
  const no=I.NETS.find(n=>n.id==='no');
  const points=c=>I.parsePoints(acRaw(c)).pts;
  for(const codes of [['4026','491..','491..','491','491..','65..'],['491','491..','4026..2','491','491..','65..']]){
    const p=points(codes), line=I.buildLine(p,no);
    assert.deepEqual(Array.from(line.points,q=>q.n),[4,5,6]);
    assert.equal(line.edges.length,2);
    assert.equal(I.detectNets(p).found.find(n=>n.net.id==='no').points,3);
  }
  assert.equal(I.detectNets(points(['491','491..','4026..'])).found.some(n=>n.net.id==='no'),false);
  const mixed=I.parsePoints([...acRaw(['4026','491..']),...acRaw(['491','491..'],1)]).pts;
  assert.deepEqual(Array.from(I.buildLine(mixed,no).points,p=>p.n),[1001,1002]);
  assert.ok(I.cableGroups(points(['4026','491..','65..'])).uncertain.size);
});
test('Авточекер. Все 19 групп, поля по назначению, цифровые и текстовые коды, без изменения КГС',()=>{
  const {api,I,S}=app();
  const examples=['4041','4091','дренаж','4051','4071','4061','воздухопровод','491','4021','волс','сигнализация','4026','478','тоннель','4028','коллектор','илопровод','4044','405','ковёр','эхз','фундаментздания','лэп'];
  const raw=acRaw(examples);
  api.addSurvey('all.are',raw);
  const before=JSON.stringify(S.parsed),r=I.precheck(S);
  assert.deepEqual([...new Set(r.groups.map(g=>I.checkTypes[g.id].group))].sort((a,b)=>a-b),Array.from({length:19},(_,i)=>i+1));
  assert.equal(new Set(r.groups.map(g=>g.id)).size,Object.keys(I.checkTypes).length);
  assert.equal(JSON.stringify(S.parsed),before);
  S.proj.audit={sections:{}};
  for(const g of r.groups){
    assert.ok(g.keys.length>=3,g.name);
    assert.ok(r.issues.some(x=>x.index===g.index&&x.rule==='Узлы по проекту'));
    S.proj.audit.sections[g.key]={values:{count:'0',pressure:'?',channel:'Канальная',voltage:10,high:0,low:5,flow:'Напорная'}};
  }
  const v=I.precheck(S);
  const issue=(id,re)=>v.issues.some(x=>x.level==='error'&&v.groups[x.index]?.id===id&&re.test(x.message));
  assert.ok(issue('gaz',/Давление/));assert.ok(issue('power',/35/));
  assert.ok(issue('tk',/отверстий/));assert.ok(issue('collector',/выше низа/));
  assert.ok(v.groups.find(g=>g.id==='no').keys.includes('stations'));
  assert.ok(v.groups.find(g=>g.id==='tep').keys.includes('channelType'));
  assert.ok(v.groups.find(g=>g.id==='kan').keys.includes('outer'));
  assert.equal(I.parsePoints(acRaw(['газопровод','.._верх200'])).pts[1].code,'4061');
  for(const [key,aliases] of I.FIELD_CODES)for(const txt of [key,...aliases.split(',')]){
    assert.equal(I.parsePoints(acRaw([txt])).rejected.length,0,txt);
  }
});
test('Авточекер. Самотёк только по связанным лоткам, сток в обе стороны, точные допуски и каталоги по номерам',()=>{
  const {api,I,S,root}=app();
  api.addSurvey('water.are',acRaw(['4051_лоток','4051.._лоток','4051.._низ']));
  assert.match(root.html,/auditHere/);
  const g=I.precheck(S).groups[0];
  const a={values:{flow:'Самотёк',direction:'По связям'},ich:'1 200 0 100,03\n2 200 10 100,131\n3 200 20 100,2',rd:'1;200;0,60;100,6\n2;200;10.61;100.1'};
  S.proj.audit={sections:{[g.key]:a}};
  const r=I.precheck(S);
  assert.ok(r.groups[0].keys.includes('inner')&&!r.groups[0].keys.includes('outer'));
  assert.equal(r.issues.filter(x=>x.rule==='Уклон').length,1);
  assert.match(r.issues.find(x=>x.rule==='Тип H').message,/т. 3/);
  assert.equal(r.issues.filter(x=>x.level==='error'&&x.rule.includes('КГС')).length,2);
  assert.ok(r.issues.some(x=>x.rule==='ИЧ ↔ КГС'&&x.message.includes('№2')));
  a.values.direction='Против связей';
  assert.equal(I.precheck(S).issues.filter(x=>x.rule==='Уклон').length,0);
  a.values.flow='Напорная';
  assert.equal(I.precheck(S).issues.filter(x=>x.rule==='ИЧ ↔ КГС'&&x.level==='error').length,0);
  const dup=I.checkCatalog('1 20 10 150\n1 20 10 150\n1 20 10 150\n2 12 13');
  assert.equal(dup.values.size,0);assert.equal(dup.errors.length,3);
  const p={x:0,y:0,H:0};
  assert.equal(I.checkPairs(p,{...p,x:.08,y:.06,H:.1},false,false).bad,false);
  assert.equal(I.checkPairs(p,{...p,x:.08,y:.07},false,false).bad,true);
  assert.equal(I.checkPairs(p,{...p,H:null},false,false).missing,true);
});
test('Авточекер. ZIP, проблемы геометрии, неизвестный код, отдельный журнал ГНБ и отчёт Excel',()=>{
  const {I,api,S}=app();
  const raw=acRaw(['9998','9998..','9998..9','799','bad']);raw[1].x=0;raw[2].H=null;
  api.addSurvey('test.are',raw);
  const r=I.precheck(S);
  for(const code of ['Связи','План','Длина','Высота','Назначение','Чтение'])assert.ok(r.issues.some(x=>x.rule===code),code);
  S.proj.audit={sections:{[r.groups[0].key]:{type:'vod',values:{method:'ГНБ'}}}};
  const pack=files=>({name:'set.zip',files:I.zipEntries(I.zip(files))});
  const bad=I.precheck(S,pack([['draft.DXF','text'],['journal.csv','x']]));
  assert.equal(bad.bores,1);
  assert.ok(bad.issues.some(x=>x.rule==='ГНБ · журнал'));
  assert.ok(bad.issues.some(x=>x.rule==='ZIP'&&x.level==='error'));
  assert.throws(()=>I.zipEntries(new Uint8Array(8)));
  const ok=I.precheck(S,pack([['file.PDF','text']]));
  assert.ok(!ok.issues.some(x=>x.rule==='ZIP'&&x.level==='error'));
  assert.equal(I.zipEntries(I.precheckWorkbook(S,ok)).filter(x=>x.name.includes('worksheets/sheet')).length,3);
});
test('Авточекер. Правки сохраняются по измерениям при смене выездов, новые точки не наследуют их',async()=>{
  const {I,api,S}=app();
  api.addSurvey('a.are',acRaw(['4041','4041..']));
  api.addSurvey('b.are',acRaw(['4091','4091..']));
  const g=I.precheck(S).groups[1];
  S.proj.audit={sections:{[g.key]:{type:'drain',values:{outer:210}}}};
  await api.saveJobNow();
  const id=S.job.id;await api.closeJob();await api.openJob(id);
  S.job.surveys[0].on=false;api.rebuild();api.compute();
  const after=I.precheck(S).groups[0];
  assert.equal(after.id,'drain');assert.equal(after.values.outer,210);
  S.job.surveys[1].raw[0].H+=1;api.rebuild();api.compute();
  assert.equal(I.precheck(S).groups[0].id,'vst');
});

test('Окно авточекера. Работа без построения, ввод параметров, фильтр, ZIP, скачивание отчёта, повторное открытие',async()=>{
  const {I,S,api,nodes,window}=app();
  api.addSurvey('a.are',acRaw(['4051_лоток','4051.._лоток']));
  const panel=nodes.get('auditDialog'),parts=new Map();
  panel.querySelector=id=>{
    if(!parts.has(id))parts.set(id,{scrollIntoView(){},checked:false,dataset:{}});
    return parts.get(id);
  };
  panel.showModal=()=>panel.open=true;
  panel.close=()=>{panel.open=false;panel.onclose();};
  nodes.get('auditHere').onclick();
  const part=id=>panel.querySelector('#ac'+id);
  assert.ok(panel.open);
  const set=(ac,value,tagName='SELECT')=>panel.oninput({target:{dataset:{ac},value,tagName}});
  set('flow','Самотёк');set('direction','По связям');
  assert.match(part('List').innerHTML,/Обратный уклон/);
  set('ich','1 200 0 100.04\n2 200 10 100.10','TEXTAREA');
  set('kgs','контроль 1','INPUT');
  part('Run').onclick();
  part('Filters').onclick({target:{closest:()=>({dataset:{level:'error'}})}});
  assert.match(part('List').innerHTML,/ΔH 0,040/);
  assert.doesNotMatch(part('List').innerHTML,/Обратный уклон/);
  await part('Zip').onchange({target:{files:[{name:'a.zip',size:256,arrayBuffer:async()=>I.zip([['x.dxf','a']])}]}});
  assert.match(part('List').innerHTML,/рабочий DXF/);
  part('Excel').onclick();
  assert.match(window.saved.name,/предпроверка ИЧ.xlsx/);
  assert.equal(I.zipEntries(window.saved.bytes).length,8);
  part('Close').onclick();assert.ok(!panel.open);
  await api.saveJobNow();
  const id=S.job.id;await api.closeJob();await api.openJob(id);
  assert.equal(S.proj.audit.kgs,'контроль 1');
  assert.equal(I.precheck(S).groups[0].values.flow,'Самотёк');
  assert.equal(I.precheck(S).counts.error,1);
  assert.ok(!JSON.stringify(S.proj).includes('x.dxf'));
});

const routeRaw=rows=>rows.map(([x,y,txt],i)=>({x,y,txt,H:100-i*.02,num:String(i+1)}));
const routeShape=code=>routeRaw([[0,0,code],[10,0,code+'..'],[40,0,code+'..'],[10,5,code+'..2']]);
test('По линиям. Все типы справочника, независимые номера, точная привязка узла, неизменные исходники',()=>{
  const {I}=app();
  for(const [id] of Object.entries(I.checkTypes)){
    let code=id==='pipe'?'4028':id==='kk'?'4026':I.NETS.find(n=>n.id===id).pipe;
    if(code.startsWith('net:'))code=I.FIELD_CODES.find(c=>c[3]===code)[0];
    const parsed=I.parsePoints(routeShape(code)),before=JSON.stringify(parsed);
    const m=I.splitRoutes({parsed,set:{},proj:{}});
    assert.equal(m.lines.length,2,id);
    assert.ok(m.lines.every(l=>l.net===id),id);
    const [main,spur]=m.lines;
    assert.equal(main.rows.map(r=>r.p.n).join(), '1,2,3',id);
    assert.equal(spur.rows.map(r=>r.p.n).join(),'2,4',id);
    assert.equal(spur.rows.map(r=>r.no).join(),'1,2',id);
    assert.equal(spur.rows[0].p,main.rows[spur.from.no-1].p);
    assert.equal(spur.rows[0].st,0);
    assert.equal(m.length,45);assert.equal(m.edgeCount,3);
    assert.equal(JSON.stringify(parsed),before);
  }
});
test('По линиям. Ветка от ветки, опоры, переход с плана к каталогу, экспорт отдельными слоями и файлами',()=>{
  const {S,I,nodes,root,window}=app();
  nodes.get('routeDemo').onclick();
  const m=I.splitRoutes(S);
  assert.equal(m.parts.length,1);assert.equal(m.lines.length,5);
  assert.equal(m.lines[0].rows.map(r=>r.p.n).join(),'1,2,3,4,5,6');
  assert.equal(m.lines.filter(l=>l.role==='К опоре').length,3);
  assert.equal(m.lines.at(-1).from.id,3);
  assert.equal(m.lines.at(-1).from.no,2);
  assert.match(root.html,/Л3\.1/);assert.match(root.html,/Л1\.3/);
  const old=S.view[2];nodes.get('zin').onclick();assert.ok(S.view[2]<old);
  nodes.get('route-3').onclick();
  assert.match(root.html,/Каталог · Л3/);assert.match(root.html,/от Л1 · т\. 3/);
  assert.equal(S.routeD.e.filter(e=>e.t==='T').map(e=>e.s).join(),'1,2,3,4');
  const bytes=id=>{nodes.get(id).onclick();return window.saved.bytes;};
  const text=id=>Buffer.from(bytes(id)).toString('latin1');
  assert.equal(text('rtDXF').split('LWPOLYLINE').length-1,5);
  assert.equal(text('rtSingleDXF').split('LWPOLYLINE').length-1,1);
  assert.equal(text('rtPDF').match(/\/Type \/Page\b/g).length,5);
  assert.equal(text('rtSinglePDF').match(/\/Type \/Page\b/g).length,1);
  assert.equal(I.zipEntries(bytes('rtExcel')).filter(x=>x.name.includes('worksheets/sheet')).length,6);
  assert.equal(I.zipEntries(bytes('rtZip')).filter(x=>x.name.endsWith('.dxf')).length,5);
  assert.equal(new Set(I.routeDrawing(m.lines).e.filter(e=>e.t==='P').map(e=>e.l)).size,5);
  assert.ok(I.precheck(S).issues.some(i=>i.rule==='Разбивка'&&i.message.includes('линий 5')));
  nodes.get('routesOpen').onclick();assert.ok(!S.set.splitRoutes);assert.equal(S.res.kind,'line');
});
test('По линиям. Выбор вручную запоминается у проекта, сохраняется после отключения другого выезда и сбрасывается',async()=>{
  const {I,api,S,nodes}=app();
  api.addSurvey('a.are',acRaw(['связь','связь..']));
  api.addSurvey('b.are',routeShape('4041'));
  assert.ok(!S.set.splitRoutes);assert.ok(!S.res);
  nodes.get('routesOpen').onclick();
  nodes.get('route-2').onclick();
  nodes.get('rtFrom').value='1004';nodes.get('rtTo').value='1003';nodes.get('rtApply').onclick();
  const main=()=>I.splitRoutes(S).parts.find(c=>c.id==='vod').main.rows.map(r=>r.p.n0).join();
  assert.equal(main(),'4,2,3');
  const id=S.job.id;await api.saveJobNow();await api.closeJob();await api.openJob(id);
  assert.equal(S.set.splitRoutes,true);assert.equal(main(),'4,2,3');
  S.job.surveys[0].on=false;api.rebuild();api.compute();api.render();
  assert.equal(main(),'4,2,3');
  nodes.get('rtFrom').value='4';nodes.get('rtTo').value='3';nodes.get('rtFlip').onclick();
  assert.equal(main(),'3,2,4');
  nodes.get('rtReset').onclick();assert.equal(main(),'1,2,3');
  nodes.get('routeBack').onclick();assert.ok(!S.set.splitRoutes);
  await api.closeJob();api.addSurvey('other.are',routeShape('478'));
  assert.ok(!S.set.splitRoutes);
});
test('По линиям. Вводы ТК в общий колодец, ветка на опору и переход через 4028',()=>{
  const {I,api,S,nodes}=app();
  const rows=[[0,0,'476'],[1,0,'478'],[19,0,'478..'],[20,0,'476'],[21,0,'478'],[30,0,'4028..'],[39,0,'478..'],[40,0,'476'],[20,1,'478'],[20,7,'478..'],[20,8,'65..']];
  api.addSurvey('tk.are',routeRaw(rows));
  nodes.get('routesOpen').onclick();
  const m=I.splitRoutes(S);
  assert.equal(m.lines.length,2);assert.equal(m.length,48);
  assert.equal(m.lines[0].rows.map(r=>r.p.n).join(),'1,2,3,4,5,6,7,8');
  assert.equal(m.lines[1].role,'К опоре');assert.equal(m.lines[1].from.no,4);
  assert.equal(m.lines[1].rows.map(r=>r.p.n).join(),'4,9,10,11');
  assert.equal(m.lines[1].net,'tk');
  assert.ok(m.warn.some(w=>w.includes('колодцев')));
});
test('По линиям. Не пропадают рёбра цикла, незаданные связи и пересечение разных сетей не создают веток',()=>{
  const {I}=app();
  const parsed=I.parsePoints(routeRaw([[0,0,'4051'],[10,0,'4051..'],[10,10,'4051..,1'],
      [4,-2,'4061'],[4,5,'4061..'],[4,4,'4051..5'],[13,14,'4051..98']]));
  const m=I.splitRoutes({parsed,proj:{},set:{}});
  assert.equal(m.parts.length,2);assert.equal(m.lines.length,3);assert.equal(m.edgeCount,4);
  assert.equal(m.isolated.length,2);
  const ring=m.lines.find(l=>l.to);
  assert.ok(ring.from&&ring.to);assert.equal(ring.rows.length,2);
  assert.ok(m.warn.some(w=>w.includes('Разные сети')));
  assert.ok(m.warn.some(w=>w.includes('..98')));
  assert.ok(Math.abs(m.length-27-Math.sqrt(200))<1e-8);
});
test('По линиям. Стыковка НО, сохранённый разрыв, смена типа участка и отсутствие связей',()=>{
  const {I,S,api,nodes,root}=app();
  api.openLineDemo();nodes.get('demoStage').onclick();nodes.get('routesOpen').onclick();
  const first=I.splitRoutes(S);
  assert.equal(first.length,40);assert.equal(first.lines[0].rows[2].p.sources.length,2);
  api.toggleLink(S.res.m,'1010.000,500.000','1020.000,500.000');
  const cut=I.splitRoutes(S);assert.equal(cut.length,30);assert.equal(cut.parts.length,2);
  api.addSurvey('isolated.are',acRaw(['4041','4041']));
  nodes.get('routesOpen').onclick();assert.match(root.html,/Нет связанных точек/);assert.ok(!nodes.has('rtDXF'));
  api.addSurvey('linked.are',acRaw(['4091','4091..']));
  const g=I.surveySections(S).groups.find(g=>g.id==='vst');
  S.proj.audit={sections:{[g.key]:{type:'drain'}}};
  assert.equal(I.splitRoutes(S).lines[0].net,'drain');
});
test('По линиям. Профиль трубы сохраняется, в PDF длинный ход продолжается без сброса номера',()=>{
  const {I,api,nodes,S}=app();
  const raw=acRaw(['4028',...Array(36).fill('4028..')]).map((p,i)=>({...p,num:String(19+i)}));
  api.addSurvey('pipe.are',raw);
  const model=JSON.stringify(S.res.m.pts);
  nodes.get('routesOpen').onclick();
  const m=I.splitRoutes(S);
  assert.equal(m.lines.length,1);assert.equal(m.lines[0].rows[16].no,17);
  assert.equal(m.lines[0].rows[16].p.n0,35);
  const bytes=I.routePdf(m.lines,'Пример');
  assert.equal(Buffer.from(bytes).toString('latin1').match(/\/Type \/Page\b/g).length,3);
  nodes.get('routeBack').onclick();
  assert.equal(JSON.stringify(S.res.m.pts),model);
});

test('Полный лист. Галочка по умолчанию снята, предпросмотр всех разделов, два формата архива и возврат к схемам',()=>{
  const {I,nodes,S,root,window}=app();
  nodes.get('routeDemo').onclick();
  const old=JSON.stringify(S.routeD.e), click=id=>nodes.get(id).onclick();
  assert.ok(!S.set.fullRouteSheets);assert.ok(!nodes.has('fs-profile'));
  nodes.get('rtFull').onchange({target:{checked:true}});
  assert.equal(S.routeId,1);
  assert.match(root.html,/ИСПОЛНИТЕЛЬНЫЙ ЧЕРТЁЖ/);
  const initial=S.view.join();
  for(const name of ['fs-map','fs-profile','fs-table']){
    click(name);assert.notEqual(S.view.join(),initial);click('zfit');assert.equal(S.view.join(),initial);
  }
  click('route-3');
  assert.match(root.html,/Точка 1 от Л1 · т\. 3/);
  assert.match(root.html,/ЛИСТ 3 \/ 5/);
  const bytes=id=>{click(id);return window.saved.bytes;};
  const pageCount=id=>Buffer.from(bytes(id)).toString('latin1').match(/\/Type \/Page\b/g).length;
  assert.equal(pageCount('rtSinglePDF'),1);assert.equal(pageCount('rtPDF'),5);
  const layerText=I.decode(bytes('rtSingleDXF'),true);
  for(const item of ['ИЧ_Штамп','ИЧ_Ведомость','ИЧ_Земля','ИЧ_Продольный_профиль','ИЧ_Контроль_XYH','ИЧ_NO_Л3'])assert.ok(layerText.includes(item),item);
  const list=id=>I.zipEntries(bytes(id)).map(x=>x.name);
  assert.equal(list('rtDXF').length,5);
  const set=list('rtZip');
  assert.equal(set.filter(x=>x.endsWith('.pdf')).length,5);
  assert.equal(set.filter(x=>x.endsWith('.dxf')).length,5);
  assert.ok(set.includes('Ведомости.xlsx'));
  assert.equal(list('rtExcel').filter(x=>x.includes('worksheets/sheet')).length,6);
  assert.ok(I.precheck(S).issues.some(i=>i.rule==='Лист Л1'));
  nodes.get('rtFull').onchange({target:{checked:false}});
  click('routeAll');assert.equal(JSON.stringify(S.routeD.e),old);
  assert.ok(!nodes.has('fs-map'));assert.equal(list('rtZip').length,7);
});
test('Полные листы всех видов сетей. По странице на линию, масштаб и истинные координаты, без случайных отметок земли',()=>{
  const {I,api,S}=app();
  let total=0;
  for(const id of Object.keys(I.checkTypes)){
    let code=id==='pipe'?'4028':id==='kk'?'4026':I.NETS.find(n=>n.id===id).pipe;
    if(code.startsWith('net:'))code=I.FIELD_CODES.find(c=>c[3]===code)[0];
    const raw=routeShape(code);
    S.parsed=I.parsePoints(raw);api.compute();
    const m=I.splitRoutes(S),pack=I.fullRoutes(S,m);
    assert.equal(pack.sheets.length,2,id);
    const pages=pack.sheets.map(I.buildRouteSheet);
    assert.equal(Buffer.from(I.fullRoutePDF(pages)).toString('latin1').match(/\/Type \/Page\b/g).length,2);
    for(const [i,page] of pages.entries()){
      const {D,lay}=page,s=pack.sheets[i];
      assert.ok(page.draft&&D.box.profile&&D.box.map&&D.box.table);
      assert.ok(s.rows.every(r=>r.ground==null&&r.depth==null),id);
      assert.equal(lay.mmPerUnit,1000/lay.scale);
      const path=D.e.find(e=>e.t==='P'&&e.l===I.routeLayer(s.l)).p;
      assert.deepEqual(structuredClone(path),Array.from(s.rows,({p})=>[p.x,p.y]));
      assert.equal(s.rows[0].no,1);assert.equal(s.rows[0].st,0);
      const text=I.decode(I.toDXF(D),true);
      assert.ok(text.includes('ИЧ_Ведомость')&&text.includes('ПРОДОЛЬНЫЙ ПРОФИЛЬ'));
      assert.ok(!/NaN|Infinity|undefined/.test(text),id);
      total++;
    }
  }
  assert.equal(total,Object.keys(I.checkTypes).length*2);
});
test('Полный лист. Ручная поправка одного узла действует на обе линии, сохраняется после перезапуска, КГС неизменна',async()=>{
  const {api,I,S,nodes,document,window}=app();
  api.addSurvey('a.are',routeShape('4041'));
  const original=JSON.stringify(S.parsed.pts),el=(i,k)=>({dataset:{elev:String(i),col:k}});
  const z=el(2,'z'),ground=el(2,'ground'),role=el(2,'role'),org={dataset:{stamp:'org'}};
  document.querySelectorAll=sel=>sel==='[data-elev]'?[z,ground,role]:sel==='[data-stamp]'?[org]:[];
  nodes.get('routesOpen').onclick();nodes.get('rtFull').onchange({target:{checked:true}});
  const set=(el,value)=>{el.value=value;el.oninput();};
  set(ground,'104,15');set(role,'axis');set(org,'Организация');set(z,'100.502');
  nodes.get('rtSingleDXF').onclick();
  assert.match(I.decode(window.saved.bytes,true),/100,502/);
  nodes.get('fsApply').onclick();
  const current=()=>I.fullRoutes(S,I.splitRoutes(S)).sheets;
  for(const r of [current()[0].rows[1],current()[1].rows[0]]){
    assert.equal(r.z,100.502);assert.equal(r.role,'axis');assert.equal(r.ground,104.15);
    assert.ok(Math.abs(r.depth-3.648)<.00001);
  }
  assert.equal(JSON.stringify(S.parsed.pts),original);
  const id=S.job.id;await api.saveJobNow();await api.closeJob();await api.openJob(id);
  assert.equal(S.set.fullRouteSheets,true);assert.equal(current()[1].rows[0].z,100.502);
  assert.equal(S.obj.org,'Организация');
  nodes.get('route-1').onclick();
  set(z,'1abc');assert.equal(current()[0].rows[1].z,null);
  set(z,'');set(role,'');set(ground,'');assert.equal(current()[0].rows[1].z,S.parsed.pts[1].H);
  nodes.get('routeBack').onclick();assert.ok(!nodes.has('rtFull'));
});
test('Полный лист. ГНБ из трубы использует поправки обычной модели и не меняет их при развороте',()=>{
  const {api,I,S,nodes}=app();
  api.addSurvey('pipe.are',acRaw(['4028','4028..','4028..']));
  const cfg=S.res.m.cfg;
  const options=S.proj.pipeOptions[S.res.keys[S.res.ci]];
  options.diameter=200;options.edits={'1':{h:'98.75',ground:'101.22',role:'bottom'}};
  api.compute();
  const old=JSON.stringify(S.res.m.pts);
  const m=I.splitRoutes(S),c=m.parts[0];I.chooseTrunk(S,c,c.to,c.from);
  const pts=I.fullRoutes(S,I.splitRoutes(S)).sheets[0].rows;
  assert.equal(pts[0].p.n,3);assert.equal(pts[1].z,98.95);
  assert.equal(pts[1].srcH,100.1);assert.equal(pts[1].ground,101.22);
  assert.equal(JSON.stringify(S.res.m.pts),old);
  assert.equal(cfg.diameter,200);
});
test('Полный лист. ГНБ по локатору не переносит условную землю из приямков, пропуски и люки не соединяются с трубой',()=>{
  const {api,I,S}=app();
  const raw=acRaw(['4028','4028..','4028..','4028..']).map((p,i)=>({...p,H:100,num:['1','2-1.50','3-2.00','4'][i]}));
  api.addSurvey('bore.are',raw);
  const rows=()=>I.fullRoutes(S,I.splitRoutes(S)).sheets[0].rows;
  assert.equal(rows()[0].ground,null);assert.equal(rows()[1].ground,100);
  assert.equal(rows()[1].z,98.55);assert.equal(rows()[1].depth,100-98.55);
  S.parsed=I.parsePoints(routeRaw([[0,0,'478'],[1,0,'478..'],[10,0,'476..'],[11,0,'478..'],[20,0,'478..']]));
  const tk=rows();assert.equal(tk[2].role,'well');assert.equal(tk[2].slope,null);
  assert.ok(!tk[2].link&&!tk[3].link&&tk[4].link);
  S.parsed=I.parsePoints(acRaw(['4051_лоток','4051.._лоток','4051.._лоток']));
  S.parsed.pts[1].H=null;
  assert.equal(rows()[0].role,'invert');
  assert.equal(rows()[1].z,null);assert.ok(!rows().slice(1).some(r=>r.link));
});
test('Полный лист. Длинная трасса с расширенной ведомостью остаётся одной страницей без обрезки',()=>{
  const {I,S}=app();
  S.parsed=I.parsePoints(acRaw(['4041',...Array(159).fill('4041..')]));
  const data=I.fullRoutes(S,I.splitRoutes(S)),page=I.buildRouteSheet(data.sheets[0]);
  assert.ok(page.lay.blocks>1);assert.equal(data.sheets[0].rows.length,160);
  const d=page.D,box=d.box.all;
  d.mark('check',0);
  assert.ok(d.box.check.every((n,i)=>i<2?n>=box[i]:n<=box[i]));
  assert.equal(Buffer.from(I.fullRoutePDF([page])).toString('latin1').match(/\/Type \/Page\b/g).length,1);
});

test('Колодцы ТК. Один общий узел на трёх линиях, включение листов и все выгрузки',()=>{
  const {I,S,nodes,window,root}=app(),click=id=>nodes.get(id).onclick();
  click('roomDemo');
  const data=I.fullRoutes(S,I.splitRoutes(S)),n=data.nodes[2];
  assert.equal(data.sheets.length,6);assert.equal(data.nodes.length,8);
  assert.equal(n.name,'ККС №3');assert.equal(n.ports.length,4);
  assert.equal(n.refs.join(), 'Л1 / т. 11,Л3 / т. 1,Л4 / т. 1');
  assert.equal(data.nodes.reduce((a,t)=>a+t.ports.length,0),17);
  assert.ok(data.nodes.every(t=>!t.issues.length&&t.section));
  assert.equal(data.sheets[2].rows[0].node,n);
  assert.equal(data.sheets[3].rows[0].node,n);
  assert.equal(data.sheets[0].rows[11].slope,null);
  assert.match(root.html,/Колодцы и камеры/);
  const el=I.buildRouteSheet(data.sheets[0]).D.e;
  for(const name of ['ИЧ_Камеры_профиль','ИЧ_Низ_блока','ИЧ_Вводы_профиль','ИЧ_Габариты'])assert.ok(el.some(e=>e.l===name),name);
  assert.equal(el.filter(e=>e.l==='ИЧ_Низ_блока'&&e.t==='L').length,15);
  click('roomView-3');assert.ok(S.routeD.e.some(e=>e.l==='ИЧ_Развёртки'));
  click('fs-profile');assert.ok(S.routeD.e.some(e=>e.l==='ИЧ_Камеры_профиль'));
  const bytes=id=>{click(id);return window.saved.bytes;};
  const pages=id=>Buffer.from(bytes(id)).toString('latin1').match(/\/Type \/Page\b/g).length;
  assert.equal(pages('rtPDF'),14);assert.equal(pages('rtSinglePDF'),5);
  const names=I.zipEntries(bytes('rtZip')).map(f=>f.name);
  for(const ext of ['pdf','dxf'])assert.equal(names.filter(s=>s.endsWith('.'+ext)).length,14);
  assert.equal(I.zipEntries(bytes('rtExcel')).filter(f=>f.name.includes('worksheets/sheet')).length,10);
  const toggle=nodes.get('fsRoomPages');toggle.checked=false;toggle.onchange();
  assert.equal(pages('rtPDF'),6);assert.equal(pages('rtSinglePDF'),1);
  assert.equal(I.zipEntries(bytes('rtDXF')).length,6);
});
test('Обмеры. Ошибки, смена направления, несовпадение отметок, отсутствие вымышленных габаритов',()=>{
  const {I,S,nodes}=app();nodes.get('roomDemo').onclick();
  const data=()=>I.fullRoutes(S,I.splitRoutes(S)),a=data(),n=a.nodes[2],f=n.cfg;
  const raw=JSON.stringify(S.raw),p=n.ports[0],cfg=f.ports[p.key];
  const m=a.model.parts[0];I.chooseTrunk(S,m,m.to,m.from);
  const refreshed=()=>data().nodes.find(t=>t.key===n.key);
  assert.equal(refreshed().ports.find(t=>t.neighbor===p.neighbor).top,p.top);
  assert.equal(refreshed().issues.length,0);
  f.floor=160;assert.equal(refreshed().section,false);
  assert.ok(I.precheck(S).issues.some(i=>i.rule.includes('ККС №3')&&i.level==='error'&&i.message.includes('порядок')));
  f.floor=n.floor;cfg.offset='20,5';
  assert.ok(refreshed().errors.some(e=>e.includes('вне грани')));
  delete cfg.offset;cfg.rows=3;
  assert.ok(refreshed().errors.some(e=>e.includes('неравномерные')));
  cfg.rows=2;f.ex=.1;f.angle=90;
  assert.equal(refreshed().plan,true);
  f.shape='circle';
  const circle=refreshed();
  assert.equal(circle.widths.length,1);assert.equal(circle.widths[0],Math.PI*circle.l);
  assert.ok(!/NaN|Infinity/.test(JSON.stringify(I.drawRoom(circle).D.e)));
  delete S.proj.rooms[n.key];
  const blank=refreshed();assert.equal(blank.L,null);assert.equal(blank.floor,null);
  assert.equal(blank.slab,null);assert.equal(blank.ports[0].top,null);assert.ok(!blank.section&&!blank.plan);
  assert.equal(JSON.stringify(S.raw),raw);
});
test('Колодцы в разных сетях. Коды горловины, неоднозначное дно, угол камеры и произвольная точка',()=>{
  const {I,S}=app();
  for(const [a,b] of [['4044','4041'],['4074','4071'],['4054','4051'],['4064','4061'],['4094','4091'],['4026','491'],['476','478']]){
    S.parsed=I.parsePoints(routeRaw([[0,0,a],[5,0,b+'..'],[12,0,a+'..'],[.01,0,'99'],[0,.01,'47_np'],[0,.02,'47_vp'],[.02,.01,'99']]));
    const pack=I.fullRoutes(S,I.splitRoutes(S));
    assert.equal(pack.nodes.length,2,a);const n=pack.nodes[0];
    assert.equal(n.rim,100);assert.equal(n.floor,null);assert.ok(n.warn.some(x=>x.includes('Неоднозначная')));
    assert.equal(n.slab,['4074','476'].includes(a)?99.92:null);
    assert.equal(n.roof,['4074','476'].includes(a)?99.9:null);
    assert.equal(n.ports.length,1);assert.equal(n.section,false);
    assert.ok(!I.buildRouteSheet(pack.sheets[0]).D.e.some(e=>e.l==='ИЧ_Камеры_профиль'));
  }
  S.parsed=I.parsePoints(routeRaw([[0,0,'404'],[4,0,'4041..'],[14,1,'4041..']]));
  const data=()=>I.fullRoutes(S,I.splitRoutes(S)),key=data().nodes[0].key;
  S.proj.rooms={[key]:{L:2,W:2,l:1.75,w:1.75}};
  assert.equal(data().nodes[0].rim,null);assert.equal(data().nodes[0].plan,false);
  S.proj.sheetPoints={[key]:{role:'well',z:'100,5'},[data().sheets[0].rows[2].key]:{role:'well',z:'100,3'}};
  assert.equal(data().nodes[0].plan,true);assert.equal(data().nodes.length,2);
});
test('Ввод у стенки. Соединение двух колодцев, разрыв без высот, проверка лотка и масштаба',()=>{
  const {I,S}=app();
  S.parsed=I.parsePoints(routeRaw([[0,0,'4054'],[20,0,'4054..']]));
  const pack=()=>I.fullRoutes(S,I.splitRoutes(S));
  S.proj.rooms={};S.set.roomScales={h:20,v:20};
  for(const n of pack().nodes)S.proj.rooms[n.key]={shape:'circle',L:2,l:1.7,floor:97,roof:99.6,slab:99.4,hatch:.7,
    ports:{[n.ports[0].key]:{mode:'invert',top:98.19,low:97.99,invert:98,diam:200,count:1,mat:'ПЭ',flow:n.id===1?'out':'in'}}};
  const first=pack(),sheet=first.sheets[0],rp=I.roomProfileData(sheet);
  assert.equal(rp.begin,-1);assert.equal(rp.end,21);
  const links=()=>I.buildRouteSheet(pack().sheets[0]).D.e.filter(e=>e.l==='ИЧ_Вводы_профиль').length;
  assert.equal(links(),7);
  assert.ok(I.buildRouteSheet(sheet).issues.some(e=>e.includes('Масштаб РД')));
  const port=first.nodes[0].ports[0].cfg;
  delete port.invert;assert.equal(links(),5);
  port.invert=99;assert.ok(pack().nodes[0].errors.some(e=>e.includes('лоток вне трубы')));
});
test('Обмеры. Ввод через интерфейс, ручная поправка и сохранение в проекте',async()=>{
  const {I,api,S,document,nodes}=app();
  api.addSurvey('a.are',routeRaw([[0,0,'476'],[4,1,'478.._2d110'],[9,1,'476..']]));
  const field={dataset:{node:'1',port:'0',k:'L'},value:'2,9'};
  const wall={dataset:{node:'1',port:'1',k:'offset'},value:'0,56'};
  const low={dataset:{elev:'2',col:'blockLow'},value:'99,76'};
  document.querySelectorAll=q=>q==='[data-node]'?[field,wall]:q==='[data-elev]'?[low]:[];
  nodes.get('routesOpen').onclick();nodes.get('rtFull').onchange({target:{checked:true}});
  field.oninput();wall.oninput();low.oninput();
  await api.saveJobNow();const id=S.job.id;await api.closeJob();await api.openJob(id);
  const data=I.fullRoutes(S,I.splitRoutes(S)),r=data.sheets[0].rows[1],n=data.nodes[0];
  assert.equal(n.L,2.9);assert.equal(n.cfg.confirmed,false);assert.equal(n.ports[0].offset,.56);
  assert.equal(r.blockLow,99.76);assert.equal(r.p.H,99.98);
  r.edit.blockLow='111';const bad=I.fullRoutes(S,I.splitRoutes(S)).sheets[0];
  assert.equal(bad.rows[1].blockLow,null);assert.ok(bad.issues.some(e=>e.includes('Проверьте низ блока')));
});
test('Камеры. Вершины, привязка граней, реальная площадь и защита от ошибок обмера',()=>{
  const {I,S,nodes}=app();nodes.get('roomDemo').onclick();
  const G=I.roomShapes, g=G.geometry('-3 -2; -3 2; 3 2; 3 -2; -3 -2','-2 -1; 2 -1;2 1; -2 1');
  assert.equal(g.area,24);assert.equal(g.widths.join(),'4,2,4,2');
  const east=G.ray(g,1,0);assert.equal(east.side,1);assert.equal(east.offset,1);assert.equal(east.d,2);
  assert.equal(G.place(g,east.side,east.offset).join(),'2,0');
  assert.throws(()=>G.geometry('0 0;1 1;1 0;0 1',''),/площадь|Самопересечение/);
  assert.throws(()=>G.geometry('-1 -1;1 -1;1 1;-1 1','-2 -2;2 -2;2 2;-2 2'),/Внутренний контур/);
  const a=I.fullRoutes(S,I.splitRoutes(S)),n=a.nodes[2];
  assert.equal(n.g.inner.length,8);assert.equal(n.widths.length,8);
  assert.equal(n.ports.map(t=>t.face).join(),'С7,С3,С1,С5');
  const p=I.roomProfileData(a.sheets[0]).items[2];assert.ok(Math.abs((p.hi-p.r.st)-1.195)<1e-6);
  assert.equal(n.g.area<2.39*1.3,true);
  const cfg={confirmed:true};G.apply(n,cfg,'9');
  assert.equal(cfg.type,'ККС-4-80');assert.equal(cfg.L,2.39);assert.equal(cfg.W,1.3);
  assert.equal(cfg.floor,undefined);assert.equal(cfg.l,undefined);assert.equal(cfg.confirmed,false);
  G.apply(n,cfg,'r1500');assert.equal(cfg.l,1.5);assert.equal(cfg.shape,'circle');
  n.cfg.inner='-1 -0,5; 1 -0,5; 1 0,5; -1 0,5';
  n.cfg.outer='-1 -1;1 1;1 0;0 1';
  const bad=I.fullRoutes(S,I.splitRoutes(S)).nodes[2];
  assert.equal(bad.plan,false);assert.equal(bad.section,false);assert.ok(bad.errors.length);
});
test('Разные коммуникации. Тепловой канал, лотки и колодцы, экспорт комплекта, сохранение привязок при развороте',()=>{
  const {I,S,nodes,window,root}=app();nodes.get('utilityDemo').onclick();
  const data=()=>I.fullRoutes(S,I.splitRoutes(S));
  const pkg=data(),heat=pkg.sheets[0],d=pkg.ducts[0];
  assert.equal(pkg.nodes.length,8);assert.equal(pkg.ducts.length,1);
  assert.equal(pkg.nodes.filter(n=>n.round).length,3);assert.equal(pkg.nodes[7].g.inner.length,6);
  assert.ok(pkg.nodes.every(n=>n.issues.length===0));
  assert.equal(pkg.nodes[4].ports[0].mode,'invert');assert.equal(pkg.nodes[2].ports[0].mode,'top');
  assert.equal(d.issues.length,0);assert.equal(d.stations[0].st,2);assert.equal(d.stations.at(-1).st,27.75);
  assert.ok(Math.abs(d.stations[1].ceil-130.76)<.00001);
  assert.ok(Math.abs(d.stations[1].floor-129.56)<.00001);
  assert.ok(Math.abs(d.stations[1].bottom-129.36)<.00001);
  const page=I.buildRouteSheet(heat).D.e;
  assert.equal(page.filter(e=>e.l==='ИЧ_Канал_профиль').length,20);
  assert.ok(page.some(e=>e.l==='ИЧ_Канал_план'));
  assert.ok(!page.some(e=>e.l==='ИЧ_Продольный_профиль'&&e.t==='L'));
  assert.match(root.html,/Каналы теплосети/);
  nodes.get('seeHeat-1').onclick();
  assert.equal(S.routeD.e.filter(e=>e.l==='ИЧ_Канал_разрез'&&e.t==='C').length,4);
  nodes.get('rtPDF').onclick();
  assert.equal(Buffer.from(window.saved.bytes).toString('latin1').match(/\/Type \/Page\b/g).length,13);
  nodes.get('rtZip').onclick();
  const list=I.zipEntries(window.saved.bytes).map(e=>e.name);
  assert.ok(list.some(v=>v.startsWith('Канал_Л1_К1')&&v.endsWith('.dxf')));
  assert.equal(list.length,27);
  const part=pkg.model.parts[0];I.chooseTrunk(S,part,part.to,part.from);
  const back=data().ducts[0];
  assert.equal(back.key,d.key);assert.equal(back.reversed,true);
  assert.equal(back.stations[0].roof,d.stations.at(-1).roof);
  assert.ok(Math.abs(back.pipes[0].x-1.32)<.0001);
  d.cfg.pipes='Т1 219 60 0,48 0,55\nТ2 200 30 0,5 0,55';
  assert.ok(data().ducts[0].issues.some(t=>t.includes('Пересечение')));
  delete d.cfg.roofs[d.rows[1].key];
  assert.ok(data().ducts[0].issues.some(t=>t.includes('Нет верха')));
  d.cfg.enabled=false;
  assert.equal(data().ducts.length,0);
  assert.ok(!I.buildRouteSheet(data().sheets[0]).D.e.some(e=>e.l==='ИЧ_Канал_профиль'));
});
test('Камеры. Смещение люков, хорда разреза и отдельные высоты арматуры',()=>{
  const {I,S,nodes}=app();nodes.get('complexDemo').onclick();
  const data=()=>I.fullRoutes(S,I.splitRoutes(S)),pkg=data(),n=pkg.nodes[0];
  assert.equal(pkg.nodes.length,4);assert.equal(n.lids.length,3);assert.equal(n.devices.length,2);
  assert.equal(n.issues.length,0);assert.equal(n.lids[1].Y,1841.08);assert.equal(n.lids[1].X,930);
  assert.equal(I.equipment.cuts(n,0,1.8).length,1);assert.equal(I.equipment.cuts(n,Math.PI,1.8).length,0);
  const page=I.buildRouteSheet(pkg.sheets[0]).D.e;
  assert.equal(page.filter(e=>e.l==='ИЧ_Люки').length,5);
  assert.equal(page.filter(e=>e.l==='ИЧ_Камеры_профиль'&&e.weight===.54).length,4);
  const f=n.cfg.lids[0];f.v=.24;
  const [cut]=I.equipment.cuts(data().nodes[0],0,1.8);
  assert.ok(Math.abs(cut.right-cut.left-.64)<1e-8);
  f.X=930.92;f.Y=1840;n.cfg.angle=90;
  const h=data().nodes[0].lids[1];assert.ok(Math.abs(h.u-.92)<1e-7&&Math.abs(h.v)<1e-7);
  delete f.X;assert.ok(data().nodes[0].warn.some(x=>x.includes('обе координаты')));
  assert.equal(S.raw.length,12);
});
test('Камеры. Пересечения горловин, грани и недопустимые отметки арматуры',()=>{
  const {I,S,nodes}=app();nodes.get('complexDemo').onclick();
  const get=()=>I.fullRoutes(S,I.splitRoutes(S)).nodes[0],cfg=get().cfg;
  cfg.lids[0].u=.12;cfg.lids[1].v=1.3;cfg.devices[0].z=142;cfg.devices[1].u=1.75;
  const n=get();
  for(const key of ['пересечение','внутренний контур','ось вне','монтажная длина'])assert.ok(n.errors.some(x=>x.includes(key)),key);
  assert.equal(I.equipment.cuts(n,0,1.8).length,0);
  assert.ok(I.precheck(S).issues.some(a=>a.level==='error'));
  assert.ok(I.equipment.draw(n).draft);
});
test('Каналы. Грани, плавное изменение по расстоянию и обе стороны ступени при смене направления',()=>{
  const {I,S,nodes}=app();nodes.get('complexDemo').onclick();
  const data=()=>I.fullRoutes(S,I.splitRoutes(S)),pkg=data(),d=pkg.ducts[0];
  assert.equal(d.issues.length,0);assert.equal(d.sections.length,3);assert.equal(d.trace.length,7);
  assert.equal(d.trace[0].sec.code,'К1.1');assert.equal(d.trace[1].sec.W,2.62);assert.equal(d.trace[2].sec.W,2.76);
  const [a,b]=d.trace.slice(4,6);
  assert.ok(b.jump&&b.st===a.st&&b.slope==null);
  assert.ok(Math.abs(b.floor-a.floor-.25)<1e-7);
  assert.equal(a.sec.cells.length,2);assert.equal(b.sec.cells.length,1);
  const e=I.buildRouteSheet(pkg.sheets[0]).D.e;
  assert.equal(e.filter(q=>q.l==='ИЧ_Сечения'&&q.t==='T').length,3);
  assert.ok(e.some(q=>q.l==='ИЧ_Канал_профиль'&&q.p[0][0]===q.p[1][0]&&q.p[0][1]!==q.p[1][1]));
  assert.equal(I.drawRoom(pkg.nodes[0]).D.e.filter(q=>q.l==='ИЧ_Перегородки').length,2);
  const part=pkg.model.parts[0];I.chooseTrunk(S,part,part.to,part.from);
  const back=data(),rev=back.ducts[0];
  assert.equal(rev.issues.length,0);assert.equal(rev.trace[1].sec.code,'К1.3');assert.equal(rev.trace[2].sec.code,'К1.2');
  for(const [i,t] of d.trace.entries()){
    const u=rev.trace.at(-i-1);
    assert.ok(Math.abs(t.st+u.st-30)<1e-7);
    assert.ok(Math.abs(t.bottom-u.bottom)<1e-7);
    assert.ok(Math.abs(t.sec.pipes[0].x+u.sec.pipes[0].x-t.sec.w)<1e-6);
  }
  assert.equal(rev.trace.at(-1).sec.pipes[0].cell,2);
  const first=back.nodes.find(n=>n.key===pkg.nodes[0].key);
  assert.ok(Math.abs(first.ports[0].ribs[0][0]-.9)<1e-6);
});
test('Каналы. Запрет выдуманной перегородки и контроль изоляции в своей секции',()=>{
  const {I,S,nodes}=app();nodes.get('complexDemo').onclick();
  const read=()=>I.fullRoutes(S,I.splitRoutes(S)),d=read().ducts[0],f=d.sections[2].f;
  f.mode='linear';
  const p=read();
  assert.ok(p.ducts[0].issues.some(t=>t.includes('плавного перехода')));
  assert.equal(p.ducts[0].trace[4].join,false);
  assert.ok(I.buildRouteSheet(p.sheets[0]).D.e.every(q=>q.l!=='ИЧ_Канал_план'||!(q.p[0][0]===1859&&q.p[1][0]===1865)));
  f.mode='step';d.cfg.pipes='Т1 219 60 1,03 0,55 1';
  assert.ok(read().ducts[0].issues.some(t=>t.includes('перегородку')));
  d.cfg.cells='1 0,2 0,7 0,2 0,4';d.cfg.W=3;d.cfg.pipes='Т3 110 20 0,2 0,3 3';
  assert.equal(read().ducts[0].sections[0].pipes[0].cell,3);
  d.cfg.cells='1 0,2';
  assert.equal(read().ducts[0].sections[0].valid,false);
  assert.ok(I.heat.pages(read().ducts[0]).every(p=>p.draft));
});
test('Редактор. Создание, ввод и удаление люков, арматуры и сечений по устойчивым ключам',()=>{
  const {I,S,nodes,document}=app();nodes.get('complexDemo').onclick();
  const data=()=>I.fullRoutes(S,I.splitRoutes(S)),p=data(),d=p.ducts[0],n=p.nodes[0];
  let dirty=0;
  const update=()=>dirty++,noop=()=>{};
  for(const set of ['lids','devices']){
    const make=dataset=>({dataset:{kit:1,set,index:'2',...dataset}});
    const add=make({action:'add'}),edit=make({col:'name'}),del=make({action:'delete'});
    document.querySelectorAll=q=>q==='[data-kit]'?[add,edit,del]:[];
    I.equipment.bind(S,p,update,noop,noop);
    add.onclick();edit.value='АБ';edit.oninput();
    assert.equal(data().nodes[0].cfg[set].at(-1).name,'АБ');
    assert.equal(n.cfg.confirmed,false);del.onclick();assert.equal(n.cfg[set].length,2);
  }
  const add={dataset:{duct:1,station:2}},edit={dataset:{heat:1,section:2,col:'W'},value:'3,15'};
  document.querySelectorAll=q=>q==='[data-duct]'?[add]:q==='[data-heat]'?[edit]:[];
  I.heat.bind(S,p.sheets[0],update,noop,noop);add.onclick();edit.oninput();
  assert.equal(data().ducts[0].sections[1].W,3.15);assert.equal(d.cfg.confirmed,false);
  add.dataset.remove='1';I.heat.bind(S,data().sheets[0],update,noop,noop);add.onclick();
  assert.equal(data().ducts[0].sections.length,3);assert.equal(dirty,9);
});
test('Полный комплект. Обзор узлов, приложения, три сечения, общий PDF и ZIP',()=>{
  const {I,S,nodes,window,root,api}=app();nodes.get('complexDemo').onclick();
  assert.match(root.html,/Добавить люк/);assert.match(root.html,/Плавно от предыдущего/);
  nodes.get('kitView-1').onclick();assert.ok(S.routeD.e.some(e=>e.l==='ИЧ_Арматура'));
  nodes.get('seeHeat-1-2').onclick();assert.ok(S.routeD.e.some(e=>e.l==='ИЧ_Канал_разрез'));
  const count=()=>{nodes.get('rtPDF').onclick();return Buffer.from(window.saved.bytes).toString('latin1').match(/\/Type \/Page\b/g).length;};
  assert.equal(count(),13);nodes.get('rtZip').onclick();
  const list=I.zipEntries(window.saved.bytes).map(e=>e.name);
  assert.equal(list.length,27);assert.equal(list.filter(t=>t.startsWith('Оборудование_')).length,8);
  assert.equal(list.filter(t=>t.startsWith('Канал_')).length,6);
  S.set.roomDetails=false;api.render();assert.equal(count(),5);
});
