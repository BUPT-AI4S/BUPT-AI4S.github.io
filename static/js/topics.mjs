// Topic overview (topics.html), hot-work page (topic.html?id=) and expansion page (topic-detail.html?id=<subtopic>).
const root = document.documentElement, $ = id => document.getElementById(id);
const tr = (zh, en) => root.lang === 'en' ? en : zh;
const YEARS = ['2024', '2025', '2026'];
const page = document.body.dataset.page;
const params = new URLSearchParams(location.search);
const node = (tag, text, cls) => { const el = document.createElement(tag); if (text != null) el.textContent = text; if (cls) el.className = cls; return el; };
const fmt = n => n.toLocaleString(tr('zh-CN', 'en'));
const read = async path => { const r = await fetch(path); if (!r.ok) throw new Error(path); return r.json(); };
const paperUrl = id => 'paper.html?' + new URLSearchParams({ id });
const link = (text, href, cls) => { const a = node('a', text, cls); a.href = href; return a; };
const ROLE = { corresponding: ['通讯作者', 'Corresponding'], last: ['末位作者', 'Last author'] };

function seg(values, current, onPick, label) {
  const box = node('div', null, 't-seg'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', label);
  for (const [value, text] of values) {
    const b = node('button', text); b.type = 'button'; b.setAttribute('aria-pressed', String(value === current));
    b.addEventListener('click', () => onPick(value)); box.append(b);
  }
  return box;
}
function crumbs(...items) {
  const nav = node('nav', null, 't-crumb'); nav.setAttribute('aria-label', tr('位置', 'Breadcrumb'));
  items.forEach((item, i) => { if (i) nav.append(node('span', '›')); nav.append(Array.isArray(item) ? link(item[0], item[1]) : node('span', item)); });
  return nav;
}
function dataNote(data) {
  const dates = [...new Set(Object.values(data.retrievedAt))].join(' / ');
  return node('p', tr(`论文归类：${data.method} 被引次数来自 OpenAlex（截至 ${dates}），属于不完全统计；团队以通讯作者（没有标记时取末位作者）代表。`,
    `Papers were assigned by keyword recall and then screened by Claude reading titles; not yet reviewed by people. Citations from OpenAlex (as of ${dates}), incomplete. A team is represented by its corresponding (or last) author.`), 't-note');
}
function paperRow(p, i) {
  const li = node('li', null, 't-paper');
  li.append(node('span', '#' + (i + 1), 't-rank'));
  const info = node('div'); info.append(link(p.title, paperUrl(p.id)), node('p', [p.venue, p.year].filter(Boolean).join(' · '), 'meta'));
  if (p.lead) {
    const lead = node('p', null, 'lead'); lead.append(node('span', tr(...ROLE[p.lead.role] || ['负责人', 'Lead'])), ' ' + p.lead.name + (p.lead.inst ? ' · ' + p.lead.inst : ''));
    info.append(lead);
  }
  const c = node('div', null, 't-cites'); c.append(node('strong', fmt(p.citations)), node('span', tr('次被引', 'citations')));
  li.append(info, c);
  return li;
}

/* ---------- research trend matrix (topics.html) ---------- */
const TOPIC_COLOR = { 'self-driving-labs': 'var(--tc1)', 'virtual-cell': 'var(--tc2)', 'synthesis-optimization': 'var(--tc3)', 'drug-discovery': 'var(--tc4)' };
const trendState = { view: 'self-driving-labs', sel: { type: 'insight', i: 0 }, paradigm: 'llm' };
const pct = v => Math.round(v * 100) + '%';

function trendPaperList(trends, ids, highlight = []) {
  const ul = node('ol', null, 'tr-papers');
  const ordered = [...new Set([...highlight, ...ids])];
  for (const pid of ordered.slice(0, 12)) {
    const p = trends.papers[pid]; if (!p) continue;
    const li = node('li'); li.append(link(p.title, paperUrl(pid)), node('span', ` ${p.venue} · ${p.year} · ${fmt(p.citations)} ${tr('次被引', 'cites')}`));
    if (highlight.includes(pid)) li.classList.add('key');
    ul.append(li);
  }
  if (ordered.length > 12) ul.append(node('li', tr(`另有 ${ordered.length - 12} 篇`, `${ordered.length - 12} more`), 'more'));
  return ul;
}

function trendPanel(trends, names) {
  const panel = node('aside', null, 'tr-panel'); panel.setAttribute('aria-live', 'polite');
  const view = trendState.view, s = trendState.sel;
  if (view === 'compare') {
    const p = trendState.paradigm, name = names[p];
    if (s.type === 'point') {
      const c = trends.topics[s.topic].matrix[p][s.y], tName = topicNames[s.topic];
      panel.append(node('span', `${tName} · ${s.y}`, 't-label'), node('h3', name), node('p', tr(`${c.n} 篇，占当年热点论文的 ${pct(c.share)}。`, `${c.n} papers, ${pct(c.share)} of that year's top papers.`), 'tr-num'));
      if (c.note) panel.append(node('p', c.note, 'tr-note'));
      panel.append(trendPaperList(trends, c.papers, c.highlight || []));
    } else {
      const ins = trends.compare.find(x => x.paradigm === p);
      panel.append(node('span', tr('四领域对比', 'Across the four fields'), 't-label'), node('h3', name));
      if (ins) panel.append(node('p', ins.title, 'tr-title'), node('p', ins.body, 'tr-note'));
      panel.append(node('p', tr('点图上的点，查看某个领域某一年的论文。', 'Click a point to see the papers of one field and year.'), 't-note'));
    }
    return panel;
  }
  const t = trends.topics[view];
  if (s.type === 'cell') {
    const c = t.matrix[s.p][s.y];
    panel.append(node('span', `${topicNames[view]} · ${s.y}`, 't-label'), node('h3', names[s.p]),
      node('p', tr(`${c.n} 篇，占当年热点论文的 ${pct(c.share)}。`, `${c.n} papers, ${pct(c.share)} of that year's top papers.`), 'tr-num'));
    if (c.note) panel.append(node('p', c.note, 'tr-note'));
    else if (c.n) panel.append(node('p', tr('这一格没有单独的解读，下面按被引列出论文。', 'No write-up for this cell; papers are listed by citations.'), 't-note'));
    if (c.n) panel.append(trendPaperList(trends, c.papers, c.highlight || []));
    else panel.append(node('p', tr('这一年这个领域的热点论文里没有这类工作。', 'No top paper of this kind in this field and year.'), 't-note'));
  } else {
    const ins = t.insights[s.i];
    panel.append(node('span', tr('动向', 'Trend'), 't-label'), node('h3', ins.title), node('p', ins.body, 'tr-note'), trendPaperList(trends, ins.papers, ins.papers));
  }
  return panel;
}

function matrixView(trends, names, rerender) {
  const t = trends.topics[trendState.view], sel = trendState.sel;
  const lit = new Set(sel.type === 'insight' ? t.insights[sel.i].cells.map(([p, y]) => p + '|' + y) : [sel.p + '|' + sel.y]);
  const grid = node('div', null, 'tr-grid'); grid.setAttribute('role', 'grid'); grid.setAttribute('aria-label', tr('技术范式 × 年份', 'Paradigm by year'));
  grid.append(node('span', tr('技术范式', 'Paradigm'), 'tr-corner'), ...YEARS.map(y => node('span', `${y}（${t.totals[y]}）`, 'tr-year')), node('span', tr('三年变化', 'Change'), 'tr-year'));
  const max = Math.max(...trends.paradigms.flatMap(p => YEARS.map(y => t.matrix[p.id][y].share)));
  for (const p of trends.paradigms) {
    grid.append(node('span', names[p.id], 'tr-row'));
    for (const y of YEARS) {
      const c = t.matrix[p.id][y], b = node('button', null, 'tr-cell' + (lit.has(p.id + '|' + y) ? ' lit' : '') + (c.note ? ' noted' : ''));
      b.type = 'button'; b.setAttribute('aria-label', `${names[p.id]} ${y}：${c.n} 篇，${pct(c.share)}`);
      const dot = node('i'); const size = c.n ? 10 + Math.sqrt(c.share / max) * 40 : 0; dot.style.width = dot.style.height = size + 'px'; dot.style.background = TOPIC_COLOR[trendState.view];
      b.append(dot, node('span', c.n ? `${c.n} · ${pct(c.share)}` : '—'));
      b.addEventListener('click', () => { trendState.sel = { type: 'cell', p: p.id, y }; rerender(); });
      grid.append(b);
    }
    const d = t.matrix[p.id]['2026'].share - t.matrix[p.id]['2024'].share;
    grid.append(node('span', Math.abs(d) < 0.05 ? tr('持平', 'Flat') : (d > 0 ? '↑ ' : '↓ ') + Math.abs(Math.round(d * 100)) + tr(' 个百分点', ' pts'), 'tr-delta ' + (Math.abs(d) < 0.05 ? 'flat' : d > 0 ? 'up' : 'down')));
  }
  return grid;
}

function compareView(trends, names, rerender) {
  const p = trendState.paradigm, ns = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs) => { const e = document.createElementNS(ns, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const box = node('div', null, 'tr-compare');
  const chips = node('div', null, 't-chips');
  for (const x of trends.paradigms) {
    const b = node('button', names[x.id], 't-chip' + (x.id === p ? ' on' : '')); b.type = 'button'; b.setAttribute('aria-pressed', String(x.id === p));
    b.addEventListener('click', () => { trendState.paradigm = x.id; trendState.sel = { type: 'paradigm' }; rerender(); }); chips.append(b);
  }
  const W = 560, H = 300, L = 46, R = 130, T = 20, B = 36;
  const topics = Object.keys(trends.topics), maxShare = Math.max(0.1, ...topics.flatMap(t => YEARS.map(y => trends.topics[t].matrix[p][y].share)));
  const top = Math.ceil(maxShare * 20) / 20, xOf = i => L + i * (W - L - R) / 2, yOf = v => T + (1 - v / top) * (H - T - B);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, style: 'width:100%;height:auto;max-width:640px', role: 'group', 'aria-label': names[p] });
  for (let k = 0; k <= 5; k++) {
    const v = top * k / 5, y = yOf(v);
    svg.append(el('line', { x1: L, x2: W - R, y1: y, y2: y, class: 'tr-gridline' }));
    const tx = el('text', { x: L - 8, y: y + 4, 'text-anchor': 'end', class: 'tr-axis' }); tx.textContent = Math.round(v * 100) + '%'; svg.append(tx);
  }
  YEARS.forEach((y, i) => { const tx = el('text', { x: xOf(i), y: H - 12, 'text-anchor': 'middle', class: 'tr-axis' }); tx.textContent = y; svg.append(tx); });
  // End labels: keep them at least 15px apart so converging lines stay readable.
  const ends = topics.map(t => ({ t, y: yOf(trends.topics[t].matrix[p]['2026'].share) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 15);
  const endY = Object.fromEntries(ends.map(e => [e.t, e.y]));
  for (const t of topics) {
    const pts = YEARS.map((y, i) => [xOf(i), yOf(trends.topics[t].matrix[p][y].share)]);
    svg.append(el('polyline', { points: pts.map(q => q.join(',')).join(' '), class: 'tr-line', stroke: TOPIC_COLOR[t] }));
    const end = el('text', { x: pts[2][0] + 12, y: endY[t] + 4, class: 'tr-end', fill: TOPIC_COLOR[t] }); end.textContent = topicNames[t]; svg.append(end);
    YEARS.forEach((y, i) => {
      const c = trends.topics[t].matrix[p][y], on = trendState.sel.type === 'point' && trendState.sel.topic === t && trendState.sel.y === y;
      const g = el('g', { class: 'tr-point' + (on ? ' on' : ''), tabindex: 0, role: 'button', 'aria-label': `${topicNames[t]} ${y}：${c.n} 篇，${pct(c.share)}` });
      g.append(el('circle', { cx: pts[i][0], cy: pts[i][1], r: on ? 8 : 6, fill: TOPIC_COLOR[t] }));
      const pick = () => { trendState.sel = { type: 'point', topic: t, y }; rerender(); };
      g.addEventListener('click', pick); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      svg.append(g);
    });
  }
  const cards = node('div', null, 'tr-insights');
  for (const ins of trends.compare) {
    const b = node('button', null, 'tr-insight' + (ins.paradigm === p ? ' on' : '')); b.type = 'button';
    b.append(node('strong', ins.title));
    b.addEventListener('click', () => { trendState.paradigm = ins.paradigm; trendState.sel = { type: 'paradigm' }; rerender(); });
    cards.append(b);
  }
  box.append(cards, chips, svg);
  return box;
}

let topicNames = {};
function trendSection(trends, index) {
  topicNames = Object.fromEntries(index.topics.map(t => [t.id, t.zh]));
  const names = Object.fromEntries(trends.paradigms.map(p => [p.id, tr(p.zh, p.en)]));
  const sec = node('section', null, 'tr-section');
  const rerender = () => sec.replaceChildren(...build());
  const build = () => {
    const head = node('div', null, 't-section-head');
    const title = node('div'); title.append(node('h2', tr('四个领域的研究动向', 'Research trends in the four fields')),
      node('p', tr('每篇热点论文按主要技术范式归类，气泡大小表示该范式在当年热点论文中的占比。点格子、动向或折线上的点查看解读和论文。', 'Each top paper is classed by its main paradigm; bubble size is that paradigm\'s share of the year\'s top papers. Click a cell, a trend or a point for the write-up and papers.'), 't-note'));
    head.append(title, node('span', trends.reviewed ? tr('已人工审核', 'Reviewed') : tr(`AI 归纳 · 待人工审核（${trends.drafted}）`, 'AI draft · not yet reviewed'), 't-badge' + (trends.reviewed ? ' ok' : '')));
    const tabs = seg([...index.topics.map(t => [t.id, t.zh]), ['compare', tr('四领域对比', 'Compare')]], trendState.view, v => {
      trendState.view = v; trendState.sel = v === 'compare' ? { type: 'paradigm' } : { type: 'insight', i: 0 }; rerender();
    }, tr('领域', 'Field'));
    const parts = [head, tabs];
    if (trendState.view === 'compare') {
      const body = node('div', null, 'tr-body'); body.append(compareView(trends, names, rerender), trendPanel(trends, names)); parts.push(body);
    } else {
      const t = trends.topics[trendState.view];
      parts.push(node('p', t.headline, 'tr-headline'));
      const cards = node('div', null, 'tr-insights');
      t.insights.forEach((ins, i) => {
        const b = node('button', null, 'tr-insight' + (trendState.sel.type === 'insight' && trendState.sel.i === i ? ' on' : '')); b.type = 'button';
        b.append(node('strong', ins.title));
        b.addEventListener('click', () => { trendState.sel = { type: 'insight', i }; rerender(); });
        cards.append(b);
      });
      const body = node('div', null, 'tr-body'); body.append(matrixView(trends, names, rerender), trendPanel(trends, names));
      parts.push(cards, body);
    }
    parts.push(node('p', tr(`方法：${trends.method}`, 'Method: papers were screened and classed by Claude reading titles, and the trends were written from them; not yet reviewed by people.'), 't-note'));
    return parts;
  };
  rerender();
  return sec;
}

/* ---------- topics.html ---------- */
async function overview() {
  const [index, trends, evo] = await Promise.all([read('data/topics/index.json'), read('data/topics/trends.json'), read('data/evolution/index.json').catch(() => ({ topics: [] }))]);
  const render = () => {
    document.title = tr('分主题 · AI4S', 'Topics · AI4S');
    const head = node('header', null, 't-head'), h = node('div');
    h.append(node('h1', tr('分主题热点', 'Topics')), node('p', tr('按主题和细分方向，查看 2024–2026 年每年的热点论文和热点团队，以及各方向的现状与演进。',
      'Top-cited papers and teams for each year from 2024 to 2026, by topic and subtopic, with the state and evolution of each field.')));
    head.append(h, link(tr('团队排名 →', 'Team ranking →'), 'teams.html', 't-link'));
    const cards = node('div', null, 't-cards');
    for (const t of index.topics) {
      const card = node('article', null, 't-card');
      const h2 = node('h2'); h2.append(link(t.zh, 'topic.html?' + new URLSearchParams({ id: t.id })));
      const chips = node('div', null, 't-chips');
      for (const s of t.subtopics) chips.append(link(s.zh, 'topic.html?' + new URLSearchParams({ id: t.id, sub: s.id }), 't-chip'));
      const bars = node('div', null, 't-bars'), max = Math.max(1, ...YEARS.map(y => t.byYear[y]));
      for (const y of YEARS) { const d = node('div'), b = node('b'); b.style.height = Math.max(3, t.byYear[y] / max * 40) + 'px'; d.append(node('span', String(t.byYear[y])), b, node('span', y)); bars.append(d); }
      card.append(h2, node('p', t.definition, 'def'), node('span', tr(`${t.subtopics.length} 个细分方向`, `${t.subtopics.length} subtopics`), 't-label'), chips,
        node('span', tr('每年判别确认的热点候选论文数', 'Screened top papers per year'), 't-label'), bars);
      if (evo.topics.includes(t.id)) card.append(link(tr('查看演化图：技术路线与发展主干 →', 'Evolution map: research lines and main path →'), 'evolution.html?' + new URLSearchParams({ id: t.id }), 't-link'));
      const top = t.top['2026'] || t.top['2025'];
      if (top) { const p = node('p', tr('近期被引最高：', 'Most cited recently: '), 'top'); p.append(link(top.title, paperUrl(top.id)), ` （${top.year} · ${fmt(top.citations)}）`); card.append(p); }
      cards.append(card);
    }
    $('t-content').replaceChildren(crumbs([tr('热点论文', 'Top cited'), 'papers.html?tab=hot'], tr('分主题', 'Topics')), head, trendSection(trends, index),
      node('h2', tr('四个领域', 'The four fields')), cards);
  };
  render();
  document.addEventListener('ai4s-language-change', render);
}

/* ---------- topic.html ---------- */
function growthColor(s) {
  const a = s.years['2024'].candidates, b = s.years['2026'].candidates, g = a ? (b - a) / a : 1;
  return g > 0.5 ? 'var(--grow)' : g < 0 ? 'var(--shrink)' : 'var(--flat)';
}
function bubbleMap(data, year, current, pick) {
  const subs = data.subtopics, ns = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs) => { const e = document.createElementNS(ns, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const step = 150, W = Math.max(680, subs.length * step + 40), H = 210;
  const totals = subs.map(s => YEARS.reduce((n, y) => n + s.years[y].candidates, 0)), max = Math.max(...totals);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, style: `width:${W}px;height:${H}px`, role: 'group', 'aria-label': tr('细分方向', 'Subtopics') });
  subs.forEach((s, i) => {
    const x = 20 + step / 2 + i * step, y = 86, r = 16 + Math.sqrt(totals[i] / max) * 46;
    const g = el('g', { class: 't-bubble', tabindex: 0, role: 'button', 'aria-pressed': String(s.id === current), 'aria-label': `${s.zh}，${year} 年候选 ${s.years[year].candidates} 篇` });
    g.append(el('circle', { cx: x, cy: y, r, fill: growthColor(s), 'fill-opacity': s.id === current ? 0.95 : 0.7 }));
    const n = el('text', { x, y: y + 5, 'text-anchor': 'middle', class: 'n' }); n.textContent = s.years[year].candidates; g.append(n);
    const words = s.zh.length > 8 ? [s.zh.slice(0, Math.ceil(s.zh.length / 2)), s.zh.slice(Math.ceil(s.zh.length / 2))] : [s.zh];
    words.forEach((w, k) => { const t = el('text', { x, y: 168 + k * 16, 'text-anchor': 'middle', class: 'name' }); t.textContent = w; g.append(t); });
    const go = () => pick(s.id);
    g.addEventListener('click', go); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    svg.append(g);
  });
  const box = node('div', null, 't-map'); box.append(svg);
  return box;
}
function teamList(teams, mode) {
  const ul = node('ol', null, 't-teams');
  if (!teams.length) { ul.append(node('li', tr('这一年没有足够的作者信息。', 'Not enough author data for this year.'), 't-empty')); return ul; }
  teams.slice(0, 10).forEach((t, i) => {
    const li = node('li', null, 't-team');
    li.append(node('span', String(i + 1), 'no'), node('strong', t.name),
      node('span', tr(`${t.hot} 篇 · ${fmt(t.citations)} 被引`, `${t.hot} papers · ${fmt(t.citations)} cites`), 'num'),
      node('span', mode === 'lead' ? (t.inst || '') : tr(`${t.people} 位负责人，如 ${t.lead}`, `${t.people} leads, e.g. ${t.lead}`), 'inst'));
    ul.append(li);
  });
  return ul;
}
async function hotWork() {
  const id = params.get('id');
  if (!/^[a-z0-9-]+$/.test(id || '')) throw new Error('no topic');
  const data = await read(`data/topics/${id}.json`);
  const evo = await read('data/evolution/index.json').catch(() => ({ topics: [] }));
  let year = YEARS.includes(params.get('year')) ? params.get('year') : '2026';
  let sub = data.subtopics.some(s => s.id === params.get('sub')) ? params.get('sub') : data.subtopics[0].id;
  let mode = 'lead';
  const sync = () => { const u = new URL(location.href); u.searchParams.set('year', year); u.searchParams.set('sub', sub); history.replaceState(history.state, '', u); };
  const render = () => {
    document.title = `${data.zh} · AI4S`;
    const s = data.subtopics.find(x => x.id === sub), y = s.years[year];
    const head = node('header', null, 't-head'), h = node('div');
    h.append(node('h1', data.zh), node('p', data.definition));
    if (evo.topics.includes(data.id)) h.append(link(tr('查看演化图 →', 'Evolution map →'), 'evolution.html?' + new URLSearchParams({ id: data.id }), 't-link'));
    head.append(h, seg(YEARS.map(v => [v, v]), year, v => { year = v; sync(); render(); }, tr('年份', 'Year')));
    const legend = node('div', null, 't-legend');
    for (const [color, zh, en] of [['var(--grow)', '2026 年候选比 2024 年增长超过 50%', 'Candidates grew over 50% from 2024 to 2026'], ['var(--flat)', '变化在 ±50% 以内', 'Within ±50%'], ['var(--shrink)', '减少', 'Fewer']]) {
      const sp = node('span'); const i = node('i'); i.style.background = color; sp.append(i, tr(zh, en)); legend.append(sp);
    }
    legend.append(node('span', tr('圆的大小：三年关键词召回候选总数；圆内数字：所选年份的候选数', 'Circle size: three-year recall candidates; number: candidates in the selected year')));
    const left = node('section', null, 't-section'), lh = node('div', null, 't-section-head');
    lh.append(node('h2', tr(`${s.zh} · ${year} 年热点论文`, `${s.en} · top papers of ${year}`)),
      s.note ? link(tr('领域现状与演进 →', 'State of the field →'), 'topic-detail.html?' + new URLSearchParams({ id: s.id }), 't-link') : node('span', tr('展开页撰写中', 'Overview in progress'), 't-label'));
    const list = node('ol', null, 't-list');
    if (y.top.length) y.top.forEach((p, i) => list.append(paperRow(p, i)));
    else list.append(node('li', tr('这一年还没有判别确认的论文。', 'No screened papers for this year yet.'), 't-empty'));
    left.append(lh, node('p', s.definition, 't-note'), node('p', tr(`关键词召回 ${fmt(y.candidates)} 篇候选，其中 ${fmt(y.screened)} 篇经判别确认属于该方向；按被引排序，显示前 ${Math.min(10, y.top.length)} 篇。`,
      `${fmt(y.candidates)} recall candidates, ${fmt(y.screened)} confirmed by screening; top ${Math.min(10, y.top.length)} by citations.`), 't-note'), list);
    const right = node('section', null, 't-section'), rh = node('div', null, 't-section-head');
    rh.append(node('h2', tr(`${year} 年热点团队`, `Top teams of ${year}`)), seg([['lead', tr('负责人', 'Leads')], ['inst', tr('机构', 'Institutions')]], mode, v => { mode = v; render(); }, tr('排名方式', 'Rank by')));
    right.append(rh, node('p', tr(`统计 ${data.zh} 全部细分方向在 ${year} 年的热点论文，按篇数、再按被引排序。`, `Across all ${data.en} subtopics in ${year}, by number of top papers, then citations.`), 't-note'),
      teamList(data.teams[year][mode], mode), link(tr('完整团队排名 →', 'Full team ranking →'), 'teams.html?' + new URLSearchParams({ topic: data.id, year }), 't-link'));
    const split = node('div', null, 't-split'); split.append(left, right);
    $('t-content').replaceChildren(crumbs([tr('分主题', 'Topics'), 'topics.html'], data.zh), head,
      bubbleMap(data, year, sub, v => { sub = v; sync(); render(); }), legend, split, dataNote(data));
  };
  render();
  document.addEventListener('ai4s-language-change', render);
}

/* ---------- topic-detail.html ---------- */
async function detail() {
  const sid = params.get('id');
  if (!/^[a-z0-9-]+$/.test(sid || '')) throw new Error('no subtopic');
  const index = await read('data/topics/index.json');
  const topic = index.topics.find(t => t.subtopics.some(s => s.id === sid));
  if (!topic) throw new Error('unknown subtopic');
  const data = await read(`data/topics/${topic.id}.json`);
  const s = data.subtopics.find(x => x.id === sid), note = s.note;
  const titles = new Map(YEARS.flatMap(y => s.years[y].top.map(p => [p.id, p])));
  const render = () => {
    document.title = `${s.zh} · ${tr('领域现状与演进', 'State of the field')} · AI4S`;
    const head = node('header', null, 't-head'), h = node('div');
    h.append(node('h1', tr(`${s.zh}：领域现状与演进`, `${s.en}: state of the field`)), node('p', s.definition));
    head.append(h, node('span', note?.reviewed ? tr('已人工审核', 'Reviewed') : tr(`AI 起草 · 待人工审核${note?.drafted ? '（' + note.drafted + '）' : ''}`, 'AI draft · not yet reviewed'), 't-badge' + (note?.reviewed ? ' ok' : '')));
    const parts = [crumbs([tr('分主题', 'Topics'), 'topics.html'], [data.zh, 'topic.html?' + new URLSearchParams({ id: data.id, sub: s.id })], tr('现状与演进', 'State of the field')), head];
    if (note) {
      const status = node('section', null, 't-status'); status.append(node('span', tr('现状', 'Where it stands'), 't-label'), node('p', note.status));
      parts.push(status);
      const tl = node('section', null, 't-section'); tl.append(node('h2', tr('演进时间线', 'Timeline')));
      const line = node('div', null, 't-tl');
      if (note.background) { const n = node('div', null, 't-node bg'); n.append(node('span', tr('2024 年之前', 'Before 2024'), 'when'), node('p', note.background)); line.append(n); }
      for (const item of note.timeline) {
        const n = node('div', null, 't-node'); n.append(node('span', String(item.when), 'when'), node('h3', item.title), node('p', item.body));
        if (item.papers?.length) {
          const refs = node('ul', null, 't-refs');
          for (const pid of item.papers) { const p = titles.get(pid); const li = node('li'); li.append(link(p ? p.title : pid, paperUrl(pid))); if (p) li.append(node('span', `　${p.venue} · ${fmt(p.citations)}`)); refs.append(li); }
          n.append(refs);
        }
        line.append(n);
      }
      tl.append(line); parts.push(tl);
    } else parts.push(node('p', tr('这个方向的现状与演进还在撰写中。下面是自动生成的三年热点对比。', 'The overview for this subtopic is being written. Below is the automatic comparison of three years.'), 't-note'));
    const years = node('section', null, 't-section'); years.append(node('h2', tr('三年热点对比', 'Top papers by year')));
    const grid = node('div', null, 't-years');
    for (const y of YEARS) {
      const col = node('div', null, 't-section'), h3 = node('h3', y + tr(' 年', ''));
      h3.append(node('span', tr(`确认 ${s.years[y].screened} 篇`, `${s.years[y].screened} confirmed`)));
      const ol = node('ol', null, 't-list'); s.years[y].top.slice(0, 3).forEach((p, i) => ol.append(paperRow(p, i)));
      if (!s.years[y].top.length) ol.append(node('li', tr('暂无', 'None yet'), 't-empty'));
      col.append(h3, ol); grid.append(col);
    }
    years.append(grid); parts.push(years);
    if (note?.open?.length) { const o = node('section', null, 't-section'); o.append(node('h2', tr('开放问题与趋势', 'Open questions'))); const ul = node('ul', null, 't-open'); for (const q of note.open) ul.append(node('li', q)); o.append(ul); parts.push(o); }
    parts.push(node('p', tr('说明：现状与时间线由 AI 根据本站收录论文起草，审核前仅供参考，引用的论文都可以点开核对；热点对比按被引次数（OpenAlex）排序，属于不完全统计。',
      'Note: the overview and timeline are an AI draft based on papers in this collection, for reference until reviewed; every cited paper can be opened. The comparison is ranked by OpenAlex citations, which are incomplete.'), 't-foot'));
    $('t-content').replaceChildren(...parts);
  };
  render();
  document.addEventListener('ai4s-language-change', render);
}

$('t-status').textContent = tr('正在加载…', 'Loading…');
({ topics: overview, topic: hotWork, 'topic-detail': detail })[page]().then(() => {
  $('t-status').textContent = ''; $('t-content').hidden = false;
}).catch(() => { $('t-status').textContent = tr('没有找到这个主题，或数据暂时无法加载。', 'This topic was not found, or the data could not be loaded.'); });
