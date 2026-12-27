/* ИЧ. Локальная запись векторных листов PDF 1.7. Координаты листа в мм от нижнего левого угла. */
(function(){
'use strict';
const I=window.ICH, mm=72/25.4, hex=n=>n.toString(16).padStart(4,'0');
function num(n){
  if(!Number.isFinite(n)||Math.abs(n)>1e8)throw Error('Проверьте координаты и размеры элементов листа.');
  return String(Math.round(n*10000)/10000);
}
function pdfNO(pages) {
  if(!pages.length)throw Error('Нет листов для PDF.');
  const enc=new TextEncoder(), chunks=[], offsets=[0], used=new Map(), F=I.pdfFont;
  let length=0;
  function put(s){const a=typeof s==='string'?enc.encode(s):s;chunks.push(a);length+=a.length;}
  function object(id,body,stream) {
    offsets[id]=length;
    put(id+' 0 obj\n<< '+body);
    if(stream){
      const bytes=typeof stream==='string'?enc.encode(stream):stream;
      put(' /Length '+bytes.length+' >>\nstream\n');put(bytes);put('\nendstream');
    }else put(' >>');
    put('\nendobj\n');
  }
  put('%PDF-1.7\n%âãÏÓ\n');
  object(1,'/Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >>');
  object(2,'/Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(9+2*i)+' 0 R').join(' ')+']');
  const colors={1:'0.71 0.1 0.07',3:'0.06 0.39 0.22',5:'0.08 0.18 0.52',6:'0.59 0.05 0.43',8:'0.5 0.53 0.56',30:'0.66 0.29 0'};
  pages.forEach(({lay,D},i)=>{
    const {W,H,X0,Y0,mmPerUnit:k=2}=lay,L=I.NO_LAYERS;
    const x=v=>num((v-X0)*k),y=v=>num((v-Y0)*k);
    const cmds=['q '+num(mm)+' 0 0 '+num(mm)+' 0 0 cm 1 J 1 j'];
    for(const e of D.e){
      if(e.l==='Defpoints'||(!e.geo && e.l==='Текст и таблицы'))continue;
      const col=e.geo?'0.46 0.49 0.52':colors[e.c]||'0.06 0.07 0.08';
      if(e.t==='T'){
        const s=e.s.replace(/%%c/gi,'Ø').replace(/%%d/gi,'°').replace(/%%p/gi,'±').replace(/[\s\u200b]+/g,' ');
        if(!s.trim())continue;
        let width=0,code='';
        for(const c of s){
          const u=c.codePointAt(0), pair=F.map[u];
          if(!pair)throw Error('PDF не поддерживает знак «'+c+'» в тексте «'+s.slice(0,55)+'». Исправьте текст или слой подосновы.');
          const [id,w]=pair;
          width+=w;used.set(id,[u,w]);code+=hex(id);
        }
        // Разметка штампа рассчитана на узкий шрифт шириной до 0,7 высоты на знак.
        const h=e.h*k, size=h*1.37, scale=Math.min(1,0.70*h*s.length*1000/(width*size));
        const dx=-width*scale*size*(e.al||0)/2000,dy=e.v===3?-h:e.v===0||e.v===1?0:-h/2;
        const rad=(e.ang||0)*Math.PI/180, a=Math.cos(rad), b=Math.sin(rad);
        const matrix=[a,b,-b,a,(e.x-X0)*k+a*dx-b*dy,(e.y-Y0)*k+b*dx+a*dy].map(num).join(' ');
        const label=e.halo||!e.geo&&[L.pk,L.pname,L.len,L.comp,L.otm].includes(e.l);
        cmds.push('q '+col+' rg BT /F1 '+num(size)+' Tf '+num(scale*100)+' Tz '+matrix+' Tm '+
          (label?'1 1 1 RG 0.075 w 2 Tr ':'')+'<'+code+'> Tj ET Q');
        continue;
      }
      const weight=e.weight??(e.geo?0.13:e.l===L.cab||e.l===L.pole?0.35:e.l===L.sheet?0.23:0.18);
      const pen=col+' RG '+weight+' w ';
      if(e.t==='C'){
        const r=e.r, d=r*0.55228475, X=e.x,Y=e.y;
        let path=x(X+r)+' '+y(Y)+' m ';
        for(const [a,b,c,f,g,k] of [[r,d,d,r,0,r],[-d,r,-r,d,-r,0],[-r,-d,-d,-r,0,-r],[d,-r,r,-d,r,0]])
          path+=[x(X+a),y(Y+b),x(X+c),y(Y+f),x(X+g),y(Y+k)].join(' ')+' c ';
        cmds.push(pen+path+'h S');
      }else if(e.p?.length) {
        cmds.push(pen+e.p.map(([a,b],j)=>x(a)+' '+y(b)+(j?' l':' m')).join(' ')+(e.closed?' h S':' S'));
      }
    }
    const id=9+2*i;
    object(id,'/Type /Page /Parent 2 0 R /MediaBox [0 0 '+num(W*mm)+' '+num(H*mm)+'] /Resources << /Font << /F1 3 0 R >> >> /Contents '+(id+1)+' 0 R');
    object(id+1,'',cmds.join('\n')+'\nQ');
  });
  const entries=[...used].sort((a,b)=>a[0]-b[0]), name='/ICHABC+DejaVuSans';
  object(3,'/Type /Font /Subtype /Type0 /BaseFont '+name+' /Encoding /Identity-H /DescendantFonts [4 0 R] /ToUnicode 7 0 R');
  object(4,'/Type /Font /Subtype /CIDFontType2 /BaseFont '+name+' /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 5 0 R /CIDToGIDMap /Identity /W ['+entries.map(([id,[,w]])=>id+' ['+w+']').join(' ')+']');
  object(5,'/Type /FontDescriptor /FontName '+name+' /FontBBox [-1021 -463 1794 1233] /Flags 32 /ItalicAngle 0 /Ascent 928 /Descent -236 /CapHeight 729 /StemV 80 /FontFile2 6 0 R');
  const ttf=Uint8Array.from(atob(F.data),c=>c.charCodeAt(0));
  object(6,'/Length1 '+ttf.length,ttf);
  let map='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
  for(let i=0;i<entries.length;i+=100){
    const block=entries.slice(i,i+100);
    map+=block.length+' beginbfchar\n'+block.map(([id,[u]])=>'<'+hex(id)+'> <'+hex(u)+'>').join('\n')+'\nendbfchar\n';
  }
  object(7,'',map+'endcmap\nCMapName currentdict /CMap defineresource pop\nend end');
  // Отпечаток относится к программе. Поле автора документа и чертёж не меняем.
  object(8,'/Producer (ICH '+I.APP.version+' - '+I.APP.author+' - '+I.APP.authorMark+')');
  const start=length;
  put('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
  for(const off of offsets.slice(1))put(String(off).padStart(10,'0')+' 00000 n \n');
  put('trailer\n<< /Size '+offsets.length+' /Root 1 0 R /Info 8 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
  const out=new Uint8Array(length);let at=0;
  for(const c of chunks){out.set(c,at);at+=c.length;}
  return out;
}

// Приложения A4. Те же пикеты и оси, что в каталоге XLSX.
function appendices(m,o,first) {
  const cat=m.pickets.map(p=>[String(p.pk),I.fnum(p.y,4),I.fnum(p.x,4),I.fnum(p.H),p.code===m.net.pole?p.name:p.code===m.net.cas?'Футляр':'Трасса']);
  const sections=m.secs.map(s=>[String(s.pts[0].pk),String(s.pts[s.pts.length-1].pk),s.pipeT.join(', ')||'—',I.fnum(s.len),s.casT.join(', ')||'—',I.fnum(s.casLen)]);
  const pages=[];
  function table(title,heads,rows,widths){
    for(let i=0;i<rows.length;i+=28) {
      const D=new I.Dwg(), l='Приложение', L=I.NO_LAYERS, top=239;
      const txt=(s,x,y,h=2.7,a=0,c=7)=>D.text(l,s,x/2,y/2,h/2,0,a,c);
      const line=(x,y,u,v,c=8)=>D.line(l,x/2,y/2,u/2,v/2,c);
      const slice=rows.slice(i,i+28), bottom=top-8*(slice.length+1);
      const fit=(s,max)=>{if(String(s).length>max)throw Error('Длинная строка в приложении «'+title+'». Сократите текст «'+String(s).slice(0,36)+'…».');return s;};
      txt(fit(o.org,78),15,282,3,0,5);txt(title,15,272,4.2);
      const lines=(o.object||'').trim().match(/.{1,86}(?:\s+|$)|\S+/gu)||[];
      if(lines.length>3)throw Error('Сократите название объекта для приложения A4.');
      lines.forEach((s,j)=>txt(fit(s.trim(),86),15,264-j*4.4,2.7));
      txt(fit('КС № '+o.ks+'     РД № '+o.projNo,80),15,247,2.8);
      let x=15;
      for(let j=0;j<=slice.length+1;j++)line(15,top-8*j,195,top-8*j,j<2?5:8);
      widths.forEach((w,k)=>{
        line(x,top,x,bottom);txt(heads[k],x+w/2,top-4,2.5,1,5);
        slice.forEach((row,j)=>txt(fit(row[k],Math.floor((w-2)/1.75)),x+w/2,top-12-8*j,2.5,1));
        x+=w;
      });
      line(x,top,x,bottom);
      txt(title.startsWith('Каталог')?'МСК Москвы. X — север, Y — восток. Московская система высот.':
        'Длина футляров входит в длину трассы. Всего по трассе '+I.fnum(m.trench)+' м.',15,32,2.6);
      txt(fit('Составил '+o.author+'     Прибор '+o.device,85),15,24,2.6);
      line(15,18,195,18,5);
      txt(fit(o.kind,60),15,12,2.6);
      pages.push({D,lay:{W:210,H:297,X0:0,Y0:0,fmt:'A4'},footer:txt});
    }
  }
  table('Каталог координат и высот',['ПК','X, м','Y, м','H, м','Элемент'],cat,[18,44,44,31,43]);
  table('Ведомость участков',['От ПК','До ПК','Трубы','Длина, м','Футляр','В нём, м'],sections,[19,19,44,29,42,27]);
  pages.forEach((p,j)=>{p.footer('Лист '+(first+j)+' из '+(first+pages.length-1),195,12,2.6,2,5);delete p.footer;});
  return pages;
}
Object.assign(I,{pdfNO,appendices});
})();
