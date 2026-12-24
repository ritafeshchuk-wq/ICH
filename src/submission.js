/* ИЧ 1.2. Отдельная подготовка НО/ЭС. Файлы не покидают браузер. */
(function(){
'use strict';
const I=window.ICH, esc=I.esc, limit=1e-8;
function rules(date){
  if(!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||
    new Date(date).toISOString().slice(0,10)!==date)throw Error('Укажите дату подачи.');
  return {date, separate:date<'2027-01-19'};
}
function compareLimits(control){
  const missing=[],office=[],standard=[];
  for(const row of control){
    if(!Number.isFinite(row.d)||!Number.isFinite(row.dh))missing.push(row.pk);
    if(row.d>0.1+limit||Math.abs(row.dh)>0.1+limit)office.push(row.pk);
    if(row.d>0.5+limit||Math.abs(row.dh)>0.1+limit)standard.push(row.pk);
  }
  return {office,standard,missing};
}
// Проверяем каждую подпись после обрезки по рамке, отдельно от непечатаемых точек DXF.
function missingLabels(m,pages){
  const marks=new Map(), nums=new Set(), L=I.NO_LAYERS;
  for(const {D} of pages)for(const e of D.e){
    if(e.geo||e.t!=='T'||!e.pk)continue;
    if(e.l===L.otm)marks.set(e.pk,e.s);
    if(e.l===L.pk&&e.s===String(e.pk))nums.add(e.pk);
  }
  return m.pickets.filter(p=>!nums.has(p.pk)||p.code!==m.net.pole&&
    (!Number.isFinite(p.H)||marks.get(p.pk)!==I.fnum(p.H))).map(p=>p.pk);
}
function prepare(S){
  const r=S.res;
  if(r?.kind!=='line'||r.m.net.id!=='no')throw Error('Для сдачи выберите НО или ЭС.');
  const {m,check:c}=r, o=r.options, errors=[], notes=[], plans=[];
  const limits=compareLimits(c.control), net=/электроснабжения/.test(o.kind)?'ЭС':'НО';
  const fail=(when,msg)=>{if(when)errors.push(msg);};
  fail(S.demo,'Учебный пример. Для выпуска откройте съёмку объекта.');
  fail(!m.edges.length,'Нет связанных участков трассы.');
  fail(!S.geo?.G,'Откройте геоподоснову МГГТ.');
  fail(!c.rd||!c.segs.length,'Загрузите РД и выберите ось трассы.');
  fail(!c.control.length||limits.missing.length,'Нет полной проверки высот и координат по исходным выездам.');
  fail(limits.office.length,'ИЧ и съёмка расходятся более чем на 10 см. ПК '+limits.office.join(', ')+'.');
  fail(c.excess.length||c.unseen.length,'Отклонение от РД либо разрыв оси. Проверьте проект и пересогласование.');
  fail(c.rows.some(t=>!t.q||t.amb||!Number.isFinite(t.dh)||!Number.isFinite(t.d)),'Нет однозначной пары или H в РД. Уточните привязку на вкладке «Контроль».');
  fail(c.pending.length,'Не сопоставлены опоры РД ('+c.pending.length+').');
  fail(c.rest?.length,'Остаток выбранных осей без съёмки — '+I.fnum(I.uniqueLength(c.rest))+' м. Дополните выезд или выберите РД согласованного участка.');
  fail(!o.kind||!/(освещения|электроснабжения)/.test(o.kind),'Укажите НО или ЭС в штампе.');
  fail(!m.pickets.length||m.pickets.some(p=>![p.x,p.y,p.H].every(Number.isFinite)),'Для всех пикетов нужны X, Y, H.');
  fail(m.poles.length&&!String(o.spec||'').trim(),'Добавьте спецификацию опор и светильников.');
  fail(!Number.isSafeInteger(+o.ncab)||+o.ncab<1,'Укажите число кабелей.');
  const fields={object:'объект',ks:'№ КС',org:'организация',device:'прибор',projNo:'№ проекта',author:'составитель',cable:'марка кабеля',designer:'проектировщик'};
  const blank=Object.keys(fields).filter(k=>!String(o[k]||'').trim());
  if(blank.length)errors.push('Заполните реквизиты — '+blank.map(k=>fields[k]).join(', ')+'.');
  fail(![1,2,3].some(n=>String(o['post'+n]||'').trim()&&String(o['name'+n]||'').trim()),'Нужны должность и фамилия подписанта.');
  // Пересоздаём все планы с обязательными обозначениями независимо от настроек редактора.
  const append=I.appendices(m,o,r.sheets.length+1), geo={G:S.geo?.G};
  const options={...o,marks:true,nums:true,dims:true,bySurvey:false,releaseCount:r.sheets.length+append.length};
  const issue=t=>{
    if(/^(Для ситуационного плана мало|Несвязанных частей трассы|Проверьте необходимость спецификации|Единственный слой|Не все выезды включены)/.test(t))notes.push(t);
    else errors.push(t);
  };
  for(const t of r.warn)if(!r.D.warnings.includes(t)&&!t.startsWith('Для выпуска проверьте видимость')&&
    !t.startsWith('Учебный пример')&&!t.startsWith('Заполните данные объекта')&&!t.startsWith('Укажите подписантов'))issue(t);
  if(geo.G&&m.edges.length)for(const lay of r.sheets){
    const D=I.makeSheetNO(m,lay,options,geo);
    fail(!D.geoN,'Лист '+lay.page+' без геоподосновы.');
    for(const t of D.warnings)issue(t);
    const [x0,y0,x1,y1]=lay.win;
    D.auditPoints=m.points.filter(p=>p.x>=x0&&p.x<=x1&&p.y>=y0&&p.y<=y1);
    for(const msg of I.checkSheet(I.toDXF(D),m,lay))errors.push('Лист '+lay.page+' — '+msg);
    plans.push({D,lay});
  }
  const lost=missingLabels(m,plans);
  if(plans.length&&lost.length)errors.push('На плане нет номера или отметки. ПК '+lost.join(', ')+'.');
  const pages=plans.concat(append);
  if(S.demo||errors.length)for(const {D,lay} of pages)
    D.text('Черновик',S.demo?'УЧЕБНЫЙ ПРИМЕР':'НА ПРОВЕРКУ',lay.X0+lay.W/4,lay.Y0+lay.H/4,4,30,1,1);
  return {errors:[...new Set(errors)],notes:[...new Set(notes)],limits,pages,net,plans:plans.length};
}
// Минимальная структурная проверка внешних PDF. ЭП и содержание проверяются вне программы.
function checkPDF(bytes){
  const read=b=>new TextDecoder('latin1').decode(b);
  if(!(bytes instanceof Uint8Array)||!/^%PDF-\d\.\d/.test(read(bytes.slice(0,9))))
    throw Error('Ожидается настоящий PDF, проверьте тип файла.');
  const tail=read(bytes.slice(-4096)).match(/startxref\s+(\d+)\s+%%EOF\s*$/);
  if(!tail||!/^(xref\b|\d+\s+\d+\s+obj\b)/.test(read(bytes.slice(+tail[1],+tail[1]+48))))
    throw Error('Повреждена структура PDF. Откройте исходный файл и проверьте сохранение.');
}
function pack(run,opts){
  if(run.errors.length)throw Error(run.errors[0]);
  const rule=rules(opts.date);
  if(!opts.scope?.trim()||!opts.conclusion?.trim()||!opts.kgs?.trim())throw Error('Укажите участок, техзаключение и КГС.');
  if(!['package','stamps','signed'].includes(opts.method))throw Error('Выберите способ подписания.');
  if(!opts.checked||!opts.approved)throw Error('Завершите проверку документов и согласований.');
  if(!['attached','included','na'].includes(opts.profile)||opts.profile==='attached'&&!opts.extra)
    throw Error('Укажите, как учтён продольный профиль.');
  if(opts.profile==='included'&&!opts.external)throw Error('Загрузите итоговый PDF с профилем.');
  if(opts.profile==='na'&&!opts.reason?.trim())throw Error('Укажите основание, по которому профиль не требуется.');
  if(opts.method!=='package'&&!opts.external)throw Error('Нужен проверенный экземпляр ИЧ с подписями или штампами.');
  if(rule.separate&&!opts.catalog)throw Error('Скачайте отдельный каталог для этой даты.');
  if(opts.bore&&!opts.protocol)throw Error('Подготовьте отдельный протокол ГНБ.');
  const docs=[['ИЧ_'+run.net+'.pdf',opts.external||opts.pdf]];
  if(opts.extra)docs.push(['Приложение_'+run.net+'.pdf',opts.extra]);
  for(const [,bytes] of docs)checkPDF(bytes);
  if(docs.reduce((a,[,bytes])=>a+bytes.length,0)>0xff000000)throw Error('Превышен размер обычного ZIP.');
  return I.zip(docs);
}
Object.assign(I,{submissionRules:rules,submissionLimits:compareLimits,missingLabels,prepareSubmission:prepare,packSubmission:pack,checkPDF});

function submissionDialog(S,{save,download,base}){
  const run=prepare(S), r=S.res, proj=S.proj, draft=!!run.errors.length;
  const dialog=document.createElement('dialog');
  dialog.id='submission';
  const date=new Date(Date.now()+3*3600000).toISOString().slice(0,10);
  const old=proj.releaseFields||{}, file=base.replace(/[\\/:*?"<>|]/g,'_')+' — '+run.net;
  const li=items=>'<ul>'+items.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>';
  const list=a=>a.length?'Вне допуска — ПК '+esc(a.join(', ')):run.limits.missing.length||!r.check.control.length?'Проверено не всё':'Превышений нет';
  const row=(id,label,hint)=>'<label class="fld">'+label+'<input id="'+id+'" maxlength="150" value="'+esc(String(old[id]||''))+'" placeholder="'+hint+'"></label>';
  const ack=(id,label)=>'<label class="chk"><input type="checkbox" id="'+id+'">'+label+'</label>';
  const pdfInput=(id,label)=>'<label class="fld">'+label+'<input type="file" id="'+id+'" accept=".pdf,application/pdf"></label>';
  const preflight=run.errors.length?'<div class="stop"><strong>Выпуск остановлен</strong>'+li(run.errors)+'</div>':'<div class="pass">Автоматические проверки ИЧ пройдены. Проверьте документы и согласования.</div>';
  dialog.innerHTML='<header><div><h2>Сдача МГГТ</h2><p>'+run.net+' · '+I.fnum(r.m.trench)+' м · пикетов '+r.m.pickets.length+' · листов PDF '+run.pages.length+'</p></div><button id="leaveIssue" class="btn">Закрыть</button></header>'+
    '<div class="issue-grid"><section><h3>1. Проверка чертежа</h3>'+preflight+
    (run.notes.length?'<div class="attention">Проверить вручную'+li(run.notes)+'</div>':'')+
    '<p><b>РД и исходные выезды</b><br>60 см по плану и H. Отклонений по точкам — '+r.check.excess.length+'. Непроверенных H — '+r.check.rows.filter(t=>t.dh==null).length+'.</p>'+
    '<p><b>ИЧ и исходные выезды</b><br>Внутренний предел 10 / 10 см. '+list(run.limits.office)+'<br>Для подземного кабеля по СП 11-104-97, п. 6.45, план / H — 50 / 10 см. '+list(run.limits.standard)+'</p>'+
    '<p class="fine">Расчёт использует загруженные выезды. Полноту официальной КГС подтвердите по документам. Отклонения от проекта требуют проверки и при необходимости пересогласования.</p>'+
    '<h3>2. Листы и приложения</h3><p>Планы 1∶500 с видимыми отметками, каталог координат и ведомость участков. Настройки рабочего DXF сохраняются.</p>'+
    '<div class="row"><button id="issuePDF" class="btn primary">'+(draft?'Скачать черновик PDF':'PDF для согласования')+'</button><button id="issueCat" class="btn">Каталог XLSX</button></div>'+
    '<p class="fine">Проверьте видимость точек и разрезов в PDF. При печати в масштабе 100% длина 50 м на плане равна 100 мм.</p><div id="pdfResult" role="status"></div></section>'+
    '<section><h3>3. Документы для подачи</h3><label class="fld">Дата подачи по Москве<input type="date" id="issueDate" value="'+date+'"></label><p class="fine" id="ruleHint"></p>'+
    row('scope','Границы участка','От … до …')+row('kgs','Реквизиты КГС','Номер и дата')+row('conclusion','Заключение по этой редакции РД','Номер и дата')+
    '<label class="fld">Продольный профиль<select id="profileMode"><option value="">Выберите вариант</option><option value="attached">Отдельный PDF</option><option value="included">В итоговом PDF от организаций</option><option value="na">Не требуется по условиям объекта</option></select></label>'+
    '<div id="reasonRow" hidden>'+row('reason','Основание','Требование получателя или ссылка на документ')+'</div>'+
    pdfInput('extraPdf','Приложение PDF с профилем, пересечениями или деталями')+
    ack('hasBore','Есть переход ГНБ')+'<div id="protocolRow" hidden>'+ack('protocolOK','Протокол CSV, XLS или XLSX проверен по журналу и подготовлен отдельно.')+'</div>'+
    '<h3>4. Согласование и ZIP</h3><label class="fld">Способ оформления<select id="signMode"><option value="package">Собрать ZIP для подписания пакета</option><option value="signed">PDF с ЭП обеих организаций</option><option value="stamps">PDF со сканами штампов обеих организаций</option></select></label>'+
    '<div id="finalRow" hidden>'+pdfInput('finalPdf','Проверенный итоговый ИЧ в PDF')+'</div>'+
    '<p id="methodHint" class="fine"></p>'+
    ack('dataOK','Сверены границы, МСК Москвы, система высот, полнота КГС, РД с заключением и замечания по листам.')+
    ack('docsOK','Сверены все страницы, профиль, сведения о сети и согласования. Загруженные документы относятся к этой версии.')+
    '<p id="zipHint" class="attention" role="status"></p><button id="issueZip" class="btn primary" disabled>Собрать ZIP</button><div id="issueResult" role="status"></div></section></div>'+
    '<section class="issue-history"><h3>Журнал выпусков этого объекта</h3><p class="fine">Файлы сохраняйте отдельно. Код проверки, заявку и решение вносите вручную по ответу сервиса. ИЧ ничего не отправляет.</p><div id="historyRows"></div></section>';
  document.body.appendChild(dialog);
  const $=id=>dialog.querySelector('#'+id), value=id=>$(id).value.trim();
  let pdf=null,catalog=false,busy=false;
  const result=(id,msg,bad=false)=>{const a=$(id);a.textContent=msg;a.className=bad?'stop':'pass';};
  function pdfData(){
    if(!run.plans)throw Error('Для черновика нужна геоподоснова и связанная трасса.');
    if(run.limits.office.length)throw Error('Сначала устраните превышение 10 см относительно исходных выездов.');
    if(!pdf){const data=I.pdfNO(run.pages);checkPDF(data);pdf=data;}
    return pdf;
  }
  function history(){
    const log=Array.isArray(proj.releases)?proj.releases:[];
    $('historyRows').innerHTML=log.length?log.slice().reverse().map((entry,i)=>{
      const index=log.length-i-1;
      const field=(k,label)=>'<label class="fld">'+label+'<input maxlength="180" data-entry="'+index+'" data-key="'+k+'" value="'+esc(String(entry[k]||''))+'"></label>';
      return '<details><summary>'+esc(entry.date+' · '+entry.scope+' · '+entry.name)+'</summary>'+
        '<p>'+esc(entry.kgs+' / '+entry.conclusion)+'</p><p class="fine">SHA-256 архива '+esc(entry.hash)+'</p><div class="issue-log">'+field('code','Код проверки')+field('request','Заявка')+field('decision','Решение или замечания')+'</div></details>';
    }).join(''):'<p>Выпусков пока нет.</p>';
    $('historyRows').querySelectorAll('input').forEach(el=>el.oninput=()=>{log[+el.dataset.entry][el.dataset.key]=el.value;save();});
  }
  function refresh(){
    let rule;
    try{rule=rules(value('issueDate'));}catch{}
    $('ruleHint').textContent=!rule?'Укажите дату подачи.':rule.separate?'До 19.01.2027 скачайте также отдельный каталог. Передайте его вне ZIP с ИЧ.':'С 19.01.2027 каталог включён в ИЧ. Уточните поля формы при подаче. 806-ПП в редакции 2352-ПП.';
    const profile=value('profileMode'), method=value('signMode'), bore=$('hasBore').checked;
    $('protocolRow').hidden=!bore;
    $('reasonRow').hidden=profile!=='na';
    $('finalRow').hidden=method==='package'&&profile!=='included';
    $('methodHint').textContent=method==='package'?'После сборки подпишите архив у строительной и эксплуатирующей организаций. Изменять подписанный архив нельзя.':
      'Проверьте обе организации во всех документах. Программа проверяет структуру PDF. Действительность ЭП проверяется внешним средством, штампы — вручную. Учитывайте требования к ЭП пакета и заявления.';
    const need=draft?'Устраните замечания в первом разделе.':!rule?'Выберите дату.':!pdf?'Скачайте и просмотрите PDF для согласования.':
      rule.separate&&!catalog?'Скачайте отдельный каталог координат.':!value('scope')||!value('conclusion')||!value('kgs')?'Заполните участок, КГС и заключение.':
      !profile?'Укажите вариант профиля.':profile==='attached'&&!$('extraPdf').files.length?'Приложите профиль в PDF.':
      profile==='na'&&!value('reason')?'Укажите основание для выпуска без профиля.':
      bore&&!$('protocolOK').checked?'Подтвердите проверку отдельного протокола бурения.':
      !$('finalRow').hidden&&!$('finalPdf').files.length?'Выберите итоговый PDF.':
      !$('dataOK').checked||!$('docsOK').checked?'Подтвердите проверку исходных данных и документов.':'';
    $('zipHint').textContent=need||'В архив войдут только PDF. Рабочие материалы и протокол ГНБ остаются отдельно.';
    $('issueZip').disabled=busy||!!need;
    $('issueZip').textContent=method==='package'?'ZIP для подписания':'Скачать ZIP с ИЧ';
    $('issuePDF').disabled=!run.plans||!!run.limits.office.length;
  }
  $('leaveIssue').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.addEventListener('input',e=>{
    if(e.target.dataset.entry!==undefined)return;
    if(!['dataOK','docsOK'].includes(e.target.id)){
      $('docsOK').checked=false;
      if(['issueDate','scope','kgs','conclusion'].includes(e.target.id))$('dataOK').checked=false;
    }
    if(['scope','conclusion','kgs','reason'].includes(e.target.id)){
      proj.releaseFields={scope:value('scope'),kgs:value('kgs'),conclusion:value('conclusion'),reason:value('reason')};save();
    }
    $('issueResult').textContent='';$('issueResult').className='';refresh();
  });
  $('issuePDF').onclick=()=>{
    try{download(pdfData(),(draft?'На проверку — ':'')+file+'.pdf','application/pdf');result('pdfResult','PDF сформирован. Листов — '+run.pages.length+'.');refresh();}
    catch(e){result('pdfResult',e.message,true);}
  };
  $('issueCat').onclick=()=>{
    download(I.catalogXlsx(r.options,r.m.pickets.map(p=>({...p,n:p.pk})),true),file+' — каталог.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    catalog=true;refresh();
  };
  const loadFile=async f=>f?new Uint8Array(await f.arrayBuffer()):null;
  $('issueZip').onclick=async()=>{
    if(busy||$('issueZip').disabled)return;
    busy=true;refresh();
    const method=value('signMode'), opts={method,date:value('issueDate'),scope:value('scope'),kgs:value('kgs'),conclusion:value('conclusion'),
      profile:value('profileMode'),reason:value('profileMode')==='na'?value('reason'):'',checked:$('dataOK').checked,approved:$('docsOK').checked,
      bore:$('hasBore').checked,protocol:$('protocolOK').checked,catalog,pdf};
    const inputs=[...dialog.querySelectorAll('input,select,button')], prev=inputs.map(el=>el.disabled);
    inputs.forEach(el=>el.disabled=true);
    try{
      [opts.external,opts.extra]=await Promise.all([loadFile($('finalRow').hidden?null:$('finalPdf').files[0]),loadFile($('extraPdf').files[0])]);
      const zip=pack(run,opts);
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',zip)),x=>x.toString(16).padStart(2,'0')).join('');
      if(!dialog.open||S.res!==r||S.proj!==proj)throw Error('Данные изменились. Повторите выпуск.');
      if(!Array.isArray(proj.releases))proj.releases=[];
      const name=file+' — '+(method==='package'?'на подпись':'ИЧ')+' — '+hash.slice(0,10)+'.zip';
      const keys=['date','scope','conclusion','kgs','method','profile','bore','reason'];
      const repeated=proj.releases.some(v=>v.hash===hash&&v.rd===r.check.rd.name&&keys.every(k=>v[k]===opts[k]));
      download(zip,name,'application/zip');
      if(!repeated){
        const {external,extra,pdf:source,...meta}=opts;
        proj.releases.push({...meta,name,hash,created:Date.now(),rd:r.check.rd.name});save();history();
      }
      result('issueResult',(repeated?'Повторная выгрузка. Проверьте журнал заявок. ':'')+(method==='package'?'ZIP создан для внешней подписи обеими организациями.':'ZIP создан. Проверьте ЭП и поля формы.')+' Подача не выполнялась.');
    }catch(e){result('issueResult',e.message,true);}
    finally{inputs.forEach((el,i)=>el.disabled=prev[i]);busy=false;refresh();}
  };
  refresh();history();dialog.showModal();
}
I.submissionDialog=submissionDialog;
})();
