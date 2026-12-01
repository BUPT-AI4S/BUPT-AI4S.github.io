import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { DISCIPLINES, paperTags, tagLabel } from '../static/js/papers-core.mjs';
import { monthlyCitations, publicationDate, rankGroups } from './rankings-core.mjs';

const root = new URL('../', import.meta.url);
const read = async path => JSON.parse(await readFile(path, 'utf8'));
const inputs = process.argv.slice(2);
if (!inputs.length) throw new Error('Pass one citations.json per publication year.');

const catalog = await read(new URL('data/papers-index.json', root));
// The index is a manifest of per-year shards written by build_paper_index.py.
const rows = catalog.papers ?? (await Promise.all((catalog.shards || []).map(shard => read(new URL(shard.path, root))))).flat();
if (!rows.length) throw new Error('Catalog shards are missing; run python tools/build_paper_index.py first.');
const papers = new Map(rows.map(paper => [paper.id, paper]));
const snapshots = new Map();
for (const path of inputs) {
  const snapshot = await read(path);
  const years = new Set(snapshot.papers.map(paper => String(paper.year)));
  const [year] = years;
  if (years.size !== 1 || !/^\d{4}$/.test(year) || snapshots.has(year)) {
    throw new Error(`Expected one distinct publication year per file: ${path}`);
  }
  snapshots.set(year, snapshot);
}

const output = new URL('data/paper-rankings/', root);
await mkdir(output, { recursive: true });
for (const [year, snapshot] of snapshots) {
  const retrievedAt = snapshot.retrieved_at;
  const ranked = snapshot.papers
    .filter(row => Number.isInteger(row.cited_by_count) && row.cited_by_count >= 0 && papers.get(row.id)?.year == year)
    .map(row => {
      const published = publicationDate(papers.get(row.id), row, year);
      return { ...row, published, monthly: monthlyCitations(row.cited_by_count, published, retrievedAt) };
    });
  const citationCounts = Object.fromEntries(ranked.map(row => [row.id, row.cited_by_count]));
  const disciplinesOf = id => papers.get(id).disciplines || [];
  const rankings = rankGroups(ranked, disciplinesOf, Object.keys(DISCIPLINES), row => row.cited_by_count);
  const rankingsMonthly = rankGroups(ranked, disciplinesOf, Object.keys(DISCIPLINES), row => row.monthly);
  if (!rankings.all.length) throw new Error(`No ranked papers join the catalog for ${year}`);
  const rows = new Map(ranked.map(row => [row.id, row]));
  const abstractPath = catalog.abstractsByYear?.[year];
  const abstracts = abstractPath ? await read(new URL(abstractPath, root)) : {};
  const entries = {};
  const tagLabels = {};
  for (const id of [...Object.values(rankings), ...Object.values(rankingsMonthly)].flat()) {
    if (entries[id]) continue;
    const paper = papers.get(id), row = rows.get(id);
    const [abstract, abstractZh] = abstracts[id] ?? [paper.abstract, paper.abstractZh];
    const tags = paperTags(paper);
    for (const tag of tags) {
      tagLabels[tag] ??= ['zh-CN','en'].map(lang => tagLabel(tag,lang,catalog.tagTranslations,catalog.tagLabelsEn));
    }
    entries[id] = {
      title: paper.title, titleZh: paper.titleZh, author: paper.authors[0],
      authorCount: paper.authors.length, venue: paper.venue, citations: row.cited_by_count,
      monthly: row.monthly, published: row.published, tags,
      abstract: abstract?.slice(0,260), abstractZh: abstractZh?.slice(0,140), dataUrl: paper.dataUrl || `data/papers-built/${id}.json`
    };
  }
  const catalogTotal = rows.size ? [...papers.values()].filter(paper => paper.year == year).length : 0;
  await writeFile(new URL(`${year}.json`,output), JSON.stringify({
    year, retrievedAt, total: catalogTotal, matched: ranked.length, rankings, rankingsMonthly, entries, tagLabels
  }));
  await writeFile(new URL(`citations-${year}.json`,output), JSON.stringify(citationCounts));
  console.log(`${year}: ${rankings.all.length} ranked papers, ${ranked.length}/${catalogTotal} catalog entries have citations`);
}
// Rebuilding one year must not drop the other years already published.
const previous = await read(new URL('index.json', output)).catch(() => ({}));
const years = [...new Set([...(previous.years || []), ...snapshots.keys()])].sort().reverse();
await writeFile(new URL('index.json', output), JSON.stringify({ years, citationYears: years }));
