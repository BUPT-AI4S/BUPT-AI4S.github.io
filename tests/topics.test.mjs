import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = async path => JSON.parse(await readFile(new URL('../' + path, import.meta.url), 'utf8'));
const YEARS = ['2024', '2025', '2026'];
const sortedDesc = values => values.every((v, i) => i === 0 || values[i - 1] >= v);

test('topic pages only list screened papers, ranked by citations', async () => {
  const index = await read('data/topics/index.json');
  const assignments = await read('data/topic-assignments.json');
  assert.equal(index.topics.length, 4);
  for (const entry of index.topics) {
    const topic = await read(`data/topics/${entry.id}.json`);
    assert.deepEqual(topic.subtopics.map(s => s.id), entry.subtopics.map(s => s.id));
    for (const sub of topic.subtopics) {
      const include = new Set(assignments.subtopics[sub.id]?.include || []);
      for (const year of YEARS) {
        const y = sub.years[year];
        assert.ok(y.top.length <= 10 && y.top.length <= y.screened);
        assert.ok(sortedDesc(y.top.map(p => p.citations)), `${sub.id} ${year} not sorted`);
        for (const p of y.top) {
          assert.ok(include.has(p.id), `${sub.id}: ${p.id} was not screened in`);
          assert.equal(p.year, year);
        }
      }
      if (sub.note) {
        assert.equal(typeof sub.note.reviewed, 'boolean');
        assert.ok(sub.note.status && sub.note.timeline.length);
        for (const item of sub.note.timeline) for (const id of item.papers || []) assert.match(id, /^import-/);
      }
    }
    for (const year of YEARS) for (const mode of ['lead', 'inst']) {
      const rows = topic.teams[year][mode];
      assert.ok(rows.every((r, i) => i === 0 || rows[i - 1].hot > r.hot || (rows[i - 1].hot === r.hot && rows[i - 1].citations >= r.citations)));
    }
  }
});

test('screening never puts a paper in both include and exclude', async () => {
  const { subtopics } = await read('data/topic-assignments.json');
  for (const [id, { include, exclude }] of Object.entries(subtopics)) {
    const both = include.filter(p => exclude.includes(p));
    assert.deepEqual(both, [], `${id}: ${both.join(', ')}`);
  }
});

test('team rankings are ordered and cover every scope and period', async () => {
  const data = await read('data/team-rankings.json');
  assert.deepEqual(Object.keys(data.scopes), ['all', ...data.topics.map(t => t.id)]);
  for (const [scope, periods] of Object.entries(data.scopes)) {
    for (const period of [...YEARS, 'all']) for (const mode of ['lead', 'inst']) {
      const rows = periods[period][mode];
      assert.ok(Array.isArray(rows) && rows.length <= 100, `${scope} ${period} ${mode}`);
      for (let i = 1; i < rows.length; i++) {
        const a = rows[i - 1], b = rows[i];
        assert.ok(a.hot > b.hot || (a.hot === b.hot && a.citations >= b.citations), `${scope} ${period} ${mode} #${i}`);
      }
      for (const r of rows) assert.ok(r.hot >= 1 && r.hot <= r.papers && r.top.id && r.name);
    }
  }
});

test('topic and team pages load their scripts', async () => {
  for (const [page, script] of [['topics.html', 'topics.mjs'], ['topic.html', 'topics.mjs'], ['topic-detail.html', 'topics.mjs'], ['teams.html', 'teams.mjs']]) {
    const html = await readFile(new URL('../' + page, import.meta.url), 'utf8');
    assert.ok(html.includes('id="t-content"') && html.includes('id="t-status"'), page);
    assert.match(html, new RegExp(`src="static/js/${script.replace('.', '\\.')}\\?v=[\\w-]+"`), page);
  }
});

test('trend matrix matches the paradigm annotation and cites real papers', async () => {
  const trends = await read('data/topics/trends.json');
  const annotation = await read('data/topic-paradigms.json');
  const ids = trends.paradigms.map(p => p.id);
  for (const [topic, t] of Object.entries(trends.topics)) {
    const labels = annotation.topics[topic];
    for (const year of YEARS) {
      const n = ids.reduce((sum, p) => sum + t.matrix[p][year].n, 0);
      assert.equal(n, t.totals[year], `${topic} ${year}`);
      const share = ids.reduce((sum, p) => sum + t.matrix[p][year].share, 0);
      assert.ok(Math.abs(share - 1) < 0.02, `${topic} ${year} shares sum to ${share}`);
      for (const p of ids) for (const pid of t.matrix[p][year].papers) {
        assert.equal(labels[pid], p);
        assert.equal(trends.papers[pid].year, year);
      }
    }
    assert.ok(t.headline && t.insights.length >= 3);
    for (const ins of t.insights) {
      for (const [p, y] of ins.cells) assert.ok(ids.includes(p) && YEARS.includes(y), `${topic}: ${p} ${y}`);
      for (const pid of ins.papers) assert.ok(trends.papers[pid], `${topic}: ${pid}`);
    }
  }
  for (const c of trends.compare) assert.ok(ids.includes(c.paradigm));
});
