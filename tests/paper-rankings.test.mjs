import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { monthlyCitations, monthsSince, publicationDate, rankGroups } from '../tools/rankings-core.mjs';
import { sortPapers, listReturnUrl } from '../static/js/papers-core.mjs';

const read = async path => JSON.parse(await readFile(new URL('../' + path, import.meta.url), 'utf8'));

test('publication date prefers the catalog date and fills partial dates conservatively', () => {
  assert.equal(publicationDate({ published: '2025-03-09' }, { publication_date: '2025-01-01' }, 2025), '2025-03-09');
  assert.equal(publicationDate({}, { publication_date: '2025-02-20' }, 2025), '2025-02-20');
  assert.equal(publicationDate({ dateRaw: '2025-12' }, {}, 2025), '2025-12-15');
  assert.equal(publicationDate({ dateRaw: '2025' }, {}, 2025), '2025-07-01');
  // A date from another year (e.g. the preprint) must not stand in for the catalog year.
  assert.equal(publicationDate({}, { publication_date: '2023-11-02' }, 2024), '2024-07-01');
});

test('citations per month never divide by less than one month', () => {
  assert.equal(monthsSince('2026-11-30', '2026-12-01T00:00:00Z'), 1);
  assert.ok(Math.abs(monthsSince('2025-12-01', '2026-12-01T00:00:00Z') - 12) < 0.05);
  assert.equal(monthlyCitations(120, '2025-12-01', '2026-12-01T00:00:00Z'), 10);
  assert.equal(monthlyCitations(7, '2026-11-28', '2026-12-01T00:00:00Z'), 7);
});

test('rank groups order by score, break ties by id and keep only non-empty disciplines', () => {
  const rows = [{ id: 'b', n: 5 }, { id: 'a', n: 5 }, { id: 'c', n: 9 }];
  const disciplines = { a: ['life-sciences'], b: [], c: ['life-sciences'] };
  const groups = rankGroups(rows, id => disciplines[id], ['life-sciences', 'matter-sciences'], row => row.n, 2);
  assert.deepEqual(groups, { all: ['c', 'a'], 'life-sciences': ['c', 'a'] });
});

test('catalog citation sort puts papers without counts last and hot params survive the return link', () => {
  const papers = [{ id: 'x', title: 'X' }, { id: 'y', title: 'Y' }, { id: 'z', title: 'Z' }];
  const sorted = sortPapers(papers, 'citations', new Map([['y', 3], ['z', 0]]));
  assert.deepEqual(sorted.map(p => p.id), ['y', 'z', 'x']);
  const back = listReturnUrl('?tab=hot&hotYear=2026&hotArea=life-sciences&hotSort=monthly');
  for (const part of ['tab=hot', 'hotYear=2026', 'hotArea=life-sciences', 'hotSort=monthly']) assert.ok(back.includes(part), back);
});

test('published ranking files are consistent with the manifest', async () => {
  const manifest = await read('data/paper-rankings/index.json');
  assert.ok(manifest.years.length >= 1);
  assert.deepEqual([...manifest.years].sort().reverse(), manifest.years);
  for (const year of manifest.years) {
    const data = await read(`data/paper-rankings/${year}.json`);
    const counts = await read(`data/paper-rankings/citations-${year}.json`);
    assert.equal(data.year, year);
    assert.match(data.retrievedAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.ok(data.matched <= data.total && data.matched === Object.keys(counts).length);
    for (const groups of [data.rankings, data.rankingsMonthly]) {
      assert.ok(groups.all.length > 0 && groups.all.length <= 100);
      for (const ids of Object.values(groups)) {
        assert.equal(new Set(ids).size, ids.length);
        for (const id of ids) {
          const entry = data.entries[id];
          assert.ok(entry, `${year}: ${id} has no entry`);
          assert.equal(entry.citations, counts[id]);
          assert.ok(entry.published.startsWith(year), `${year}: ${id} published ${entry.published}`);
        }
      }
    }
    const tagFile = await read(`data/paper-rankings/${year}-tags.json`);
    assert.equal(tagFile.year, year);
    for (const [tag, info] of Object.entries(tagFile.tags)) {
      assert.ok(info.n >= 30 && info.total.length <= 40 && info.total.length === info.monthly.length, `${year}: tag ${tag}`);
      for (const id of [...info.total, ...info.monthly]) {
        const entry = data.entries[id] || tagFile.entries[id];
        assert.ok(entry, `${year}: tag ${tag} lists ${id} without an entry`);
        assert.ok(entry.tags.includes(tag), `${year}: ${id} is not tagged ${tag}`);
        assert.equal(entry.citations, counts[id]);
      }
      const totals = info.total.map(id => (data.entries[id] || tagFile.entries[id]).citations);
      assert.deepEqual(totals, [...totals].sort((a, b) => b - a));
    }
    for (const entry of [...Object.values(data.entries), ...Object.values(tagFile.entries)]) {
      assert.ok(Array.isArray(entry.disciplines));
      if (entry.lead) assert.ok(entry.lead.name && ['corresponding', 'last'].includes(entry.lead.role));
    }
    const totals = data.rankings.all.map(id => data.entries[id].citations);
    assert.deepEqual(totals, [...totals].sort((a, b) => b - a));
    const monthly = data.rankingsMonthly.all.map(id => data.entries[id].monthly);
    assert.deepEqual(monthly, [...monthly].sort((a, b) => b - a));
  }
});

test('papers page exposes the elements the ranking script drives', async () => {
  const html = await readFile(new URL('../papers.html', import.meta.url), 'utf8');
  const script = await readFile(new URL('../static/js/paper-rankings.mjs', import.meta.url), 'utf8');
  for (const id of new Set([...script.matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]))) {
    assert.ok(html.includes(`id="${id}"`), `papers.html is missing #${id}`);
  }
  assert.match(html, /src="static\/js\/paper-rankings\.mjs\?v=[\w-]+"/);
});
