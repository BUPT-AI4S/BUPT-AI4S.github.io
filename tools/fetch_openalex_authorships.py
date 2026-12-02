"""Fetch OpenAlex authorships (authors, positions, institutions) for a citation snapshot.

Reads the snapshot written by fetch_openalex_citations.py and writes
authorships-<year>.json next to it, keyed by catalog paper id:

    {"<paper id>": {"lead": {...}, "authors": [{...}, ...]}}

"lead" stands for the team: the corresponding author (the last one listed when
there are several), otherwise the last author. build_paper_rankings.mjs picks
the file up automatically. Lookups are batched 100 works per request and cached.

    OPENALEX_API_KEY=... python tools/fetch_openalex_authorships.py .tmp/openalex/citations-2025.json
"""
import argparse
import json
from pathlib import Path

from fetch_openalex_citations import ROOT, BudgetSpent, get

BATCH = 100


def compact(authorship):
    author = authorship.get('author') or {}
    institutions = [{'id': (i.get('id') or '').rsplit('/', 1)[-1], 'name': i.get('display_name'),
                     'country': i.get('country_code')} for i in authorship.get('institutions') or [] if i.get('display_name')]
    return {'id': (author.get('id') or '').rsplit('/', 1)[-1], 'name': author.get('display_name'),
            'orcid': (author.get('orcid') or '').rsplit('/', 1)[-1] or None,
            'position': authorship.get('author_position'), 'corresponding': bool(authorship.get('is_corresponding')),
            'institutions': institutions}


def lead_of(authors):
    if not authors:
        return None
    corresponding = [a for a in authors if a['corresponding']]
    person = corresponding[-1] if corresponding else authors[-1]
    inst = person['institutions'][0] if person['institutions'] else {}
    return {'name': person['name'], 'id': person['id'], 'role': 'corresponding' if corresponding else 'last',
            'inst': inst.get('name'), 'country': inst.get('country')}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('snapshot', type=Path)
    parser.add_argument('--cache', type=Path, default=ROOT / '.tmp/openalex/authorship-cache.json')
    parser.add_argument('--reserve-usd', type=float, default=0.01)
    args = parser.parse_args()

    snapshot = json.loads(args.snapshot.read_text(encoding='utf-8'))
    year = str(snapshot['papers'][0]['year'])
    works = {p['openalex_id']: p['id'] for p in snapshot['papers'] if p.get('openalex_id')}
    cache = json.loads(args.cache.read_text(encoding='utf-8')) if args.cache.exists() else {}
    todo = sorted(w for w in works if w not in cache)
    print(f'{year}: {len(works)} works with an OpenAlex id, {len(todo)} to fetch')
    stats = {}
    try:
        for start in range(0, len(todo), BATCH):
            batch = todo[start:start + BATCH]
            data = get({'filter': 'openalex:' + '|'.join(batch), 'select': 'id,authorships', 'per_page': BATCH},
                       stats, args.reserve_usd)
            found = {w['id'].rsplit('/', 1)[-1]: [compact(a) for a in w.get('authorships') or []] for w in data['results']}
            for work in batch:
                cache[work] = found.get(work, [])
            if start // BATCH % 20 == 0:
                args.cache.write_text(json.dumps(cache, ensure_ascii=False), encoding='utf-8')
    except BudgetSpent:
        print('Stopping before the OpenAlex daily budget runs out; rerun later to resume.')
    args.cache.write_text(json.dumps(cache, ensure_ascii=False), encoding='utf-8')

    out = {}
    for work, paper_id in works.items():
        authors = cache.get(work)
        if authors:
            out[paper_id] = {'lead': lead_of(authors), 'authors': authors}
    path = args.snapshot.with_name(f'authorships-{year}.json')
    path.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    with_inst = sum(1 for v in out.values() if v['lead'] and v['lead']['inst'])
    print(f'{year}: authorships for {len(out)} papers ({with_inst} with a lead institution, '
          f'{stats.get("requests", 0)} requests, budget left ${stats.get("usd")}) -> {path}')


if __name__ == '__main__':
    main()
