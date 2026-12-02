// Person pages: person.html lists the sample people, person.html?id=<slug> shows one person.
const root = document.documentElement, $ = id => document.getElementById(id);
const tr = (zh, en) => root.lang === 'en' ? en : zh;
const YEARS = ['2024', '2025', '2026'];
const RELATION = {
  continues: ['延续', 'Continues'], retargets: ['换对象', 'New target'],
  'builds-on': ['用到', 'Builds on'], compares: ['对比', 'Compares'],
};
const ROLE = {
  corresponding: ['通讯作者', 'Corresponding'], last: ['末位作者', 'Last author'],
  first: ['第一作者', 'First author'], middle: ['合作者', 'Co-author'],
};
const node = (tag, text, cls) => { const el = document.createElement(tag); if (text != null) el.textContent = text; if (cls) el.className = cls; return el; };
const fmt = n => n.toLocaleString(tr('zh-CN', 'en'));
const paperUrl = id => 'paper.html?' + new URLSearchParams({ id });
const read = async path => { const r = await fetch(path); if (!r.ok) throw new Error(path); return r.json(); };
const short = title => title.length > 42 ? title.slice(0, 40) + '…' : title;

const slug = new URLSearchParams(location.search).get('id');
let person, sortBy = 'citations', filter = null;

function renderIndex(index) {
  document.title = tr('人物 · AI4S', 'People · AI4S');
  const box = $('person-content');
  const head = node('div', null, 'p-section');
  head.append(node('h1', tr('人物', 'People')),
    node('p', tr('原型：根据本站论文库和 OpenAlex 作者数据生成的研究者页面。目前有两位样例，名单与评选口径待组会确定。',
      'Prototype: researcher pages built from this collection and OpenAlex authorship data. Two samples for now; who is included is still to be decided.'), 'p-muted'));
  const grid = node('div', null, 'people');
  for (const p of index.people) {
    const a = node('a', null, 'person-card'); a.href = 'person.html?' + new URLSearchParams({ id: p.slug });
    a.append(node('strong', p.name), node('span', p.institution || ''),
      node('span', tr(`库内 ${fmt(p.papers)} 篇 · 被引 ${fmt(p.citations)} · 热点 ${fmt(p.hot)} 篇`, `${fmt(p.papers)} papers · ${fmt(p.citations)} citations · ${fmt(p.hot)} top-cited`)));
    grid.append(a);
  }
  box.replaceChildren(head, grid);
}

function profile() {
  const s = person.stats, box = node('section', null, 'p-profile');
  const left = node('div');
  const h1 = node('h1', person.name);
  if (person.nameZh && root.lang !== 'en') h1.append(node('span', person.nameZh, 'zh'));
  left.append(h1, node('p', person.institution || '', 'inst'));
  if (person.note) left.append(node('p', person.note, 'p-note'));
  const stats = node('div', null, 'p-stats');
  for (const [value, label] of [[s.papers, tr('库内论文', 'Papers here')], [s.citations, tr('总被引', 'Citations')],
    [s.hot, tr('进入热点榜', 'Top-cited')], [s.lead, tr('通讯或末位作者', 'As lead author')]]) {
    const d = node('div'); d.append(node('strong', fmt(value)), node('span', label)); stats.append(d);
  }
  const years = node('div', null, 'p-years'), max = Math.max(1, ...YEARS.map(y => s.byYear[y]));
  for (const y of YEARS) {
    const d = node('div'), bar = node('b'); bar.style.height = Math.max(3, s.byYear[y] / max * 42) + 'px';
    d.append(node('span', String(s.byYear[y])), bar, node('span', y)); years.append(d);
  }
  box.append(left, stats, years);
  return box;
}

function flash(id) {
  const card = document.querySelector(`.l-card[data-paper="${CSS.escape(id)}"]`);
  if (!card) return;
  card.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  card.classList.add('flash'); setTimeout(() => card.classList.remove('flash'), 1600);
  card.querySelector('a')?.focus({ preventScroll: true });
}

