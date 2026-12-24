/* ИЧ — кабель НО / ЭС: план и лист.
   Оформление своё, собрано из лучшего в образцах:
   — пикеты подряд вдоль трассы, длина каждого отрезка, Lтр, разрез траншеи, спецификация, штамп (лист КГС, корпус 12);
   — состав труб, футляры контуром, ведомость участков и итоги по составу (ИЧ МГГТ);
   — своё: длина пишется вдоль отрезка и уходит на выноску, только когда не помещается; подписи не наезжают
     друг на друга и на трассу; условные обозначения и итоги собираются сами — только то, что есть на объекте. */
(function () {
'use strict';
const I = window.ICH, fnum = I.fnum, unit = I.unit;
const f2 = v => I.rnd(v, 2).toFixed(2);            // 2.73 — с точкой, как на листах НО
const K = 0.5;                                     // М 1:500: 1 мм листа = 0,5 м
const FORMATS = [['A2', 594, 420], ['A1', 841, 594], ['A0', 1189, 841]];
const RC = 185, BB = 124;                          // правая колонка и нижняя полоса листа, мм
const TW = (s, h) => 0.7 * h * String(s).length;   // ширина строки с запасом

// ---------- пикеты: подряд вдоль трассы, ветка за веткой ----------
function numberPickets(m, reverse) {
  const adj = new Map(m.points.map(p => [p, []]));
  m.edges.forEach(e => { adj.get(e.a).push(e.b); adj.get(e.b).push(e.a); });
  const ord = (a, b) => reverse ? b.n - a.n : a.n - b.n, seen = new Set(), out = [];
  const starts = m.points.slice().sort((a, b) => (adj.get(a).length === 1 ? 0 : 1) - (adj.get(b).length === 1 ? 0 : 1) || ord(a, b));
  starts.forEach(s => {
    if (seen.has(s)) return;
    const st = [s];
    while (st.length) { const v = st.pop(); if (seen.has(v)) continue; seen.add(v); out.push(v); adj.get(v).filter(w => !seen.has(w)).sort(ord).reverse().forEach(w => st.push(w)); }
  });
  out.forEach((p, i) => { p.pk = i + 1; });
  m.pickets = out; if (m.relabel) m.relabel();   // в ведомости точки — тоже по пикетам
  return out;
}

// ---------- расстановка подписей без наложений ----------
function Placer() { this.b = []; }
Placer.prototype.hit = function (r) { for (let i = 0; i < this.b.length; i++) { const q = this.b[i]; if (r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]) return true; } return false; };
Placer.prototype.add = function (r) { this.b.push(r); };
const tbox = (s, x, y, h, al) => { const w = TW(s, h), x0 = al === 1 ? x - w / 2 : al === 2 ? x - w : x; return [x0 - 0.05, y - 0.6 * h, x0 + w + 0.05, y + 0.6 * h]; };
// подпись вдоль линии: цепочка маленьких квадратов по оси текста — чтобы наклонная надпись не «занимала» весь прямоугольник
const along = (cx, cy, w, h, angDeg) => { const a = angDeg * Math.PI / 180, n = Math.max(1, Math.ceil(w / (0.4 * h))), r = 0.44 * h, out = []; for (let i = 0; i <= n; i++) { const t = -w / 2 + w * i / n, x = cx + Math.cos(a) * t, y = cy + Math.sin(a) * t; out.push([x - r, y - r, x + r, y + r]); } return out; };
const rbox = (cx, cy, w, h, angDeg) => { const a = angDeg * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), W = (w * c + h * s) / 2, H = (w * s + h * c) / 2; return [cx - W, cy - H, cx + W, cy + H]; };

const LAY = { cab: 'НО_Кабель', cas: 'НО_Футляры', pole: 'НО_Опоры', pname: 'НО_Номера опор', pk: 'НО_Пикеты', len: 'НО_Длины', comp: 'НО_Состав труб', otm: 'НО_Отметки',
  sheet: 'Лист_Рамка и штамп', txt: 'Лист_Текст', sec: 'Лист_Разрез траншеи', hint: 'Defpoints' };
const SES_COL = [1, 30, 3, 5, 6, 8];
const countOf = n => Number.isSafeInteger(+n) && +n > 0 ? +n : null;
const metric = n => {
  const v = Number(String(n ?? '').trim().replace(',', '.'));
  return Number.isFinite(v) && v > 0 ? v : null;
};
const warn = (D, msg) => { if (!D.warnings) D.warnings = []; if (!D.warnings.includes(msg)) D.warnings.push(msg); };


