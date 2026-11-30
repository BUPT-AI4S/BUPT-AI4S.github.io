"""Add research categories to imported records that the keyword rules missed.

``tools/clean_ai4s_metadata.classify`` assigns disciplines with regexes.  For
`autonomous-labs` those regexes only cover three phrasings, so plenty of papers
that describe a closed-loop self-driving lab land in a neighbouring category.
The recall is reviewed by hand (see ``data/discipline-corrections.json``); this
tool writes the outcome into the imported records.

The imported files keep one compact JSON record per line, so the edit is
line-wise and the rest of the file stays byte-identical.

Usage:
    python tools/patch_disciplines.py data/discipline-corrections.json [--write]
"""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def apply_to_file(path, by_id, discipline, date, note, write):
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
        disciplines = paper.setdefault('disciplines', [])
        if discipline in disciplines:
            touched.append((paper['id'], False))
            continue
        disciplines.append(discipline)
        provenance = paper.setdefault('metadataProvenance', {})
        provenance.setdefault('disciplineCorrections', []).append(
            {'discipline': discipline, 'reason': item.get('reason', ''), 'date': date, 'batch': note})
        ending = '\r\n' if line.endswith('\r\n') else '\n'
        lines[index] = json.dumps(paper, ensure_ascii=False, separators=(',', ':')) + trailing + ending
        touched.append((paper['id'], True))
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
    discipline = document['discipline']
    by_id = {item['id']: item for item in document['added']}
    touched, matched = [], set()

    for path in sorted((ROOT / 'data/imported').glob('ai4s-*.json')):
        rows = apply_to_file(path, by_id, discipline, document['date'], document['note'], args.write)
        touched.extend(rows)
        matched |= {paper_id for paper_id, _ in rows}

    added = sum(1 for _, changed in touched if changed)
    print(f'matched {len(matched)} of {len(by_id)} records; would add {discipline} to {added}')
    if len(matched) != len(by_id):
        for missing in sorted(set(by_id) - matched):
            print('UNMATCHED: ' + missing, file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
