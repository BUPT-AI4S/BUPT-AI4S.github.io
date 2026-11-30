"""Apply reviewer tag corrections to the imported catalog.

Some papers describe a self-driving laboratory but were only tagged with domain
or method labels, because the contribution tag needs an explicit
execution/feedback-loop check.  This tool appends the missing label to
``metadataProvenance.sourceAi4sTags`` and records why, so the correction is
auditable instead of silently rewriting the screening output.

The imported files keep one compact JSON record per line; the edit is line-wise
so the rest of the file stays byte-identical.

Usage:
    python tools/patch_review_tags.py data/review-tag-corrections.json [--write]
"""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def apply_to_file(path, wanted, date, write):
    lines = path.read_text(encoding='utf-8').splitlines(keepends=True)
    touched, matched, changed = [], set(), False
    for index, line in enumerate(lines):
        if not line.lstrip().startswith('{"id"'):
            continue
        body = line.rstrip('\r\n')
        trailing = ',' if body.endswith(',') else ''
        try:
            paper = json.loads(body[:-1] if trailing else body)
        except json.JSONDecodeError:
            continue
        key = (paper.get('title') or '').casefold()
        item = wanted.get(key)
        if not item:
            continue
        matched.add(key)
        provenance = paper.setdefault('metadataProvenance', {})
        tags = provenance.setdefault('sourceAi4sTags', [])
        added = [label for label in item['add'] if label not in tags]
        if not added:
            touched.append((paper['id'], []))
            continue
        tags.extend(added)
        provenance.setdefault('tagCorrections', []).extend(
            {'label': label, 'reason': item['reason'], 'date': date} for label in added)
        ending = '\r\n' if line.endswith('\r\n') else '\n'
        lines[index] = json.dumps(paper, ensure_ascii=False, separators=(',', ':')) + trailing + ending
        touched.append((paper['id'], added))
        changed = True
    if changed and write:
        path.write_text(''.join(lines), encoding='utf-8', newline='')
    return touched, matched


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('corrections', type=Path)
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()

    entry = json.loads(args.corrections.read_text(encoding='utf-8'))
    wanted = {item['title'].casefold(): item for item in entry['corrections']}
    touched, matched = [], set()

    for path in sorted((ROOT / 'data/imported').glob('ai4s-*.json')):
        rows, keys = apply_to_file(path, wanted, entry['date'], args.write)
        touched.extend(rows)
        matched |= keys

    for paper_id, added in touched:
        print(f'{paper_id}: {"+ " + ", ".join(added) if added else "already tagged"}')
    print(f'matched {len(matched)} of {len(wanted)} corrections')
    if len(matched) != len(wanted):
        for title in sorted(set(wanted) - matched):
            print('UNMATCHED: ' + title, file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
