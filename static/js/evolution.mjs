// Evolution map (evolution.html?id=<topic>): research lanes over time, papers as nodes, citation links and the main path.
const root = document.documentElement, $ = id => document.getElementById(id);
const tr = (zh, en) => root.lang === 'en' ? en : zh;
const params = new URLSearchParams(location.search);
const node = (tag, text, cls) => { const el = document.createElement(tag); if (text != null) el.textContent = text; if (cls) el.className = cls; return el; };
const fmt = n => n.toLocaleString(tr('zh-CN', 'en'));
const paperUrl = id => 'paper.html?' + new URLSearchParams({ id });
const link = (text, href, cls) => { const a = node('a', text, cls); a.href = href; return a; };
const LANE_COLOR = ['var(--ev1)', 'var(--ev2)', 'var(--ev3)', 'var(--ev4)', 'var(--ev5)', 'var(--ev6)', 'var(--ev7)'];
const KIND = { builds: ['承接', 'Builds on'], review: ['综述归纳', 'Review'], evaluate: ['评测对照', 'Evaluation'] };
const ROLE = { corresponding: ['通讯作者', 'Corresponding'], last: ['末位作者', 'Last author'] };

let data, byId, laneIndex, sel = { type: 'overview' }, edgeMode = 'key', layout, zoom = 'fit', primerOpen = params.get('card') === '1';
// 'fit' scales the map to the page width (the lane column takes 150px).
const scale = () => zoom === 'fit' ? Math.max(0.4, Math.min(1, ((document.querySelector('.t-shell')?.clientWidth || 1200) - 154) / layout.width)) : zoom;

// Card layout: papers placed by date along wide lanes; key papers are cards, others small tags.
// Approximate rendered width: CJK characters are about one em, Latin about 0.58 em.
const textW = (s, px) => [...s].reduce((w, c) => w + (c.codePointAt(0) >= 0x2e80 ? px : px * 0.58), 0);
const subLine = n => n.name ? `${n.name} · ${n.date.slice(0, 7)}` : `${n.date.slice(0, 7)} · ${n.venue.length > 14 ? n.venue.slice(0, 13) + '…' : n.venue}`;

const STAGE_H = 56;
// Year range of a stage period such as '2024' or '2025–2026'.
const stageSpan = st => { const ys = String(st.period).match(/\d{4}/g) || ['2024']; return [ys[0], ys[ys.length - 1]]; };
const stageOf = id => { const [lid, k] = id.split(':'); const lane = data.lanes.find(l => l.id === lid); return { lane, st: lane?.stages?.[Number(k)], k: Number(k) }; };

function computeLayout() {
  const span = 1900, padX = 24, top = 40, rowH = 62, lanePad = 12;
  const t0 = Date.parse('2024-01-01'), t1 = Date.parse('2027-01-01');
  const xOf = d => padX + (Date.parse(d) - t0) / (t1 - t0) * span;
  const pos = new Map(), lanes = [];
  let y = top;
  data.lanes.forEach((lane, li) => {
    const items = data.nodes.filter(n => n.lane === lane.id).sort((a, b) => a.date.localeCompare(b.date));
    const rowsEnd = [];
    for (const n of items) {
      const w = n.primary ? Math.min(290, Math.max(128, textW(n.label, 15) + 30, textW(subLine(n), 10.5) + 26)) : Math.min(230, textW(n.label, 11.5) + 22);
      const h = n.primary ? 50 : 28;
      let x = xOf(n.date);
      let row = rowsEnd.findIndex(end => end + 14 < x);
      if (row < 0) { row = rowsEnd.length; rowsEnd.push(-Infinity); }
      rowsEnd[row] = x + w;
      pos.set(n.id, { x, w, h, row, li });
    }
    const head = lane.stages?.length ? STAGE_H : 0;
    const rows = Math.max(1, rowsEnd.length), laneH = head + rows * rowH + lanePad * 2;
    for (const n of items) { const p = pos.get(n.id); p.y = y + head + lanePad + p.row * rowH + (rowH - p.h) / 2; p.cy = p.y + p.h / 2; }
    lanes.push({ lane, li, y, h: laneH, head });
    y += laneH;
  });
  const width = padX * 2 + span + 160;
  return { top, width, height: y + 16, xOf, pos, lanes };
}

function svgEl(tag, attrs) { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]); return e; }

// Orthogonal route with rounded corners. Normally from the cited card's right edge to the citing card's
// left edge; when the two overlap in time, from one card's bottom (or top) edge to the other's.
function route(a, b, offset) {
  const xa = a.x + a.w, ya = a.cy, xb = b.x, yb = b.cy;
  if (xb - xa < 30) {
    const down = b.cy > a.cy;
    const sx = Math.min(a.x + a.w - 14, Math.max(a.x + 14, b.x + 18)), sy = down ? a.y + a.h : a.y;
    const ex = Math.min(b.x + b.w - 14, Math.max(b.x + 18, sx)), ey = down ? b.y : b.y + b.h;
    if (Math.abs(ex - sx) < 2) return { d: `M ${sx} ${sy} V ${ey}`, segs: [[sx, sy, ex, ey]] };
    const my = (sy + ey) / 2;
    return { d: `M ${sx} ${sy} V ${my} H ${ex} V ${ey}`, segs: [[sx, sy, sx, my], [sx, my, ex, my], [ex, my, ex, ey]] };
  }
  const mid = Math.round(xa + (xb - xa) * 0.5 + offset), r = Math.min(8, Math.abs(yb - ya) / 2, (xb - xa) / 4);
  if (Math.abs(yb - ya) < 1) return { d: `M ${xa} ${ya} H ${xb}`, segs: [[xa, ya, xb, yb]] };
  const s = yb > ya ? 1 : -1;
  return { d: `M ${xa} ${ya} H ${mid - r} Q ${mid} ${ya} ${mid} ${ya + s * r} V ${yb - s * r} Q ${mid} ${yb} ${mid + r} ${yb} H ${xb}`,
           segs: [[xa, ya, mid, ya], [mid, ya, mid, yb], [mid, yb, xb, yb]] };
}

// Place a label along the route where it does not cover any card or an earlier label.
function placeLabel(segs, w, boxes) {
  const free = (x, y) => boxes.every(b => x + w / 2 < b.x - 4 || x - w / 2 > b.x + b.w + 4 || y + 10 < b.y - 3 || y - 10 > b.y + b.h + 3);
  const tries = [];
  for (const [x1, y1, x2, y2] of segs) for (const t of [0.5, 0.3, 0.7, 0.15, 0.85]) tries.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]);
  return tries.find(([x, y]) => free(x, y)) || null;
}