function drawNO(D, m, opt) {
  opt = opt || {};
  const PL = new Placer(), nk = countOf(opt.ncab), issues = new Map();
  const issue = (name, what) => { if (!issues.has(name)) issues.set(name, []); issues.get(name).push(what); };
  const id = p => p.pk || p.n, ends = e => id(e.a) + '–' + id(e.b);
  // трасса и точки — препятствия для подписей
  m.edges.forEach(e => { const n = Math.max(1, Math.ceil(e.len / 0.7)); for (let i = 0; i <= n; i++) { const x = e.a.x + (e.b.x - e.a.x) * i / n, y = e.a.y + (e.b.y - e.a.y) * i / n; PL.add([x - 0.12, y - 0.12, x + 0.12, y + 0.12]); } });
  m.poles.forEach(p => PL.add([p.x - 0.55, p.y - 0.55, p.x + 0.55, p.y + 0.55]));
  // кабель: участками; футляр — синим и контуром
  m.runs.forEach(r => {
    const c = r.pts.map(p => [p.x, p.y]), col = opt.bySurvey ? SES_COL[(r.pts[r.pts.length - 1].ses || 0) % SES_COL.length] : 1;
    D.poly(LAY.cab, c, r.cas ? 5 : col);
    if (r.cas) { const hw = 0.25, left = [], right = [];
      c.forEach((p, i) => { const q = unit(c[Math.max(i - 1, 0)], c[Math.min(i + 1, c.length - 1)]); left.push([p[0] - q[1] * hw, p[1] + q[0] * hw]); right.push([p[0] + q[1] * hw, p[1] - q[0] * hw]); });
      D.poly(LAY.cas, left.concat(right.reverse()), 5, true); }
  });
  // опоры: значок и номер из проекта
  m.poles.forEach(p => { D.circle(LAY.pole, p.x, p.y, 0.45, 7); D.circle(LAY.pole, p.x, p.y, 0.22, 7); D.circle(LAY.pole, p.x, p.y, 0.05, 1); });
  m.poles.forEach(p => {
    const h = 0.8, cand = [[135, 2], [45, 0], [225, 2], [315, 0], [90, 1], [270, 1], [180, 2], [0, 0]]; let best = null;
    for (const r of [1.15, 1.9, 2.8]) { for (const [a, al] of cand) { const x = p.x + r * Math.cos(a * Math.PI / 180), y = p.y + r * Math.sin(a * Math.PI / 180), b = tbox(p.name, x, y, h, al); if (!PL.hit(b)) { best = [x, y, al, b, r]; break; } } if (best) break; }
    if (!best) { issue('Возможное наложение номера опоры', p.name); const x = p.x - 1.15 * 0.7, y = p.y + 1.15 * 0.7; best = [x, y, 2, tbox(p.name, x, y, h, 2), 1.15]; }
    PL.add(best[3]); D.text(LAY.pname, p.name, best[0], best[1], h, 0, best[2], 7);
    if (best[4] > 1.2) D.line(LAY.pname, p.x, p.y, best[0], best[1] - 0.45, 7);
  });
  // пикеты: кружок-точка и номер рядом; в тесноте — на короткой выноске
  const pts = m.pickets || m.points;
  if (opt.nums !== false) pts.forEach(p => {
    const s = String(p.pk || p.n), h = 0.4, isPole = p.code === m.net.pole; if (!isPole) D.circle(LAY.pk, p.x, p.y, 0.08, 6);
    let best = null;
    for (const r of [isPole ? 0.85 : 0.5, 1.2, 1.9, 2.7]) { for (const a of [45, 135, 315, 225, 90, 270, 0, 180]) { const dx = Math.cos(a * Math.PI / 180), dy = Math.sin(a * Math.PI / 180), al = dx > 0.3 ? 0 : dx < -0.3 ? 2 : 1, x = p.x + r * dx, y = p.y + r * dy, b = tbox(s, x, y, h, al); if (!PL.hit(b)) { best = [x, y, al, b, r]; break; } } if (best) break; }
    if (!best) { issue('Не помещается номер пикета', id(p)); return; }
    PL.add(best[3]); D.text(LAY.pk, s, best[0], best[1], h, 0, best[2], 6);
    D.e[D.e.length-1].pk=id(p);
    if (best[4] > 1.0) D.line(LAY.pk, p.x, p.y, best[2] === 0 ? best[3][0] : best[2] === 2 ? best[3][2] : best[0], best[1] - (best[1] > p.y ? 0.28 : -0.28), 6);
  });
  // длины отрезков: вдоль линии, если помещается; иначе — на полке с выноской
  if (opt.dims !== false) m.edges.slice().sort((a, b) => b.len - a.len).forEach(e => {
    if (e.len < 0.05) { issue('Длина короче 5 см без подписи, пикеты', ends(e)); return; }
    const a = [e.a.x, e.a.y], b = [e.b.x, e.b.y], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, u = unit(a, b), nrm = [-u[1], u[0]];
    let ang = Math.atan2(u[1], u[0]) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang <= -90) ang += 180;
    const short = f2(e.len), full = nk + 'к.L=' + short, s = nk && (opt.dimStyle === 'full' || nk > 1) ? full : short, h = 0.5, w = TW(s, h);
    if (e.len >= w + 0.3) for (const sd of [1, -1]) { const x = mx + nrm[0] * 0.55 * sd, y = my + nrm[1] * 0.55 * sd, bs = along(x, y, w, h, ang); if (!bs.some(q => PL.hit(q))) { bs.forEach(q => PL.add(q)); D.text(LAY.len, s, x, y, h, ang, 1, 5); return; } }
    let best = null;
    for (const r of [1.5, 2.3, 3.2, 4.3, 5.5, 7, 9, 11.5]) { for (const sd of [1, -1]) for (const t of [0, 1.4, -1.4]) { const x = mx + nrm[0] * r * sd + u[0] * t, y = my + nrm[1] * r * sd + u[1] * t, al = x >= mx ? 0 : 2, bx = tbox(s, x, y, h, al); if (!PL.hit(bx)) { best = [x, y, al, bx]; break; } if (best) break; } if (best) break; }
    if (!best) { issue('Возможное наложение длины, пикеты', ends(e)); const x = mx + nrm[0] * 1.5, y = my + nrm[1] * 1.5; best = [x, y, 0, tbox(s, x, y, h, 0)]; }
    PL.add(best[3]); D.text(LAY.len, s, best[0], best[1], h, 0, best[2], 5);
    const yl = best[1] - 0.6 * h; D.line(LAY.len, best[3][0], yl, best[3][2], yl, 5); D.line(LAY.len, mx, my, best[2] === 0 ? best[3][0] : best[3][2], yl, 5);
  });
  // состав труб — на самом длинном отрезке участка
  m.runs.forEach(r => {
    if (!r.comp) return;
    const c = r.pts.map(p => [p.x, p.y]); let bi = 1, bl = -1;
    for (let i = 1; i < c.length; i++) { const l = Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]); if (l > bl) { bl = l; bi = i; } }
    const s = r.comp.n + '×d' + r.comp.d + (r.cas ? ' (футляр)' : ''), h = 0.6, w = TW(s, h);
    const ref = id(r.pts[0]) + '–' + id(r.pts[r.pts.length - 1]);
    const a = c[bi - 1], b = c[bi], u = unit(a, b), nrm = [-u[1], u[0]]; let ang = Math.atan2(u[1], u[0]) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang <= -90) ang += 180;
    if (bl >= w + 0.4) for (const sd of [-1, 1]) for (const d of [0.65, 1.4]) { const x = (a[0] + b[0]) / 2 + nrm[0] * d * sd, y = (a[1] + b[1]) / 2 + nrm[1] * d * sd, bs = along(x, y, w, h, ang); if (!bs.some(q => PL.hit(q))) { bs.forEach(q => PL.add(q)); D.text(LAY.comp, s, x, y, h, ang, 1, r.cas ? 5 : 7); return; } }
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    for (const dy of [2, -2, 4, -4, 6, -6]) for (const sign of [-1, 1]) {
      const x = mx + sign * (w / 2 + 1), y = my + dy, box = tbox(s, x, y, h, 1);
      if (PL.hit(box)) continue;
      PL.add(box); D.text(LAY.comp, s, x, y, h, 0, 1, r.cas ? 5 : 7);
      D.line(LAY.comp, mx, my, x - sign * w / 2, box[1], 7);
      D.line(LAY.comp, box[0], box[1], box[2], box[1], 7); return;
    }
    issue('Не помещается состав труб, пикеты', ref);
  });
  if (opt.marks) pts.forEach(p => {
    if (p.code === m.net.pole) return;
    if (!Number.isFinite(p.H)) { issue('Нет высотной отметки, пикеты', id(p)); return; }
    const s=fnum(p.H), h=0.6;
    for(const r of [0.85,1.45,2.1,3,4.2,5.6]) {
      for(const [dx,dy] of [[1,-1],[-1,-1],[1,1],[-1,1],[0,-1],[0,1],[1,0],[-1,0]]) {
        const x=p.x+dx*r, y=p.y+dy*r, al=dx===0?1:dx>0?0:2;
        const b=tbox(s,x,y,h,al);
        if(PL.hit(b))continue;
        PL.add(b);
        D.text(LAY.otm,s,x,y,h,0,al,3);
        D.e[D.e.length-1].pk=id(p);
        if(r>1) {
          const line=b[1]-0.08;
          D.line(LAY.otm,p.x,p.y,x,dy>0?line:b[3],3);
          if(dy>0)D.line(LAY.otm,b[0],line,b[2],line,3);
        }
        return;
      }
    }
    issue('Не помещается отметка, пикеты',id(p));
  });
  issues.forEach((items, title) => warn(D, title + ' (' + items.length + ') — ' + items.slice(0, 12).join(', ') + (items.length > 12 ? '…' : '.')));
}

