import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = async path => JSON.parse(await readFile(new URL('../' + path, import.meta.url), 'utf8'));

test('every listed person has a consistent data file', async () => {
  const index = await read('data/people/index.json');
  assert.ok(index.people.length >= 1);
  for (const entry of index.people) {
    assert.match(entry.slug, /^[a-z0-9-]+$/);
    const person = await read(`data/people/${entry.slug}.json`);
    assert.deepEqual(person.openalex, entry.openalex);
    const ids = person.papers.map(p => p.id);
    assert.equal(new Set(ids).size, ids.length, `${entry.slug}: duplicate papers`);
    assert.equal(person.stats.papers, ids.length);
    assert.equal(person.stats.citations, person.papers.reduce((s, p) => s + p.citations, 0));
    assert.equal(person.stats.hot, person.papers.filter(p => p.hot).length);
    assert.equal(Object.values(person.stats.byYear).reduce((a, b) => a + b, 0), ids.length);
    const citations = person.papers.map(p => p.citations);
    assert.deepEqual(citations, [...citations].sort((a, b) => b - a));
    const coauthors = new Set(person.coauthors.map(c => c.id));
    for (const edge of person.edges) assert.ok(coauthors.has(edge.a) && coauthors.has(edge.b));
    for (const c of person.coauthors) assert.equal(c.n, person.papers.filter(p => p.coauthors.includes(c.id)).length);
    for (const p of person.papers) assert.ok(['corresponding', 'first', 'last', 'middle'].includes(p.role));
  }
});

test('research lineage only cites the person\'s own papers', async () => {
  const index = await read('data/people/index.json');
  for (const { slug } of index.people) {
    const person = await read(`data/people/${slug}.json`);
    if (!person.lineage) continue;
    const ids = new Set(person.papers.map(p => p.id));
    assert.equal(typeof person.lineage.reviewed, 'boolean');
    for (const thread of person.lineage.threads) {
      assert.ok(thread.name && thread.items.length);
      for (const item of thread.items) {
        assert.ok(ids.has(item.paper), `${slug}: ${item.paper}`);
        assert.ok(item.problem);
        if (item.relation) {
          assert.ok(ids.has(item.relation.to), `${slug}: relation to ${item.relation.to}`);
          assert.ok(['continues', 'retargets', 'builds-on', 'compares'].includes(item.relation.kind));
        }
      }
    }
  }
});

test('person page loads its script and container', async () => {
  const html = await readFile(new URL('../person.html', import.meta.url), 'utf8');
  for (const id of ['person-status', 'person-content']) assert.ok(html.includes(`id="${id}"`));
  assert.match(html, /src="static\/js\/person\.mjs\?v=[\w-]+"/);
});
