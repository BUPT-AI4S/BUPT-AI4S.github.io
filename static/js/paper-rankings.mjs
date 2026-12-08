import { DISCIPLINES, readingUrl } from './papers-core.mjs?v=20261201-years';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const preference = new URLSearchParams();
for (const key of ['lang','theme']) if (params.has(key)) preference.set(key,params.get(key));
const urlFor = (tab) => `papers.html?${new URLSearchParams({ ...Object.fromEntries(preference), tab })}`;
$('papers-hot-tab').href = urlFor('hot');
$('papers-all-tab').href = urlFor('all');
const hot = $('paper-hot');
const catalogKeys = ['year','q','resume','discipline','tag','venue','saved','field','page','view','sort','arxiv','github','sessions','rooms','primary','match','period','date','subfield','decision','paper'];
const read = async path => {
  const response = await fetch(path);
  if (!response.ok) throw new Error(path);
  return response.json();
};

async function openCatalog() {
  hot.hidden = true;
  $('papers-content').hidden = false;
  $('catalog-search').hidden = false;
  $('paper-skip').href = '#paper-list';
  $('papers-all-tab').setAttribute('aria-current','page');
  await import('./papers.mjs?v=20261202-authors');
}

async function openRankings(years) {
  const yearSelect = $('hot-year'), areaSelect = $('hot-area'), tagSelect = $('hot-tag'), sortSelect = $('hot-sort'), more = $('hot-more');
  $('papers-hot-tab').setAttribute('aria-current','page');
  const tr = (zh,en) => document.documentElement.lang === 'en' ? en : zh;
  const node = (tag, content, className) => {
    const el = document.createElement(tag);
    if (content) el.textContent = content;
    if (className) el.className = className;
    return el;
  };
  const cache = new Map(), tagCache = new Map(), people = new Map();
  read('data/people/index.json').then(index => {
    for (const p of index.people) for (const id of p.openalex || []) people.set(id,p.slug);
    if (people.size) render();
  }).catch(() => {});
  let data, tagData, limit = 20, revision = 0;
  let area = params.get('hotArea') || 'all';
  let tag = params.get('tag') || '';
  let sortBy = params.get('hotSort') === 'monthly' ? 'monthly' : 'total';
  sortSelect.value = sortBy;
  for (const year of years) yearSelect.add(new Option(year,year));
  yearSelect.value = years.includes(params.get('hotYear')) ? params.get('hotYear') : years[0];

  function render() {
    if (!data) return;
    const lang = tr('zh-CN','en');
    const format = value => value.toLocaleString(lang);
    const groups = sortBy === 'monthly' && data.rankingsMonthly ? data.rankingsMonthly : data.rankings;
    const areaIds = groups[area] || groups.all;
    sortSelect.options[0].textContent = tr('被引总数','Total citations');
    sortSelect.options[1].textContent = tr('月均被引','Citations per month');
    sortSelect.disabled = !data.rankingsMonthly;
    const date = (data.retrievedAt || '').slice(0,10);
    const note = $('hot-note');
    note.replaceChildren(
      node('strong',tr(`引用数据截至 ${date}`,`Citations as of ${date}`)),
      document.createTextNode(tr(
        ` · 来源 OpenAlex · 基于本站收录的 ${format(data.total)} 篇 ${data.year} 年论文，其中 ${format(data.matched)} 篇匹配到被引数据，非全网排名。`,
        ` · OpenAlex · Based on ${format(data.total)} papers from ${data.year} in this collection, ${format(data.matched)} of them matched to citation data; not a global ranking.`)));
    if (Number(data.year) >= new Date(data.retrievedAt || Date.now()).getUTCFullYear() - 1 && sortBy === 'total') {
      note.append(document.createTextNode(tr('近期发表的论文被引数偏低，可切换为「月均被引」。',' Recent papers have fewer citations so far; try ranking by citations per month.')));
    }
    areaSelect.replaceChildren(...Object.keys(groups).map(key => new Option(
      key === 'all' ? tr('全部学科','All fields') : DISCIPLINES[key]?.[tr(0,1)] || key,key)));
    areaSelect.value = area;
    const entryOf = id => data.entries[id] || tagData?.entries[id];
    const counts = new Map();
    if (tagData) {
      // Tag counts cover every paper of the year with citation data, not just this top list.
      for (const [key,info] of Object.entries(tagData.tags)) counts.set(key,info.n);
    } else {
      for (const id of areaIds) for (const key of data.entries[id].tags || []) counts.set(key,(counts.get(key) || 0) + 1);
    }
    if (!counts.has(tag) && tagData !== undefined) tag = '';
    const labels = key => (data.tagLabels?.[key] || tagData?.tagLabels?.[key])?.[tr(0,1)] || key;
    const options = [...counts].sort(([a,n],[b,m]) => m - n || labels(a).localeCompare(labels(b),lang));
    tagSelect.replaceChildren(new Option(tr('全部标签','All tags'),''),
      ...options.map(([key,count]) => new Option(`${labels(key)} (${format(count)})`,key)));
    if (tag && !counts.has(tag)) tagSelect.add(new Option(labels(tag),tag));
    tagSelect.value = tag;
    tagSelect.disabled = !counts.size;
    const tagRanking = tag && tagData?.tags[tag];
    const ids = tagRanking
      ? tagRanking[sortBy === 'monthly' ? 'monthly' : 'total'].filter(id => area === 'all' || entryOf(id).disciplines?.includes(area))
      : tag ? areaIds.filter(id => data.entries[id].tags?.includes(tag)) : areaIds;
    $('hot-list-title').textContent = tagRanking
      ? tr(`「${labels(tag)}」${sortBy === 'monthly' ? '月均被引' : '被引'}前 ${ids.length} 篇（该标签共 ${format(tagRanking.n)} 篇有被引数据）`,`Top ${ids.length} in “${labels(tag)}” by ${sortBy === 'monthly' ? 'citations per month' : 'citations'} (${format(tagRanking.n)} papers with citation data)`)
      : tr('完整榜单','Full ranking');
    const context = new URLSearchParams(location.search);
    context.set('tab','hot'); context.set('hotYear',data.year); context.set('hotArea',area);
    if (sortBy === 'monthly') context.set('hotSort','monthly');
    else context.delete('hotSort');
    if (tag) context.set('tag',tag);
    else context.delete('tag');
    function paperRow(id, index, featured) {
      const paper = entryOf(id);
      const row = node(featured ? 'article' : 'li', '', featured ? 'hot-card hot-podium' : 'hot-card');
      const rank = node('span',`#${index+1}`,'hot-rank');
      const heading = node(featured ? 'h2' : 'h3');
      const link = node('a', tr(paper.titleZh || paper.title,paper.title));
      link.href = readingUrl(id,'?'+context);
      heading.append(link);
      const info = node('div','','hot-paper-info');
      const authors = paper.author ? paper.author + (paper.authorCount > 1 ? tr(' 等',' et al.') : '') : '';
      info.append(heading,node('p',[paper.venue,authors].filter(Boolean).join(' · '),'hot-meta'));
      if (paper.lead?.name) {
        const lead = node('p','','hot-lead');
        lead.append(node('span',paper.lead.role === 'corresponding' ? tr('通讯作者','Corresponding') : tr('末位作者','Last author'),'hot-lead-role'),' ');
        const profile = people.get(paper.lead.id);
        if (profile) {
          const a = node('a',paper.lead.name,'hot-lead-link');
          a.href = 'person.html?' + new URLSearchParams({ id: profile });
          a.title = tr('查看学者页','Open profile');
          lead.append(a);
        } else lead.append(paper.lead.name);
        if (paper.lead.inst) lead.append(' · ' + paper.lead.inst);
        info.append(lead);
      }
      const excerpt = tr(paper.abstractZh || paper.abstract,paper.abstract || paper.abstractZh);
      if (excerpt) info.append(node('p',excerpt,'hot-excerpt'));
      if (paper.dataUrl && excerpt) {
        const details = node('details','','hot-abstract');
        const body = node('p','','hot-abstract-body');
        let requested = false;
        details.append(node('summary',tr('完整摘要','Full abstract')),body);
        details.addEventListener('toggle',async () => {
          if (!details.open || requested) return;
          requested = true;
          body.textContent = tr('正在加载摘要…','Loading abstract…');
          try {
            const full = await read(paper.dataUrl);
            body.textContent = tr(full.abstractZh || full.abstract,full.abstract || full.abstractZh) ||
              tr('暂无摘要。','Abstract unavailable.');
          } catch {
            requested = false;
            body.textContent = tr('摘要加载失败，请合上后重试。','Could not load the abstract. Close and reopen to retry.');
          }
        });
        info.append(details);
      }
      const count = node('div','','hot-citations');
      if (sortBy === 'monthly' && paper.monthly != null) {
        count.append(node('strong',paper.monthly.toLocaleString(lang,{maximumFractionDigits:1})),node('span',tr('次/月','per month')),
          node('small',tr(`共 ${format(paper.citations)} 次被引`,`${format(paper.citations)} citations`)));
      } else {
        count.append(node('strong',format(paper.citations)),node('span',tr('次被引','citations')));
      }
      row.append(rank,info,count);
      return row;
    }
    $('hot-featured').replaceChildren(...ids.slice(0,3).map((id,i) => paperRow(id,i,true)));
    $('hot-list').replaceChildren(...ids.slice(3,limit).map((id,i) => paperRow(id,i+3,false)));
    $('hot-list-title').hidden = ids.length <= 3 && !tagRanking;
    more.hidden = limit >= ids.length;
    more.textContent = tr(`再看 ${Math.min(20,ids.length-limit)} 篇`,`Show ${Math.min(20,ids.length-limit)} more`);
    $('hot-footnote').textContent = tr(
      `说明：被引次数来自 OpenAlex（快照日期 ${date}），属于不完全统计，只覆盖 OpenAlex 收录并能和本站论文匹配上的论文，与谷歌学术等来源的数字会有出入。通讯作者和机构同样来自 OpenAlex；没有标记通讯作者时显示末位作者，可能存在同名或机构缺失。`,
      `Note: citation counts come from OpenAlex (snapshot ${date}) and are incomplete: only papers OpenAlex indexes and that match this collection are counted, so numbers differ from sources such as Google Scholar. Corresponding authors and institutions also come from OpenAlex; when none is marked the last author is shown, and names or affiliations may be ambiguous or missing.`);
  }
  async function loadTags(year, request) {
    if (tagCache.has(year)) { tagData = tagCache.get(year); return; }
    tagData = undefined;
    try {
      const result = await read(`data/paper-rankings/${year}-tags.json`);
      tagCache.set(year,result);
      if (request === revision) { tagData = result; render(); }
    } catch {
      if (request === revision) { tagData = null; render(); }
    }
  }
  async function changeYear() {
    const request = ++revision, year = yearSelect.value;
    data = undefined;
    $('hot-content').hidden = true;
    $('hot-status').textContent = tr('正在加载榜单…','Loading ranking…');
    try {
      const result = cache.get(year) || await read(`data/paper-rankings/${year}.json`);
      cache.set(year,result);
      if (request !== revision) return;
      data = result;
      if (!data.rankings[area] && !data.rankingsMonthly?.[area]) area = 'all';
      limit = 20;
      $('hot-status').textContent = '';
      $('hot-content').hidden = false;
      if (tagCache.has(year)) tagData = tagCache.get(year);
      else tagData = undefined;
      render();
      loadTags(year,request);
    } catch {
      if (request === revision) $('hot-status').textContent = tr('榜单暂时无法加载，请刷新页面重试。','Could not load the ranking. Reload to retry.');
    }
  }
  function sync() {
    const url = new URL(location.href);
    url.searchParams.set('tab','hot');
    url.searchParams.set('hotYear',yearSelect.value);
    if (area === 'all') url.searchParams.delete('hotArea');
    else url.searchParams.set('hotArea',area);
    if (tag) url.searchParams.set('tag',tag);
    else url.searchParams.delete('tag');
    if (sortBy === 'monthly') url.searchParams.set('hotSort','monthly');
    else url.searchParams.delete('hotSort');
    history.replaceState(history.state,'',url);
  }
  yearSelect.addEventListener('change',async () => { await changeYear(); sync(); });
  areaSelect.addEventListener('change',() => { area = areaSelect.value; limit = 20; render(); sync(); });
  sortSelect.addEventListener('change',() => { sortBy = sortSelect.value; limit = 20; render(); sync(); });
  tagSelect.addEventListener('change',() => { tag = tagSelect.value; limit = 20; render(); sync(); });
  more.addEventListener('click',() => {
    const previous = limit;
    limit += 20;
    render();
    $('hot-list').children[previous-3]?.querySelector('a')?.focus();
  });
  document.addEventListener('ai4s-language-change',render);
  await changeYear();
}

if (params.get('tab') === 'all' || (params.get('tab') !== 'hot' && catalogKeys.some(key => params.has(key)))) {
  await openCatalog();
} else {
  let years = [];
  try {
    years = (await read('data/paper-rankings/index.json')).years.filter(value => /^\d{4}$/.test(value));
  } catch { /* The catalog remains available without ranking data. */ }
  if (years.length) await openRankings(years);
  else await openCatalog();
}