// ---------- лист: формат по размеру трассы, окно плана ----------
function sheetsNO(m, opt) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  m.points.forEach(p => {
    box[0] = Math.min(box[0], p.x); box[1] = Math.min(box[1], p.y);
    box[2] = Math.max(box[2], p.x); box[3] = Math.max(box[3], p.y);
  });
  if (!box.every(Number.isFinite)) throw new Error('Для компоновки нужны точки с координатами.');
  // У соседних листов по 12 м от линии совмещения. Подпись на границе видна хотя бы на одном листе.
  const pad = 12, bw = box[2] - box[0], bh = box[3] - box[1];
  const [fmt, W, H] = FORMATS.find(f => f[0] === (opt && opt.fmt)) ||
    FORMATS.find(f => (f[1] - RC - 33) * K >= bw + 2 * pad && (f[2] - BB - 13) * K >= bh + 2 * pad) || FORMATS[2];
  const wmm = [28, BB, W - RC - 5, H - 13];
  const dx = (wmm[2] - wmm[0]) * K - 2 * pad, dy = (wmm[3] - wmm[1]) * K - 2 * pad;
  const nx = Math.max(1, Math.ceil(bw / dx)), ny = Math.max(1, Math.ceil(bh / dy));
  const x = box[0] - (nx * dx - bw) / 2, y = box[1] - (ny * dy - bh) / 2;
  const grid = new Map(), key = (i, j) => i + ',' + j;
  const place = (px, py) => {
    const i = Math.max(0, Math.min(nx - 1, Math.floor((px - x) / dx)));
    const j = Math.max(0, Math.min(ny - 1, Math.floor((py - y) / dy)));
    if (grid.has(key(i, j))) return;
    const a = x + i * dx, b = y + j * dy;
    const core = [a, b, a + dx, b + dy], win = [a - pad, b - pad, a + dx + pad, b + dy + pad];
    const X0 = win[0] - wmm[0] * K, Y0 = win[1] - wmm[1] * K;
    grid.set(key(i, j), { fmt, W, H, X0, Y0, wmm, win, core, box, fits: true, i, j, page: grid.size + 1 });
  };
  // Обход по пикетам. У длинной прямой учитываем и листы, где нет ни одной вершины.
  const outgoing = new Map();
  m.edges.forEach(({ a, b }) => {
    if ((a.pk || a.n) > (b.pk || b.n)) [a, b] = [b, a];
    if (!outgoing.has(a)) outgoing.set(a, []);
    outgoing.get(a).push(b);
  });
  (m.pickets || m.points).forEach(a => {
    place(a.x, a.y);
    for (const b of outgoing.get(a) || []) {
      const t = [0, 1], cuts = (u, v, start, step) => {
        for (let k = Math.floor((Math.min(u, v) - start) / step) + 1; start + k * step < Math.max(u, v); k++)
          t.push((start + k * step - u) / (v - u));
      };
      cuts(a.x, b.x, x, dx); cuts(a.y, b.y, y, dy); t.sort((a, b) => a - b);
      for (let k = 1; k < t.length; k++) if (t[k] - t[k - 1] > 1e-10) {
        const f = (t[k] + t[k - 1]) / 2;
        place(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f);
      }
    }
  });
  const sheets = Array.from(grid.values());
  sheets.forEach(s => {
    s.count = sheets.length; s.neighbors = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const other = grid.get(key(s.i + i, s.j + j));
      if (other && other !== s) s.neighbors.push({ i, j, page: other.page });
    }
  });
  return sheets;
}
function sheetNO(m, opt) { return sheetsNO(m, opt)[0]; }

