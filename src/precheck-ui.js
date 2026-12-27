/* Авточекер ИЧ. Настройки хранятся в проекте. Архив читается только на устройстве. */
(function(){
'use strict';
const I=window.ICH, esc=I.esc, TYPES=I.checkTypes,F=I.checkFields,L=I.checkLevels;
const levels=Object.keys(L);
const disclaimer='Локальная предпроверка по открытым требованиям. Решение о приёмке принимает городской сервис.';
const limits='РД и КГС — 60 см в плане и по высоте. ИЧ и КГС — внутренний предел 10 см, по высоте самотёка 3 см.';
const label=g=>g.name+' · '+g.pts.length+' т.';
const title=S=>String(S.job?.name||S.file||'ИЧ');
function workbook(S,result){
  const {sheet,finish}=I.reportWorkbook(47),{groups,issues,counts}=result;
  const clean=x=>String(x??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').slice(0,32000);
  const a=S.proj.audit||{};
  const info='ИЧ '+I.APP.version+'   /   '+clean(title(S))+'   /   '+new Date().toLocaleDateString('ru-RU');
  const summary='Ошибок '+counts.error+'    ·    Предупреждений '+counts.warning+'    ·    Вручную '+counts.manual+'    ·    Участков '+groups.length;
  sheet('Проверка',info,summary,disclaimer,[18,33,25,78],
    ['Статус','Сеть и участок','Проверка','Результат и действие'],
    levels.flatMap(k=>issues.filter(r=>r.level===k).map(r=>[L[k],clean(groups[r.index]?.name||'Весь объект'),clean(r.rule),clean(r.message)])),[]);
  const rows=[['Весь объект','Заявленный участок',clean(a.scope)],['Весь объект','Техзаключение',clean(a.conclusion)],['Весь объект','КГС',clean(a.kgs)]];
  for(const g of groups){
    rows.push([clean(g.name),'Исходные номера',g.pts.map(p=>p.n0).join(', ').slice(0,32000)]);
    for(const k of g.keys)rows.push([clean(g.name),F[k][0],clean(g.values[k])||'Не заполнено']);
  }
  sheet('Участки',info,'Значения для проверки. Изменения в авточекере не переносятся в чертёж.',limits,
    [43,38,64],['Участок','Параметр','Значение'],rows,[]);
  sheet('Основания',info,limits,'Правила комплекта на 19.01.2027. Подтвердите применимость на дату подачи.',
    [43,108],['Источник','Ссылка'],I.checkSources,[]);
  return finish();
}
const options=(a,v)=>Object.entries(a).map(([k,t])=>'<option value="'+esc(k)+'"'+(v===k?' selected':'')+'>'+esc(t)+'</option>').join('');
const select=(key,caption,list,val)=>'<label class="fld">'+caption+'<select id="ac-'+key+'" data-ac="'+key+'">'+options(list,val)+'</select></label>';
const input=(k,name,v,numeric)=>'<label class="fld">'+name+'<input id="ac-'+k+'" data-ac="'+k+'" '+(numeric?'inputmode="decimal" ':'')+'value="'+esc(v)+'" maxlength="160"></label>';
function details(g){
  const v=g.values;
  const kinds={'':'Авто · '+(TYPES[g.detected]?.title||'нужно уточнить')};
  for(const t of Object.values(TYPES))kinds[t.id]=String(t.group).padStart(2,'0')+'   '+t.title;
  const roles={'':'Только коды','top':'Верх','bottom':'Наружный низ','invert':'Лоток','axis':'Ось'};
  return '<h3>Параметры участка</h3>'+select('type','Вид сети или сооружения',kinds,g.cfg.type||'')+
    '<div class="acGrid">'+g.keys.map(k=>{
      const [name,rule]=F[k];
      return Array.isArray(rule)?select(k,name,{'':'Выбрать',...Object.fromEntries(rule.map(x=>[x,x]))},v[k]):input(k,name,v[k],!!rule);
    }).join('')+'</div>'+
    (g.height?select('role','Тип H без указания в коде или модели',roles,g.cfg.role||''):'')+
    '<p class="acHint">Значения для проверки сохраняются в проекте отдельно от чертежа и исходных точек. Очистите поле, чтобы вернуть значение из съёмки.</p>'+
    '<details id="acCatalog"><summary>Сверить координаты и высоты</summary>'+
    '<p class="acHint">Вставьте из Excel четыре столбца без заголовков. № из прибора, X (север), Y (восток), H в метрах. Одна строка на точку, разделитель — табуляция, пробел или точка с запятой. Сравниваются одинаковые поверхности с исходной КГС.</p>'+
    ['ich','rd'].map(k=>'<label class="fld">Каталог '+(k==='ich'?'ИЧ':'РД')+'<textarea id="ac-'+k+'" data-ac="'+k+'" rows="4" placeholder="№  X  Y  H" spellcheck="false">'+esc(g.cfg[k])+'</textarea></label>').join('')+
    '<p class="acHint">'+limits+'</p></details>'+
    '<details><summary>Исходные точки ('+g.pts.length+')</summary><div class="acScroll"><table class="sum"><tr><th>№</th><th>ИЧ</th><th>Код</th><th>H</th></tr>'+
    g.pts.map(p=>'<tr><td>'+p.n0+'</td><td>'+p.n+'</td><td>'+esc(p.txt)+'</td><td>'+I.fnum(p.H,3)+'</td></tr>').join('')+'</table></div></details>';
}
function openPrecheck(S,{save,download,base,close}){
  const dlg=document.querySelector('#auditDialog');
  const $=id=>dlg.querySelector('#'+id);
  let result,pack,seq=0,chosen=-1,filter='',timer;
  const cache={},get=()=>I.precheck(S,pack,cache);
  const scope=()=>result.groups[chosen];
  const initial=get();
  if(S.netSel){
    const first=initial.groups.find(g=>g.detected===S.netSel.id||S.netSel.id==='gnb'&&g.pts.some(p=>p.dep!=null));
    if(first)chosen=first.index;
  }
  if(chosen<0&&initial.groups.length)chosen=0;
  result=initial;
  dlg.innerHTML='<header><div><h2>Авточекер ИЧ</h2><div>'+esc(title(S))+'</div></div><button class="btn small" id="acClose">Закрыть</button></header>'+
    '<div class="acBody"><aside><div id="acSelect"></div><div id="acEdit"></div>'+
    '<details id="acDocs"><summary>Комплект и ZIP</summary><p class="acHint">Проверка состава по регламенту с 19.01.2027. Читаются имена и размеры файлов. Архив не сохраняется.</p>'+
    [['scope','Участок подачи'],['conclusion','Техническое заключение'],['kgs','Реквизиты КГС']].map(([k,t])=>input(k,t,S.proj.audit?.[k])).join('')+
    '<label class="fld">Открыть архив ИЧ<input id="acZip" type="file" accept=".zip,application/zip"></label><p class="acHint" id="acPack"></p></details>'+
    '<details><summary>Основания и пределы проверки</summary><p class="acHint">'+limits+' Это рабочие допуски программы. Для подземных сетей СП 126 допускает 50 см в плане, 3 см по высоте самотёка и 10 см для остальных прокладок. Для иных сооружений сверяйте специальные допуски по РД.</p>'+
    I.checkSources.map(([t,url])=>'<a target="_blank" rel="noopener noreferrer" href="'+url+'">'+esc(t)+'</a>').join('')+
    '<p class="acHint">Группы 01–19 служат для выбора проверок в ИЧ. Кнопка «По линиям» открывает схемы с местной нумерацией. Для сверки берите исходные номера из прибора (столбцы B–E каталога по линиям) по одному выезду и участку.</p></details></aside>'+
    '<main><div class="acResults"><h3 id="acStatus"></h3><div id="acFilters"></div><label class="chk"><input type="checkbox" id="acLocal">Выбранный участок и общие замечания</label></div>'+
    '<div id="acList" aria-live="polite"></div></main></div>'+
    '<footer><p>'+disclaimer+'</p><div class="row"><button id="acRun" class="btn">Перепроверить</button><button id="acExcel" class="btn auditLaunch">Отчёт Excel</button></div></footer>';
  function editor(){
    const g=scope();
    $('acSelect').innerHTML=result.groups.length?'<label class="fld">Участок и выезд<select id="acGroup">'+
      result.groups.map((g,i)=>'<option value="'+i+'"'+(i===chosen?' selected':'')+'>'+esc(label(g))+'</option>').join('')+'</select></label>':'';
    $('acEdit').innerHTML=g?details(g):'<h3>Сначала откройте съёмку</h3><p class="acHint">Добавьте DXF, ARE или PCO. Если код не читается, задайте его в справочнике «Коды».</p>';
    $('acLocal').disabled=!g;
    if(!g)$('acDocs').open=true;
    if($('acGroup'))$('acGroup').onchange=e=>choose(+e.target.value);
  }
  let pageSize=80;
  function show(){
    const {groups,issues}=result;
    const visible=$('acLocal').checked?issues.filter(x=>x.index===chosen||x.index===-1):issues;
    const rows=levels.filter(k=>!filter||filter===k).flatMap(k=>visible.filter(r=>r.level===k));
    $('acStatus').textContent='Участков '+groups.length+'   ·   групп '+new Set(groups.map(g=>TYPES[g.id]?.group).filter(Boolean)).size+' из 19';
    $('acFilters').innerHTML=['',...levels].map(k=>'<button class="acPill '+k+'" data-level="'+k+'" aria-pressed="'+(k===filter)+'">'+
      (k?L[k]:'Все')+' <b>'+(k?visible.filter(t=>t.level===k).length:visible.length)+'</b></button>').join('');
    $('acList').innerHTML=rows.slice(0,pageSize).map(r=>'<article class="'+r.level+'"><div><b>'+L[r.level]+' · '+esc(r.rule)+'</b>'+
      (r.index===-1?'<small>Весь объект</small>':'<button class="acLink" data-choose="'+r.index+'">'+esc(groups[r.index].name)+'</button>')+
      '</div><p>'+esc(r.message)+'</p></article>').join('')+
      (rows.length>pageSize?'<button id="acMore" class="btn small">Показать ещё</button>':'')+
      (rows.length?'':'<p class="acHint">В этом фильтре записей нет. Проверьте остальные разделы.</p>');
    if($('acMore'))$('acMore').onclick=()=>{pageSize+=80;show();};
  }
  function refresh(reform=false){
    clearTimeout(timer);
    result=get();
    if(reform)editor();
    show();
  }
  function choose(i){
    chosen=i;refresh(true);
    dlg.querySelector('aside').scrollTop=0;
    $('acGroup').scrollIntoView({block:'nearest'});
  }
  dlg.oninput=e=>{
    const el=e.target,k=el.dataset.ac;
    if(!k)return;
    const a=S.proj.audit||={sections:{}};
    const g=scope();
    if(['scope','conclusion','kgs'].includes(k))a[k]=el.value;
    else if(g){
      const sections=a.sections||={};
      const c=sections[g.key]||={};
      if(k==='type'){
        if(el.value)c.type=el.value;else delete c.type;
      }else if(['role','ich','rd'].includes(k))c[k]=el.value;
      else if(Object.hasOwn(F,k)){
        const fields=c.values||={};
        if(el.value)fields[k]=el.value;else delete fields[k];
      }
    }
    save();
    if(el.tagName==='SELECT')refresh(true);
    else {clearTimeout(timer);timer=setTimeout(()=>refresh(false),350);}
  };
  dlg.onchange=e=>{
    // Напряжение влияет на состав полей. Добавляем поле ТП без потери фокуса в соседних полях.
    if(e.target.dataset.ac==='voltage'){
      refresh(false);
      const old=$('ac-stations')?.closest('label');
      if(scope()?.keys.includes('stations')){
        if(!old)dlg.querySelector('.acGrid').insertAdjacentHTML('beforeend',input('stations',F.stations[0],scope().values.stations));
      }else old?.remove();
    }
  };
  $('acLocal').onchange=()=>{pageSize=80;show();};
  $('acFilters').onclick=e=>{
    const b=e.target.closest('button');
    if(b){filter=b.dataset.level;pageSize=80;show();dlg.querySelector('main').scrollTop=0;}
  };
  $('acList').onclick=e=>{
    const b=e.target.closest('[data-choose]');
    if(b)choose(+b.dataset.choose);
  };
  $('acZip').onchange=async e=>{
    const file=e.target.files[0],n=++seq;
    pack=null;
    $('acExcel').disabled=!!file;
    if(file){
      $('acPack').textContent='Читаю архив…';
      try{
        if(file.size>256*1024*1024)throw Error('Для проверки в браузере выберите ZIP до 256 МБ.');
        const bytes=await file.arrayBuffer();
        if(n!==seq||!dlg.open)return;
        pack={name:file.name,files:I.zipEntries(bytes)};
      }catch(err){if(n!==seq||!dlg.open)return;pack={error:err.message};}
    }
    $('acExcel').disabled=false;
    $('acPack').textContent=pack?.error|| (pack?'В архиве файлов — '+pack.files.length+'.':'');
    filter='';refresh();
  };
  $('acRun').onclick=()=>{filter='';pageSize=80;refresh(true);dlg.querySelector('main').scrollTop=0;};
  $('acExcel').onclick=()=>{
    refresh();
    download(workbook(S,result),base()+' — предпроверка ИЧ.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  };
  dlg.onclose=()=>{seq++;clearTimeout(timer);close();};
  $('acClose').onclick=()=>dlg.close();
  editor();show();dlg.showModal();
}
Object.assign(I,{openPrecheck,precheckWorkbook:workbook});
})();
