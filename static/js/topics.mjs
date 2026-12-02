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

/* ---------- topics.html ---------- */
async function overview() {
  const index = await read('data/topics/index.json');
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
      const top = t.top['2026'] || t.top['2025'];
      if (top) { const p = node('p', tr('近期被引最高：', 'Most cited recently: '), 'top'); p.append(link(top.title, paperUrl(top.id)), ` （${top.year} · ${fmt(top.citations)}）`); card.append(p); }
      cards.append(card);
    }
    $('t-content').replaceChildren(crumbs([tr('热点论文', 'Top cited'), 'papers.html?tab=hot'], tr('分主题', 'Topics')), head, cards);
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
  let year = YEARS.includes(params.get('year')) ? params.get('year') : '2026';
  let sub = data.subtopics.some(s => s.id === params.get('sub')) ? params.get('sub') : data.subtopics[0].id;
  let mode = 'lead';
  const sync = () => { const u = new URL(location.href); u.searchParams.set('year', year); u.searchParams.set('sub', sub); history.replaceState(history.state, '', u); };
  const render = () => {
    document.title = `${data.zh} · AI4S`;
    const s = data.subtopics.find(x => x.id === sub), y = s.years[year];
    const head = node('header', null, 't-head'), h = node('div');
    h.append(node('h1', data.zh), node('p', data.definition));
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
