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

let data, byId, laneIndex, sel = { type: 'overview' }, onlyMain = false, layout;

function computeLayout() {
  // Fit the time axis to the map column; narrow screens scroll inside the map instead.
  const avail = (document.querySelector('.t-shell')?.clientWidth || 1100) - 340 - 196 - 40 - 6;
  const left = 196, right = 40, span = Math.max(560, Math.min(1080, avail)), rowH = 34, lanePad = 18, top = 34;
  const t0 = Date.parse('2024-01-01'), t1 = Date.parse('2027-01-01');
  const xOf = d => left + (Date.parse(d) - t0) / (t1 - t0) * span;
  const pos = new Map(), lanes = [];
  let y = top;
  data.lanes.forEach((lane, li) => {
    const items = data.nodes.filter(n => n.lane === lane.id).sort((a, b) => a.date.localeCompare(b.date));
    const rowsEnd = [];
    for (const n of items) {
      const x = xOf(n.date), w = 16 + n.label.length * 12.5;
      let row = rowsEnd.findIndex(end => end < x - 8);
      if (row < 0) { row = rowsEnd.length; rowsEnd.push(0); }
      rowsEnd[row] = x + w;
      pos.set(n.id, { x, row, li });
    }
    const rows = Math.max(1, rowsEnd.length), h = rows * rowH + lanePad * 2;
    for (const n of items) { const p = pos.get(n.id); p.y = y + lanePad + p.row * rowH + rowH / 2; }
    lanes.push({ lane, li, y, h });
    y += h;
  });
  return { left, right, span, top, width: left + span + right, height: y + 10, xOf, pos, lanes };
}

function radius(n) { return 4 + Math.min(10, Math.log10(n.citations + 1) * 3.4); }

function svgEl(tag, attrs) { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]); return e; }

function drawMap() {
  const L = layout, svg = svgEl('svg', { viewBox: `0 0 ${L.width} ${L.height}`, width: L.width, height: L.height, style: `width:${L.width}px;height:${L.height}px;max-width:none`, role: 'group', 'aria-label': tr('演化图', 'Evolution map') });
  // Lanes and year bands
  for (const { lane, li, y, h } of L.lanes) {
    svg.append(svgEl('rect', { x: 0, y, width: L.width, height: h, class: 'ev-lane' + (li % 2 ? ' alt' : '') + (sel.type === 'lane' && sel.id === lane.id ? ' on' : '') }));
    const g = svgEl('g', { class: 'ev-lane-tag', tabindex: 0, role: 'button', 'aria-label': `${lane.name}：${lane.question}` });
    g.append(svgEl('rect', { x: 10, y: y + 10, width: 6, height: h - 20, rx: 3, fill: LANE_COLOR[li] }));
    const t1 = svgEl('text', { x: 26, y: y + 28, class: 'ev-lane-name' }); t1.textContent = lane.name;
    g.append(t1);
    const words = lane.question.match(/.{1,12}/g) || [];
    words.slice(0, 3).forEach((w, k) => { const t = svgEl('text', { x: 26, y: y + 46 + k * 15, class: 'ev-lane-q' }); t.textContent = w; g.append(t); });
    const pick = () => select({ type: 'lane', id: lane.id });
    g.addEventListener('click', pick); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    svg.append(g);
  }
  for (const y of ['2024', '2025', '2026', '2027']) {
    const x = L.xOf(`${y}-01-01`);
    svg.append(svgEl('line', { x1: x, x2: x, y1: L.top - 8, y2: L.height - 10, class: 'ev-year-line' }));
    if (y !== '2027') { const t = svgEl('text', { x: x + 8, y: L.top - 14, class: 'ev-year' }); t.textContent = y; svg.append(t); }
  }
  // Edges
  const focus = sel.type === 'paper' ? sel.id : null, laneFocus = sel.type === 'lane' ? sel.id : null;
  const edgeLayer = svgEl('g', {});
  data.edges.forEach((e, i) => {
    if (onlyMain && !e.main) return;
    const a = L.pos.get(e.from), b = L.pos.get(e.to);
    const mx = (a.x + b.x) / 2, d = `M ${b.x} ${b.y} C ${mx} ${b.y}, ${mx} ${a.y}, ${a.x} ${a.y}`;
    const touches = focus && (e.from === focus || e.to === focus);
    const inLane = laneFocus && (byId.get(e.from).lane === laneFocus || byId.get(e.to).lane === laneFocus);
    const dim = (focus && !touches) || (laneFocus && !inLane) || (sel.type === 'edge' && sel.i !== i);
    const path = svgEl('path', { d, class: `ev-edge ${e.kind}${e.main ? ' main' : ''}${touches || (sel.type === 'edge' && sel.i === i) ? ' hot' : ''}${dim ? ' dim' : ''}` });
    const hit = svgEl('path', { d, class: 'ev-edge-hit', tabindex: -1 });
    const title = svgEl('title', {}); title.textContent = `${byId.get(e.from).label} → ${byId.get(e.to).label}`;
    hit.append(title);
    hit.addEventListener('click', () => select({ type: 'edge', i }));
    edgeLayer.append(path, hit);
  });
  svg.append(edgeLayer);
  // Nodes
  const near = new Set();
  if (focus) data.edges.forEach(e => { if (e.from === focus) near.add(e.to); if (e.to === focus) near.add(e.from); });
  const mainNodes = new Set(data.mainPath.flat());
  for (const n of data.nodes) {
    const p = L.pos.get(n.id), color = LANE_COLOR[p.li];
    const dim = (focus && n.id !== focus && !near.has(n.id)) || (laneFocus && n.lane !== laneFocus) || (onlyMain && !mainNodes.has(n.id));
    const g = svgEl('g', { class: 'ev-node' + (n.id === focus ? ' on' : '') + (dim ? ' dim' : '') + (mainNodes.has(n.id) ? ' main' : ''), tabindex: 0, role: 'button', 'aria-label': `${n.label}，${n.year}，${n.citations} 次被引` });
    g.append(svgEl('circle', { cx: p.x, cy: p.y, r: radius(n) + 3, class: 'ev-halo' }));
    g.append(svgEl('circle', { cx: p.x, cy: p.y, r: radius(n), fill: n.primary ? color : 'var(--card-solid)', stroke: color, class: 'ev-dot' }));
    const t = svgEl('text', { x: p.x + radius(n) + 5, y: p.y + 4, class: 'ev-label' + (n.primary ? ' primary' : '') }); t.textContent = n.label;
    const title = svgEl('title', {}); title.textContent = `${n.title}（${n.venue} · ${n.date} · ${fmt(n.citations)} ${tr('次被引', 'citations')}）`;
    g.append(t, title);
    const pick = () => select({ type: 'paper', id: n.id });
    g.addEventListener('click', pick); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    svg.append(g);
  }
  const box = node('div', null, 'ev-map'); box.append(svg);
  return box;
}

