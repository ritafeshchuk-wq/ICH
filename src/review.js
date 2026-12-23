/* ИЧ — рабочая сверка НО/ЭС, с независимой проверкой исходных выездов. */
(function(){
'use strict';
const I=window.ICH, esc=I.esc, fmt=n=>n==null?'—':I.fnum(n,3);
const fail=row=>row.badXY||row.badH;
function state(row,output){
  if(row.amb)return 'Неоднозначно';
  if(!row.q)return 'Нет пары';
  if(fail(row))return (output?'ИЧ вне допуска':'На пересогласование')+' · '+[row.badXY?'план':'',row.badH?'H':''].filter(Boolean).join(' и ');
  return row.dh==null?'План в допуске · H нет':'В допуске';
}
function reviewNotes(m,c,D,o,parsed) {
  const issues=[...new Set([...m.warn,...D.warnings,...c.flags])];
  if(parsed.skipped.length)issues.push('Пропуски при чтении (код, номер или X/Y) — '+parsed.skipped.length+'. '+parsed.skipped.slice(0,8).join(', '));
  if(!D.geoN)issues.push('В окне плана нет геоподосновы. Проверьте файл, координаты и единицы.');
  if(!c.rd)issues.push('Нужен проект в DXF для сверки координат. PDF доступен для просмотра.');
  if(c.excess.length || c.unseen.length || c.control.some(fail))issues.push(reviewState(c).text);
  const miss=c.rows.filter(r=>!r.q||r.amb).length;
  if(miss)issues.push('Нужна ручная проверка привязки для '+miss+' т. Уточните слои, единицы и систему координат.');
  if(c.rows.some(r=>r.q&&r.dh==null))issues.push('Высота проверена частично или отсутствует. Для сравнения нужны H съёмки и сопоставимая проектная Z.');
  if(c.known.length && c.rows.some(r=>r.pole && !r.q?.name && !r.point.manualName))issues.push('Проверьте опоры без номера в проекте.');
  if(m.poles.length && new Set(m.poles.map(p=>p.name)).size!==m.poles.length)issues.push('Есть одинаковые номера у разных опор.');
  if(c.control.some(r=>r.dh==null))issues.push('Есть исходные точки без высотной проверки ИЧ.');
  if(m.poles.length && !String(o.spec||'').trim())issues.push('Проверьте необходимость спецификации оборудования опор и светильников.');
  if(o.kind && !/(освещения|электроснабжения)/.test(o.kind))issues.push('Уточните вид сети НО / ЭС в штампе и каталоге.');
  if(![1,2,3].some(i=>o['name'+i]&&o['post'+i]))issues.push('Укажите подписантов в штампе и проверьте необходимые подписи.');
  const fields={object:'объект',ks:'№ КС',org:'организация',device:'прибор',projNo:'№ проекта',author:'составитель',cable:'марка кабеля',ncab:'число кабелей',designer:'проектировщик'};
  const missing=Object.keys(fields).filter(k=>!String(o[k]||'').trim()).map(k=>fields[k]);
  if(missing.length)issues.push('Заполните данные объекта и сети — '+missing.join(', ')+'.');
  if(!o.nums||!o.dims)issues.push('Для выпуска проверьте видимость пикетов и длин.');
  return issues;
}
function reviewState(c){
  const outside=c.unseen.filter(t=>t.q&&!t.amb),lost=c.unseen.length-outside.length;
  const control=c.control.filter(fail);
  const title=control.length?'ИЧ отличается от КГС более чем на 10 см':
    c.excess.length || outside.length?'Проверьте проект для пересогласования':
    !c.rd?'Сверка с проектом не выполнена':
    lost || !c.segs.length || c.rows.some(r=>r.amb||!r.q)?'Проверьте привязку проекта':
    c.rows.some(r=>r.dh==null)?'План в допуске · высоты проверены не все':'Измеренные точки в допуске';
  const need=control.length || c.excess.length || c.unseen.length || c.rows.some(r=>r.amb||!r.q);
  const knownH=c.rows.filter(r=>r.q && !r.amb && r.dh!=null).length,checkedH=c.control.filter(r=>r.dh!=null).length;
  const text=(c.rd?'Проект и КГС · 60 см. За допуском '+c.excess.length+' т., вне коридора '+c.unseen.length+' отрезков. Проверено H '+knownH+' из '+c.rows.length+'. ':'')+
    'ИЧ и КГС · 10 см. За допуском '+control.length+' т. Проверено H '+checkedH+' из '+c.control.length+'.';
  return {control,need,title,text};
}
const len=arr=>I.fnum(I.uniqueLength(arr));
function reviewBox(r,proj) {
  const c=r.check,rd=c.rd,s=reviewState(c);
  let html='<div class="auditbox'+(s.need?' bad':'')+'"><b>'+s.title+'</b><p>'+s.text+'</p>';
  if(rd) {
    html+='<p><b>'+esc(rd.name)+'</b><br>Опор без пары '+c.pending.length+' из '+c.known.length+'. По оси без подтверждения съёмкой '+len(c.rest)+' м из '+len(c.segs)+' м.</p>';
    const checks=(label,type,list,selected)=>'<p>'+label+'</p><div class="layerlist">'+list.map((l,i)=>'<label class="chk"><input type="checkbox" data-lset="'+type+'" value="'+i+'"'+(selected.includes(l)?' checked':'')+'> '+esc(l)+'</label>').join('')+'</div>';
    html+='<details class="grp" id="rdLayers"><summary>Слои проекта · осей '+c.axes.length+'</summary>'+
      checks('Оси трассы','axes',rd.layers,c.axes)+checks('Опоры и высотные точки','nodes',rd.nodeLayers,proj.selection?.nodes || [...new Set(c.nodes.map(p=>p.l))])+
      '<div class="row"><button id="applyLayers" class="btn small">Применить слои</button><button class="btn small" id="autoLayers">Автовыбор</button></div></details>'+
      '<label class="chk"><input id="rdshow" type="checkbox"'+(proj.hideRD?'':' checked')+'> Показать проект и отклонения на плане</label>';
  }
  return html+'<div class="row"><button class="btn small" id="rdOpen">'+(rd?'Заменить проект':'Открыть DXF проекта')+'</button><button class="btn small" data-tab="review">Проверить</button><button class="btn small" id="rdcsv">Отчёт CSV</button></div></div>';
}
function reviewSVG(c,win){
  const path=(a,b)=>'M'+a.x+' '+(-a.y)+'L'+b.x+' '+(-b.y);
  const ring=(p,r)=>'<circle cx="'+p.x+'" cy="'+(-p.y)+'" r="'+r+'"/>';
  const inView=({a,b})=> Math.max(a.x,b.x)>=win[0]-30 && Math.max(a.y,b.y)>=win[1]-30 && Math.min(a.x,b.x)<=win[2]+30 && Math.min(a.y,b.y)<=win[3]+30;
  const svg=(arr,col,width,dash)=>arr.length?'<path stroke="'+col+'" style="stroke-width:'+width+'" '+(dash?'stroke-dasharray="6 4" ':'')+'d="'+arr.filter(inView).map(s=>path(s.a,s.b)).join('')+'"/>':'';
  return '<g fill="none" pointer-events="none">'+svg(c.segs,'#2161cb',1.8,true)+
    '<g stroke="#2161cb">'+c.known.map(n=>ring(n,.63)).join('')+'</g>'+
    svg(c.unseen,'#c71d32',3,false)+
    c.rows.filter(r=>r.amb||!r.q||fail(r)).map(r=>'<g stroke="'+(r.amb||!r.q?'#db8100':'#b4142c')+'">'+ring(r.p,0.88)+(r.q?'<path d="'+path(r.p,r.q)+'"/>':'')+'</g>').join('')+
    '<g stroke="#8526ab">'+c.control.filter(fail).map(r=>ring(r.p,1.1)).join('')+'</g></g>';
}
function reviewRows(c) {
  const records=[];
  const point=(r,output)=> {
    const {p,q}=r;
    records.push({p,level:r.amb||!q?'warn':fail(r)?'bad':r.dh==null?'warn':'ok',
      data:[output?'ИЧ / КГС':'РД / КГС',r.pk,state(r,output),fmt(r.d),fmt(r.dh),p.sname||'Съёмка',p.ses+1,p.num,p.txt,
        fmt(p.y),fmt(p.x),fmt(p.H),fmt(q?.y),fmt(q?.x),fmt(q?.H),q?.name||'',q?.l||'',output?'0,10':'0,60']});
  };
  c.rows.forEach(r=>point(r,false));
  c.control.forEach(r=>point(r,true));
  for(const u of c.unseen)records.push({p:u.p,level:u.q&&!u.amb?'bad':'warn',data:['Участок',u.pk,
    (u.q&&!u.amb?'Вне коридора':'Проверить привязку')+' · '+I.fnum(u.len)+' м',fmt(u.q?.d),'—','','','','',fmt(u.p.y),fmt(u.p.x),'—',fmt(u.q?.y),fmt(u.q?.x),'—','',u.q?.l||'','0,60']});
  for(const n of c.pending)records.push({p:n,level:'wait',data:['Опора РД','','Пока без пары','','','','','','','','','',fmt(n.y),fmt(n.x),fmt(n.H),n.name||'',n.l,'']});
  for(const s of c.rest||[])records.push({p:s.a,level:'wait',data:['Ось РД','','Без подтверждения · '+I.fnum(s.len)+' м','','','','','','','','','',fmt(s.a.y),fmt(s.a.x),fmt(s.a.H),'',s.l,'',fmt(s.b.y),fmt(s.b.x)]});
  const rank={bad:0,warn:1,ok:2,wait:3};
  records.sort((a,b)=>rank[a.level]-rank[b.level]);
  return records;
}
const headers=['Контроль','ПК','Результат','Δ план, м','ΔH, м','Файл КГС','Выезд','Точка','Код','X КГС','Y КГС','H КГС','X РД / ИЧ','Y РД / ИЧ','H РД / ИЧ','Опора РД','Слой РД','Допуск, м','X конца РД','Y конца РД'];
function reviewTable(r,filter) {
  const c=r.check,s=reviewState(c);
  const tb=r.records.map((t,i)=>filter!=='all' && (filter==='issues'?!['bad','warn'].includes(t.level):filter==='stages'?t.level!=='wait':t.data[0]!==filter)?'':'<tr class="rv-'+t.level+'">'+
      t.data.map((v,j)=>'<td>'+(j===2?'<button class="jump" data-focus="'+i+'">'+esc(v)+'</button>':esc(v))+'</td>').join('')+'</tr>').join('');
  return '<div class="desk-scroll review"><div class="sheet pad"><h2>'+s.title+'</h2><p>'+s.text+'</p>'+
    '<p class="fine">План — расстояние в метрах. ΔH = КГС − РД или КГС − ИЧ. X — север, Y — восток. Для интервалов указана середина. Границы допуска включены.</p>'+
    '<p class="fine">Участки без подтверждения могут относиться к будущим этапам. Превышение 60 см проверьте и передайте на пересогласование самостоятельно. Проверка выполняется по вашим допускам. Официальное заключение выдаёт городской сервис.</p>'+
    '<div class="row"><select id="rfilter">'+[['all','Все строки'],['issues','Отклонения и пробелы'],['РД / КГС','Проект и съёмка'],['ИЧ / КГС','ИЧ и съёмка'],['stages','Пока без пары']].map(([v,n])=>'<option value="'+v+'"'+(filter===v?' selected':'')+'>'+n+'</option>').join('')+'</select><button class="btn small" id="rdcsv2">Все строки в CSV</button></div>'+
    r.warn.map(w=>'<p class="issue">'+esc(w)+'</p>').join('')+
    '<p class="fine">Нажмите на результат, чтобы найти его на плане.</p><div class="rvwrap"><table class="sum"><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+tb+'</tbody></table></div></div></div>';
}
function reviewCSV(r) {
  const cell=v=>{
    let s=String(v??'');
    if(/^[\s]*[=+@-]/.test(s) && !/^[+-]?\d+([.,]\d+)?$/.test(s))s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"';
  };
  const lines=[['Итог',reviewState(r.check).title],['Выполнено',reviewState(r.check).text],['Проект DXF',r.check.rd?.name||'Нет'],['Слои оси',r.check.axes.join(', ')],['ΔH','КГС минус РД или ИЧ. Метры. Координаты X — север, Y — восток.'],headers,...r.records.map(x=>x.data),[],...r.warn.map(w=>['Проверить',w])];
  return new TextEncoder().encode('\ufeff'+lines.map(row=>row.map(cell).join(';')).join('\r\n'));
}
Object.assign(I,{reviewNotes,reviewState,reviewBox,reviewSVG,reviewRows,reviewTable,reviewCSV});
})();
