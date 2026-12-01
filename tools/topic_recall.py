"""Count keyword-recall candidates for each subtopic in data/topics.yml.

Recall only proposes candidates for AI screening and human review (plan B,
section 3.2); the counts show whether a subtopic has enough papers per year.
Run after python tools/build_paper_index.py so the catalog shards exist.

    python tools/topic_recall.py --markdown docs/topics-recall.md
"""
import argparse
import json
import re
from collections import Counter
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
YEARS = ('2024', '2025', '2026')


def compile_pattern(pattern):
    # ASCII patterns get word boundaries; Chinese terms match as substrings.
    if pattern.isascii():
        pattern = r'(?<![a-z0-9])(?:' + pattern + r')(?![a-z0-9])'
    return re.compile(pattern, re.I)


def load_catalog(root):
    index = json.loads((root / 'data/papers-index.json').read_text(encoding='utf-8'))
    papers = []
    for shard in index['shards']:
        papers += json.loads((root / shard['path']).read_text(encoding='utf-8'))
    abstracts = {}
    for path in index.get('abstractsByYear', {}).values():
        abstracts.update(json.loads((root / path).read_text(encoding='utf-8')))
    citations = {}
    for path in (root / 'data/paper-rankings').glob('citations-*.json'):
        citations.update(json.loads(path.read_text(encoding='utf-8')))
    return papers, abstracts, citations


def recall(topics, papers, abstracts):
    texts = []
    for paper in papers:
        pair = abstracts.get(paper['id']) or [paper.get('abstract', ''), paper.get('abstractZh', '')]
        texts.append(' '.join([paper.get('title', ''), paper.get('titleZh', ''), *pair]))
    hits = {}
    for topic in topics:
        for sub in topic['subtopics']:
            patterns = [compile_pattern(p) for p in sub['recall']]
            hits[sub['id']] = [paper for paper, text in zip(papers, texts) if any(p.search(text) for p in patterns)]
    return hits


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--markdown', type=Path, help='Write a review table here')
    args = parser.parse_args()
    topics = yaml.safe_load((ROOT / 'data/topics.yml').read_text(encoding='utf-8'))['topics']
    papers, abstracts, citations = load_catalog(ROOT)
    hits = recall(topics, papers, abstracts)
    totals = Counter(str(p.get('year')) for p in papers)
    lines = ['| 主题 | 细分方向 | 首期 | ' + ' | '.join(YEARS) + ' | 候选中被引最高 |', '| --- | --- | --- | ' + ' | '.join('---:' for _ in YEARS) + ' | --- |']
    for topic in topics:
        for sub in topic['subtopics']:
            rows = hits[sub['id']]
            counts = Counter(str(p.get('year')) for p in rows)
            top = max(rows, key=lambda p: citations.get(p['id'], -1), default=None)
            top_text = f"{top['title'][:70]}（{citations[top['id']]:,}）" if top and top['id'] in citations else '—'
            lines.append(f"| {topic['nameZh']} | {sub['nameZh']} | {'是' if sub.get('launch') else '否'} | "
                         + ' | '.join(str(counts[y]) for y in YEARS) + f' | {top_text.replace("|", "/")} |')
            print(f"{sub['id']:38} " + ' '.join(f'{counts[y]:5}' for y in YEARS))
    if args.markdown:
        header = ('# 主题召回候选数（关键词粗筛）\n\n'
                  '由 `python tools/topic_recall.py --markdown` 根据 `data/topics.yml` 生成。数字是**标题或摘要命中召回关键词**的论文数，'
                  '会有噪声，也会漏掉没写关键词的论文；只用来判断各方向数据量够不够，最终归类以 AI 判别加人工复核为准。\n\n'
                  f"目录规模：2024 年 {totals['2024']:,} 篇，2025 年 {totals['2025']:,} 篇，2026 年 {totals['2026']:,} 篇。\n\n")
        args.markdown.write_text(header + '\n'.join(lines) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