// Каждый лист — отдельная модель DXF. Обрезаем копию графики, не координаты или длины исходных рёбер.
function makeSheetNO(m, lay, o = {}, geo) {
  const D = new I.Dwg();
  D.warnings = []; D.geoN = 0;
  if (geo && geo.G) {
    const key = lay.win.join(' ');
    if (!geo.cache || geo.cache.key !== key) {
      const tmp = new I.Dwg(); I.addGeo(tmp, geo.G, lay.win);
      geo.cache = { key, e: clipPrims(tmp.e, lay.win), lc: tmp.lc };
    }
    D.e = geo.cache.e.slice(); D.lc = Object.assign({}, geo.cache.lc); D.geoN = D.e.length;
  }
  const plan = new I.Dwg();
  drawNO(plan, m, o);
  (plan.warnings || []).forEach(t => warn(D, t));
  clipPrims(plan.e, lay.win).forEach(e => D.e.push(e));
  D.mark('plan', D.geoN);
  if (!D.box.plan) D.box.plan = lay.win;
  const from = D.e.length;
  drawSituation(D, m, lay, geo);
  drawSheetNO(D, m, o, lay);
  D.mark('sheet', from);
  const k = D.e.length;
  const kind = o.kind || m.net.name;
  I.drawLineTable(D, Object.assign({}, m, { net: { name: kind + (lay.count > 1 ? ' (весь объект)' : '') } }), lay.X0, lay.Y0 - 30);
  D.mark('table', k); D.mark('all', 0);
  return D;
}

// Врезка — отдельный слой. Малые линии, тексты и точки не копируем в обзорную схему.
function drawSituation(D, m, lay, geo) {
  const box = lay.box, cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2;
  const needed = Math.max((box[2] - box[0] + 30) / 168, (box[3] - box[1] + 30) / 142);
  const scale = [2, 5, 10, 20, 50, 100].find(s => s >= needed) || Math.ceil(needed);
  const win = [cx - 84 * scale, cy - 71 * scale, cx + 84 * scale, cy + 71 * scale];
  const x0 = lay.X0 + (lay.W - RC + 88) * K, y0 = lay.Y0 + (lay.H - 88) * K;
  const project = ([x, y]) => [x0 + (x - cx) * K / scale, y0 + (y - cy) * K / scale];
  const layer = 'Лист_Ситуационный план';
  D.situation = false; D.situationScale = scale * 1000;
  if (geo && geo.G && D.geoN) {
    const key = win.concat(box).join(' ');
    if (!geo.overview || geo.overview.key !== key) {
      const paths = [], cover = [false, false, false, false];
      I.explode(geo.G, win, e => {
        if (!e.p) return;
        clipPrims([e], win).forEach(line => {
          const first = line.p[0];
          if (!line.p.some(p => Math.hypot(p[0] - first[0], p[1] - first[1]) >= scale)) return;
          line.p.forEach(([x, y]) => {
            if (x < box[0] - 5) cover[0] = true; if (x > box[2] + 5) cover[2] = true;
            if (y < box[1] - 5) cover[1] = true; if (y > box[3] + 5) cover[3] = true;
          });
          paths.push(line);
        });
      });
      geo.overview = { key, paths: paths.length >= 4 && cover.every(Boolean) ? paths : [] };
    }
    D.situation = geo.overview.paths.length > 0;
    geo.overview.paths.forEach(p => D.poly(layer, p.p.map(project), 8, p.closed));
  }
  if (!D.situation) warn(D, 'Для ситуационного плана мало данных подосновы. На врезке показана только схема трассы.');
  m.runs.forEach(r => D.poly(layer, r.pts.map(p => project([p.x, p.y])), 1));
  if (!m.runs.length) m.points.forEach(p => D.circle(layer, ...project([p.x, p.y]), 0.4, 1));
  if (lay.count > 1) {
    const a = Math.max(lay.core[0], win[0]), b = Math.max(lay.core[1], win[1]);
    const c = Math.min(lay.core[2], win[2]), d = Math.min(lay.core[3], win[3]);
    D.poly(layer, [[a,b],[c,b],[c,d],[a,d]].map(project), 5, true);
    D.text(layer, 'Лист ' + lay.page, ...project([(a + c) / 2, d - 4 * scale]), 1.4, 0, 1, 5);
  }
}
const wrap = (s, n) => { const out = []; String(s || '').split(/\n/).forEach(par => { let cur = ''; par.split(/\s+/).forEach(wd => { if (cur && (cur + ' ' + wd).length > n) { out.push(cur); cur = wd; } else cur = cur ? cur + ' ' + wd : wd; }); out.push(cur); }); return out; };