function lineage() {
  const L = person.lineage;
  if (!L) return null;
  const papers = new Map(person.papers.map(p => [p.id, p]));
  const sec = node('section', null, 'p-section');
  const head = node('div', null, 'p-section-head'), title = node('div');
  title.append(node('h2', tr('研究谱系', 'Research lineage')));
  const badge = node('span', L.reviewed ? tr('已人工审核', 'Reviewed') : tr(`AI 起草 · 待人工审核（${L.drafted}）`, `AI draft · not yet reviewed (${L.drafted})`), 'p-badge' + (L.reviewed ? ' ok' : ''));
  head.append(title, badge);
  sec.append(head, node('p', L.summary, 'p-summary'));
  const grid = node('div', null, 'lineage');
  const colHead = node('div', null, 'lineage-head');
  colHead.append(node('span', tr('研究线', 'Thread')), ...YEARS.map(y => node('span', y)));
  grid.append(colHead);
  for (const thread of L.threads) {
    const lane = node('div', null, 'lane');
    const t = node('div', null, 'lane-title'); t.append(node('h3', thread.name), node('p', thread.summary));
    lane.append(t);
    for (const y of YEARS) {
      const col = node('div', null, 'lane-col');
      const items = thread.items.filter(item => papers.get(item.paper)?.year === y);
      if (items.length) col.append(node('span', y, 'lane-col-label'));
      for (const item of items) {
        const p = papers.get(item.paper), card = node('article', null, 'l-card');
        card.dataset.paper = p.id;
        const a = node('a', p.title, 'l-title'); a.href = paperUrl(p.id);
        card.append(a, node('p', item.problem, 'l-problem'),
          node('p', `${p.venue} · ${fmt(p.citations)} ${tr('次被引', 'citations')} · ${tr(...ROLE[p.role])}`, 'l-meta'));
        if (item.relation) {
          const target = papers.get(item.relation.to);
          const rel = node('button', `${tr(...RELATION[item.relation.kind])}：${short(target.title)}`, 'l-rel');
          rel.type = 'button'; rel.title = tr('跳到这篇论文', 'Jump to this paper');
          rel.addEventListener('click', () => flash(target.id));
          card.append(rel);
        }
        col.append(card);
      }
      lane.append(col);
    }
    grid.append(lane);
  }
  const legend = node('div', null, 'lineage-legend');
  legend.append(...Object.values(RELATION).map(([zh, en], i) => node('span',
    [tr('延续：同一条线的下一步', 'Continues: next step on the same line'), tr('换对象：方法相同，用到新问题上', 'New target: same method, new problem'),
      tr('用到：用了前作的方法', 'Builds on: uses an earlier method'), tr('对比：对比或评测前作', 'Compares: compares or evaluates earlier work')][i])));
  sec.append(grid, legend);
  return sec;
}

