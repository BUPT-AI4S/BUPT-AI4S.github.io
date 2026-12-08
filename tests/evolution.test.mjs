import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = async path => JSON.parse(await readFile(new URL('../' + path, import.meta.url), 'utf8'));

test('evolution maps are consistent: lanes, papers, citation links and main path', async () => {
  const { topics } = await read('data/evolution/index.json');
  assert.ok(topics.length >= 1);
  for (const topic of topics) {
    const d = await read(`data/evolution/${topic}.json`);
    const lanes = new Set(d.lanes.map(l => l.id));
    const ids = new Set(d.nodes.map(n => n.id));
    assert.equal(ids.size, d.nodes.length, 'duplicate nodes');
    for (const l of d.lanes) assert.ok(l.name && l.question && l.now && l.evolution, l.id);
    for (const n of d.nodes) {
      assert.ok(lanes.has(n.lane), `${n.id} lane ${n.lane}`);
      assert.match(n.date, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(n.date.startsWith(n.year) && n.label && n.contribution);
    }
    const links = new Set(d.edges.map(e => e.from + '>' + e.to));
    for (const e of d.edges) {
      assert.ok(ids.has(e.from) && ids.has(e.to) && e.from !== e.to);
      assert.ok(['builds', 'review', 'evaluate'].includes(e.kind));
    }
    // The main path is a connected chain of existing links, flagged as such.
    for (let i = 0; i < d.mainPath.length; i++) {
      const [citing, cited] = d.mainPath[i];
      assert.ok(links.has(citing + '>' + cited), `main path link ${citing} > ${cited}`);
      if (i) assert.equal(d.mainPath[i - 1][0], cited, 'main path is not a chain');
    }
    assert.equal(d.edges.filter(e => e.main).length, d.mainPath.length);
  }
});

test('evolution page loads its script', async () => {
  const html = await readFile(new URL('../evolution.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="t-content"') && html.includes('data-page="evolution"'));
  assert.match(html, /src="static\/js\/evolution\.mjs\?v=[\w-]+"/);
});

test('line stages and field primers point at papers on the map', async () => {
  const { topics } = await read('data/evolution/index.json');
  for (const topic of topics) {
    const d = await read(`data/evolution/${topic}.json`);
    const laneOf = new Map(d.nodes.map(n => [n.id, n.lane]));
    for (const lane of d.lanes) for (const st of lane.stages || []) {
      assert.ok(st.period && st.title && st.body, `${topic}/${lane.id}`);
      for (const id of st.papers || []) assert.equal(laneOf.get(id), lane.id, `${topic}/${lane.id}: ${id}`);
    }
    for (const sec of d.primer || []) {
      assert.ok(sec.title && (sec.body || sec.items?.length), `${topic}/${sec.id}`);
      for (const it of sec.items || []) for (const id of it.papers || []) assert.ok(laneOf.has(id), `${topic}/${sec.id}: ${id}`);
    }
  }
});
