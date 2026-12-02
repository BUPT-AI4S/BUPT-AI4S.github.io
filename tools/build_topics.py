"""Build topic pages and team rankings data.

Inputs
- data/topics.yml: topics and subtopics (only launch: true subtopics are published)
- data/topic-assignments.json: screened recall candidates (include / exclude per subtopic)
- data/topic-notes/<subtopic>.yml: optional expansion-page text (draft until reviewed)
- data/paper-rankings/: citation counts and the yearly top lists
- .tmp/openalex/authorships-<year>.json: lead author and institution per paper

Outputs (committed, like data/paper-rankings/)
- data/topics/index.json and data/topics/<topic>.json
- data/team-rankings.json

A team is its lead: the corresponding author, or the last author when none is
marked. Hot papers of a topic are its screened papers; hot papers overall are
the papers in any published yearly ranking (overall, field or tag).

    python tools/build_topics.py
"""
import json
from collections import Counter, defaultdict
from pathlib import Path

import yaml

import topic_recall

ROOT = Path(__file__).resolve().parents[1]
YEARS = ('2024', '2025', '2026')
TOP_PAPERS = 10
TOP_TEAMS = 100


def load_json(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def paper_entry(p, citations, leads):
    lead = leads.get(p['id'])
    return {'id': p['id'], 'title': p['title'], 'venue': p.get('venue', ''), 'year': str(p.get('year')),
            'citations': citations[p['id']], 'author': (p.get('authors') or [''])[0],
            **({'lead': lead} if lead else {})}


def rank_teams(papers, citations, leads, hot, key):
    """Group papers by team key (lead id or institution) and rank by hot papers, then citations."""
    teams = {}
    for p in papers:
        lead = leads.get(p['id'])
        if not lead:
            continue
        k = lead['id'] if key == 'lead' else (lead.get('inst') or None)
        if not k:
            continue
        t = teams.setdefault(k, {'papers': 0, 'hot': 0, 'citations': 0, 'names': Counter(), 'insts': Counter(), 'top': None})
        c = citations.get(p['id'], 0)
        t['papers'] += 1
        t['citations'] += c
        t['hot'] += p['id'] in hot
        t['names'][lead['name']] += 1
        if lead.get('inst'):
            t['insts'][lead['inst']] += 1
        if t['top'] is None or c > t['top']['citations']:
            t['top'] = {'id': p['id'], 'title': p['title'], 'citations': c}
    rows = []
    for k, t in teams.items():
        if not t['hot']:
            continue
        row = {'hot': t['hot'], 'papers': t['papers'], 'citations': t['citations'], 'top': t['top']}
        if key == 'lead':
            row.update(id=k, name=t['names'].most_common(1)[0][0], inst=(t['insts'].most_common(1)[0][0] if t['insts'] else None))
        else:
            row.update(id=k, name=k, people=len(t['names']), lead=t['names'].most_common(1)[0][0])
        rows.append(row)
    rows.sort(key=lambda r: (-r['hot'], -r['citations'], r['name']))
    return rows[:TOP_TEAMS]


PARADIGMS = [
    ('predict', '预测、搜索与表征模型', 'Prediction, search and representation'),
    ('generate', '生成模型', 'Generative models'),
    ('foundation', '基础模型与预训练', 'Foundation models and pretraining'),
    ('llm', '大语言模型与智能体', 'LLMs and agents'),
    ('loop', '主动学习与闭环实验', 'Active learning and closed-loop experiments'),
    ('evaluate', '评测、基准与数据', 'Evaluation, benchmarks and data'),
    ('review', '综述与展望', 'Reviews and perspectives'),
]


def build_trends(by_id, citations, out_dir):
    """Paradigm x year matrix per topic from data/topic-paradigms.json, with the write-up in data/topic-trends.yml."""
    paradigms = load_json(ROOT / 'data/topic-paradigms.json')
    notes = yaml.safe_load((ROOT / 'data/topic-trends.yml').read_text(encoding='utf-8'))
    topics = {}
    for topic, labels in paradigms['topics'].items():
        cells = {p: {y: [] for y in YEARS} for p, _, _ in PARADIGMS}
        for pid, paradigm in labels.items():
            paper = by_id[pid]
            cells[paradigm][str(paper.get('year'))].append(pid)
        totals = {y: sum(len(cells[p][y]) for p in cells) for y in YEARS}
        matrix = {}
        for p in cells:
            matrix[p] = {}
            for y in YEARS:
                ids = sorted(cells[p][y], key=lambda i: -citations.get(i, 0))
                note = notes['topics'][topic]['cells'].get(p, {}).get(y)
                matrix[p][y] = {'n': len(ids), 'share': round(len(ids) / totals[y], 3) if totals[y] else 0, 'papers': ids,
                                **({'note': note['note'], 'highlight': note['papers']} if note else {})}
        topics[topic] = {'totals': totals, 'matrix': matrix, 'headline': notes['topics'][topic]['headline'],
                         'insights': notes['topics'][topic]['insights']}
    referenced = {pid for t in topics.values() for p in t['matrix'].values() for c in p.values() for pid in c['papers']}
    referenced |= {pid for t in topics.values() for i in t['insights'] for pid in i['papers']}
    papers = {pid: {'title': by_id[pid]['title'], 'venue': by_id[pid].get('venue', ''), 'year': str(by_id[pid].get('year')),
                    'citations': citations.get(pid, 0)} for pid in sorted(referenced)}
    data = {'reviewed': notes['reviewed'] and paradigms['reviewed'], 'drafted': str(notes['drafted']),
            'method': paradigms['method'] + ' ' + notes['method'],
            'paradigms': [{'id': p, 'zh': zh, 'en': en} for p, zh, en in PARADIGMS],
            'topics': topics, 'compare': notes['compare'], 'papers': papers}
    (out_dir / 'trends.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print('trends:', {t: v['totals'] for t, v in topics.items()})


def main():
    config = yaml.safe_load((ROOT / 'data/topics.yml').read_text(encoding='utf-8'))
    assignments = load_json(ROOT / 'data/topic-assignments.json')
    catalog, abstracts, citations = topic_recall.load_catalog(ROOT)
    by_id = {p['id']: p for p in catalog}
    recall = topic_recall.recall(config['topics'], catalog, abstracts)
    leads = {}
    for year in YEARS:
        path = ROOT / f'.tmp/openalex/authorships-{year}.json'
        for pid, info in load_json(path).items():
            if info.get('lead') and info['lead'].get('id') and info['lead'].get('name'):
                leads[pid] = {k: info['lead'][k] for k in ('id', 'name', 'inst', 'role') if info['lead'].get(k)}
    retrieved = {y: load_json(ROOT / f'data/paper-rankings/{y}.json')['retrievedAt'][:10] for y in YEARS}

    out_dir = ROOT / 'data/topics'
    out_dir.mkdir(exist_ok=True)
    notes_dir = ROOT / 'data/topic-notes'
    index, team_scopes = [], {}
    for topic in config['topics']:
        subs, topic_papers = [], {y: {} for y in YEARS}
        for sub in topic['subtopics']:
            if not sub.get('launch'):
                continue
            screened = assignments['subtopics'].get(sub['id'], {'include': [], 'exclude': []})
            included = [by_id[i] for i in screened['include'] if i in by_id and i in citations]
            years = {}
            for y in YEARS:
                rows = sorted((p for p in included if str(p.get('year')) == y), key=lambda p: -citations[p['id']])
                for p in rows:
                    topic_papers[y][p['id']] = p
                years[y] = {
                    'candidates': sum(1 for p in recall[sub['id']] if str(p.get('year')) == y),
                    'screened': len(rows),
                    'top': [paper_entry(p, citations, leads) for p in rows[:TOP_PAPERS]],
                }
            note_path = notes_dir / f"{sub['id']}.yml"
            note = yaml.safe_load(note_path.read_text(encoding='utf-8')) if note_path.exists() else None
            if note:
                known = {p['id'] for p in included}
                for item in note.get('timeline', []):
                    for ref in item.get('papers', []):
                        if ref not in by_id:
                            raise ValueError(f'{note_path.name}: unknown paper {ref}')
                note['drafted'] = str(note.get('drafted', ''))
            subs.append({'id': sub['id'], 'zh': sub['nameZh'], 'en': sub['nameEn'], 'definition': sub['definitionZh'],
                         'stage': sub.get('stage'), 'years': years, **({'note': note} if note else {})})
        teams = {}
        for y in YEARS:
            papers = list(topic_papers[y].values())
            teams[y] = {'lead': rank_teams(papers, citations, leads, set(topic_papers[y]), 'lead')[:20],
                        'inst': rank_teams(papers, citations, leads, set(topic_papers[y]), 'inst')[:20]}
        data = {'id': topic['id'], 'zh': topic['nameZh'], 'en': topic['nameEn'], 'definition': topic['definitionZh'],
                'retrievedAt': retrieved, 'method': assignments['method'], 'reviewed': assignments['reviewed'],
                'subtopics': subs, 'teams': teams}
        (out_dir / f"{topic['id']}.json").write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        index.append({'id': topic['id'], 'zh': topic['nameZh'], 'en': topic['nameEn'], 'definition': topic['definitionZh'],
                      'subtopics': [{'id': s['id'], 'zh': s['zh'], 'hasNote': 'note' in s} for s in subs],
                      'byYear': {y: len(topic_papers[y]) for y in YEARS},
                      'top': {y: (paper_entry(max(topic_papers[y].values(), key=lambda p: citations[p['id']]), citations, leads)
                                  if topic_papers[y] else None) for y in YEARS}})
        # Team rankings within the topic: all three years pooled as well as per year.
        scope = {}
        pooled = {pid: p for y in YEARS for pid, p in topic_papers[y].items()}
        for y, papers in [*((y, topic_papers[y]) for y in YEARS), ('all', pooled)]:
            scope[y] = {k: rank_teams(list(papers.values()), citations, leads, set(papers), k) for k in ('lead', 'inst')}
        team_scopes[topic['id']] = scope
        print(f"{topic['id']}: {len(subs)} subtopics, papers by year {[len(topic_papers[y]) for y in YEARS]}")
    build_trends(by_id, citations, out_dir)
    (out_dir / 'index.json').write_text(json.dumps({'topics': index, 'retrievedAt': retrieved}, ensure_ascii=False, indent=1), encoding='utf-8')

    # Overall team rankings: hot = in any published ranking of that year.
    hot_by_year = {}
    for y in YEARS:
        main_r = load_json(ROOT / f'data/paper-rankings/{y}.json')
        tags = load_json(ROOT / f'data/paper-rankings/{y}-tags.json')
        hot_by_year[y] = {i for g in (main_r['rankings'], main_r['rankingsMonthly']) for v in g.values() for i in v} | \
                         {i for info in tags['tags'].values() for i in info['total']}
    overall = {}
    for y in YEARS:
        papers = [p for p in catalog if str(p.get('year')) == y and p['id'] in citations]
        overall[y] = {k: rank_teams(papers, citations, leads, hot_by_year[y], k) for k in ('lead', 'inst')}
    pooled = [p for p in catalog if str(p.get('year')) in YEARS and p['id'] in citations]
    all_hot = set().union(*hot_by_year.values())
    overall['all'] = {k: rank_teams(pooled, citations, leads, all_hot, k) for k in ('lead', 'inst')}
    team_data = {'retrievedAt': retrieved, 'scopes': {'all': overall, **team_scopes},
                 'topics': [{'id': t['id'], 'zh': t['zh']} for t in index]}
    (ROOT / 'data/team-rankings.json').write_text(json.dumps(team_data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print('team rankings:', {s: len(v['all']['lead']) for s, v in team_data['scopes'].items()})


if __name__ == '__main__':
    main()
