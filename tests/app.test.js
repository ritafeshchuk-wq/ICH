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
  assert.deepEqual(Array.from(m.pts,p=>p.top),[10.2,9,8.1,9.7]);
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