function paperItem(n, extra) {
  const li = node('li'); const b = node('button', n.label, 'ev-jump'); b.type = 'button'; b.addEventListener('click', () => select({ type: 'paper', id: n.id }));
  li.append(b, node('span', ` ${n.year} · ${fmt(n.citations)} ${tr('次被引', 'cites')}`));
  if (extra) li.append(node('p', extra, 'ev-mini'));
  return li;
}

function panel() {
  const box = node('aside', null, 'ev-panel'); box.setAttribute('aria-live', 'polite');
  if (sel.type === 'paper') {
    const n = byId.get(sel.id), lane = data.lanes.find(l => l.id === n.lane);
    const kind = node('span', lane.name, 't-label'); kind.style.color = LANE_COLOR[laneIndex.get(lane.id)];
    box.append(kind, node('h3', n.label), link(n.title, paperUrl(n.id), 'ev-title'),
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
  } else if (sel.type === 'lane') {
    const lane = data.lanes.find(l => l.id === sel.id), li = laneIndex.get(lane.id);
    const kind = node('span', tr('技术路线', 'Research line'), 't-label'); kind.style.color = LANE_COLOR[li];
    box.append(kind, node('h3', lane.name), node('p', lane.question, 'ev-q'), node('span', tr('现状', 'Where it stands'), 't-label'), node('p', lane.now, 'ev-text'),
      node('span', tr('演进', 'How it evolved'), 't-label'), node('p', lane.evolution, 'ev-text'));
    const ul = node('ul', null, 'ev-list');
    data.nodes.filter(n => n.lane === lane.id).sort((a, b) => a.date.localeCompare(b.date)).forEach(n => ul.append(paperItem(n)));
    box.append(node('span', tr('按时间排列的论文', 'Papers in order'), 't-label'), ul);
  } else if (sel.type === 'edge') {
    const e = data.edges[sel.i], a = byId.get(e.from), b = byId.get(e.to);
    box.append(node('span', tr(...KIND[e.kind]) + (e.main ? tr(' · 发展主干', ' · main path') : ''), 't-label'), node('h3', `${a.label} → ${b.label}`),
      node('p', e.note || tr(`「${a.label}」（${a.year}）引用了「${b.label}」（${b.year}）。`, `“${a.label}” (${a.year}) cites “${b.label}” (${b.year}).`), 'ev-text'));
    const ul = node('ul', null, 'ev-list'); ul.append(paperItem(a), paperItem(b)); box.append(ul);
  } else {
    box.append(node('span', tr('领域现状', 'Where the field stands'), 't-label'), node('p', data.summary.now, 'ev-text'), node('p', data.summary.trend, 'ev-text'),
      node('span', tr('发展主干（由引用数据计算）', 'Main path (computed from citations)'), 't-label'));
    const ol = node('ol', null, 'ev-list ev-path');
    const chain = [data.mainPath[0]?.[1], ...data.mainPath.map(([citing]) => citing)].filter(Boolean);
    chain.forEach(id => ol.append(paperItem(byId.get(id))));
    box.append(ol, node('p', tr('主干是引用网络中「被经过次数」最多的一条链（主路径分析），表示知识最主要的流动方向。点路线名、论文或连线查看详情。', 'The main path is the chain of citation links traversed most often (main path analysis). Click a line name, paper or link for details.'), 't-note'));
  }
  return box;
}

function select(next) {
  sel = sel.type === next.type && sel.id === next.id && sel.i === next.i ? { type: 'overview' } : next;
  render();
}

function render() {
  document.title = `${data.summary.title} · AI4S`;
  const head = node('header', null, 't-head'), h = node('div');
  h.append(node('h1', data.summary.title), node('p', tr('横轴是发表时间，纵轴是技术路线；连线是论文之间的真实引用（OpenAlex），金色粗线是由引用数据算出的发展主干。', 'Time runs left to right, research lines top to bottom; links are actual citations (OpenAlex), and the thick gold line is the main path computed from them.')));
  head.append(h, node('span', data.reviewed ? tr('已人工审核', 'Reviewed') : tr(`AI 起草 · 待人工审核（${data.drafted}）`, 'AI draft · not yet reviewed'), 't-badge' + (data.reviewed ? ' ok' : '')));
  const tools = node('div', null, 't-tools');
  const toggle = node('button', onlyMain ? tr('显示全部连线', 'Show all links') : tr('只看发展主干', 'Main path only'), 't-more'); toggle.type = 'button';
  toggle.setAttribute('aria-pressed', String(onlyMain));
  toggle.addEventListener('click', () => { onlyMain = !onlyMain; render(); });
  const reset = node('button', tr('回到总览', 'Overview'), 't-more'); reset.type = 'button'; reset.addEventListener('click', () => { sel = { type: 'overview' }; render(); });
  const legend = node('div', null, 't-legend');
  for (const [cls, zh, en] of [['main', '发展主干', 'Main path'], ['builds', '承接', 'Builds on'], ['review', '综述归纳', 'Review'], ['evaluate', '评测对照', 'Evaluation']]) {
    const s = node('span'); const i = node('i', null, 'ev-key ' + cls); s.append(i, tr(zh, en)); legend.append(s);
  }
  legend.append(node('span', tr('实心：代表作　空心：其他　圆越大被引越多', 'Filled: key paper · hollow: other · larger means more cited')));
  tools.append(toggle, reset, legend);
  const body = node('div', null, 'ev-body'); body.append(drawMap(), panel());
  const crumbs = node('nav', null, 't-crumb'); crumbs.append(link(tr('分主题', 'Topics'), 'topics.html'), node('span', '›'), node('span', data.summary.title));
  $('t-content').replaceChildren(crumbs, head, tools, body, node('p', tr(`方法：${data.method}`, 'Method: lines, labels and notes were drafted by Claude from the screened top papers; links come from OpenAlex reference lists. Not yet reviewed.'), 't-foot'));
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
  document.addEventListener('ai4s-language-change', render);
}
$('t-status').textContent = tr('正在加载…', 'Loading…');
start().then(() => { $('t-status').textContent = ''; $('t-content').hidden = false; })
  .catch(() => { $('t-status').textContent = tr('这个领域的演化图还在制作中。', 'The evolution map for this field is in progress.'); });
