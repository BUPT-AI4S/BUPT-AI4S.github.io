"""Build person-page data for the people listed in data/people.yml.

For each person, collect every catalog paper they authored (any position),
with citations, role, coauthors and keyword-recall subtopics, and write
data/people/<slug>.json plus data/people/index.json. Inputs are the
OpenAlex snapshots and authorship cache under .tmp/openalex/ written by
fetch_openalex_citations.py and fetch_openalex_authorships.py, so this runs
locally like build_paper_rankings.mjs and its output is committed.

    python tools/build_people.py
"""
import json
from collections import Counter, defaultdict
from itertools import combinations
from pathlib import Path

import yaml

import topic_recall

ROOT = Path(__file__).resolve().parents[1]
YEARS = ('2024', '2025', '2026')
TOP_COAUTHORS = 16


def load_sources(root):
    tmp = root / '.tmp/openalex'
    cache = json.loads((tmp / 'authorship-cache.json').read_text(encoding='utf-8'))
    works = {}
    for year in YEARS:
        snapshot = json.loads((tmp / f'citations-{year}.json').read_text(encoding='utf-8'))
        for paper in snapshot['papers']:
            if paper.get('openalex_id'):
                works[paper['openalex_id']] = paper
    return cache, works


def hot_ids(root):
    """Papers that appear in any published ranking (overall, field or tag)."""
    ids = set()
    for year in YEARS:
        main = json.loads((root / f'data/paper-rankings/{year}.json').read_text(encoding='utf-8'))
        ids.update(i for group in (main['rankings'], main['rankingsMonthly']) for v in group.values() for i in v)
        tags = json.loads((root / f'data/paper-rankings/{year}-tags.json').read_text(encoding='utf-8'))
        ids.update(i for info in tags['tags'].values() for i in info['total'])
    return ids


def role_of(authorship, authors):
    if authorship['corresponding']:
        return 'corresponding'
    return {'first': 'first', 'last': 'last'}.get(authorship['position'], 'middle')


def main():
    config = yaml.safe_load((ROOT / 'data/people.yml').read_text(encoding='utf-8'))
    topics = yaml.safe_load((ROOT / 'data/topics.yml').read_text(encoding='utf-8'))['topics']
    catalog, abstracts, citations = topic_recall.load_catalog(ROOT)
    index_meta = json.loads((ROOT / 'data/papers-index.json').read_text(encoding='utf-8'))
    tag_zh = index_meta.get('tagTranslations', {})
    by_id = {p['id']: p for p in catalog}
    recall = topic_recall.recall(topics, catalog, abstracts)
    subtopic_of = defaultdict(list)
    names = {}
    for topic in topics:
        for sub in topic['subtopics']:
            names[sub['id']] = (sub['nameZh'], topic['nameZh'])
            for paper in recall[sub['id']]:
                subtopic_of[paper['id']].append(sub['id'])
    cache, works = load_sources(ROOT)
    hot = hot_ids(ROOT)
    out_dir = ROOT / 'data/people'
    out_dir.mkdir(exist_ok=True)
    index = []
    for person in config['people']:
        ids = set(person['openalex'])
        papers, coauthor_papers, coauthor_info, institutions = [], defaultdict(set), {}, Counter()
        for work, authors in cache.items():
            mine = [a for a in authors if a['id'] in ids]
            if not mine or work not in works or works[work]['id'] not in by_id:
                continue
            snap, paper = works[work], by_id[works[work]['id']]
            me = mine[0]
            for inst in me['institutions'][:1]:
                institutions[inst['name']] += 1
            others = [a for a in authors if a['id'] and a['id'] not in ids]
            for a in others:
                coauthor_papers[a['id']].add(paper['id'])
                inst = a['institutions'][0]['name'] if a['institutions'] else None
                coauthor_info.setdefault(a['id'], {'id': a['id'], 'name': a['name'], 'inst': inst})
            pair = abstracts.get(paper['id']) or [paper.get('abstract', ''), paper.get('abstractZh', '')]
            papers.append({
                'id': paper['id'], 'title': paper['title'], 'venue': paper.get('venue', ''), 'year': str(paper.get('year')),
                'citations': snap['cited_by_count'], 'role': role_of(me, authors), 'authorCount': len(authors),
                'hot': paper['id'] in hot, 'subtopics': subtopic_of.get(paper['id'], []),
                'coauthors': [a['id'] for a in others],
                'abstract': (pair[0] or pair[1] or '')[:420],
            })
        papers.sort(key=lambda p: (-p['citations'], p['id']))
        top = sorted(coauthor_papers, key=lambda a: (-len(coauthor_papers[a]), coauthor_info[a]['name']))[:TOP_COAUTHORS]
        coauthors = [{**coauthor_info[a], 'n': len(coauthor_papers[a])} for a in top]
        # Coauthor pairs who also wrote together, for the ego network.
        edges = [{'a': a, 'b': b, 'n': len(coauthor_papers[a] & coauthor_papers[b])}
                 for a, b in combinations(top, 2) if len(coauthor_papers[a] & coauthor_papers[b]) >= 2]
        subtopics = Counter(s for p in papers for s in p['subtopics'])
        tags = Counter(t for p in papers for t in set(by_id[p['id']].get('tags') or []))
        data = {
            'slug': person['slug'], 'name': person['name'], 'nameZh': person.get('nameZh'), 'note': person.get('note'),
            'openalex': sorted(ids), 'institution': institutions.most_common(1)[0][0] if institutions else None,
            'stats': {'papers': len(papers), 'citations': sum(p['citations'] for p in papers),
                      'hot': sum(p['hot'] for p in papers), 'lead': sum(p['role'] in ('corresponding', 'last') for p in papers),
                      'byYear': {y: sum(p['year'] == y for p in papers) for y in YEARS}},
            'subtopics': [{'id': s, 'name': names[s][0], 'topic': names[s][1], 'n': n} for s, n in subtopics.most_common()],
            'tags': [{'id': t, 'name': tag_zh.get(t, t), 'n': n} for t, n in tags.most_common(12) if n >= 2],
            'coauthors': coauthors, 'edges': edges, 'papers': papers,
        }
        notes_path = out_dir / f"{person['slug']}.notes.yml"
        if notes_path.exists():
            notes = yaml.safe_load(notes_path.read_text(encoding='utf-8'))
            known = {p['id'] for p in papers}
            for thread in notes['threads']:
                for item in thread['items']:
                    for ref in (item['paper'], (item.get('relation') or {}).get('to')):
                        if ref and ref not in known:
                            raise ValueError(f"{notes_path.name}: {ref} is not one of this person's papers")
            data['lineage'] = {k: str(notes[k]) if k == 'drafted' else notes[k] for k in ('reviewed', 'drafted', 'summary', 'threads')}
        (out_dir / f"{person['slug']}.json").write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        index.append({'slug': person['slug'], 'name': person['name'], 'nameZh': person.get('nameZh'), 'openalex': sorted(ids),
                      'institution': data['institution'], **{k: data['stats'][k] for k in ('papers', 'citations', 'hot')}})
        print(f"{person['slug']}: {len(papers)} papers, {data['stats']['citations']} citations, {len(coauthors)} coauthors, {len(edges)} edges")
    (out_dir / 'index.json').write_text(json.dumps({'people': index}, ensure_ascii=False, indent=1), encoding='utf-8')


if __name__ == '__main__':
    main()
