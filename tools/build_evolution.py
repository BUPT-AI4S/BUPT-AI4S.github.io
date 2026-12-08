"""Build evolution-map data for a topic from data/evolution/<topic>.yml.

The YAML (written by people or drafted by AI) assigns each paper to a research
lane with a short label and a one-line contribution. This script adds what
data can tell: publication date, citations, lead author, the citation links
among the papers (OpenAlex reference lists), and the main path of the field.

Main path: on the citation network (edges point from the cited paper to the
citing one, i.e. the direction knowledge flows), each edge gets its search path
count (SPC) = paths from any source to its tail x paths from its head to any
sink. The main path is the source-to-sink path with the largest total SPC
(Hummon & Doreian 1989; Batagelj 2003).

Inputs under .tmp/openalex/ (citations-<year>.json, references-cache.json,
authorships-<year>.json) come from the fetch_openalex_*.py scripts.

    python tools/build_evolution.py self-driving-labs
"""
import json
import sys
from collections import defaultdict
from pathlib import Path

import yaml

import topic_recall

ROOT = Path(__file__).resolve().parents[1]
YEARS = ('2024', '2025', '2026')


def load_json(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def main_path(nodes, edges):
    """edges: list of (cited, citing). Returns (spc per edge, list of edges on the main path)."""
    succ, pred = defaultdict(list), defaultdict(list)
    for a, b in edges:
        succ[a].append(b); pred[b].append(a)
    order, seen = [], set()

    def visit(n, stack):
        if n in seen:
            return
        if n in stack:
            raise ValueError('citation cycle')
        stack.add(n)
        for m in succ[n]:
            visit(m, stack)
        stack.discard(n); seen.add(n); order.append(n)
    for n in nodes:
        visit(n, set())
    order.reverse()  # topological: cited before citing
    n_in = {n: (1 if not pred[n] else 0) for n in nodes}
    for n in order:
        for m in succ[n]:
            n_in[m] += n_in[n]
    n_out = {n: (1 if not succ[n] else 0) for n in nodes}
    for n in reversed(order):
        for m in succ[n]:
            n_out[n] += n_out[m]
    spc = {(a, b): n_in[a] * n_out[b] for a, b in edges}
    best = {n: (0, None) for n in nodes}  # best total weight of a path ending at n
    for n in order:
        for m in succ[n]:
            w = best[n][0] + spc[(n, m)]
            if w > best[m][0]:
                best[m] = (w, n)
    end = max((n for n in nodes if not succ[n]), key=lambda n: best[n][0])
    path = []
    while best[end][1] is not None:
        path.append((best[end][1], end)); end = best[end][1]
    return spc, list(reversed(path))


def main():
    topic = sys.argv[1]
    spec = yaml.safe_load((ROOT / f'data/evolution/{topic}.yml').read_text(encoding='utf-8'))
    catalog, _, citations = topic_recall.load_catalog(ROOT)
    by_id = {p['id']: p for p in catalog}
    ids = [n['paper'] for n in spec['nodes']]
    snap, leads = {}, {}
    for y in YEARS:
        for p in load_json(ROOT / f'.tmp/openalex/citations-{y}.json')['papers']:
            snap[p['id']] = p
        for pid, info in load_json(ROOT / f'.tmp/openalex/authorships-{y}.json').items():
            if info.get('lead') and info['lead'].get('name'):
                leads[pid] = {k: info['lead'][k] for k in ('name', 'inst', 'role') if info['lead'].get(k)}
    refs = load_json(ROOT / '.tmp/openalex/references-cache.json')
    work = {pid: snap[pid].get('openalex_id') for pid in ids if pid in snap}
    by_work = {w: pid for pid, w in work.items() if w}
    missing = [pid for pid in ids if not work.get(pid) or work[pid] not in refs]
    if missing:
        raise SystemExit(f'reference lists missing for {len(missing)} papers; run tools/fetch_openalex_references.py')
    cites = {(pid, by_work[r]) for pid in ids for r in refs[work[pid]] if r in by_work and by_work[r] != pid}
    # Knowledge flows from the cited paper to the citing one; drop the rare link that closes a cycle.
    flow = sorted((b, a) for a, b in cites)
    kept = []
    for a, b in flow:
        try:
            main_path(ids, kept + [(a, b)])
            kept.append((a, b))
        except ValueError:
            pass
    spc, path = main_path(ids, kept)
    on_path = set(path)

    def date_of(pid):
        year = str(by_id[pid].get('year'))
        d = (by_id[pid].get('published') or snap[pid].get('publication_date') or '')[:10]
        return d if d[:4] == year and len(d) == 10 else f'{year}-07-01'
    kinds = {n['paper']: n for n in spec['nodes']}
    for lane in spec['lanes']:
        for stage in lane.get('stages', []):
            for pid in stage.get('papers', []):
                if kinds.get(pid, {}).get('lane') != lane['id']:
                    raise ValueError(f"stage paper {pid} is not a node of lane {lane['id']}")
    for section in spec.get('primer', []):
        for item in section.get('items', []):
            for pid in item.get('papers', []):
                if pid not in kinds:
                    raise ValueError(f'primer paper {pid} is not on the map')
    notes = {(e['from'], e['to']): e['note'] for e in spec.get('edgeNotes', [])}
    tags = {(e['from'], e['to']): e.get('tag') for e in spec.get('edgeNotes', [])}
    for (a, b) in notes:
        if (a, b) not in cites:
            raise ValueError(f'edge note for a link that is not a citation: {a} -> {b}')
    labels = load_json(ROOT / 'data/topic-paradigms.json')['topics'].get(topic, {})
    edges = []
    for cited, citing in kept:
        kind = 'review' if labels.get(citing) == 'review' else 'evaluate' if labels.get(citing) == 'evaluate' else 'builds'
        edges.append({'from': citing, 'to': cited, 'kind': kind, 'spc': spc[(cited, citing)],
                      'main': (cited, citing) in on_path, **({'note': notes[(citing, cited)], 'tag': tags[(citing, cited)]} if (citing, cited) in notes else {})})
    nodes = []
    for pid in ids:
        p, n = by_id[pid], kinds[pid]
        nodes.append({'id': pid, 'lane': n['lane'], 'label': n['label'], **({'name': n['name']} if n.get('name') else {}), 'contribution': n['contribution'], 'primary': n['primary'],
                      'title': p['title'], 'venue': p.get('venue', ''), 'year': str(p.get('year')), 'date': date_of(pid),
                      'citations': citations.get(pid, 0), 'paradigm': labels.get(pid), **({'lead': leads[pid]} if pid in leads else {}),
                      'url': p.get('paperUrl') or ''})
    data = {k: spec[k] for k in ('topic', 'reviewed', 'drafted', 'method', 'summary', 'lanes')}
    if spec.get('primer'):
        data['primer'] = spec['primer']
    data.update(nodes=nodes, edges=edges, mainPath=[[citing, cited] for cited, citing in path])
    (ROOT / f'data/evolution/{topic}.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'{topic}: {len(nodes)} nodes, {len(edges)} citation links, main path of {len(path)} links')
    available = sorted(f.stem for f in (ROOT / 'data/evolution').glob('*.json') if f.stem != 'index')
    (ROOT / 'data/evolution/index.json').write_text(json.dumps({'topics': available}), encoding='utf-8')


if __name__ == '__main__':
    main()
