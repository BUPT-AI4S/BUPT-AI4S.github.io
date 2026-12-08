// Team ranking (teams.html): by year (or three years pooled), topic and lead / institution.
const root = document.documentElement, $ = id => document.getElementById(id);
const tr = (zh, en) => root.lang === 'en' ? en : zh;
const params = new URLSearchParams(location.search);
const node = (tag, text, cls) => { const el = document.createElement(tag); if (text != null) el.textContent = text; if (cls) el.className = cls; return el; };
const fmt = n => n.toLocaleString(tr('zh-CN', 'en'));
const PERIODS = ['2026', '2025', '2024', 'all'];

function seg(values, current, onPick, label) {
  const box = node('div', null, 't-seg'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', label);
  for (const [value, text] of values) {
    const b = node('button', text); b.type = 'button'; b.setAttribute('aria-pressed', String(value === current));
    b.addEventListener('click', () => onPick(value)); box.append(b);
  }
  return box;
}

async function start() {
  const r = await fetch('data/team-rankings.json'); if (!r.ok) throw new Error('team rankings');
  const data = await r.json();
  // Leads who have a profile page link to it (matched by OpenAlex author id).
  const profiles = new Map();
  try { const pr = await fetch('data/people/index.json'); if (pr.ok) for (const p of (await pr.json()).people) for (const oid of p.openalex || []) profiles.set(oid, p.slug); } catch {}
  let period = PERIODS.includes(params.get('year')) ? params.get('year') : '2026';
  let scope = data.scopes[params.get('topic')] ? params.get('topic') : 'all';
  let mode = params.get('by') === 'inst' ? 'inst' : 'lead', limit = 50;
  const sync = () => {
    const u = new URL(location.href);
    u.searchParams.set('year', period);
    if (scope === 'all') u.searchParams.delete('topic'); else u.searchParams.set('topic', scope);
    if (mode === 'lead') u.searchParams.delete('by'); else u.searchParams.set('by', mode);
    history.replaceState(history.state, '', u);
  };
  const render = () => {
    document.title = tr('团队排名 · AI4S', 'Team ranking · AI4S');
    const rows = data.scopes[scope][period][mode];
    const topicName = scope === 'all' ? tr('全部论文', 'All papers') : data.topics.find(t => t.id === scope).zh;
    const head = node('header', null, 't-head'), h = node('div');
    h.append(node('h1', tr('团队排名', 'Team ranking')), node('p', tr('按热点论文数排名，篇数相同时按被引总数。团队以负责人代表：通讯作者，没有标记时取末位作者。',
      'Ranked by number of top papers, then total citations. A team is represented by its lead: the corresponding author, or the last author when none is marked.')));
    head.append(h);
    const tools = node('div', null, 't-tools');
    const label = node('label'); label.htmlFor = 't-topic'; label.append(tr('范围', 'Scope'));
    const select = node('select'); select.id = 't-topic';
    select.add(new Option(tr('全部论文', 'All papers'), 'all'));
    for (const t of data.topics) select.add(new Option(t.zh, t.id));
    select.value = scope; select.addEventListener('change', () => { scope = select.value; limit = 50; sync(); render(); });
    label.append(select);
    tools.append(seg(PERIODS.map(p => [p, p === 'all' ? tr('三年合计', '2024–2026') : p]), period, v => { period = v; limit = 50; sync(); render(); }, tr('年份', 'Year')),
      label, seg([['lead', tr('按负责人', 'By lead')], ['inst', tr('按机构', 'By institution')]], mode, v => { mode = v; limit = 50; sync(); render(); }, tr('排名方式', 'Rank by')));
    const hotDef = scope === 'all'
      ? tr('热点论文：进入当年任一热点榜（全部学科、各学科或各标签的前列）的论文。', 'Top papers: papers in any ranking of that year (overall, by field or by tag).')
      : tr(`热点论文：经判别确认属于「${topicName}」各细分方向的高被引论文。`, `Top papers: screened top-cited papers in the ${topicName} subtopics.`);
    const wrap = node('div', null, 't-table-wrap'), table = node('table', null, 't-table');
    const thead = node('thead'), hr = node('tr');
    for (const [text, cls] of [['#', 'num'], [mode === 'lead' ? tr('团队负责人', 'Lead') : tr('机构', 'Institution'), ''], [tr('热点论文', 'Top papers'), 'num'],
      [tr('被引总数', 'Citations'), 'num'], [tr('论文数', 'Papers'), 'num'], [tr('代表作', 'Most cited paper'), '']]) { const th = node('th', text, cls); th.scope = 'col'; hr.append(th); }
    thead.append(hr);
    const tbody = node('tbody');
    rows.slice(0, limit).forEach((t, i) => {
      const tr_ = node('tr');
      const who = node('td'), slug = mode === 'lead' && profiles.get(t.id), name = node('div', null, 'who');
      if (slug) { const a = node('a', t.name); a.href = 'person.html?' + new URLSearchParams({ id: slug }); name.append(a, node('span', tr('学者页', 'Profile'), 't-badge ok')); }
      else name.textContent = t.name;
      who.append(name, node('div', mode === 'lead' ? (t.inst || '') : tr(`${t.people} 位负责人，如 ${t.lead}`, `${t.people} leads, e.g. ${t.lead}`), 'sub'));
      const top = node('td'); const a = node('a', t.top.title); a.href = 'paper.html?' + new URLSearchParams({ id: t.top.id }); top.append(a, node('div', tr(`${fmt(t.top.citations)} 次被引`, `${fmt(t.top.citations)} citations`), 'sub'));
      tr_.append(node('td', String(i + 1), 'num'), who, node('td', fmt(t.hot), 'num'), node('td', fmt(t.citations), 'num'), node('td', fmt(t.papers), 'num'), top);
      tbody.append(tr_);
    });
    table.append(thead, tbody); wrap.append(table);
    const parts = [head, tools, node('p', `${hotDef} ${tr('被引总数和论文数只统计此人（或此机构）作为负责人的论文。', 'Citations and papers count only papers where this person (or institution) is the lead.')}`, 't-note'), wrap];
    if (!rows.length) parts.push(node('p', tr('这个范围内没有可用的作者信息。', 'No author data for this scope.'), 't-empty'));
    if (rows.length > limit) { const more = node('button', tr(`再看 ${Math.min(50, rows.length - limit)} 个`, `Show ${Math.min(50, rows.length - limit)} more`), 't-more'); more.type = 'button'; more.addEventListener('click', () => { limit += 50; render(); }); parts.push(more); }
    const dates = [...new Set(Object.values(data.retrievedAt))].join(' / ');
    parts.push(node('p', tr(`说明：作者、机构和被引数来自 OpenAlex（截至 ${dates}），属于不完全统计；机构取论文上署的单位，同名作者以 OpenAlex 作者 ID 区分，可能存在合并或拆分错误。主题范围内的论文归类由关键词召回加 AI 判别得到，尚未人工复核。`,
      `Note: authors, institutions and citations come from OpenAlex (as of ${dates}) and are incomplete; institutions are as printed on each paper, and authors are told apart by OpenAlex IDs, which may merge or split people. Topic assignments come from keyword recall plus AI screening and are not yet reviewed.`), 't-foot'));
    $('t-content').replaceChildren(...parts);
  };
  render();
  document.addEventListener('ai4s-language-change', render);
}
$('t-status').textContent = tr('正在加载…', 'Loading…');
start().then(() => { $('t-status').textContent = ''; $('t-content').hidden = false; })
  .catch(() => { $('t-status').textContent = tr('排名数据暂时无法加载。', 'Could not load the ranking.'); });
