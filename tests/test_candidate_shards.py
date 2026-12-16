"""Candidates split into metadata/<year>/ai4s/<source>.json read the same as one ai4s.json."""
import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from tools import restore_abstracts  # noqa: E402
from tools.build_review_monitor import build  # noqa: E402
from tools.fetch_openalex_citations import crawler_candidates  # noqa: E402

SEP = (',', ':')
CANDIDATES = [
    {'id': 'a', 'venue': 'v', 'year': 2026, 'abstract': 'Full text.'},
    {'id': 'b', 'venue': 'v', 'year': 2026, 'abstract': None},
    {'id': 'c', 'venue': 'w', 'year': 2026, 'abstract': 'Other.'},
]


def compact(rows):
    return '[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=SEP) for r in rows) + '\n]\n'


def crawler(root, layout):
    (root / 'metadata/2026').mkdir(parents=True)
    (root / 'reviews/2026/feedback').mkdir(parents=True)
    (root / 'metadata/2026/snapshot.json').write_text(json.dumps({'year': 2026, 'captured_at': 'now', 'sources': [
        {'source': 'v', 'state': 'completed', 'papers': 5}, {'source': 'w', 'state': 'completed', 'papers': 3}]}), encoding='utf8')
    (root / 'reviews/source-assignments-2026.json').write_text(json.dumps({'year': 2026, 'sources': [
        {'code': 'v', 'owner': 'A'}, {'code': 'w', 'owner': 'B'}]}), encoding='utf8')
    if layout == 'single':
        (root / 'metadata/2026/ai4s.json').write_text(compact(CANDIDATES), encoding='utf8')
    else:
        (root / 'metadata/2026/ai4s').mkdir()
        for venue in ('v', 'w'):
            (root / f'metadata/2026/ai4s/{venue}.json').write_text(
                compact([r for r in CANDIDATES if r['venue'] == venue]), encoding='utf8')


def counts(result):
    return {s['code']: (s['candidates'], s['missing_abstract']) for s in result['years'][0]['sources']}


class CandidateShardTest(unittest.TestCase):
    def test_monitor_reads_both_layouts_the_same(self):
        results = {}
        for layout in ('single', 'shards'):
            with tempfile.TemporaryDirectory() as d:
                crawler(Path(d), layout)
                results[layout] = build(Path(d))
        self.assertEqual(counts(results['single']), {'v': (2, 1), 'w': (1, 0)})
        self.assertEqual(counts(results['shards']), counts(results['single']))
        self.assertEqual(results['single']['years'][0]['candidate_file'], 'metadata/2026/ai4s.json')
        self.assertEqual(results['shards']['years'][0]['candidate_file'], 'metadata/2026/ai4s/')

    def test_both_layouts_at_once_is_an_error(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            crawler(root, 'shards')
            (root / 'metadata/2026/ai4s.json').write_text(compact(CANDIDATES), encoding='utf8')
            with self.assertRaises(ValueError):
                build(root)

    def test_review_scope_may_cite_the_old_path_or_the_source_shard(self):
        ids = sorted(r['id'] for r in CANDIDATES if r['venue'] == 'v')
        digest = hashlib.sha256(json.dumps(ids, separators=SEP).encode()).hexdigest()
        for cited, accepted in (('metadata/2026/ai4s.json', True), ('metadata/2026/ai4s/v.json', True),
                                ('metadata/2026/ai4s/w.json', False)):
            with self.subTest(cited=cited), tempfile.TemporaryDirectory() as d:
                root = Path(d)
                crawler(root, 'shards')
                review = [{'venue': 'v', 'year': 2026, 'id': i, 'ai4s_review': {
                    'decision': 'exclude', 'owner': 'A', 'snapshot_at': 'now'}} for i in ids]
                (root / 'reviews/2026/a.json').write_text(json.dumps(review), encoding='utf8')
                (root / 'reviews/2026/feedback/a.json').write_text(json.dumps([{
                    'year': 2026, 'source_code': 'v', 'owner': 'A', 'snapshot_at': 'now',
                    'review_scope': {'status': 'current_candidates_and_verified_additions',
                                     'review_file': 'reviews/2026/a.json', 'checked_by': 'A',
                                     'checked_at': '2026-12-16', 'scope_instruction': 'x', 'audit_file': 'y',
                                     'candidate_file': cited, 'candidate_count': 2,
                                     'candidate_ids_sha256': digest}}]), encoding='utf8')
                source = next(s for s in build(root)['years'][0]['sources'] if s['code'] == 'v')
                self.assertEqual(source.get('active_review_file') == 'reviews/2026/a.json', accepted)

    def test_citation_index_reads_shards(self):
        with tempfile.TemporaryDirectory() as d:
            crawler(Path(d), 'shards')
            self.assertEqual(sorted(r['id'] for r in crawler_candidates(Path(d), '2026')), ['a', 'b', 'c'])


class RestoreAcrossSplitTest(unittest.TestCase):
    def git(self, root, *args):
        subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@example.com', *args],
                       cwd=root, check=True, capture_output=True)

    def test_split_commit_recovers_abstracts_from_the_single_file(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            crawler(root, 'single')
            self.git(root, 'init', '-q'); self.git(root, 'add', '-A'); self.git(root, 'commit', '-q', '-m', 'single')
            (root / 'metadata/2026/ai4s.json').unlink()
            (root / 'metadata/2026/ai4s').mkdir()
            dropped = [dict(r, abstract=None) if r['id'] == 'a' else r for r in CANDIDATES]
            for venue in ('v', 'w'):
                (root / f'metadata/2026/ai4s/{venue}.json').write_text(
                    compact([r for r in dropped if r['venue'] == venue]), encoding='utf8')
            self.git(root, 'add', '-A'); self.git(root, 'commit', '-q', '-m', 'split')
            restore_abstracts.main(['--repo', str(root), '--year', '2026', '--base-rev', 'HEAD~1'])
            rows = json.loads((root / 'metadata/2026/ai4s/v.json').read_text(encoding='utf8'))
            self.assertEqual({r['id']: r['abstract'] for r in rows}, {'a': 'Full text.', 'b': None})


if __name__ == '__main__':
    unittest.main()
