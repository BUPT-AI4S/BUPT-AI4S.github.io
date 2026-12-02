"""Write a starting data/evolution/<topic>.yml to fill in by hand.

Every screened top paper of the topic (data/topic-paradigms.json) gets a node.
Lanes start as the topic's subtopics, labels start as the paper title, and the
summary and contributions are left as TODO. Edit the file, then run
tools/build_evolution.py <topic>.

    python tools/evolution_skeleton.py drug-discovery
"""
import json
import sys
from pathlib import Path

import yaml

import topic_recall

ROOT = Path(__file__).resolve().parents[1]


def main():
    topic = sys.argv[1]
    out = ROOT / f'data/evolution/{topic}.yml'
    if out.exists() and '--force' not in sys.argv:
        raise SystemExit(f'{out} exists; pass --force to overwrite')
    ids = list(json.loads((ROOT / 'data/topic-paradigms.json').read_text(encoding='utf-8'))['topics'][topic])
    info = json.loads((ROOT / f'data/topics/{topic}.json').read_text(encoding='utf-8'))
    include = json.loads((ROOT / 'data/topic-assignments.json').read_text(encoding='utf-8'))['subtopics']
    catalog, _, _ = topic_recall.load_catalog(ROOT)
    by_id = {p['id']: p for p in catalog}

    lanes, lane_of = [], {}
    for s in info['subtopics']:
        lanes.append({'id': s['id'], 'name': s['zh'], 'question': s.get('definition', 'TODO'), 'now': 'TODO', 'evolution': 'TODO'})
        for pid in include.get(s['id'], {}).get('include', []):
            lane_of.setdefault(pid, s['id'])
    if any(pid not in lane_of for pid in ids):
        lanes.append({'id': 'other', 'name': '其他', 'question': 'TODO', 'now': 'TODO', 'evolution': 'TODO'})

    def when(pid):
        p = by_id.get(pid, {})
        return str(p.get('published') or p.get('year') or '')
    nodes = [{'paper': pid, 'lane': lane_of.get(pid, 'other'), 'label': by_id.get(pid, {}).get('title', pid)[:40],
              'contribution': 'TODO', 'primary': False} for pid in sorted(ids, key=when)]
    data = {'schemaVersion': 1, 'topic': topic, 'reviewed': False, 'drafted': 'TODO',
            'method': f'人工阅读本站收录的 {len(ids)} 篇热点论文后划分路线、撰写说明；论文之间的连线来自 OpenAlex 引用数据。',
            'summary': {'title': f"{info['zh']}：2024–2026 演化图", 'now': 'TODO', 'trend': 'TODO'},
            'lanes': lanes, 'nodes': nodes, 'edgeNotes': []}
    out.write_text('# 演化图内容：把 TODO 换成自己的文字；label 是卡片上的短名，primary: true 的论文画成大卡片。\n'
                   + yaml.safe_dump(data, allow_unicode=True, sort_keys=False, width=200), encoding='utf-8')
    print(f'{out.relative_to(ROOT)}: {len(nodes)} papers in {len(lanes)} lanes')


if __name__ == '__main__':
    main()