function drawSheetNO(D, m, o, S) {
  o = o || {};
  const X = v => S.X0 + v * K, Y = v => S.Y0 + v * K, W = S.W, H = S.H, L = LAY.sheet, T = LAY.txt;
  const ln = (x1, y1, x2, y2, c, l) => D.line(l || L, X(x1), Y(y1), X(x2), Y(y2), c == null ? 7 : c);
  const rect = (x1, y1, x2, y2, c, l) => D.poly(l || L, [[X(x1), Y(y1)], [X(x2), Y(y1)], [X(x2), Y(y2)], [X(x1), Y(y2)]], c == null ? 7 : c, true);
  const tx = (s, x, y, h, al, c, l) => { if (s != null && String(s) !== '') D.text(l || T, String(s), X(x), Y(y), h * K, 0, al == null ? 1 : al, c == null ? 7 : c); };
  const nk = countOf(o.ncab), Ltr = m.edges.reduce((t, e) => t + e.len, 0), multi = S.count > 1;
  const page = o.releaseCount ? S.page : multi ? S.page : o.sheet || 1, total = o.releaseCount || (multi ? S.count : o.sheets || 1);
  rect(0, 0, W, H, 8); rect(20, 5, W - 5, H - 5);
  const w = S.wmm; rect(w[0], w[1], w[2], w[3]);
  tx('План М1:500' + (multi ? '    Лист ' + page + ' из ' + total : ''), (w[0] + w[2]) / 2, H - 9, 4);
  // Засечки на общей оси совмещения соседних листов. Координаты плана не сдвигаются.
  const seam = 'Лист_Совмещение';
  (S.neighbors || []).forEach(({ i, j, page }) => {
    const [a, b, c, d] = S.core, x = i < 0 ? a : i > 0 ? c : (a + c) / 2;
    const y = j < 0 ? b : j > 0 ? d : (b + d) / 2;
    if (!j) for (const edge of [S.win[1], S.win[3]]) D.line(seam, x, edge, x, edge + (edge < y ? 5 : -5), 5);
    if (!i) for (const edge of [S.win[0], S.win[2]]) D.line(seam, edge, y, edge + (edge < x ? 5 : -5), y, 5);
    // Вдоль поля за рамкой плана, чтобы подпись не перекрывала трассу.
    const tx0 = j ? X(i < 0 ? w[0] + 30 : i > 0 ? w[2] - 30 : w[0] + 90) : X(i < 0 ? w[0] - 4 : w[2] + 2.5);
    const ty0 = j ? Y(j < 0 ? w[1] - 3 : w[3] + 4) : y;
    D.text(seam, 'См. лист ' + page, tx0, ty0, 1.35, j ? 0 : 90, 1, 5);
  });
  const rx0 = W - RC, rx1 = W - 9, sy1 = H - 13, sy0 = sy1 - 150;
  tx((D.situation ? 'Ситуационный план' : 'Схема трассы') + (D.situationScale ? ' М1:' + D.situationScale : ''), (rx0 + rx1) / 2, H - 9, 4);
  rect(rx0, sy0, rx1, sy1);
  // ---- правая колонка: спецификация, итоги, условные обозначения ----
  let y = sy0 - 8;
  const rows = String(o.spec || '').split(/\n/).map(r => r.split(/\s*;\s*/)).filter(r => r.some(Boolean));
  if (rows.length) {
    const cx = [rx0, rx0 + 44, rx0 + 122, rx0 + 158, rx1], rh = 7, dh = 12, top = y;
    tx('Спецификация оборудования', (rx0 + rx1) / 2, y - rh / 2, 3.5); y -= rh; ln(rx0, y, rx1, y);
    ['№ опор', 'Тип опоры, светильника', 'Тип цоколя', 'Кол.'].forEach((s, i) => tx(s, (cx[i] + cx[i + 1]) / 2, y - rh / 2, 2.5)); y -= rh; ln(rx0, y, rx1, y);
    const maxRows = Math.max(0, Math.floor((y - BB - 87 - 5.2 * Object.keys(m.tot).length) / dh));
    if (rows.length > maxRows) warn(D, 'В спецификацию на листе помещается ' + maxRows + ' из ' + rows.length + ' строк. Нужен отдельный лист спецификации.');
    rows.slice(0, maxRows).forEach((r, row) => {
      r.forEach((s, i) => {
        if (i > 3) { warn(D, 'Лишние столбцы спецификации в строке ' + (row + 1) + '.'); return; }
        const ls = wrap(s, [23, 42, 18, 8][i]);
        if (ls.length > 3 || ls.some(t => TW(t, 2.5) > cx[i + 1] - cx[i])) warn(D, 'Проверьте длину текста в строке ' + (row + 1) + ' спецификации.');
        ls.slice(0, 3).forEach((t, j) => tx(t, (cx[i] + cx[i + 1]) / 2, y - dh / 2 + (Math.min(3,ls.length) - 1) * 1.8 - j * 3.6, 2.5));
      }); y -= dh; ln(rx0, y, rx1, y);
    });
    rect(rx0, y, rx1, top); cx.slice(1, -1).forEach(x => ln(x, top - rh, x, y));
    y -= 9;
  }
  tx(multi ? 'Итоги по всему объекту' : 'Итоги по съёмке', rx0, y, 3.5, 0); y -= 6.5;
  const tot = [];
  if (m.edges.length) {
    tot.push(['Длина траншеи Lтр', f2(Ltr) + ' м']);
    if (nk) tot.push(['Кабель в траншее', nk + ' шт.' + (o.cable ? ', ' + o.cable : '') + ' — ' + f2(Ltr * nk) + ' м по плану']);
    else {
      if (o.cable) tot.push(['Марка кабеля', o.cable]);
      warn(D, 'Не задано количество кабелей в траншее. Суммарная длина кабеля не рассчитана.');
    }
  }
  if (m.poles.length) tot.push(['Опор', String(m.poles.length) + ' шт.']);
  Object.keys(m.tot).sort().forEach(k => tot.push([k.replace(/^труба /, 'Труба ').replace(/^футляр /, 'Футляр '), f2(m.tot[k]) + ' м']));
  tot.forEach(r => {
    if (y < BB + 46) { warn(D, 'Не все итоги помещаются на листе. Полный состав приведён в ведомости.'); return; }
    if (TW(r[0]+r[1],2.5) > rx1 - rx0 - 4) warn(D, 'Проверьте наложение подписей в итогах по съёмке.');
    tx(r[0], rx0 + 2, y, 2.5, 0); tx(r[1], rx1, y, 2.5, 2); ln(rx0, y - 2.3, rx1, y - 2.3, 8); y -= 5.2;
  });
  y -= 6; tx('Условные обозначения', rx0, y, 3.5, 0); y -= 7;
  const legend = 'Лист_Условные обозначения', lx = rx0 + 2, item = (draw, s) => { draw(y); tx(s, lx + 20, y, 2.5, 0); y -= 6; };
  if (m.edges.some(e => !e.cas)) item(yy => ln(lx, yy, lx + 16, yy, 1, legend), '— трасса кабеля');
  if (m.edges.some(e => e.cas)) item(yy => rect(lx, yy - 1, lx + 16, yy + 1, 5, legend), '— кабель в футляре');
  if (m.poles.length) item(yy => { D.circle(legend, X(lx + 8), Y(yy), 0.9 * K * 2, 7); D.circle(legend, X(lx + 8), Y(yy), 0.45 * K * 2, 7); }, '— опора');
  if (o.nums !== false && m.points.length) item(yy => { D.circle(legend, X(lx + 6), Y(yy), 0.16, 6); tx('1', lx + 8, yy + 0.8, 1.2, 0, 6, legend); }, '— пикет, номер по каталогу координат');
  if (o.dims !== false && m.edges.length) item(yy => {
    ln(lx, yy - 1, lx + 16, yy - 1, 1, legend);
    tx((nk && (nk > 1 || o.dimStyle === 'full') ? nk + 'к.L=' : '') + f2(m.edges[0].len), lx + 8, yy + 0.8, 1.4, 1, 5, legend);
  }, '— длина отрезка между пикетами, м');
  // ---- нижняя полоса: разрезы траншеи, примечания, штамп ----
  const sx1 = W - 5, sx0 = sx1 - 126, st = 118;
  if (m.edges.length) tx((multi ? 'Весь объект   ' : '') + 'Lтр = ' + f2(Ltr) + ' м', sx1 - 2, st + 3.6, 4, 2); if (o.sign) tx(o.sign, sx0 + 2, st + 3.6, 4, 0);
  const R = [10, 26, 14, 14, 7, 7, 7, 7, 7, 7, 7]; let yy = st; const ys = [st]; R.forEach(h => { yy -= h; ys.push(yy); });
  rect(sx0, ys[ys.length - 1], sx1, st); ys.slice(1, -1).forEach((v, i) => ln(sx0, v, i === 4 ? sx0 + 76 : sx1, v));   // «Согласование» — ячейка на две строки
  tx(o.org, (sx0 + sx1) / 2, (ys[0] + ys[1]) / 2, 4);
  const title = 'Исполнительный чертёж ' + (o.kind || 'кабельной трассы');
  const objLines = wrap([title, o.object].filter(Boolean).join('\n'), 64);
  if (objLines.length > 7 || objLines.some(t => t.length > 69)) warn(D, 'Название объекта не помещается в штамп полностью.');
  if (TW(o.org || '', 4) > 123 || TW(o.designer || '', 2.5) > 37) warn(D, 'Проверьте ширину наименования организации в штампе.');
  const tl = objLines.slice(0, 7); tl.forEach((s, i) => tx(s, (sx0 + sx1) / 2, (ys[1] + ys[2]) / 2 + (tl.length - 1) * 1.7 - i * 3.4, 2.4));
  ln(sx1 - 44, ys[2], sx1 - 44, ys[3]); ln(sx1 - 22, ys[2], sx1 - 22, ys[3]);
  tx('Проектная организация: ' + (o.designer || ''), sx0 + 2, ys[2] - 4.5, 2.5, 0); tx('№ пр: ' + (o.projNo || ''), sx0 + 2, ys[2] - 10, 2.5, 0);
  tx('Лист ' + page, sx1 - 33, (ys[2] + ys[3]) / 2, 2.5); tx('Листов ' + total, sx1 - 11, (ys[2] + ys[3]) / 2, 2.5);
  ln(sx0 + 63, ys[3], sx0 + 63, ys[4]); wrap(o.insp || '', 26).slice(0, 2).forEach((s, i) => tx(s, sx0 + 2, ys[3] - 4.5 - i * 5, 2.5, 0));
  tx('Ордер № ' + (o.order || ''), sx0 + 65, ys[3] - 4.5, 2.5, 0); tx('на право производства работ', sx0 + 65, ys[3] - 9.5, 2.5, 0);
  ln(sx0 + 47, ys[4], sx0 + 47, ys[ys.length - 1]); ln(sx0 + 76, ys[4], sx0 + 76, ys[ys.length - 1]); ln(sx0 + 111, ys[6], sx0 + 111, ys[ys.length - 1]);
  tx('Стр-во начато', sx0 + 2, (ys[4] + ys[5]) / 2, 2.5, 0); tx(o.yStart, sx0 + 61.5, (ys[4] + ys[5]) / 2, 2.5);
  tx('Стр-во окончено', sx0 + 2, (ys[5] + ys[6]) / 2, 2.5, 0); tx(o.yEnd, sx0 + 61.5, (ys[5] + ys[6]) / 2, 2.5);
  tx('Согласование с', sx0 + 101, ys[4] - 4, 2.5); tx('ОПС ' + (o.ops || ''), sx0 + 101, ys[4] - 9.5, 2.5);
  ['Должность', 'Подпись', 'Фамилия', 'Дата'].forEach((s, i) => tx(s, sx0 + [23.5, 61.5, 93.5, 118.5][i], (ys[6] + ys[7]) / 2, 2.5));
  [[o.post1, o.name1], [o.post2, o.name2], [o.post3, o.name3]].forEach((r, i) => { tx(r[0], sx0 + 2, (ys[7 + i] + ys[8 + i]) / 2, 2.5, 0); tx(r[1], sx0 + 78, (ys[7 + i] + ys[8 + i]) / 2, 2.5, 0); });
  // Только введённые или измеренные данные. Тип прибора, материал и покрытие из названия сети не следуют.
  const notes = [];
  const declared = pipeDiameter(o.pipe), pipes = m.runs.filter(r => !r.cas);
  if (o.pipe && pipes.length && declared && pipes.every(r => r.comp && r.comp.d === declared))
    notes.push('Обозначение трубы — ' + o.pipe + '.');
  else if (o.pipe && pipes.length && !declared) warn(D, 'Для сверки трубы укажите диаметр, например d63. Обозначение из поля не перенесено.');
  if (o.device) notes.push('Прибор — ' + o.device + '.');
  if (o.cable) notes.push('Марка кабеля — ' + o.cable + '.');
  if (metric(o.depth)) notes.push('Глубина до оси, м — ' + String(o.depth).replace('.', ',') + '.');
  if (metric(o.trenchW)) notes.push('Ширина траншеи, м — ' + String(o.trenchW).replace('.', ',') + '.');
  String(o.notes || '').split(/\n/).filter(s => s.trim()).forEach(s => notes.push(s.trim()));
  const nx = sx0 - 105; let ny = st - 9;
  if (notes.length) tx('Примечания', nx, ny + 6, 3.5, 0);
  notes.forEach((s, i) => wrap((i + 1) + '. ' + s, 56).forEach(t => {
    if (ny < 9 || t.length > 60) { warn(D, 'Примечания не помещаются на листе полностью.'); return; }
    tx(t, nx, ny, 2.4, 0); ny -= 4;
  }));
  drawSections(D, S, m, o, nx);
}