function drawMap() {
  const L = layout, W = L.width, H = L.height, zoom = scale();
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, width: W * zoom, height: H * zoom, style: `width:${W * zoom}px;height:${H * zoom}px;max-width:none`, role: 'group', 'aria-label': tr('演化图', 'Evolution map') });
  const defs = svgEl('defs', {});
  for (const [id, cls] of [['ev-arrow', 'builds'], ['ev-arrow-main', 'main'], ['ev-arrow-review', 'review'], ['ev-arrow-evaluate', 'evaluate']]) {
    const m = svgEl('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: cls === 'main' ? 13 : 9, markerHeight: cls === 'main' ? 13 : 9, markerUnits: 'userSpaceOnUse', orient: 'auto' });
    m.append(svgEl('path', { d: 'M 0 1 L 9 5 L 0 9 z', class: 'ev-arrowhead ' + cls })); defs.append(m);
  }
  svg.append(defs);
  svg.addEventListener('click', ev => { if (ev.target === svg || ev.target.classList.contains('ev-lane')) { if (sel.type !== 'overview') select({ type: 'overview' }); } });
  for (const { lane, li, y, h } of L.lanes) svg.append(svgEl('rect', { x: 0, y, width: W, height: h, class: 'ev-lane' + (li % 2 ? ' alt' : '') + (sel.type === 'lane' && sel.id === lane.id ? ' on' : '') }));
  for (const yr of ['2024', '2025', '2026', '2027']) {
    for (const q of (yr === '2027' ? ['01'] : ['01', '04', '07', '10'])) {
      const x = L.xOf(`${yr}-${q}-01`), major = q === '01';
      svg.append(svgEl('line', { x1: x, x2: x, y1: L.top - (major ? 14 : 6), y2: H - 8, class: 'ev-year-line' + (major ? ' major' : '') }));
      const t = svgEl('text', { x: x + 6, y: L.top - (major ? 20 : 10), class: major ? 'ev-year' : 'ev-quarter' });
      t.textContent = major ? (yr === '2027' ? '' : yr) : `${Number(q)}月`;
      svg.append(t);
    }
  }
  const focus = sel.type === 'paper' ? sel.id : null, laneFocus = sel.type === 'lane' ? sel.id : null;
  const stagePapers = sel.type === 'stage' ? new Set(stageOf(sel.id).st?.papers || []) : null;
  // Stage strips: each line's stages drawn as labelled bands across their years (above links, below cards).
  const stagesG = svgEl('g', {});
  for (const { lane, li, y, h, head } of L.lanes) {
    if (!head) continue;
    const color = LANE_COLOR[li];
    lane.stages.forEach((st, k) => {
      const [a, b] = stageSpan(st), x0 = L.xOf(`${a}-01-01`) + 3, x1 = L.xOf(`${Number(b) + 1}-01-01`) - 3, id = `${lane.id}:${k}`, on = sel.type === 'stage' && sel.id === id;
      if (k) stagesG.append(svgEl('line', { x1: x0 - 3, x2: x0 - 3, y1: y + 6, y2: y + h - 4, class: 'ev-stage-split', stroke: color }));
      const g = svgEl('g', { class: 'ev-stage' + (on ? ' on' : ''), tabindex: 0, role: 'button', 'aria-label': `${lane.name}：${st.period} ${st.title}` });
      g.append(svgEl('rect', { x: x0, y: y + 6, width: x1 - x0, height: STAGE_H - 12, rx: 8, class: 'ev-stage-bg' }));
      g.append(svgEl('rect', { x: x0, y: y + 6, width: x1 - x0, height: STAGE_H - 12, rx: 8, class: 'ev-stage-box', fill: color, stroke: color }));
      g.append(svgEl('rect', { x: x0, y: y + 6, width: 5, height: STAGE_H - 12, rx: 2.5, fill: color }));
      const t = svgEl('text', { x: x0 + 16, y: y + 6 + (STAGE_H - 12) / 2 + 7, class: 'ev-stage-text' });
      const per = svgEl('tspan', { class: 'ev-stage-period' }); per.textContent = st.period + '  ';
      const room = x1 - x0 - 30 - textW(st.period + '  ', 16);
      let title = st.title; while (title.length > 2 && textW(title, 20) > room) title = title.slice(0, -1);
      const tt = svgEl('tspan', { class: 'ev-stage-title' }); tt.textContent = title === st.title ? title : title.slice(0, -1) + '…';
      t.append(per, tt); g.append(t);
      const title2 = svgEl('title', {}); title2.textContent = `${st.title}：${st.body}`; g.append(title2);
      const pick = () => select({ type: 'stage', id, at: [x0 + 10, y + STAGE_H] });
      g.addEventListener('click', pick); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      g.addEventListener('mouseenter', () => { if (sel.type !== 'stage') highlight(st.papers || []); });
      g.addEventListener('mouseleave', () => { if (sel.type !== 'stage') highlight(null); });
      stagesG.append(g);
    });
  }
  const mainNodes = new Set(data.mainPath.flat());
  const near = new Set();
  if (focus) data.edges.forEach(e => { if (e.from === focus) near.add(e.to); if (e.to === focus) near.add(e.from); });
  const casing = svgEl('g', {}), ink = svgEl('g', {}), labels = svgEl('g', {});
  // Spread vertical segments that would otherwise sit on top of each other.
  const used = new Map(), pending = [];
  data.edges.map((e, i) => ({ e, i })).sort((a, b) => Number(a.e.main) - Number(b.e.main)).forEach(({ e, i }) => {
    const touchesFocus = focus && (e.from === focus || e.to === focus);
    // Key mode: main path and annotated links, plus every link of the selected paper.
    if (!(e.main || touchesFocus || (sel.type === 'edge' && sel.i === i) || edgeMode === 'all' || (edgeMode === 'key' && e.tag))) return;
    const cited = L.pos.get(e.to), citing = L.pos.get(e.from);
    const key = Math.round((cited.x + cited.w + citing.x) / 2 / 6);
    const k = used.get(key) || 0; used.set(key, k + 1);
    const { d, segs } = route(cited, citing, (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 5);
    const touches = focus && (e.from === focus || e.to === focus);
    const chosen = sel.type === 'edge' && sel.i === i;
    const inLane = laneFocus && (byId.get(e.from).lane === laneFocus || byId.get(e.to).lane === laneFocus);
    const washed = (focus && !touches) || (laneFocus && !inLane) || (sel.type === 'edge' && !chosen) || (stagePapers && !stagePapers.has(e.from) && !stagePapers.has(e.to));
    const cls = e.main ? 'main' : e.kind;
    const g = svgEl('g', { class: 'ev-edge' + (washed ? ' washed' : '') + (touches || chosen ? ' chosen' : ''), role: 'button', tabindex: -1 });
    g.append(svgEl('path', { d, class: 'ev-casing' + (e.main ? ' main' : '') }));
    g.append(svgEl('path', { d, class: 'ev-ink ' + cls, 'marker-end': `url(#${e.main ? 'ev-arrow-main' : e.kind === 'builds' ? 'ev-arrow' : 'ev-arrow-' + e.kind})` }));
    g.append(svgEl('path', { d, class: 'ev-hit' }));
    const title = svgEl('title', {}); title.textContent = `${KIND[e.kind][0]}：${byId.get(e.to).label} → ${byId.get(e.from).label}${e.note ? '。' + e.note : ''}`; g.append(title);
    g.addEventListener('click', ev => select({ type: 'edge', i, at: mapPoint(ev) }));
    (e.main ? ink : casing).append(g);
    if (e.tag && !washed) pending.push({ e, i, segs, force: touches || chosen });
  });
  // Labels: cards first, then labels of selected links, then the rest where they fit.
  const boxes = data.nodes.map(n => L.pos.get(n.id)).map(p => ({ x: p.x, y: p.y, w: p.w, h: p.h }));
  pending.sort((a, b) => Number(b.force) - Number(a.force) || Number(b.e.main) - Number(a.e.main));
  for (const { e, i, segs, force } of pending) {
    {
      const text = `${tr(...KIND[e.kind])} · ${e.tag}`;
      const tw = text.length * 11 + 12;
      let at = placeLabel(segs, tw, boxes);
      if (!at && force) { const [x1, y1, x2, y2] = segs[Math.floor(segs.length / 2)]; at = [(x1 + x2) / 2, (y1 + y2) / 2]; }
      if (!at) continue;
      const [lx, ly] = at; boxes.push({ x: lx - tw / 2, y: ly - 10, w: tw, h: 20 });
      const lg = svgEl('g', { class: 'ev-edge-label' + (e.main ? ' main' : ''), role: 'button', tabindex: -1 });
      lg.append(svgEl('rect', { x: lx - tw / 2, y: ly - 10, width: tw, height: 20, rx: 10 }));
      const t = svgEl('text', { x: lx, y: ly + 4, 'text-anchor': 'middle' }); t.textContent = text; lg.append(t);
      lg.addEventListener('click', ev => select({ type: 'edge', i, at: mapPoint(ev) }));
      labels.append(lg);
    }
  }
  svg.append(casing, ink, stagesG);
  for (const n of data.nodes) {
    const p = L.pos.get(n.id), color = LANE_COLOR[p.li];
    const washed = (focus && n.id !== focus && !near.has(n.id)) || (laneFocus && n.lane !== laneFocus) || (stagePapers && !stagePapers.has(n.id)) || (edgeMode === 'main' && !focus && !mainNodes.has(n.id));
    const g = svgEl('g', { class: 'ev-paper' + (n.primary ? ' primary' : ' minor') + (n.id === focus ? ' chosen' : '') + (near.has(n.id) ? ' near' : '') + (washed ? ' washed' : '') + (mainNodes.has(n.id) ? ' main' : ''), 'data-id': n.id, tabindex: 0, role: 'button', 'aria-label': `${n.label}${n.name ? '（' + n.name + '）' : ''}，${n.date}，${n.citations} 次被引` });
    g.append(svgEl('rect', { x: p.x, y: p.y, width: p.w, height: p.h, rx: n.primary ? 7 : 6, class: 'ev-box', stroke: color }));
    if (n.primary) {
      g.append(svgEl('rect', { x: p.x + 2, y: p.y + 7, width: 3.5, height: p.h - 14, rx: 1.5, fill: color }));
      const t1 = svgEl('text', { x: p.x + 12, y: p.y + 21, class: 'ev-name' }); t1.textContent = n.label;
      const t2 = svgEl('text', { x: p.x + 12, y: p.y + 39, class: 'ev-sub' }); t2.textContent = subLine(n);
      g.append(t1, t2);
    } else {
      const t1 = svgEl('text', { x: p.x + 10, y: p.y + 18, class: 'ev-tag' }); t1.textContent = n.label; g.append(t1);
    }
    const title = svgEl('title', {}); title.textContent = `${n.name ? n.name + '：' : ''}${n.title}（${n.venue} · ${n.date} · ${fmt(n.citations)} ${tr('次被引', 'citations')}）`; g.append(title);
    const pick = () => select({ type: 'paper', id: n.id });
    g.addEventListener('click', pick); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    svg.append(g);
  }
  svg.append(labels);
  // Lane names in a column that stays put while the map scrolls sideways.
  const names = node('div', null, 'ev-names'); names.style.height = H * zoom + 'px';
  for (const { lane, li, y, h } of L.lanes) {
    const b = node('button', null, 'ev-name-tag' + (sel.type === 'lane' && sel.id === lane.id ? ' on' : '')); b.type = 'button';
    b.style.top = y * zoom + 'px'; b.style.height = h * zoom + 'px'; b.style.setProperty('--lane', LANE_COLOR[li]);
    b.append(node('strong', lane.name), node('span', lane.question));
    b.addEventListener('click', () => select({ type: 'lane', id: lane.id }));
    names.append(b);
  }
  const scroller = node('div', null, 'ev-map'); scroller.append(names, svg);
  const pop = popover(zoom);
  if (pop) scroller.append(pop);
  return scroller;
}

// Standalone SVG of the map as drawn: computed colours and fonts are written onto each element
// (CSS variables do not resolve outside the site) and the lane-name column is drawn on the left.
const STYLE_PROPS = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'stroke-opacity', 'opacity', 'font-size', 'font-weight', 'text-decoration'];
function exportSvg() {
  const live = document.querySelector('.ev-map svg'); if (!live) return;
  const NAMES = 210, W = layout.width, H = layout.height, cs = getComputedStyle(document.querySelector('.ev-map'));
  const font = getComputedStyle(document.body).fontFamily + ', "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
  const copy = live.cloneNode(true);
  const src = [live, ...live.querySelectorAll('*')], dst = [copy, ...copy.querySelectorAll('*')];
  src.forEach((el, i) => {
    const c = getComputedStyle(el), out = dst[i];
    out.removeAttribute('class'); out.removeAttribute('tabindex'); out.removeAttribute('role');
    if (i === 0) return;
    for (const a of [...out.attributes]) if (a.value.includes('var(')) out.removeAttribute(a.name);
    out.setAttribute('style', STYLE_PROPS.map(k => `${k}:${c.getPropertyValue(k)}`).join(';'));
  });
  copy.querySelectorAll('title').forEach(t => t.remove());
  dst.forEach((el, i) => { if (src[i].classList?.contains('ev-hit')) el.remove(); });
  const svg = svgEl('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: `0 0 ${W + NAMES} ${H}`, width: W + NAMES, height: H, 'font-family': font });
  svg.append(svgEl('rect', { x: 0, y: 0, width: W + NAMES, height: H, fill: cs.backgroundColor }));
  const map = svgEl('g', { transform: `translate(${NAMES} 0)` }); map.append(...copy.childNodes); svg.append(map);
  // Lane-name column, wrapped by measured width.
  const ctx = document.createElement('canvas').getContext('2d');
  const wrap = (text, size, weight, max) => {
    ctx.font = `${weight} ${size}px ${font}`; const lines = []; let line = '';
    for (const ch of text) { if (line && ctx.measureText(line + ch).width > max) { lines.push(line); line = ''; } line += ch; }
    return line ? [...lines, line] : lines;
  };
  const text = cs.color, muted = getComputedStyle(document.querySelector('.ev-name-tag span') || document.body).color;
  const stroke = getComputedStyle(document.querySelector('.ev-names')).borderRightColor;
  const band = getComputedStyle(document.querySelector('.ev-lane.alt') || live).fill;
  const col = svgEl('g', {});
  col.append(svgEl('line', { x1: NAMES - 0.5, x2: NAMES - 0.5, y1: 0, y2: H, stroke, 'stroke-width': 1 }));
  for (const { lane, li, y, h } of layout.lanes) {
    const color = getComputedStyle(document.querySelector('.ev-map')).getPropertyValue(LANE_COLOR[li].slice(4, -1)).trim();
    if (li % 2) col.append(svgEl('rect', { x: 0, y, width: NAMES - 1, height: h, fill: band }));
    col.append(svgEl('rect', { x: 0, y, width: 5, height: h, fill: color }));
    const name = wrap(lane.name, 15, 700, NAMES - 34), q = wrap(lane.question, 12, 400, NAMES - 34);
    const total = name.length * 19 + 6 + q.length * 17;
    let ty = y + (h - total) / 2 + 14;
    for (const l of name) { const t = svgEl('text', { x: 18, y: ty, fill: text, 'font-size': 15, 'font-weight': 700 }); t.textContent = l; col.append(t); ty += 19; }
    ty += 4;
    for (const l of q) { const t = svgEl('text', { x: 18, y: ty, fill: muted, 'font-size': 12 }); t.textContent = l; col.append(t); ty += 17; }
  }
  svg.append(col);
  const blob = new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${data.topic}-evolution.svg`;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Papers of a stage light up on the map while the pointer is over the stage.
function highlight(ids) {
  const map = document.querySelector('.ev-map'); if (!map) return;
  map.classList.toggle('has-hi', !!ids);
  map.querySelectorAll('.ev-paper').forEach(g => g.classList.toggle('hi', !!ids && ids.includes(g.dataset.id)));
}
function paperChip(id) {
  const n = byId.get(id); if (!n) return null;
  const b = node('button', n.label, 'ev-chip'); b.type = 'button'; b.title = n.title;
  b.addEventListener('click', () => { select({ type: 'paper', id }); document.querySelector('.ev-map')?.scrollIntoView({ block: 'nearest' }); });
  return b;
}
function stageList(lane) {
  const ol = node('ol', null, 'ev-stages');
  for (const st of lane.stages) {
    const li = node('li'), head = node('p', null, 'ev-stage-head');
    head.append(node('span', st.period, 'ev-period'), node('strong', st.title));
    li.append(head);
    if (st.why) li.append(node('p', tr('为什么变：', 'Why it changed: ') + st.why, 'ev-why'));
    li.append(node('p', st.body, 'ev-text'));
    const chips = node('p', null, 'ev-chips'); (st.papers || []).forEach(id => { const c = paperChip(id); if (c) chips.append(c); }); li.append(chips);
    li.addEventListener('mouseenter', () => highlight(st.papers || []));
    li.addEventListener('mouseleave', () => highlight(null));
    ol.append(li);
  }
  return ol;
}
// Field primer above the map. Layout borrows from topic pages such as Our World in Data:
// key points first, then each part in the form that suits it, with details on demand.
let primerModule = 0;
const chipRow = ids => { const p = node('span', null, 'ev-chips'); (ids || []).forEach(id => { const c = paperChip(id); if (c) p.append(c); }); return p; };
const splitHead = text => { const i = text.indexOf('：'); return i < 0 ? [text, ''] : [text.slice(0, i), text.slice(i + 1)]; };
function pSection(sec, cls, ...kids) {
  const s = node('section', null, 'pm-sec ' + (cls || '')); s.id = 'pm-' + sec.id;
  s.append(node('h3', sec.title)); if (sec.body) s.append(node('p', sec.body, 'pm-lead')); s.append(...kids.filter(Boolean));
  return s;
}
function pLoop(sec) {
  const items = sec.items || [], ring = items.slice(0, 3), hub = items[3];
  const W = 300, H = 270, cx = 150, cy = 140, R = 96;
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, style: `width:${W}px;height:${H}px;max-width:100%`, class: 'pm-loop', role: 'group', 'aria-label': sec.title });
  const defs = svgEl('defs', {}); const m = svgEl('marker', { id: 'pm-arrow', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 8, markerHeight: 8, orient: 'auto' });
  m.append(svgEl('path', { d: 'M0 1 L9 5 L0 9z', class: 'pm-arrowhead' })); defs.append(m); svg.append(defs);
  const at = k => { const a = -Math.PI / 2 + k * 2 * Math.PI / ring.length; return [cx + R * Math.cos(a), cy + R * Math.sin(a)]; };
  ring.forEach((_, k) => {
    const a0 = -Math.PI / 2 + k * 2 * Math.PI / ring.length + 0.42, a1 = -Math.PI / 2 + (k + 1) * 2 * Math.PI / ring.length - 0.42;
    svg.append(svgEl('path', { d: `M ${cx + R * Math.cos(a0)} ${cy + R * Math.sin(a0)} A ${R} ${R} 0 0 1 ${cx + R * Math.cos(a1)} ${cy + R * Math.sin(a1)}`, class: 'pm-arc', 'marker-end': 'url(#pm-arrow)' }));
  });
  const nodeG = (k, x, y, r, label, hubCls) => {
    const g = svgEl('g', { class: 'pm-node' + hubCls + (primerModule === k ? ' on' : ''), tabindex: 0, role: 'button', 'aria-pressed': String(primerModule === k) });
    g.append(svgEl('circle', { cx: x, cy: y, r }));
    const t = svgEl('text', { x, y: y + 5, 'text-anchor': 'middle' }); t.textContent = label; g.append(t);
    const pick = () => { primerModule = k; const sec2 = document.getElementById('pm-' + sec.id); sec2.replaceWith(pLoop(sec)); };
    g.addEventListener('click', pick); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    return g;
  };
  ring.forEach((it, k) => { const [x, y] = at(k); svg.append(nodeG(k, x, y, 36, splitHead(it.text)[0].split('与')[0].slice(0, 4), '')); });
  if (hub) svg.append(nodeG(3, cx, cy, 30, splitHead(hub.text)[0].split('与')[0].slice(0, 4), ' hub'));
  const cur = items[primerModule] || items[0], [name, desc] = splitHead(cur.text);
  const detail = node('div', null, 'pm-loop-detail');
  detail.append(node('span', primerModule === 3 ? tr('贯穿全程', 'Throughout') : tr(`第 ${primerModule + 1} 步`, `Step ${primerModule + 1}`), 'pm-step'), node('h4', name), node('p', desc), chipRow(cur.papers));
  const steps = node('ol', null, 'pm-steps');
  items.forEach((it, k) => { const b = node('button', splitHead(it.text)[0], k === primerModule ? 'on' : ''); b.type = 'button'; b.addEventListener('click', () => { primerModule = k; document.getElementById('pm-' + sec.id).replaceWith(pLoop(sec)); }); const li = node('li'); li.append(b); steps.append(li); });
  detail.append(steps);
  const row = node('div', null, 'pm-loop-row'); row.append(svg, detail);
  return pSection(sec, 'wide', row);
}
function pSpectrum(sec) {
  const ol = node('ol', null, 'pm-spectrum');
  (sec.items || []).forEach((it, k) => { const [name, desc] = splitHead(it.text); const li = node('li'); li.append(node('span', String(k + 1), 'pm-dot'), node('strong', name), node('p', desc), chipRow(it.papers)); ol.append(li); });
  // The ends of the axis differ by field, so the section may name them itself.
  const [lo, mid, hi] = sec.scale || [tr('人参与多', 'More human'), tr('自主程度 →', 'Autonomy →'), tr('机器自主多', 'More machine')];
  const scale = node('div', null, 'pm-scale'); scale.append(node('span', lo), node('span', mid), node('span', hi));
  return pSection(sec, 'wide', scale, ol);
}
function pMatrix() {
  const lanes = data.lanes.filter(l => l.stages?.length); if (!lanes.length) return null;
  const years = ['2024', '2025', '2026'], grid = node('div', null, 'pm-matrix');
  grid.append(node('span', '', 'pm-mh'), ...years.map(y => node('span', y, 'pm-mh')));
  lanes.forEach(l => {
    const li = data.lanes.indexOf(l), row = li + 2;
    const b = node('button', l.name, 'pm-mlane'); b.type = 'button'; b.style.gridRow = row; b.style.setProperty('--lane', LANE_COLOR[li]);
    b.addEventListener('click', () => { select({ type: 'lane', id: l.id }); document.querySelector('.ev-map')?.scrollIntoView({ block: 'nearest' }); });
    grid.append(b);
    l.stages.forEach((st, k) => {
      const ys = String(st.period).match(/\d{4}/g) || ['2024'], a = years.indexOf(ys[0]), z = years.indexOf(ys[ys.length - 1]);
      const c = node('button', null, 'pm-cell'); c.type = 'button'; c.style.gridRow = row; c.style.gridColumn = `${a + 2} / ${z + 3}`; c.style.setProperty('--lane', LANE_COLOR[li]);
      c.append(node('em', st.period), node('strong', st.title)); c.title = st.body;
      c.addEventListener('click', () => {
        const band = layout.lanes.find(r => r.lane.id === l.id), [sy] = stageSpan(st);
        select({ type: 'stage', id: `${l.id}:${k}`, at: [layout.xOf(`${sy}-01-01`) + 13, band.y + STAGE_H] });
        requestAnimationFrame(() => document.querySelector('.ev-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      });
      grid.append(c);
    });
  });
  const s = node('section', null, 'pm-sec wide'); s.id = 'pm-stages';
  s.append(node('h3', tr('演进路线', 'How each line evolved')), node('p', tr('每一行是一条技术路线，格子是这条路线在那几年的主要做法。点格子跳到下方演化图，看这一阶段的说明和论文；点路线名看整条路线。', 'Each row is a research line; click a cell to jump to that stage on the map, or a line name for the whole line.'), 'pm-lead'), grid);
  return s;
}
function pTiles(sec) {
  const box = node('div', null, 'pm-tiles');
  (sec.items || []).forEach(it => { const [name, desc] = splitHead(it.text); const d = node('div', null, 'pm-tile'); d.append(node('strong', name), node('p', desc), chipRow(it.papers)); box.append(d); });
  return pSection(sec, '', box);
}
// Columns that leave no half-empty last row: 6 → 3×2, 8 → 4×2, 5 → 3+2.
const evenCols = n => n <= 4 ? n : n % 4 === 0 ? 4 : 3;
function pResults(sec) {
  const rows = (sec.items || []).map(it => ({ it, n: byId.get((it.papers || [])[0]) })).sort((a, b) => (a.n?.date || '').localeCompare(b.n?.date || ''));
  const max = Math.max(1, ...rows.map(r => r.n?.citations || 0));
  const ol = node('ol', null, 'pm-results'); ol.style.setProperty('--cols', evenCols(rows.length));
  rows.forEach(({ it, n }) => {
    const li = node('li'); li.append(node('span', n ? n.year : '', 'pm-year'));
    const body = node('div'); body.append(node('p', it.text.replace(/（[^）]*\d{4}）。?$/, '。')));
    if (n) {
      const meta = node('p', null, 'pm-meta'); const bar = node('i'); bar.style.width = Math.max(4, n.citations / max * 100) + '%';
      const track = node('span', null, 'pm-bar'); track.append(bar);
      meta.append(node('span', `${n.venue}`), track, node('span', `${fmt(n.citations)} ${tr('次被引', 'cites')}`)); body.append(meta);
    }
    body.append(chipRow(it.papers)); li.append(body); ol.append(li);
  });
  return pSection(sec, '', ol);
}
function pTeams(sec) {
  const ul = node('ul', null, 'pm-teams'); ul.style.setProperty('--cols', evenCols((sec.items || []).length));
  (sec.items || []).forEach(it => {
    const [who, focus] = splitHead(it.text), m = who.match(/^(.*?)（(.*)）$/);
    const li = node('li'); const id = node('div', null, 'pm-who'); id.append(node('strong', m ? m[1] : who), node('span', m ? m[2] : ''));
    const tags = node('div', null, 'pm-tags'); focus.replace(/。$/, '').split('、').forEach(f => tags.append(node('span', f)));
    li.append(id, tags, chipRow(it.papers)); ul.append(li);
  });
  return pSection(sec, '', ul);
}
function pOpen(sec) {
  const box = node('div', null, 'pm-open'); (sec.items || []).forEach(it => { const d = node('div'); d.append(node('strong', it.text), chipRow(it.papers)); box.append(d); });
  return pSection(sec, 'pm-callout', box);
}
function pGeneric(sec) {
  const kids = [];
  if (sec.items?.length) { const ul = node('ul', null, 'ev-items'); sec.items.forEach(it => { const li = node('li'); li.append(node('span', it.text), chipRow(it.papers)); ul.append(li); }); kids.push(ul); }
  return pSection(sec, '', ...kids);
}
function primerSection() {
  if (!data.primer?.length) return null;
  const by = Object.fromEntries(data.primer.map(s => [s.id, s]));
  const name = data.summary.title.split('：')[0];
  const wrap = node('section', null, 'pm'); wrap.id = 'primer';
  // Top band: definition, numbers and key points stay visible.
  const top = node('div', null, 'pm-top'), def = node('div', null, 'pm-def');
  def.append(node('span', tr('领域知识卡片', 'Field primer'), 'pm-kicker'), node('h2', tr(`什么是${name}`, `What is ${name}`)));
  if (by.definition) def.append(node('p', by.definition.body));
  const stats = node('div', null, 'pm-stats');
  for (const [v, zh, en] of [[data.nodes.length, '篇热点论文', 'top papers'], [data.lanes.length, '条技术路线', 'research lines'], [data.edges.length, '条引用关系', 'citation links'], [fmt(Math.max(...data.nodes.map(n => n.citations))), '最高被引', 'most cited']]) {
    const d = node('div'); d.append(node('strong', String(v)), node('span', tr(zh, en))); stats.append(d);
  }
  def.append(stats);
  top.append(def);
  if (by.insights) {
    const ins = node('div', null, 'pm-insights'); ins.append(node('span', by.insights.title, 'pm-kicker'));
    const ol = node('ol'); by.insights.items.forEach(it => { const li = node('li'); li.append(node('p', it.text), chipRow(it.papers)); ol.append(li); }); ins.append(ol);
    top.append(ins);
  }
  const more = node('details', null, 'pm-more'); more.open = primerOpen;
  more.addEventListener('toggle', () => { primerOpen = more.open; });
  const sum = node('summary'); sum.append(node('span', tr('展开完整知识卡片', 'Show the full primer'), 'pm-open-label'), node('span', tr('背景、架构、工作模式、演进、应用、成果、团队与挑战', 'background, architecture, modes, stages, uses, results, teams, challenges'), 'pm-sub'));
  more.append(sum);
  const render = { background: sec => { const el = pGeneric(sec); el.classList.add('wide', 'pm-bg'); return el; }, modules: pLoop, mode: pSpectrum, scenes: pTiles, results: pResults, teams: pTeams, open: pOpen };
  const parts = [];
  for (const sec of data.primer) {
    if (sec.id === 'definition' || sec.id === 'insights') continue;
    parts.push((render[sec.id] || pGeneric)(sec));
    if (sec.id === 'mode') parts.push(pMatrix());
  }
  if (!by.mode) parts.push(pMatrix());
  const body = node('div', null, 'pm-body'), toc = node('nav', null, 'pm-toc'); toc.setAttribute('aria-label', tr('知识卡片目录', 'Primer contents'));
  parts.filter(Boolean).forEach(p => { const a = link(p.querySelector('h3').textContent, '#' + p.id); toc.append(a); });
  const flow = node('div', null, 'pm-flow'); flow.append(...parts.filter(Boolean));
  body.append(toc, flow); more.append(body);
  wrap.append(top, more);
  return wrap;
}

function guide() {
  const box = node('div', null, 'ev-guide');
  for (const [cls, zh, en] of [
    ['k-axes', '横轴是发表时间，每一行是一条技术路线；行首的色带是这条路线各阶段的总结，点色带看这一阶段的说明和论文。', 'Time runs left to right; each row is a research line, and the bands at its top summarise its stages (click one for details).'],
    ['builds', '蓝色箭头是真实引用：从被引论文指向引用它的论文，表示后者在前者基础上继续做。', 'Blue arrows are citations, from the cited paper to the one building on it.'],
    ['main', '金色粗线是「发展主干」：在这张引用网络里被最多引用路径经过的一条链，代表知识最主要的流动方向。', 'The thick gold line is the main path: the chain most citation paths pass through.'],
    ['k-card', '大卡片是代表作，小标签是其他论文；点任何一篇，会显示它和图中哪些论文相连。', 'Cards are key papers, tags are others; click one to see its links.']]) {
    const p = node('p'); p.append(node('i', null, 'ev-key ' + cls), tr(zh, en)); box.append(p);
  }
  return box;
}

function paperItem(n, extra) {
  const li = node('li'); const b = node('button', n.label, 'ev-jump'); b.type = 'button'; b.addEventListener('click', () => select({ type: 'paper', id: n.id }));
  li.append(b, node('span', ` ${n.year} · ${fmt(n.citations)} ${tr('次被引', 'cites')}`));
  if (extra) li.append(node('p', extra, 'ev-mini'));
  return li;
}

function mapPoint(ev) {
  const r = document.querySelector('.ev-map svg').getBoundingClientRect(), z = r.width / layout.width;
  return [(ev.clientX - r.left) / z, (ev.clientY - r.top) / z];
}

// Details next to what was clicked: right of a paper card when there is room, otherwise left.
function popover(z) {
  if (sel.type === 'overview') return null;
  const box = details(true);
  const W = 360, namesW = 150, contentW = namesW + layout.width * z, contentH = layout.height * z;
  let left, top;
  if (sel.type === 'paper') {
    const p = layout.pos.get(sel.id);
    left = namesW + (p.x + p.w) * z + 14;
    if (left + W > contentW - 8) left = namesW + p.x * z - W - 14;
    top = p.y * z - 8;
  } else if (sel.type === 'lane') {
    const ln = layout.lanes.find(l => l.lane.id === sel.id);
    left = namesW + 12; top = ln.y * z + 8;
  } else if (sel.type === 'stage') {
    // Sit just below (or above) the stage's own line so its highlighted papers stay visible.
    const { lane, st } = stageOf(sel.id), ln = layout.lanes.find(l => l.lane.id === lane.id), [a] = stageSpan(st);
    left = namesW + layout.xOf(`${a}-01-01`) * z + 6;
    if (left + W > contentW - 8) left = contentW - W - 8;
    const below = (ln.y + ln.h) * z + 6;
    if (contentH - below >= 400 || ln.y * z < 400) top = below;
    else { top = ln.y * z - 6; box.style.transform = 'translateY(-100%)'; }
    box.style.left = Math.max(namesW + 6, left) + 'px'; box.style.top = top + 'px'; box.style.width = W + 'px';
    return box;
  } else {
    const [x, y] = sel.at || [layout.width / 2, layout.height / 2];
    left = namesW + x * z + 14; top = y * z - 20;
    if (left + W > contentW - 8) left = namesW + x * z - W - 14;
  }
  box.style.left = Math.max(namesW + 6, left) + 'px';
  box.style.top = Math.max(6, Math.min(top, contentH - 120)) + 'px';
  box.style.width = (sel.type === 'lane' ? Math.min(460, contentW - namesW - 18) : W) + 'px';
  return box;
}

function panel() { return details(false); }

function details(asPopover) {
  const box = node('aside', null, asPopover ? 'ev-pop' : 'ev-panel'); box.setAttribute('aria-live', 'polite');
  if (asPopover) {
    const close = node('button', '×', 'ev-close'); close.type = 'button'; close.setAttribute('aria-label', tr('关闭', 'Close'));
    close.addEventListener('click', () => select({ type: 'overview' })); box.append(close);
  }
  const which = asPopover ? sel.type : 'overview';
  if (which === 'paper') {
    const n = byId.get(sel.id), lane = data.lanes.find(l => l.id === n.lane);
    const kind = node('span', lane.name, 't-label'); kind.style.color = LANE_COLOR[laneIndex.get(lane.id)];
    const h3 = node('h3', n.label); if (n.name) h3.append(node('span', n.name, 'ev-alias'));
    box.append(kind, h3, link(n.title, paperUrl(n.id), 'ev-title'),
      node('p', [n.venue, n.date, `${fmt(n.citations)} ${tr('次被引', 'citations')}`].join(' · '), 'ev-meta'));
    if (n.lead) box.append(node('p', `${tr(...ROLE[n.lead.role] || ['负责人', 'Lead'])} ${n.lead.name}${n.lead.inst ? ' · ' + n.lead.inst : ''}`, 'ev-meta'));
    box.append(node('p', n.contribution, 'ev-text'));
    const links = node('p', null, 'ev-links'); links.append(link(tr('论文详情 →', 'Paper details →'), paperUrl(n.id), 't-link'));
    if (n.url) { const a = link(tr('原文 ↗', 'Original ↗'), n.url, 't-link'); a.target = '_blank'; a.rel = 'noopener'; links.append(a); }
    box.append(links);
    const out = data.edges.filter(e => e.from === n.id), inc = data.edges.filter(e => e.to === n.id);
    if (out.length) { box.append(node('span', tr(`它引用了图中 ${out.length} 篇`, `Cites ${out.length} on the map`), 't-label')); const ul = node('ul', null, 'ev-list'); out.forEach(e => ul.append(paperItem(byId.get(e.to), e.note))); box.append(ul); }
    if (inc.length) { box.append(node('span', tr(`被图中 ${inc.length} 篇引用`, `Cited by ${inc.length} on the map`), 't-label')); const ul = node('ul', null, 'ev-list'); inc.forEach(e => ul.append(paperItem(byId.get(e.from), e.note))); box.append(ul); }
    if (!out.length && !inc.length) box.append(node('p', tr('图中没有和它直接相连的引用。', 'No direct citation links on the map.'), 't-note'));
  } else if (which === 'lane') {
    const lane = data.lanes.find(l => l.id === sel.id), li = laneIndex.get(lane.id);
    const kind = node('span', tr('技术路线', 'Research line'), 't-label'); kind.style.color = LANE_COLOR[li];
    box.classList.add('ev-pop-lane');
    box.append(kind, node('h3', lane.name), node('p', lane.question, 'ev-q'));
    if (lane.stages?.length) box.append(node('span', tr('演进阶段', 'Stages'), 't-label'), stageList(lane));
    else box.append(node('span', tr('演进', 'How it evolved'), 't-label'), node('p', lane.evolution, 'ev-text'));
    box.append(node('span', tr('现状', 'Where it stands'), 't-label'), node('p', lane.now, 'ev-text'));
    const all = data.nodes.filter(n => n.lane === lane.id).sort((a, b) => a.date.localeCompare(b.date));
    const more = node('details', null, 'ev-more'); more.append(node('summary', tr(`这条路线的全部 ${all.length} 篇论文`, `All ${all.length} papers in this line`)));
    const ul = node('ul', null, 'ev-list'); all.forEach(n => ul.append(paperItem(n))); more.append(ul);
    box.append(more);
  } else if (which === 'stage') {
    const { lane, st, k } = stageOf(sel.id), li = laneIndex.get(lane.id);
    const kind = node('span', `${lane.name} · ${tr(`第 ${k + 1}/${lane.stages.length} 阶段`, `Stage ${k + 1} of ${lane.stages.length}`)}`, 't-label'); kind.style.color = LANE_COLOR[li];
    const h3 = node('h3'); h3.append(node('span', st.period, 'ev-period'), ' ', st.title);
    box.append(kind, h3);
    if (st.why) box.append(node('p', tr('为什么变：', 'Why it changed: ') + st.why, 'ev-why'));
    box.append(node('p', st.body, 'ev-text'), node('span', tr('代表论文（图中已高亮）', 'Key papers (lit on the map)'), 't-label'));
    const ul = node('ul', null, 'ev-list'); (st.papers || []).forEach(id => { const n = byId.get(id); if (n) ul.append(paperItem(n, n.contribution)); }); box.append(ul);
    const nav = node('p', null, 'ev-links');
    if (k > 0) { const b = node('button', tr('← 上一阶段', '← Previous'), 'ev-jump'); b.type = 'button'; b.addEventListener('click', () => select({ type: 'stage', id: `${lane.id}:${k - 1}`, at: sel.at })); nav.append(b); }
    if (k < lane.stages.length - 1) { const b = node('button', tr('下一阶段 →', 'Next →'), 'ev-jump'); b.type = 'button'; b.addEventListener('click', () => { const [a] = stageSpan(lane.stages[k + 1]); select({ type: 'stage', id: `${lane.id}:${k + 1}`, at: [layout.xOf(`${a}-01-01`) + 13, sel.at[1]] }); }); nav.append(b); }
    const all = node('button', tr('这条路线的全部阶段', 'All stages of this line'), 'ev-jump'); all.type = 'button'; all.addEventListener('click', () => select({ type: 'lane', id: lane.id })); nav.append(all);
    box.append(nav);
  } else if (which === 'edge') {
    const e = data.edges[sel.i], a = byId.get(e.from), b = byId.get(e.to);
    box.append(node('span', tr(...KIND[e.kind]) + (e.main ? tr(' · 发展主干', ' · main path') : ''), 't-label'), node('h3', `${a.label} → ${b.label}`),
      node('p', e.note || tr(`「${a.label}」（${a.year}）引用了「${b.label}」（${b.year}）。`, `“${a.label}” (${a.year}) cites “${b.label}” (${b.year}).`), 'ev-text'));
    const ul = node('ul', null, 'ev-list'); ul.append(paperItem(a), paperItem(b)); box.append(ul);
  } else {
    box.classList.add('ev-overview');
    const story = node('div'), path = node('div');
    story.append(node('span', tr('演进脉络', 'How the field moved'), 't-label'), ...String(data.summary.trend || '').split('\n').filter(Boolean).map(t => node('p', t, 'ev-text')));
    path.append(node('span', tr('发展主干（由引用数据计算）', 'Main path (computed from citations)'), 't-label'));
    const ol = node('ol', null, 'ev-list ev-path');
    const chain = [data.mainPath[0]?.[1], ...data.mainPath.map(([citing]) => citing)].filter(Boolean);
    chain.forEach(id => ol.append(paperItem(byId.get(id))));
    box.append(story, path);
    path.append(ol, node('p', tr('主干是引用网络中「被经过次数」最多的一条链（主路径分析），表示知识最主要的流动方向。点路线名、论文或箭头，详情会显示在它旁边。', 'The main path is the chain of citation links traversed most often (main path analysis). Click a line name, paper or link for details.'), 't-note'));
  }
  return box;
}

function select(next) {
  sel = sel.type === next.type && sel.id === next.id && sel.i === next.i ? { type: 'overview' } : next;
  render();
  requestAnimationFrame(() => document.querySelector('.ev-pop')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
}

function render() {
  document.title = `${data.summary.title} · AI4S`;
  const head = node('header', null, 't-head ev-head');
  head.append(node('h1', data.summary.title), node('p', data.summary.now));
  const tools = node('div', null, 't-tools');
  const toggle = node('div', null, 't-seg'); toggle.setAttribute('role', 'group'); toggle.setAttribute('aria-label', tr('显示哪些连线', 'Links shown'));
  for (const [m, zh, en] of [['key', '关键关系', 'Key links'], ['all', '全部引用', 'All citations'], ['main', '只看主干', 'Main path only']]) {
    const b = node('button', tr(zh, en)); b.type = 'button'; b.setAttribute('aria-pressed', String(edgeMode === m));
    b.addEventListener('click', () => { edgeMode = m; render(); }); toggle.append(b);
  }
  const reset = node('button', tr('回到总览', 'Overview'), 't-more'); reset.type = 'button'; reset.addEventListener('click', () => { sel = { type: 'overview' }; render(); });
  const legend = node('div', null, 't-legend');
  for (const [cls, zh, en] of [['main', '发展主干', 'Main path'], ['builds', '承接', 'Builds on'], ['review', '综述归纳', 'Review'], ['evaluate', '评测对照', 'Evaluation']]) {
    const s = node('span'); const i = node('i', null, 'ev-key ' + cls); s.append(i, tr(zh, en)); legend.append(s);
  }
  legend.append(node('span', tr('大卡片：代表作　小标签：其他论文　箭头：从被引论文指向引用它的论文', 'Cards: key papers · tags: other papers · arrows point from a cited paper to the one citing it')));
  const zoomBox = node('div', null, 't-seg'); zoomBox.setAttribute('role', 'group'); zoomBox.setAttribute('aria-label', tr('缩放', 'Zoom'));
  for (const [z, label] of [['fit', tr('适应宽度', 'Fit width')], [0.7, '70%'], [1, '100%']]) {
    const b = node('button', label); b.type = 'button'; b.setAttribute('aria-pressed', String(zoom === z));
    b.addEventListener('click', () => { zoom = z; render(); }); zoomBox.append(b);
  }
  const save = node('button', tr('导出 SVG', 'Export SVG'), 't-more'); save.type = 'button'; save.addEventListener('click', exportSvg);
  tools.append(toggle, reset, zoomBox, save, legend);
  const prev = document.querySelector('.ev-map'), keep = prev ? [prev.scrollLeft, prev.scrollTop] : null;
  const picked = node('p', null, 'ev-picked');
  const pickedName = sel.type === 'paper' ? byId.get(sel.id).label : sel.type === 'lane' ? data.lanes.find(l => l.id === sel.id).name : sel.type === 'stage' ? `${stageOf(sel.id).lane.name} · ${stageOf(sel.id).st.title}`
    : sel.type === 'edge' ? `${byId.get(data.edges[sel.i].to).label} → ${byId.get(data.edges[sel.i].from).label}` : null;
  const shown = edgeMode === 'all' ? tr('全部引用', 'all citations') : edgeMode === 'main' ? tr('发展主干', 'the main path') : tr('发展主干和带说明的关键关系', 'the main path and annotated links');
  if (pickedName) picked.append(tr('已选：', 'Selected: '), node('strong', pickedName), tr('。按 Esc 或点空白处关闭。', '. Press Esc or click empty space to close.'));
  else picked.append(tr(`当前显示${shown}；点一篇论文会显示它的全部引用。点路线名、论文或箭头，详情会显示在旁边。`, `Showing ${shown}; click a paper to see all its citations. Details open next to what you click.`));
  const body = node('div', null, 'ev-body'); body.append(picked, drawMap(), panel());
  const crumbs = node('nav', null, 't-crumb'); crumbs.append(link(tr('研究领域', 'Fields'), 'topics.html'), node('span', '›'), node('span', data.summary.title));
  requestAnimationFrame(() => { const m = document.querySelector('.ev-map'); if (m && keep) { m.scrollLeft = keep[0]; m.scrollTop = keep[1]; } });
  const intro = [primerSection(), guide()].filter(Boolean);
  $('t-content').replaceChildren(crumbs, head, ...intro, tools, body, node('p', tr(`方法：${data.method}`, 'Method: lines, labels and notes were drafted by Claude from the screened top papers; links come from OpenAlex reference lists.'), 't-foot'));
}

async function start() {
  const id = params.get('id') || 'self-driving-labs';
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error('bad id');
  const r = await fetch(`data/evolution/${id}.json`); if (!r.ok) throw new Error('missing');
  data = await r.json();
  byId = new Map(data.nodes.map(n => [n.id, n]));
  laneIndex = new Map(data.lanes.map((l, i) => [l.id, i]));
  layout = computeLayout();
  render();
  if (primerOpen) requestAnimationFrame(() => $('primer')?.scrollIntoView());
  document.addEventListener('ai4s-language-change', render);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sel.type !== 'overview') select({ type: 'overview' }); });
  let resizeTimer;
  addEventListener('resize', () => { if (zoom !== 'fit') return; clearTimeout(resizeTimer); resizeTimer = setTimeout(render, 150); });
}
$('t-status').textContent = tr('正在加载…', 'Loading…');
start().then(() => { $('t-status').textContent = ''; $('t-content').hidden = false; })
  .catch(() => { $('t-status').textContent = tr('这个领域的演化图还在制作中。', 'The evolution map for this field is in progress.'); });