function ego() {
  const W = 560, H = 440, cx = W / 2, cy = H / 2, R = 155;
  const ns = 'http://www.w3.org/2000/svg', el = (tag, attrs) => { const e = document.createElementNS(ns, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': tr('合作网络', 'Collaboration network') });
  const co = person.coauthors, maxN = Math.max(1, ...co.map(c => c.n));
  const pos = new Map(co.map((c, i) => { const a = -Math.PI / 2 + i / co.length * Math.PI * 2; return [c.id, [cx + Math.cos(a) * R, cy + Math.sin(a) * R, a]]; }));
  for (const e of person.edges) { const [x1, y1] = pos.get(e.a), [x2, y2] = pos.get(e.b); svg.append(el('line', { x1, y1, x2, y2, class: 'tie', 'stroke-width': Math.min(3, e.n / 2) })); }
  for (const c of co) { const [x, y] = pos.get(c.id); svg.append(el('line', { x1: cx, y1: cy, x2: x, y2: y, class: 'spoke', 'stroke-width': 1 + c.n / maxN * 4 })); }
  for (const c of co) {
    const [x, y, a] = pos.get(c.id), g = el('g', { tabindex: 0, role: 'button', 'aria-label': `${c.name}，${tr('合著', 'shared papers')} ${c.n}` });
    const circle = el('circle', { cx: x, cy: y, r: 5 + c.n / maxN * 9, class: 'co' + (filter?.id === c.id ? ' on' : '') });
    const label = el('text', { x: x + Math.cos(a) * 16, y: y + Math.sin(a) * 16 + 4, 'text-anchor': Math.cos(a) > 0.3 ? 'start' : Math.cos(a) < -0.3 ? 'end' : 'middle' });
    label.textContent = `${c.name} (${c.n})`;
    const title = el('title', {}); title.textContent = `${c.name}${c.inst ? ' · ' + c.inst : ''}`;
    g.append(circle, label, title);
    const pick = () => { filter = filter?.id === c.id ? null : { id: c.id, name: c.name }; render(); document.getElementById('p-papers')?.scrollIntoView({ block: 'start' }); };
    g.addEventListener('click', pick);
    g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    svg.append(g);
  }
  svg.append(el('circle', { cx, cy, r: 16, class: 'center' }));
  const name = el('text', { x: cx, y: cy + 34, 'text-anchor': 'middle', 'font-weight': 700 }); name.textContent = person.name;
  svg.append(name);
  const box = node('div', null, 'ego'); box.append(svg);
  return box;
}

function collaboration() {
  const sec = node('section', null, 'p-two');
  const left = node('div', null, 'p-section');
  left.append(node('h2', tr('合作网络', 'Collaborators')),
    node('p', tr(`库内合著最多的 ${person.coauthors.length} 位合作者；圆越大合著越多，灰线表示合作者之间也常合著。点一位合作者筛选下方论文。`,
      `The ${person.coauthors.length} most frequent coauthors in this collection; larger circles mean more shared papers, grey lines link coauthors who also work together. Click one to filter the papers below.`), 'p-muted'), ego());
  const right = node('div', null, 'p-section');
  right.append(node('h2', tr('研究方向', 'Research areas')), node('span', tr('论文标签（库内出现 2 次以上）', 'Paper tags (2+ papers)'), 'p-label'));
  const tags = node('div', null, 'p-chips');
  for (const t of person.tags) { const c = node('span', t.name, 'p-chip'); c.append(node('b', String(t.n))); tags.append(c); }
  right.append(tags);
  if (person.subtopics.length) {
    right.append(node('span', tr('主题词表中的细分方向（关键词召回，未复核）', 'Subtopics in the topic vocabulary (keyword recall, unreviewed)'), 'p-label'));
    const subs = node('div', null, 'p-chips');
    for (const s of person.subtopics) { const c = node('span', `${s.topic} · ${s.name}`, 'p-chip'); c.append(node('b', String(s.n))); subs.append(c); }
    right.append(subs);
  }
  sec.append(left, right);
  return sec;
}

function paperList() {
  const sec = node('section', null, 'p-section'); sec.id = 'p-papers';
  const head = node('div', null, 'p-section-head'); head.append(node('h2', tr('库内论文', 'Papers in this collection')));
  const tools = node('div', null, 'p-tools');
  const label = node('label', null); label.htmlFor = 'p-sort'; label.className = 'p-muted'; label.textContent = tr('排序', 'Sort');
  const select = node('select'); select.id = 'p-sort';
  for (const [v, zh, en] of [['citations', '被引从高到低', 'Most cited'], ['year', '最新优先', 'Newest first']]) select.add(new Option(tr(zh, en), v));
  select.value = sortBy; select.addEventListener('change', () => { sortBy = select.value; render(); });
  tools.append(label, select);
  if (filter) {
    const f = node('button', tr(`与 ${filter.name} 合著 ×`, `With ${filter.name} ×`), 'p-filter'); f.type = 'button';
    f.addEventListener('click', () => { filter = null; render(); }); tools.append(f);
  }
  head.append(tools); sec.append(head);
  let list = person.papers.filter(p => !filter || p.coauthors.includes(filter.id));
  list = [...list].sort((a, b) => sortBy === 'year' ? b.year.localeCompare(a.year) || b.citations - a.citations : b.citations - a.citations);
  const ul = node('ul', null, 'p-list');
  for (const p of list) {
    const li = node('li', null, 'p-item'), a = node('a', p.title); a.href = paperUrl(p.id);
    const meta = node('div', null, 'meta');
    meta.append(node('span', [p.venue, p.year].filter(Boolean).join(' · ')), node('span', tr(...ROLE[p.role]), 'role' + (['corresponding', 'last'].includes(p.role) ? ' lead' : '')));
    if (p.hot) meta.append(node('span', tr('热点榜', 'Top-cited'), 'hot'));
    meta.append(node('span', tr(`${p.authorCount} 位作者`, `${p.authorCount} authors`)));
    const c = node('div', null, 'cites'); c.append(node('strong', fmt(p.citations)), node('span', tr('次被引', 'citations')));
    li.append(a, c, meta); ul.append(li);
  }
  sec.append(node('p', tr(`共 ${list.length} 篇`, `${list.length} papers`), 'p-muted'), ul);
  return sec;
}

function render() {
  if (!person) return;
  document.title = `${person.name} · AI4S`;
  const foot = node('p', tr(
    `说明：论文范围是本站收录的 2024–2026 年 AI4S 论文，不是此人的全部发表。作者、机构和被引数来自 OpenAlex（作者 ID：${person.openalex.join('、')}），属于不完全统计；同名作者可能被合并或拆分，需要人工核对。研究谱系由 AI 根据摘要起草，审核前仅供参考。`,
    `Note: only 2024–2026 AI4S papers in this collection are included, not this person's full record. Authors, institutions and citations come from OpenAlex (author IDs: ${person.openalex.join(', ')}) and are incomplete; people with the same name may be merged or split and need manual checks. The lineage is an AI draft from abstracts and is for reference until reviewed.`), 'p-footnote');
  $('person-content').replaceChildren(...[profile(), lineage(), collaboration(), paperList(), foot].filter(Boolean));
}

async function start() {
  try {
    if (slug && /^[a-z0-9-]+$/.test(slug)) {
      person = await read(`data/people/${slug}.json`);
      render();
    } else {
      const index = await read('data/people/index.json');
      renderIndex(index);
      document.addEventListener('ai4s-language-change', () => renderIndex(index));
    }
    $('person-status').textContent = '';
    $('person-content').hidden = false;
  } catch {
    $('person-status').textContent = tr('没有找到这个人物，或数据暂时无法加载。', 'This person was not found, or the data could not be loaded.');
  }
}
document.addEventListener('ai4s-language-change', render);
$('person-status').textContent = tr('正在加载…', 'Loading…');
start();
