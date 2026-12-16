"""Restore abstracts that a rewrite of a year's AI4S candidate file dropped.

A year keeps its candidates in metadata/<year>/ai4s.json, or, once that file
outgrew GitHub's 100 MB limit, in one file per source under metadata/<year>/ai4s/.
Every current candidate file is processed; the earlier revision is read in both
layouts, so the commit that splits the file can still recover abstracts.

The AI4S candidate files duplicate the abstract that also lives in the much
larger papers.json.  When a candidate file is regenerated from papers.json the
copies come back as null, which makes the review monitor report
"AI4S候选缺少摘要" for work that was already done.  This tool copies the
abstracts (and the matching screening_status) back from an earlier revision of
the same file, so the only change is the data that was lost.

The candidate files keep one record per line, so untouched records are copied
through byte for byte and the diff stays readable.

Usage:
    python tools/restore_abstracts.py --repo <crawler checkout> --year 2024 \
        --base-rev 76cf5f2 --owner 乔徐阳 --dry-run
    python tools/restore_abstracts.py --repo <crawler checkout> --year 2024 \
        --from-history --dry-run
"""

from __future__ import annotations

import argparse
import io
import json
import subprocess
import sys
from pathlib import Path

SEPARATORS = (',', ':')


def git_show(repo: Path, rev: str, path: str) -> bytes:
    proc = subprocess.run(
        ['git', 'show', f'{rev}:{path}'], cwd=repo, capture_output=True, check=False
    )
    if proc.returncode != 0:
        raise SystemExit(
            f'git show {rev}:{path} failed: {proc.stderr.decode("utf-8", "replace")}'
        )
    return proc.stdout


def load_owner_venues(repo: Path, year: int, owner: str) -> set[str]:
    path = repo / 'reviews' / f'source-assignments-{year}.json'
    if not path.exists():
        raise SystemExit(f'missing {path}')
    doc = json.loads(path.read_text(encoding='utf-8'))
    return {
        row['code']
        for row in doc.get('sources', [])
        if row.get('owner') == owner and row.get('code')
    }


def candidate_paths(repo: Path, year: int) -> list[str]:
    """Current candidate files of a year, as repo-relative paths."""
    single = repo / 'metadata' / str(year) / 'ai4s.json'
    shards = sorted((repo / 'metadata' / str(year) / 'ai4s').glob('*.json'))
    if single.exists() and shards:
        raise SystemExit(f'metadata/{year}: both ai4s.json and ai4s/*.json exist; keep one layout')
    files = [single] if single.exists() else shards
    return [path.relative_to(repo).as_posix() for path in files]


def paths_at(repo: Path, rev: str, year: int) -> list[str]:
    """Candidate files of a year as they existed at a revision, in either layout."""
    proc = subprocess.run(
        ['git', 'ls-tree', '-r', '--name-only', rev, '--', f'metadata/{year}/ai4s.json', f'metadata/{year}/ai4s/'],
        cwd=repo, capture_output=True, check=False, text=True, encoding='utf-8',
    )
    if proc.returncode != 0:
        raise SystemExit(f'git ls-tree {rev} failed: {proc.stderr}')
    return [line for line in proc.stdout.splitlines() if line.endswith('.json')]


def load_base(repo: Path, rev: str, paths: list[str]) -> dict:
    base = {}
    for path in paths:
        records = json.loads(git_show(repo, rev, path).decode('utf-8'))
        base.update({row['id']: row for row in records if isinstance(row, dict) and row.get('id')})
    return base


def history_revisions(repo: Path, path: str, limit: int) -> list[str]:
    proc = subprocess.run(
        ['git', 'log', f'-n{limit}', '--format=%H', '--', path],
        cwd=repo, capture_output=True, check=False, text=True, encoding='utf-8',
    )
    if proc.returncode != 0:
        raise SystemExit(f'git log {path} failed: {proc.stderr}')
    revisions = [line.strip() for line in proc.stdout.splitlines() if line.strip()]
    revisions.reverse()
    return revisions


