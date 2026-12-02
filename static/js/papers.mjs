import { DISCIPLINES, filterPapers, sortPapers, paginatePapers, readingUrl, paperTags, tagCounts, topicOptions, tagLabel, resolveTag, resolveDiscipline, facetCounts, arxivLink, githubLink } from './papers-core.mjs?v=20261201-years';
const root=document.documentElement, $=id=>document.getElementById(id);
const tr=(zh,en)=>root.lang==='en'?en:zh;
const fields={q:$('paper-search'),venue:$('venue-filter'),year:$('year-filter')};
let abstractsByYear={}, renderRevision=0, searchTimer, searchPool=[];
let preview=null, fullCatalog=null, fullCatalogLoaded=false;
const abstracts=new Map(), abstractRequests=new Map(), detailRequests=new Map();
const loadedAbstractYears=new Set();
const citationCounts=new Map(), citationRequests=new Map(), loadedCitationScopes=new Set();
let citationManifest;
function getJson(path){
  return fetch(path,{cache:'no-cache'}).then(response=>{
    if(!response.ok)throw new Error('Load failed: '+path);
    return response.json();
  });
}
async function loadCitations(year){
  citationManifest??=getJson('data/paper-rankings/index.json').catch(error=>{citationManifest=undefined;throw error;});
  const manifest=await citationManifest;
  const years=(manifest.citationYears||[]).filter(value=>/^\d{4}$/.test(value)&&(!year||value===year));
  await Promise.all(years.map(value=>{
    if(!citationRequests.has(value))citationRequests.set(value,getJson(`data/paper-rankings/citations-${value}.json`).then(counts=>{
      for(const [id,count] of Object.entries(counts))citationCounts.set(id,count);
    }).catch(error=>{citationRequests.delete(value);throw error;}));
    return citationRequests.get(value);
  }));
  loadedCitationScopes.add(year);
}
function citationLabel(p){
  const count=citationCounts.get(p.id);
  return count==null?tr('被引未知','Citations unknown'):`${count.toLocaleString(root.lang)} ${tr('次被引','citations')}`;
}
function detailUrl(p){return p.dataUrl||('data/papers-built/'+p.id+'.json');}
function loadAbstractYear(path){
  if(!abstractRequests.has(path))abstractRequests.set(path,getJson(path).then(data=>{
    for(const [id,pair] of Object.entries(data))abstracts.set(id,pair);
    loadedAbstractYears.add(path);
  }).catch(error=>{abstractRequests.delete(path);throw error;}));
  return abstractRequests.get(path);
}
function loadCardAbstract(p){
  if(abstracts.has(p.id))return Promise.resolve(abstracts.get(p.id));
  if(!detailRequests.has(p.id))detailRequests.set(p.id,getJson(detailUrl(p)).then(detail=>{
    if(detail.id!==p.id)throw new Error('Invalid paper details');
    const pair=[detail.abstract||'',detail.abstractZh||''];
    abstracts.set(p.id,pair);return pair;
  }).finally(()=>detailRequests.delete(p.id)));
  return detailRequests.get(p.id);
}
const topicPicker=$('topic-picker'),topicSearch=$('topic-search');
const savedOnly=$('saved-only'), primary=$('primary-only'), searchField=$('search-field'), sort=$('paper-sort');
const list=$('paper-list'), message=$('papers-message'), storageKey='ai4s-saved-papers';
let papers=[],saved=[],selected=[],selectedTag='',matchMode='any',view='cards',loaded=false,storageAvailable=true;
let topicLimit=60;
let translations={},englishLabels={},vocabulary=[];
let arxiv='all',github='all',sessions=[],rooms=[],page=1;
const arxivOptions=[['all','全部','All'],['yes','有 arXiv','Has arXiv'],['strict','严格验证（标题+作者）','Verified (title + authors)'],['review','可能匹配 / 待核对','Possible match / Needs review'],['no','未找到 arXiv','No arXiv found'],['unknown','未收录 arXiv 信息','arXiv not recorded']];
const githubOptions=[['all','全部','All'],['yes','有 GitHub','Has GitHub'],['page','官网页面提供','Linked from official page'],['no','无 GitHub','No GitHub'],['unknown','未收录代码信息','Code not recorded']];
const missing='__unlisted__';
function facetValues(key){
  const source=fullCatalogLoaded?papers.map(p=>p[key]||missing):preview?.options[key]||[];
  const values=[...new Set(source)].filter(value=>value!==missing).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  if(source.includes(missing))values.push(missing);return values;
}
function sessionLabel(value){return value===missing?tr('未收录场次','Session not listed'):root.lang==='en'?value:value.replace(/^Poster Session\s*/i,'场次 ');}
function roomLabel(value){return value===missing?tr('未收录会场','Room not listed'):value;}
const expanded=new Set();
function node(tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;}
function icon(name){
  const paths={star:'m12 3 2.8 5.7 6.3.9-4.6 4.4 1.1 6.3-5.6-3-5.6 3 1.1-6.3L3 9.6l6.2-.9Z',external:'M14 3h7v7M21 3 10 14M10 3H3v18h18v-7',file:'M14 3H5v18h14V8l-5-5Zm0 0v6h5',code:'m8 7-5 5 5 5m8-10 5 5-5 5m-3-13-2 20',calendar:'M5 5h14v16H5ZM8 2v6m8-6v6M5 11h14',chevron:'m8 10 4 4 4-4'};
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',paths[name]||paths.external);svg.append(path);return svg;
}
function button(text,cls,action){const b=node('button',text,cls);b.type='button';b.addEventListener('click',action);return b;}
function paperLink(id,text){const a=node('a',text),context=new URLSearchParams(location.search);if(fields.q.value.trim())context.set('q',fields.q.value.trim());a.href=readingUrl(id,'?'+context);a.target='_blank';a.rel='noopener noreferrer';return a;}
function resource(label,url,name='external'){
  try{const parsed=new URL(url);if(parsed.protocol!=='https:')return null;const a=node('a');a.href=parsed.href;a.target='_blank';a.rel='noopener noreferrer';a.append(icon(name),document.createTextNode(label));return a;}catch{return null;}
}
function disciplineLabel(id,lang=root.lang){if(id==='unclassified')return lang==='en'?'Unclassified':'待分类';const value=DISCIPLINES[id];return value?value[lang==='en'?1:0]:id;}
function colorClass(p){const id=p.disciplines?.[0]||'general';return ['matter-sciences','life-sciences'].includes(id)?'area-green':['earth-space-sciences','mathematical-sciences'].includes(id)?'area-teal':'area-blue';}
function readUrl(restore=false){
  const params=new URLSearchParams(location.search);
  for(const [key,el] of Object.entries(fields))el.value=params.get(key)||'';
  fields.q.value=params.get('resume')==='1'?params.get('q')||'':restore?history.state?.paperSearch||'':'';
  selected=(params.get('discipline')||'').split(',').map(resolveDiscipline).filter(id=>DISCIPLINES[id]);
  selectedTag=resolveTag(params.get('tag')||'',vocabulary);savedOnly.checked=params.get('saved')==='1';primary.checked=params.get('primary')==='1';
  page=Math.max(1,parseInt(params.get('page'),10)||1);
  matchMode=params.get('match')==='all'?'all':'any';view=['list','table'].includes(params.get('view'))?params.get('view'):'cards';
  arxiv=arxivOptions.some(([value])=>value===params.get('arxiv'))?params.get('arxiv'):'all';github=githubOptions.some(([value])=>value===params.get('github'))?params.get('github'):'all';
  sessions=(params.get('sessions')||'').split('|').filter(value=>facetValues('session').includes(value));rooms=(params.get('rooms')||'').split('|').filter(value=>facetValues('room').includes(value));
  searchField.value=['title','authors','abstract','id','venue'].includes(params.get('field'))?params.get('field'):'all';
  sort.value=['newest','oldest','title','citations'].includes(params.get('sort'))?params.get('sort'):'default';return params.get('paper');
}
function syncUrl(){
  const url=new URL(location.href),values={discipline:selected.join(','),tag:selectedTag,saved:savedOnly.checked?'1':'',primary:primary.checked?'1':'',match:matchMode==='all'?'all':'',view:view==='cards'?'':view,field:searchField.value==='all'?'':searchField.value,sort:sort.value==='default'?'':sort.value,arxiv:arxiv==='all'?'':arxiv,github:github==='all'?'':github,sessions:sessions.join('|'),rooms:rooms.join('|'),page:page>1?String(page):''};
  for(const [key,el] of Object.entries(fields))if(key!=='q')values[key]=el.value.trim();
  for(const key of ['period','date','paper','decision','subfield','q','resume'])url.searchParams.delete(key);
  for(const [key,value] of Object.entries(values))value?url.searchParams.set(key,value):url.searchParams.delete(key);
  history.replaceState({...history.state,paperSearch:fields.q.value.trim()},'',url);
}
function readSaved(){try{const values=JSON.parse(localStorage.getItem(storageKey)||'[]');saved=Array.isArray(values)?values.filter(id=>typeof id==='string'):[];}catch{storageAvailable=false;}}
function toggleSave(id){
  saved=saved.includes(id)?saved.filter(value=>value!==id):[...saved,id];
  try{localStorage.setItem(storageKey,JSON.stringify(saved));}catch{storageAvailable=false;}
  render();list.querySelector(`[data-save="${CSS.escape(id)}"]`)?.focus();
}
function saveButton(p){const b=button('', 'paper-save',()=>toggleSave(p.id));b.dataset.save=p.id;b.append(icon('star'));b.setAttribute('aria-label',tr('收藏论文：','Save paper: ')+p.title);b.setAttribute('aria-pressed',String(saved.includes(p.id)));return b;}
function filters(){return {ordered:false,disciplines:selected,matchMode,primaryOnly:primary.checked,venue:fields.venue.value,year:fields.year.value,savedOnly:savedOnly.checked,saved,arxiv,github,sessions,rooms};}
function refresh(ready){page=1;topicLimit=60;syncUrl();render(ready);}
function populateFilters(){
  for(const key of ['venue','year']){
    const el=fields[key],current=el.value,values=fullCatalogLoaded?[...new Set(papers.map(p=>String(p[key]||'')).filter(Boolean))].sort():[...(preview?.options[key]||[])];
    if(key==='year')values.reverse();if(current&&!values.includes(current))values.push(current);
    el.replaceChildren();const all=node('option',tr('全部','All'));all.value='';el.append(all);
    for(const value of values){const option=node('option',value);option.value=value;el.append(option);}el.value=current;
  }
}
function chooseTopic(tag){selectedTag=tag;topicSearch.value='';topicPicker.open=false;refresh();$('topic-selected').focus();}
function renderTopics(snapshot){
  const pool=snapshot?[]:filterPapers(searchPool,filters()),options=snapshot?snapshot.topics:topicOptions(pool,vocabulary,topicSearch.value),host=$('topic-options');
  const total=snapshot?.topicTotal??options.length;
  $('topic-selected').textContent=selectedTag?tagLabel(selectedTag,root.lang,translations,englishLabels):tr('全部主题','All topics');
  topicSearch.placeholder=tr('搜索中文、英文或缩写','Search Chinese, English or abbreviations');
  host.replaceChildren();
  const add=(id,count)=>{const b=button((id?tagLabel(id,root.lang,translations,englishLabels):tr('全部主题','All topics'))+' · '+count,'topic-option',()=>chooseTopic(id));b.dataset.tag=id;b.setAttribute('aria-pressed',String(id===selectedTag));host.append(b);};
  add('',snapshot?.total??pool.length);
  if(selectedTag&&!options.slice(0,topicLimit).some(([id])=>id===selectedTag)&&!topicSearch.value.trim())add(selectedTag,tagCounts(pool).find(([id])=>id===selectedTag)?.[1]||0);
  for(const [id,count] of options.slice(0,topicLimit))add(id,count);
  if(total>topicLimit)host.append(button(tr('显示更多主题','Show more topics'),'topic-more',()=>{
    const previous=host.children.length;topicLimit+=60;
    const focusMore=()=>host.children[previous-1]?.focus();
    if(snapshot)render(focusMore);else{renderTopics();focusMore();}
  }));
  $('topic-status').textContent=total?tr(`共 ${total} 个主题，按论文数量排序`,`${total} topics, ordered by paper count`):tr('没有匹配主题，试试其他关键词或放宽筛选','No matching topics. Try another keyword or broaden the filters.');
}
function renderSidebar(snapshot){
  const categories=$('paper-disciplines');categories.replaceChildren();
  const pool=snapshot?[]:filterPapers(searchPool,{...filters(),tag:selectedTag,disciplines:[]});
  const all=button('', 'discipline-button discipline-all',()=>{selected=[];refresh();categories.querySelector('.discipline-all')?.focus();});all.append(node('span',tr('全部学科','All disciplines')),node('span',String(snapshot?.total??pool.length),'discipline-count'));all.setAttribute('aria-pressed',String(!selected.length));categories.append(all);
  const countFor=(entries,id)=>entries.filter(p=>id==='unclassified'?!p.disciplines?.length:primary.checked?p.disciplines?.[0]===id:p.disciplines?.includes(id)).length;
  const counts=Object.keys(DISCIPLINES).map(id=>[id,snapshot?snapshot.disciplines[id]||0:countFor(pool,id)]);
  const maximum=Math.max(1,...counts.map(([,count])=>count));
  for(const [id,count] of counts){
    const b=button('', 'discipline-button '+colorClass({disciplines:[id]}),()=>{selected=selected.includes(id)?selected.filter(v=>v!==id):[...selected,id];refresh(()=>categories.querySelector(`[data-discipline="${id}"]`)?.focus());});
    b.dataset.discipline=id;b.setAttribute('aria-pressed',String(selected.includes(id)));
    const fill=node('span',undefined,'discipline-fill');fill.style.width=Math.max(18,count/maximum*100)+'%';
    const dot=node('span',undefined,'discipline-dot'),copy=node('span',undefined,'discipline-copy');copy.append(node('span',disciplineLabel(id,'zh-CN')),node('small',disciplineLabel(id,'en')));
    b.append(fill,dot,copy,node('span',String(count),'discipline-count'));categories.append(b);
  }
  for(const b of $('match-mode').children)b.setAttribute('aria-pressed',String(b.dataset.match===matchMode));
  const tags=$('tag-filters');tags.replaceChildren();
  const tagPool=snapshot?[]:filterPapers(searchPool,filters()),topicCounts=snapshot?snapshot.topics:tagCounts(tagPool),visible=topicCounts.slice(0,12);
  if(selectedTag&&!visible.some(([tag])=>tag===selectedTag))visible.push(topicCounts.find(([tag])=>tag===selectedTag)||[selectedTag,0]);
  for(const [tag,count] of [['',snapshot?.total??tagPool.length],...visible]){
    const b=button((tag?tagLabel(tag,root.lang,translations,englishLabels):tr('全部标签','All tags'))+' · '+count,'',()=>{selectedTag=tag;refresh(()=>[...tags.children].find(el=>el.dataset.tag===tag)?.focus());});b.dataset.tag=tag;b.setAttribute('aria-pressed',String(selectedTag===tag));tags.append(b);
  }
  if(topicCounts.length>12)tags.append(button(tr('查找更多主题…','Find more topics…'),'more-tags',()=>{topicPicker.open=true;topicSearch.focus();}));
  renderTopics(snapshot);
  renderResourceFacets(!snapshot);
  $('storage-note').textContent=storageAvailable?tr('收藏仅保存在当前浏览器','Bookmarks stay in this browser'):tr('存储不可用，收藏仅本次有效','Storage unavailable; bookmarks last for this visit');
}
function renderResourceFacets(showCounts){
  const current={...filters(),tag:selectedTag};
  for(const [group,options,value] of [['arxiv',arxivOptions,arxiv],['github',githubOptions,github]]){
    const host=$(group+'-facet'),counts=showCounts?new Map(facetCounts(searchPool,current,group,options.map(([id])=>id))):null;host.replaceChildren();
    for(const [id,zh,en] of options){
      const label=node('label',undefined,'facet-row'),input=node('input');input.type='radio';input.name=group;input.value=id;input.checked=id===value;
      input.addEventListener('change',()=>{if(group==='arxiv')arxiv=id;else github=id;refresh(()=>host.querySelector(`input[value="${id}"]`)?.focus({preventScroll:true}));});
      label.append(input,node('span',tr(zh,en),'facet-label'));if(counts)label.append(node('span',String(counts.get(id)),'facet-count'));host.append(label);
    }
  }
  for(const [group,key,hostId,selection,labelFor] of [['sessions','session','session-facet',sessions,sessionLabel],['rooms','room','room-facet',rooms,roomLabel]]){
    const host=$(hostId),values=facetValues(key),counts=showCounts?new Map(facetCounts(searchPool,current,group,values)):null;host.replaceChildren();
    for(const value of values){
      const label=node('label',undefined,'facet-row'),input=node('input');input.type='checkbox';input.value=value;input.checked=selection.includes(value);
      input.addEventListener('change',()=>{const updated=selection.includes(value)?selection.filter(v=>v!==value):[...selection,value];if(group==='sessions')sessions=updated;else rooms=updated;refresh(()=>[...host.querySelectorAll('input')].find(el=>el.value===value)?.focus({preventScroll:true}));});
      const copy=node('span',undefined,'facet-label');copy.append(node('span',labelFor(value)));
      if(group==='sessions'&&value!==missing){const times=[...new Set(papers.filter(p=>p.session===value).map(p=>p.sessionTime).filter(Boolean))];if(times.length)copy.append(node('small',times.join(' · ')));}
      label.append(input,copy);if(counts)label.append(node('span',String(counts.get(value)),'facet-count'));host.append(label);
    }
    if(!values.length)host.append(node('p',tr('暂无收录信息','No information available'),'facet-note'));
  }
}
function renderLabels(p){
  const box=node('div',undefined,'card-labels');
  for(const id of p.disciplines||[]){const b=button(disciplineLabel(id),'discipline-chip '+colorClass({disciplines:[id]}),()=>{selected=[id];refresh();});if(DISCIPLINES[id])b.dataset.discipline=id;box.append(b);}
  for(const tag of paperTags(p)){const b=button(tagLabel(tag,root.lang,translations,englishLabels),'topic-chip',()=>{selectedTag=tag;refresh();});box.append(b);}return box;
}
function resourceLinks(p){
  const box=node('div',undefined,'card-resources');
  const arxiv=arxivLink(p);
  const resources=[[tr('论文页面','Paper page'),p.paperUrl||p.forumUrl,'external'],['PDF',p.pdfUrl,'file'],[githubLink(p)?'GitHub':tr('代码','Code'),p.codeUrl,'code']];
  if(arxiv){if(resources[0][1]===arxiv)resources[0]=['arXiv',arxiv,'external'];else resources.unshift(['arXiv',arxiv,'external']);}
  for(const [label,url,name] of resources){const a=resource(label,url,name);if(a)box.append(a);}
  if(arxiv&&p.arxivStatus==='verified')box.append(node('span',tr('arXiv 已验证','arXiv verified'),'resource-badge'));
  else if(['probable','needs-review'].includes(p.arxivStatus))box.append(node('span',tr('arXiv 待核对','arXiv needs review'),'resource-badge resource-review'));
  if(p.sample)box.append(node('span',tr('测试样例','Test entry'),'sample-badge'));if(p.imported)box.append(node('span',tr('元数据导入','Imported metadata'),'sample-badge'));if(p.classificationStatus==='needs-review')box.append(node('span',tr('分类待复核','Classification pending review'),'sample-badge'));return box;
}
function card(p,index){
  const article=node('article',undefined,'catalog-paper '+colorClass(p));article.dataset.paperId=p.id;
  if(DISCIPLINES[p.disciplines?.[0]])article.dataset.discipline=p.disciplines[0];
  const heading=node('div',undefined,'card-heading'),title=node('h2'),link=paperLink(p.id,p.title);title.append(link);
  heading.append(node('span','#'+(p.catalogNumber??(papers.indexOf(p)+1)),'card-number'),title,saveButton(p));article.append(heading);
  const authors=node('p',(p.authors||[]).join(', '),'card-authors');article.append(authors,renderLabels(p));
  const meta=node('div',undefined,'card-meta');meta.append(icon('calendar'),node('span',[p.venue,p.year,p.subfield].filter(Boolean).join(' · ')),node('span',p.published?tr('发表 ','Published ')+p.published:p.imported&&p.dateRaw?tr('来源日期 ','Source date ')+p.dateRaw:tr('发表日期待补充','Publication date unavailable')));article.append(meta,resourceLinks(p));
  if(sort.value==='citations')meta.append(node('strong',citationLabel(p),'citation-count'));
  if(p.session||p.room){const schedule=node('div',undefined,'card-meta card-schedule');schedule.append(node('span',[p.session?sessionLabel(p.session):'',p.sessionTime,p.room,p.poster].filter(Boolean).join(' · ')));meta.after(schedule);}
  const pair=abstracts.get(p.id)||[p.abstract,p.abstractZh];
  const text=pair[0]||pair[1]||'',abstract=node('p',text||(p.hasAbstract?'':tr('摘要待补充','Abstract not available')),'card-abstract');
  const open=expanded.has(p.id);abstract.id='abstract-'+index;abstract.hidden=!text&&p.hasAbstract;abstract.classList.toggle('is-expanded',open);article.append(abstract);
  const footer=node('div',undefined,'card-footer');
  if(text||p.hasAbstract){
    const label=isOpen=>tr(isOpen?'收起摘要':'展开摘要',isOpen?'Collapse abstract':'Expand abstract');
    const b=button(label(open),'abstract-toggle',async()=>{
      if(b.getAttribute('aria-disabled')==='true')return;
      if(!abstract.textContent&&p.hasAbstract){
        b.setAttribute('aria-disabled','true');b.textContent=tr('正在加载摘要…','Loading abstract…');
        try{const pair=await loadCardAbstract(p);abstract.textContent=pair[0]||pair[1]||tr('摘要待补充','Abstract not available');abstract.hidden=false;}
        catch{b.textContent=tr('摘要加载失败，重试','Abstract failed to load. Retry');return;}
        finally{b.removeAttribute('aria-disabled');}
        if(!b.isConnected)return;
      }
      if(expanded.has(p.id))expanded.delete(p.id);else expanded.add(p.id);
      const isOpen=expanded.has(p.id);abstract.classList.toggle('is-expanded',isOpen);
      b.replaceChildren(document.createTextNode(label(isOpen)),icon('chevron'));b.setAttribute('aria-expanded',String(isOpen));
    });
    b.append(icon('chevron'));b.setAttribute('aria-expanded',String(open));b.setAttribute('aria-controls',abstract.id);footer.append(b);
  }
  const read=paperLink(p.id,tr('查看解读','Read summary'));footer.append(read);article.append(footer);
  return article;
}
function renderTable(entries){
  const table=node('table',undefined,'catalog-table'),caption=node('caption',tr('论文检索结果','Paper search results'),'sr-only'),head=node('thead'),row=node('tr');
  for(const text of ['#',tr('论文','Paper'),tr('作者','Authors'),tr('研究方向','Research area'),tr('来源 / 日期','Source / Date'),...(sort.value==='citations'?[tr('被引次数','Citations')]:[]),tr('资源','Resources'),tr('收藏','Save')]){const th=node('th',text);th.scope='col';row.append(th);}head.append(row);const body=node('tbody');
  for(const p of entries){const r=node('tr');r.append(node('td',String(p.catalogNumber??(papers.indexOf(p)+1))));const title=node('td'),a=paperLink(p.id,p.title);title.append(a);r.append(title,node('td',(p.authors||[]).join(', ')));const labels=node('td');labels.append(renderLabels(p));r.append(labels,node('td',[p.venue,p.year,p.published].filter(Boolean).join(' · ')));if(sort.value==='citations')r.append(node('td',citationLabel(p),'citation-count'));const links=node('td');links.append(resourceLinks(p));r.append(links);const save=node('td');save.append(saveButton(p));r.append(save);body.append(r);}table.append(caption,head,body);list.append(table);
}
function renderPagination(pagination,total){
  const host=$('catalog-pagination');host.replaceChildren();host.hidden=pagination.pages<=1;
  if(host.hidden)return;
  const go=target=>{page=target;syncUrl();render(()=>{list.scrollIntoView({block:'start'});host.querySelector('[aria-current="page"]')?.focus({preventScroll:true});});};
  const previous=button(tr('上一页','Previous'),'',()=>go(page-1));previous.disabled=page===1;host.append(previous);
  for(let n=Math.max(1,page-2);n<=Math.min(pagination.pages,page+2);n++){const b=button(String(n),'',()=>go(n));if(n===page)b.setAttribute('aria-current','page');host.append(b);}
  const next=button(tr('下一页','Next'),'',()=>go(page+1));next.disabled=page===pagination.pages;host.append(next,node('span',tr(`第 ${page} / ${pagination.pages} 页 · 共 ${total} 篇`,`Page ${page} of ${pagination.pages} · ${total} papers`)));
}
function render(ready){
  if(!loaded)return;
  const done=typeof ready==='function'?ready:()=>{};
  const revision=++renderRevision,year=fields.year.value;
  if(!fullCatalogLoaded){
    const snapshot=preview?.views[year];
    if(snapshot&&page===1&&sort.value==='default'&&!fields.q.value.trim()&&!fields.venue.value&&
       !selected.length&&!selectedTag&&!savedOnly.checked&&!primary.checked&&arxiv==='all'&&github==='all'&&
       !sessions.length&&!rooms.length&&!topicSearch.value.trim()&&topicLimit<=60){
      renderResults(snapshot);
      done();
      return;
    }
    message.hidden=false;message.textContent=tr('正在加载完整目录…','Loading the full catalog…');
    loadFullCatalog().then(data=>{
      applyFullCatalog(data);render(done);
    }).catch(()=>{
      loadError(render);
    });
    return;
  }
  const paths=(year?[abstractsByYear[year]].filter(Boolean):Object.values(abstractsByYear)).filter(path=>!loadedAbstractYears.has(path));
  if(sort.value==='citations'&&!loadedCitationScopes.has(year)){
    message.hidden=false;message.textContent=tr('正在加载引用数据…','Loading citation counts…');
    loadCitations(year).then(()=>{if(revision===renderRevision)render(done);}).catch(()=>{
      if(revision===renderRevision)message.replaceChildren(node('p',tr('引用数据暂时无法加载。','Could not load citation counts.')),button(tr('重试','Retry'),'',render));
    });
    return;
  }
  renderResults();
  done();
  if(fields.q.value.trim()&&['all','abstract'].includes(searchField.value)&&paths.length){
    message.hidden=false;message.textContent=tr('当前仅显示已加载的匹配，正在补查完整摘要…','Showing loaded matches while the full abstracts are searched…');
    const revision=renderRevision;
    (async()=>{
      // Year by year, newest first, so matches from the current year appear
      // before the older abstract shards finish downloading.
      const ordered=[...paths].sort((a,b)=>b.localeCompare(a));
      let failed=false;
      for(const path of ordered){
        try{await loadAbstractYear(path);}
        catch{failed=true;}
        if(revision!==renderRevision)return;
        renderResults();
      }
      if(failed){
        message.hidden=false;message.replaceChildren(node('p',tr('部分摘要未能加载，当前结果可能不完整。','Some abstracts could not be loaded; results may be incomplete.')),button(tr('重试','Retry'),'',render));
      }
    })();
  }
}
function renderResults(snapshot){
  if(!snapshot)searchPool=fields.q.value.trim()?filterPapers(papers,{query:fields.q.value,searchField:searchField.value,
    year:fields.year.value,abstracts,ordered:false}):papers;
  populateFilters();renderSidebar(snapshot);
  const entries=snapshot?.papers??sortPapers(filterPapers(searchPool,{...filters(),tag:selectedTag}),sort.value,citationCounts);
  const total=snapshot?.total??entries.length;
  $('paper-count').replaceChildren(node('strong',String(total)),document.createTextNode(tr(' 篇论文',' papers')));
  const chips=$('active-filters');chips.replaceChildren();
  for(const id of selected)chips.append(button(disciplineLabel(id)+' ×','',()=>{selected=selected.filter(v=>v!==id);refresh();}));
  if(selectedTag)chips.append(button(tagLabel(selectedTag,root.lang,translations,englishLabels)+' ×','',()=>{selectedTag='';refresh();}));
  if(arxiv!=='all'){const option=arxivOptions.find(([id])=>id===arxiv);chips.append(button('arXiv: '+tr(option[1],option[2])+' ×','',()=>{arxiv='all';refresh();}));}
  if(github!=='all'){const option=githubOptions.find(([id])=>id===github);chips.append(button('GitHub: '+tr(option[1],option[2])+' ×','',()=>{github='all';refresh();}));}
  for(const value of sessions)chips.append(button(sessionLabel(value)+' ×','',()=>{sessions=sessions.filter(v=>v!==value);refresh();}));
  for(const value of rooms)chips.append(button(roomLabel(value)+' ×','',()=>{rooms=rooms.filter(v=>v!==value);refresh();}));
  message.hidden=!!entries.length;message.textContent=tr('没有匹配的论文。试试重置筛选或更换关键词。','No matching papers. Reset filters or try another keyword.');
  if(sort.value==='citations'&&entries.length&&!citationCounts.has(entries[0].id)){message.hidden=false;message.textContent=tr('当前结果暂无引文数据。','Citation counts are unavailable for these results.');}
  const pagination=snapshot?{page:1,pages:Math.max(1,Math.ceil(total/48)),items:entries}:paginatePapers(entries,page);
  page=pagination.page;syncUrl();
  list.dataset.view=view;list.replaceChildren();if(view==='table')renderTable(pagination.items);else pagination.items.forEach((p,index)=>list.append(card(p,index)));
  renderPagination(pagination,total);
  for(const b of $('view-mode').children)b.setAttribute('aria-pressed',String(b.dataset.view===view));
  const en=root.lang==='en';fields.q.placeholder=tr('搜索标题、作者、摘要、论文 ID… 支持 "精确短语"，按 / 聚焦','Search title, author, abstract, paper ID… Use "exact phrases", press / to focus');
  const fieldLabels=en?['All fields','Title','Venue / Source','Authors','Abstract','Paper ID']:['全部字段','标题','会议 / 刊源','作者','摘要','论文 ID'];[...searchField.options].forEach((o,i)=>o.textContent=fieldLabels[i]);
  if(searchField.value==='venue')fields.q.placeholder=tr('搜索会议或刊源名称，如 Nature、AAAI…','Search venue or source, e.g. Nature, AAAI…');
  const sortLabels=en?['Default (catalog order)','Published: newest first','Published: oldest first','Title A–Z','Citations: highest first']:['默认（收录顺序）','发表日期：最新优先','发表日期：最早优先','标题 A–Z','被引次数从高到低'];[...sort.options].forEach((o,i)=>o.textContent=sortLabels[i]);
  const scope=snapshot?preview.scope:papers.some(p=>p.classificationStatus==='source-provided')?'source':papers.some(p=>p.imported)?'imported':papers.some(p=>p.sample)?'sample':'';
  $('collection-scope').textContent=scope==='source'?tr('研究方向沿用来源分类，未映射至现有类别的论文仍保留；来源日期不等同于发表日期。','Research areas follow source classifications; papers without a matching category are retained. Source dates are not necessarily publication dates.'):scope==='imported'?tr('批量导入数据的研究方向为规则初分，尚未逐篇人工复核；来源日期不等同于发表日期。','Imported research areas are rule-based and not individually reviewed; source dates are not necessarily publication dates.'):scope==='sample'?tr('包含测试样例；收录数仅代表本站文献库。','Includes test entries; counts reflect this collection only.'):tr('收录数仅代表本站文献库。','Counts reflect this collection only.');
  if(sort.value==='citations')$('collection-scope').textContent+=tr(' 被引次数来自 OpenAlex，属于不完全统计：只覆盖 OpenAlex 收录并能匹配上的论文，没有数据的论文排在最后。',' Citation counts come from OpenAlex and are incomplete: only papers OpenAlex indexes and that match are counted; papers without data are listed last.');
}
for(const [key,el] of Object.entries(fields))el.addEventListener(key==='q'?'input':'change',key==='q'?()=>{
  clearTimeout(searchTimer);++renderRevision;
  searchTimer=setTimeout(refresh,180);
}:refresh);
topicSearch.addEventListener('input',()=>{topicLimit=60;if(fullCatalogLoaded)renderTopics();else render();});
topicPicker.addEventListener('toggle',()=>{if(topicPicker.open)topicSearch.focus();});
topicPicker.addEventListener('keydown',e=>{if(e.key==='Escape'){topicPicker.open=false;$('topic-selected').focus();}else if(e.key==='ArrowDown'&&e.target===topicSearch){e.preventDefault();$('topic-options').querySelector('button')?.focus();}});
document.addEventListener('click',e=>{if(!topicPicker.contains(e.target)&&!e.target.closest('.more-tags'))topicPicker.open=false;});
for(const el of [savedOnly,primary,searchField,sort])el.addEventListener('change',refresh);
for(const b of $('match-mode').children)b.addEventListener('click',()=>{matchMode=b.dataset.match;refresh();});
for(const b of $('view-mode').children)b.addEventListener('click',()=>{view=b.dataset.view;refresh();});
$('clear-filters').addEventListener('click',()=>{for(const el of Object.values(fields))el.value='';topicSearch.value='';selected=[];selectedTag='';savedOnly.checked=false;primary.checked=false;matchMode='any';arxiv='all';github='all';sessions=[];rooms=[];searchField.value='all';refresh();fields.q.focus();});
document.addEventListener('keydown',e=>{if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target.closest('input,select,textarea,[contenteditable="true"]')){e.preventDefault();fields.q.focus();}});
new MutationObserver(render).observe(root,{attributes:true,attributeFilter:['lang','data-theme']});
window.addEventListener('popstate',()=>{readUrl(true);render();});window.addEventListener('pageshow',()=>{readSaved();render();});
window.addEventListener('storage',e=>{if(e.key===storageKey){readSaved();render();}});
const narrow=matchMedia('(max-width: 760px)');function adaptSidebar(){document.querySelector('.sidebar-disclosure').open=!narrow.matches;}narrow.addEventListener('change',adaptSidebar);adaptSidebar();
function setLabels(data){
  translations=data.tagTranslations||{};englishLabels=data.tagLabelsEn||{};
  $('data-updated').textContent=data.updated||'—';if(data.updated)$('data-updated').dateTime=data.updated;
}
function validCatalogRows(rows){
  return Array.isArray(rows)&&rows.every(p=>p&&p.id&&p.title&&Array.isArray(p.authors)&&(!p.disciplines||Array.isArray(p.disciplines)));
}
async function loadCatalog(){
  const manifest=await getJson('data/papers-index.json');
  if(!manifest||!Array.isArray(manifest.shards)||!manifest.shards.length)throw new Error('Invalid catalog');
  const year=String(fields.year.value||'');
  const shards=manifest.shards.filter(s=>s&&s.path);
  const ordered=[...shards.filter(s=>String(s.year)===year),...shards.filter(s=>String(s.year)!==year)];
  const rows=[],seen=new Set(),state={...manifest,papers:rows};
  let applied=false;
  for(const shard of ordered){
    const part=await getJson(shard.path);
    if(!validCatalogRows(part))throw new Error('Invalid catalog shard');
    let added=0;
    for(const p of part){if(seen.has(p.id))continue;seen.add(p.id);rows.push(p);added++;}
    if(!applied){applied=true;applyFullCatalog(state);if(loaded)render();}
    else if(fullCatalogLoaded&&added)render();
  }
  return state;
}
function loadFullCatalog(){
  if(!fullCatalog)fullCatalog=loadCatalog().catch(error=>{fullCatalog=null;throw error;});
  return fullCatalog;
}
function applyFullCatalog(data){
  papers=data.papers;abstractsByYear=data.abstractsByYear||{};vocabulary=data.tagVocabulary||[];
  selectedTag=resolveTag(selectedTag,vocabulary);
  setLabels(data);fullCatalogLoaded=true;preview=null;
}
function loadError(retry){
  message.hidden=false;
  message.replaceChildren(node('p',tr('论文数据暂时无法加载，请重试。','Could not load papers. Please retry.')),button(tr('重试','Retry'),'',retry));
}
async function load(){
  message.hidden=false;message.textContent=tr('正在加载论文…','Loading papers…');
  try{
    if(!new URLSearchParams(location.search).has('paper')){
      try{
        const data=await getJson('data/papers-preview.json');
        if(!Array.isArray(data.views?.['']?.papers)||!Array.isArray(data.options?.year))throw new Error('Invalid preview');
        preview=data;setLabels(data);
      }catch{applyFullCatalog(await loadFullCatalog());}
    }else applyFullCatalog(await loadFullCatalog());
    populateFilters();const id=readUrl();loaded=true;syncUrl();render();
    if(id&&papers.some(p=>p.id===id))location.replace(readingUrl(id,location.search));
  }catch{loadError(load);}
}
readSaved();load();
