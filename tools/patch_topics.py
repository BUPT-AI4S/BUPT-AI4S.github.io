"""Backfill topic tags for imported papers that only carry a domain label.

Around 9.3k imported records have no topic tag at all: the screening result held
nothing but a domain label (``AI 用于生命科学``) and the metadata had no
keywords.  This tool writes the reviewed backfill from
``data/topic-corrections.json`` into the ``tags`` field so the catalog stops
showing empty topic cells.

Candidates come from headline matching against the site vocabulary (specific
labels only, stop-worded and de-duplicated); see the note field of the JSON.

Usage:
    python tools/patch_topics.py data/topic-corrections.json [--write]
"""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def apply_to_file(path, by_id, date, write):
    lines = path.read_text(encoding='utf-8').splitlines(keepends=True)
    touched, changed = [], False
    for index, line in enumerate(lines):
        if not line.lstrip().startswith('{"id"'):
            continue
        body = line.rstrip('\r\n')
        trailing = ',' if body.endswith(',') else ''
        try:
            paper = json.loads(body[:-1] if trailing else body)
        except json.JSONDecodeError:
            continue
        item = by_id.get(paper.get('id'))
        if not item:
            continue
        tags = paper.get('tags') or []
        added = [tag for tag in item['tags'] if tag not in tags]
        if not added:
            touched.append((paper['id'], 0))
            continue
        paper['tags'] = tags + added
        provenance = paper.setdefault('metadataProvenance', {})
        provenance.setdefault('topicCorrections', []).append(
            {'tags': added, 'method': item.get('method', ''), 'date': date})
        ending = '\r\n' if line.endswith('\r\n') else '\n'
        lines[index] = json.dumps(paper, ensure_ascii=False, separators=(',', ':')) + trailing + ending
        touched.append((paper['id'], len(added)))
        changed = True
    if changed and write:
        path.write_text(''.join(lines), encoding='utf-8', newline='')
    return touched


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('corrections', type=Path)
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()

    document = json.loads(args.corrections.read_text(encoding='utf-8'))
    by_id = {item['id']: item for item in document['filled']}
    touched, matched = [], set()

    for path in sorted((ROOT / 'data/imported').glob('ai4s-*.json')):
        rows = apply_to_file(path, by_id, document['date'], args.write)
        touched.extend(rows)
        matched |= {paper_id for paper_id, _ in rows}

    filled = sum(1 for _, count in touched if count)
    print(f'matched {len(matched)} of {len(by_id)} records; filled tags for {filled}')
    if len(matched) != len(by_id):
        for missing in sorted(set(by_id) - matched)[:10]:
            print('UNMATCHED: ' + missing, file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