// Диаметр только при явном обозначении. Числа из «ПЭ 100» и «SDR 13,6» не являются диаметром.
function pipeDiameter(pipe) {
  const match = /(?:[ø⌀∅]|%%c|(?:^|[^а-яa-z])[dд])\s*=?\s*(\d{2,4})(?!\d)/i.exec(pipe || '') ||
    /(?:^|\s)(\d{2,4})\s*мм/i.exec(pipe || '') || /^(\d{2,4})$/.exec(String(pipe || '').trim());
  return match && +match[1];
}
function drawSections(D, S, m, o, end) {
  if (!m.edges.length) return;
  const depth = metric(o.depth), width = metric(o.trenchW);
  const manual = pipeDiameter(o.pipe), types = new Map();
  m.runs.forEach(r => {
    const c = r.comp;
    if (!r.cas && c && manual && manual !== c.d) warn(D, 'Диаметр из поля «Труба» не совпадает с кодом d' + c.d + '. На разрезе принят код съёмки.');
    const d = c ? c.d : !r.cas ? manual : null, n = c ? c.n : null;
    if (!countOf(d) || !countOf(n)) {
      warn(D, 'Нет полного состава ' + (r.cas ? 'футляра' : 'трубы') + '. Разрез этого участка не построен.'); return;
    }
    const label = (r.cas ? 'Футляр ' : 'Труба ') + n + '×d' + d + ' мм';
    types.set(label, { d, n, cas: r.cas });
  });
  if (!depth || !width) { warn(D, 'Разрез траншеи не построен. Укажите глубину до оси и ширину траншеи в метрах.'); return; }
  if (!types.size) return;
  const X = v => S.X0 + v * K, Y = v => S.Y0 + v * K, layer = LAY.sec;
  const line = (x, y, a, b) => D.line(layer, X(x), Y(y), X(a), Y(b), 7);
  const text = (s, x, y, h, ang) => D.text(layer, s, X(x), Y(y), h * K, ang || 0, 1, 7);
  const slots = Math.min(types.size, Math.floor((end - 32) / 80));
  const size = Math.min(115, (end - 32) / slots);
  let i = 0;
  types.forEach(({ d, n, cas }, label) => {
    if (i >= slots) { warn(D, 'На листе недостаточно места для всех разрезов траншеи.'); return; }
    if (n * d > width * 1000 + 1e-6 || d / 2 >= depth * 1000) {
      warn(D, label + ' — размещение в один ряд не подходит для заданных размеров траншеи. Уточните разрез.'); return;
    }
    const cx = 30 + size * (i++ + 0.5), w = size - 34, a = cx - w / 2, b = cx + w / 2;
    const y = 98, axis = 40, rad = Math.min(13, d * w / (2000 * width));
    text('Схема разреза траншеи', cx, 115, 3.1);
    text(label, cx, 108, 2.7);
    line(a - 9, y, a, y); line(b, y, b + 9, y);
    line(a, y, a, axis - 14); line(b, y, b, axis - 14);
    for (let k = 0; k < n; k++) D.circle(layer, X(cx + (2 * k - n + 1) * rad), Y(axis), rad * K, cas ? 5 : 1);
    line(a - 6, y, a - 6, axis); line(a - 8, axis, a - 4, axis);
    text(String(Math.round(depth * 1000)), a - 10, (y + axis) / 2, 2.4, 90);
    line(a, 21, b, 21); line(a, 19, a, 23); line(b, 19, b, 23);
    text(String(Math.round(width * 1000)), cx, 17, 2.4);
    text('Условно, размеры в мм', cx, 10, 2.2);
  });
}
// геоподоснова обрезается по окну плана: линии не выходят на штамп и поля листа
function clipPrims(E, w) {
  const out = [], code = (x, y) => (x < w[0] ? 1 : x > w[2] ? 2 : 0) | (y < w[1] ? 4 : y > w[3] ? 8 : 0);
  const seg = (a, b) => { let x0 = a[0], y0 = a[1], x1 = b[0], y1 = b[1], c0 = code(x0, y0), c1 = code(x1, y1);
    for (let k = 0; k < 8; k++) { if (!(c0 | c1)) return [[x0, y0], [x1, y1]]; if (c0 & c1) return null;
      const c = c0 || c1; let x, y;
      if (c & 8) { x = x0 + (x1 - x0) * (w[3] - y0) / (y1 - y0); y = w[3]; } else if (c & 4) { x = x0 + (x1 - x0) * (w[1] - y0) / (y1 - y0); y = w[1]; }
      else if (c & 2) { y = y0 + (y1 - y0) * (w[2] - x0) / (x1 - x0); x = w[2]; } else { y = y0 + (y1 - y0) * (w[0] - x0) / (x1 - x0); x = w[0]; }
      if (c === c0) { x0 = x; y0 = y; c0 = code(x0, y0); } else { x1 = x; y1 = y; c1 = code(x1, y1); } }
    return null; };
  E.forEach(e => {
    if (e.t === 'T') {
      // Проверяем всю строку с учётом точки привязки и угла, а не только начало.
      const a = e.ang * Math.PI / 180, width = TW(e.s, e.h);
      const dx = (1 - e.al) * width / 2, dy = e.v === 3 ? -e.h / 2 : e.v === 0 || e.v === 1 ? e.h / 2 : 0;
      const b = rbox(e.x + dx * Math.cos(a) - dy * Math.sin(a), e.y + dx * Math.sin(a) + dy * Math.cos(a), width, 1.2 * e.h, e.ang);
      if (!code(b[0], b[1]) && !code(b[2], b[3])) out.push(e);
      return;
    }
    if (e.t === 'C') {
      if (!code(e.x - e.r, e.y - e.r) && !code(e.x + e.r, e.y + e.r)) out.push(e);
      return;
    }
    if (!e.p) { out.push(e); return; }
    if (e.p.every(q => !code(q[0], q[1]))) { out.push(e); return; }
    const pts = e.closed ? e.p.concat([e.p[0]]) : e.p; let run = null;
    for (let i = 1; i < pts.length; i++) { const r = seg(pts[i - 1], pts[i]);
      if (!r || (r[0][0] === r[1][0] && r[0][1] === r[1][1])) { run = null; continue; }
      if (run && run[run.length - 1][0] === r[0][0] && run[run.length - 1][1] === r[0][1]) run.push(r[1]); else { run = [r[0], r[1]]; out.push(Object.assign({}, e, { t: 'P', p: run, closed: false })); } }
  });
  return out;
}
Object.assign(I, { clipPrims, numberPickets, drawNO, sheetNO, sheetsNO, makeSheetNO, drawSheetNO, NO_LAYERS: LAY });
})();