def load_history(repo: Path, path: str, limit: int) -> tuple[dict, int]:
    """Most recent non-empty abstract per id across every revision of the file."""
    best: dict[str, dict] = {}
    scanned = 0
    for rev in history_revisions(repo, path, limit):
        try:
            records = json.loads(git_show(repo, rev, path).decode('utf-8'))
        except (SystemExit, json.JSONDecodeError):
            continue
        scanned += 1
        for row in records:
            if not isinstance(row, dict):
                continue
            identifier = row.get('id')
            abstract = row.get('abstract')
            if not identifier or not isinstance(abstract, str) or not abstract.strip():
                continue
            best[identifier] = row
    return best, scanned


def decide(record: dict, base: dict, venues: set[str] | None) -> tuple[str, str | None] | None:
    """Return (abstract, screening_status) to write, or None to leave alone."""
    if venues is not None and record.get('venue') not in venues:
        return None
    old = base.get(record.get('id'))
    if not old:
        return None
    recovered = old.get('abstract')
    if not isinstance(recovered, str) or not recovered.strip():
        return None
    current = record.get('abstract')
    if isinstance(current, str) and current.strip():
        return None
    status = None
    old_status = old.get('screening_status')
    if record.get('screening_status') == 'needs_abstract':
        if isinstance(old_status, str) and old_status.strip():
            status = old_status
    return recovered, status


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', default='.', help='crawler checkout')
    parser.add_argument('--year', type=int, required=True)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--base-rev', help='revision that still has the abstracts')
    group.add_argument(
        '--from-history',
        action='store_true',
        help='use the most recent non-empty abstract found in any revision of the file',
    )
    parser.add_argument('--history-limit', type=int, default=80, help='revisions to scan with --from-history')
    parser.add_argument('--owner', help='only restore venues assigned to this owner')
    parser.add_argument('--dry-run', action='store_true')
    args = parser.parse_args(argv)

    repo = Path(args.repo).resolve()
    targets = candidate_paths(repo, args.year)
    if not targets:
        raise SystemExit(f'missing metadata/{args.year}/ai4s.json and metadata/{args.year}/ai4s/*.json')

    venues = load_owner_venues(repo, args.year, args.owner) if args.owner else None
    if args.from_history:
        base, scanned = {}, 0
        for rel in dict.fromkeys([f'metadata/{args.year}/ai4s.json', *targets]):
            found, count = load_history(repo, rel, args.history_limit)
            base.update(found)
            scanned += count
        print(f'scanned {scanned} revisions of {len(targets)} candidate file(s), {len(base)} ids with a recorded abstract')
    else:
        base = load_base(repo, args.base_rev, paths_at(repo, args.base_rev, args.year))

    changed = 0
    for rel in targets:
        changed += restore_file(repo, rel, base, venues, args.dry_run)
    if not changed:
        print('no abstracts to restore')
    elif args.dry_run:
        print('dry run: nothing written')
    return 0


def restore_file(repo: Path, rel: str, base: dict, venues: set[str] | None, dry_run: bool) -> int:
    target = repo / rel
    report: list[dict] = []
    out: list[str] = []
    with io.open(target, encoding='utf-8', newline='') as handle:
        for line in handle:
            body = line.strip()
            if not body.startswith('{"id":'):
                out.append(line)
                continue
            trailing = ',' if body.endswith(',') else ''
            payload = body[:-1] if trailing else body
            record = json.loads(payload)
            decision = decide(record, base, venues)
            if decision is None:
                out.append(line)
                continue
            abstract, status = decision
            updated = dict(record)
            updated['abstract'] = abstract
            if status is not None:
                updated['screening_status'] = status
            rebuilt = json.dumps(updated, ensure_ascii=False, separators=SEPARATORS)
            out.append(rebuilt + trailing + ('\n' if line.endswith('\n') else ''))
            report.append({'id': record.get('id'), 'venue': record.get('venue'),
                           'abstract_chars': len(abstract.strip())})

    if not report:
        return 0

    total_chars = sum(row['abstract_chars'] for row in report)
    print(f'restored {len(report)} abstracts ({total_chars} chars) in {rel}')
    for row in report[:10]:
        print(f"  {row['id']}  {row['venue']}  {row['abstract_chars']}")
    if len(report) > 10:
        print(f'  ... {len(report) - 10} more')
    if not dry_run:
        with io.open(target, 'w', encoding='utf-8', newline='') as handle:
            handle.writelines(out)
        print(f'wrote {target}')
    return len(report)


if __name__ == '__main__':
    sys.exit(main())
