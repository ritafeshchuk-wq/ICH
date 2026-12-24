/* Печать листов НО / ЭС в масштабе 1:500. Только модель чертежа, без интерфейса и рабочей сверки. */
(function () {
'use strict';
const I = window.ICH;
const K = 0.5; // метр модели на миллиметр бумаги
const paper = { A2: [594,420], A1: [841,594], A0: [1189,841] };

// Сохраняем координаты и угол DXF. Толщины в SVG задаются в единицах модели,
// в отличие от экранного просмотра со штрихом в один пиксель при любом зуме.
function sheetSVG({D, lay, draft}) {
  const {W, H, X0, Y0} = lay, L = I.NO_LAYERS;
  const groups = { geo: [], overview: [], fine: [], frame: [], route: [], labels: [], text: [] };
  for (const e of D.e) {
    // Полная ведомость участков расположена за рамкой и остаётся в исходном DXF.
    if (e.l === 'Defpoints' || (!e.geo && e.l === 'Текст и таблицы')) continue;
    if (e.geo) groups.geo.push(e);
    else if (e.l === 'Лист_Ситуационный план' && e.c === 8) groups.overview.push(e);
    else if (e.t === 'T') {
      if ([L.pk,L.pname,L.len,L.comp,L.otm].includes(e.l)) {
        // Высота прописной буквы не меньше 1 мм на бумаге. Светлая обводка отделяет текст от фона.
        groups.labels.push(e.h < 0.6 ? {...e, h: 0.6} : e);
      } else groups.text.push(e);
    } else if (e.l === L.cab || e.l === L.pole) groups.route.push(e);
    else if (e.l === L.sheet) groups.frame.push(e);
    else groups.fine.push(e);
  }
  const view = [X0, -(Y0 + H*K), W*K, H*K].join(' ');
  const group = (name, mm) => '<g class="' + name + '" stroke-width="' + (mm*K) + '">' + I.toSVG({e:groups[name]}) + '</g>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + 'mm" height="' + H + 'mm" viewBox="' + view + '" fill="none">' +
    group('geo',0.13) + group('overview',0.12) + group('fine',0.18) + group('frame',0.23) +
    group('route',0.35) + group('text',0) + group('labels',0.14) +
    (draft ? '<text x="' + (X0 + 8*K) + '" y="' + (-Y0 - H*K/2) + '" fill="#a83228" text-anchor="middle" font-size="2.5" transform="rotate(-90 ' +
      (X0 + 8*K) + ' ' + (-Y0 - H*K/2) + ')">На проверку</text>' : '') + '</svg>';
}

function printNO(pages) {
  if (!Array.isArray(pages) || !pages.length) throw Error('Нет листов для печати.');
  for (const p of pages) {
    const l = p?.lay;
    if (!p?.D || !Array.isArray(p.D.e) || !l || !Number.isFinite(l.X0) || !Number.isFinite(l.Y0) ||
        paper[l.fmt]?.[0] !== l.W || paper[l.fmt]?.[1] !== l.H || !l.W || !l.H)
      throw Error('Проверьте геометрию и формат листа перед печатью.');
  }
  const win = window.open('', '_blank');
  if (!win) throw Error('Браузер заблокировал печать. Разрешите всплывающие окна для ИЧ.');
  try {
    win.opener = null;
    const doc = win.document, formats = [...new Set(pages.map(p => p.lay.fmt))];
    const pageRules = formats.map(f => {
      const [w,h] = paper[f];
      // При одном формате используем обычный @page для браузеров без именованных страниц.
      const name = formats.length > 1 ? 'sheet' + f : '';
      return '@page ' + name + ' {size:' + w + 'mm ' + h + 'mm;margin:0}' +
        '.' + f + '{--w:' + w + 'mm;--h:' + h + 'mm;' + (name ? 'page:' + name + ';' : '') + '}';
    }).join('\n');
    doc.open();
    doc.write('<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<meta name="author" content="' + I.esc(I.APP.author) + '"><meta name="generator" content="' +
      I.esc(I.APP.name + ' ' + I.APP.version + '. ' + I.APP.notice) + '"><title>ИЧ — план М1-500</title><style>' + pageRules +
      'html,body{margin:0;padding:0;font:14px Arial,"Liberation Sans",sans-serif;color:#142332}' +
      'svg{display:block;overflow:hidden;stroke-linejoin:round;stroke-linecap:round}' +
      '.geo :is(polyline,polygon,circle){stroke:#767e85}.geo text{fill:#667079}' +
      '.overview :is(polyline,polygon,circle){stroke:#81878d}' +
      '.labels text{stroke:white;paint-order:stroke fill}' +
      '@media screen{body{background:#e8edf2}header{position:sticky;top:0;display:flex;align-items:center;gap:12px;padding:12px 3%;background:white;flex-wrap:wrap}' +
      'button{background:#125e75;color:white;border:0;border-radius:6px;padding:10px 15px;cursor:pointer}' +
      'section{margin:18px auto;width:96%;background:white;box-shadow:0 2px 6px #0002}svg{width:100%;height:auto}}' +
      '@media print{header{display:none}body{print-color-adjust:exact;-webkit-print-color-adjust:exact}' +
      'section{position:relative;break-inside:avoid;width:100%;height:calc(var(--h) - 1mm)}' +
      'section+section{break-before:page;page-break-before:always}' +
      'svg{position:absolute;top:0;left:0;width:var(--w);height:var(--h)}}' +
      '</style></head><body><header><button id="print">Печать / PDF</button><button id="close">Закрыть</button>' +
      '<span>Листов ' + pages.length + ' · ' + formats.map(f => f + ' (' + paper[f].join(' × ') + ' мм)').join(', ') +
      ' · Масштаб 100%, без полей и колонтитулов. Отключите подгонку. При М1:500 отрезок 50 м занимает 100 мм.</span></header>');
    for (const page of pages) doc.write('<section class="' + page.lay.fmt + '">' + sheetSVG(page) + '</section>');
    doc.write('</body></html>');
    doc.close();
    const print = () => { if (!win.closed) { win.focus(); win.print(); } };
    doc.getElementById('print').onclick = print;
    doc.getElementById('close').onclick = () => win.close();
    // В окне нет внешних ресурсов. Сначала завершаем разметку и выбор шрифтов.
    const ready = () => { if (!win.closed) win.requestAnimationFrame(print); };
    if (doc.fonts) doc.fonts.ready.then(ready); else ready();
    return win;
  } catch (e) { win.close(); throw e; }
}
I.printNO = printNO;
})();
