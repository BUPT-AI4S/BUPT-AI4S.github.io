"""Fetch OpenAlex citation counts for one publication year of the catalog.

The output is the snapshot that tools/build_paper_rankings.mjs expects:
{"retrieved_at": ..., "papers": [{"id", "year", "cited_by_count", ...}]}.

DOIs come from the site record itself (paperUrl / pdfUrl), from the matching
ai4s-crawler record (same URL, or same normalised title and year), or from an
arXiv identifier (10.48550/arXiv.<id>). Lookups are batched 100 DOIs per
request. Papers still unmatched are then looked up by title, 20 titles per
request, accepting only an exact normalised title within one year of the
catalog year. Results are cached, so an interrupted run resumes where it
stopped, and the run stops early when the OpenAlex daily budget is nearly spent.

Set OPENALEX_API_KEY to use your own daily budget (keep the key out of the repo).

    python tools/fetch_openalex_citations.py --year 2025 \
        --crawler ../tmp-crawler-check --out .tmp/openalex/citations-2025.json
"""
import argparse
import os
import json
import re
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
API = 'https://api.openalex.org/works'
BATCH = 100
TITLE_BATCH = 20
DOI_RE = re.compile(r'10\.\d{4,9}/[^\s"<>?#]+', re.I)
ARXIV_RE = re.compile(r'arxiv\.org/(?:abs|pdf)/(\d{4}\.\d{4,5})', re.I)


def norm_doi(value):
    match = DOI_RE.search(urllib.parse.unquote(value or ''))
    return match.group(0).rstrip('.,;)').lower() if match else ''


def doi_from_urls(*urls):
    for url in urls:
        if not url:
            continue
        doi = norm_doi(url) if 'doi.org/' in url.lower() or url.lower().startswith('10.') else ''
        if doi:
            return doi
        match = ARXIV_RE.search(url)
        if match:
            return f'10.48550/arxiv.{match.group(1)}'
    return ''


def norm_title(value):
    value = unicodedata.normalize('NFKC', value or '').casefold()
    return re.sub(r'[\W_]+', '', value)


def crawler_candidates(crawler, year):
    """metadata/<year>/ai4s.json, or the per-source files under metadata/<year>/ai4s/."""
    year_dir = crawler / 'metadata' / str(year)
    single = year_dir / 'ai4s.json'
    paths = [single] if single.exists() else sorted((year_dir / 'ai4s').glob('*.json'))
    rows = []
    for path in paths:
        rows.extend(json.loads(path.read_text(encoding='utf-8-sig')))
    return rows


def crawler_index(crawler, year):
    rows = crawler_candidates(crawler, year)
    by_url, by_title = {}, {}
    for row in rows:
        doi = norm_doi(row.get('doi')) or doi_from_urls(row.get('url'), row.get('pdf_url'))
        if not doi:
            continue
        for url in (row.get('url'), row.get('pdf_url')):
            if url:
                by_url.setdefault(url.strip(), doi)
        by_title.setdefault((norm_title(row.get('title')), str(row.get('year') or year)), doi)
    return by_url, by_title


class BudgetSpent(Exception):
    pass


def get(params, stats, reserve_usd):
    if stats.get('usd') is not None and stats['usd'] <= reserve_usd:
        raise BudgetSpent
    key = os.environ.get('OPENALEX_API_KEY')
    if key:
        params = {**params, 'api_key': key}
    url = API + '?' + urllib.parse.urlencode(params, safe=':|/,-')
    request = urllib.request.Request(url, headers={'User-Agent': 'ai4s-site-tools'})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                stats['usd'] = float(response.headers.get('X-RateLimit-Remaining-USD') or 0)
                stats['requests'] = stats.get('requests', 0) + 1
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code == 429:
                raise BudgetSpent from error
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)


def work_record(work):
    return {'cited_by_count': work['cited_by_count'], 'openalex_id': work['id'].rsplit('/', 1)[-1],
            'publication_date': work.get('publication_date')}


def fetch_dois(dois, cache, stats, reserve_usd):
    data = get({'filter': 'doi:' + '|'.join(dois), 'select': 'id,doi,cited_by_count,publication_date',
                'per_page': BATCH}, stats, reserve_usd)
    found = {norm_doi(work.get('doi')): work for work in data['results']}
    for doi in dois:
        cache[doi] = work_record(found[doi]) if doi in found else None


def search_text(title):
    # Commas, pipes and colons are filter syntax; drop them from the search terms.
    return re.sub(r'\s+', ' ', re.sub(r'[,|:;()"\[\]{}]', ' ', title)).strip()[:250]


def fetch_titles(batch, year, cache, stats, reserve_usd):
    """batch: list of (cache_key, normalised_title, title)."""
    data = get({'filter': 'title.search:' + '|'.join(search_text(t) for _, _, t in batch)
                + f',publication_year:{int(year) - 1}-{int(year) + 1}',
                'select': 'id,title,cited_by_count,publication_date', 'per_page': 200}, stats, reserve_usd)
    best = {}
    for work in data['results']:
        key = norm_title(work.get('title'))
        if key and (key not in best or work['cited_by_count'] > best[key]['cited_by_count']):
            best[key] = work
    for cache_key, key, _ in batch:
        cache[cache_key] = work_record(best[key]) if key in best else None


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--year', required=True)
    parser.add_argument('--crawler', type=Path, required=True, help='Local ai4s-crawler checkout')
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--cache', type=Path, default=ROOT / '.tmp/openalex/doi-cache.json')
    parser.add_argument('--reserve-usd', type=float, default=0.01, help='Stop when this much daily budget is left')
    args = parser.parse_args()

    site = json.loads((ROOT / f'data/imported/ai4s-{args.year}.json').read_text(encoding='utf-8'))
    site = site['papers'] if isinstance(site, dict) else site
    by_url, by_title = crawler_index(args.crawler, args.year)
    papers = []
    for row in site:
        if str(row.get('year')) != args.year:
            continue
        doi = (doi_from_urls(row.get('paperUrl'), row.get('pdfUrl'))
               or by_url.get((row.get('paperUrl') or '').strip())
               or by_title.get((norm_title(row.get('title')), args.year), ''))
        papers.append({'id': row['id'], 'year': int(args.year), 'doi': doi, 'title': row.get('title', '')})

    args.cache.parent.mkdir(parents=True, exist_ok=True)
    cache = json.loads(args.cache.read_text(encoding='utf-8')) if args.cache.exists() else {}
    stats, complete = {}, True
    save = lambda: args.cache.write_text(json.dumps(cache), encoding='utf-8')
    pending = sorted({p['doi'] for p in papers if p['doi'] and p['doi'] not in cache})
    print(f'{args.year}: {len(papers)} papers, {sum(1 for p in papers if p["doi"])} with DOI, {len(pending)} DOIs to fetch')
    try:
        for start in range(0, len(pending), BATCH):
            fetch_dois(pending[start:start + BATCH], cache, stats, args.reserve_usd)
            if start // BATCH % 20 == 0:
                save()
        save()
        # Title lookups for papers that have no DOI or whose DOI OpenAlex does not know.
        titles = {}
        for paper in papers:
            if paper['doi'] and cache.get(paper['doi']):
                continue
            key = norm_title(paper['title'])
            if len(key) >= 15:
                titles.setdefault(f't:{args.year}:{key}', (key, paper['title']))
        todo = [(k, key, title) for k, (key, title) in titles.items() if k not in cache]
        print(f'{args.year}: {len(titles)} titles to match, {len(todo)} not cached')
        for start in range(0, len(todo), TITLE_BATCH):
            fetch_titles(todo[start:start + TITLE_BATCH], args.year, cache, stats, args.reserve_usd)
            if start // TITLE_BATCH % 20 == 0:
                save()
                print(f'  titles {min(start + TITLE_BATCH, len(todo))}/{len(todo)} (budget left: ${stats.get("usd")})')
    except BudgetSpent:
        complete = False
        print('Stopping before the OpenAlex daily budget runs out; rerun later to resume.')
    save()

    for paper in papers:
        work = cache.get(paper['doi']) if paper['doi'] else None
        how = 'doi'
        if not work:
            work, how = cache.get(f't:{args.year}:{norm_title(paper["title"])}'), 'title'
        paper['cited_by_count'] = work['cited_by_count'] if work else None
        if work:
            paper.update(openalex_id=work['openalex_id'], publication_date=work['publication_date'], match=how)
        del paper['title']
    matched = sum(1 for p in papers if p['cited_by_count'] is not None)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps({
        'retrieved_at': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'source': 'OpenAlex works API, matched by DOI, then by exact title', 'complete': complete, 'papers': papers,
    }, ensure_ascii=False), encoding='utf-8')
    by_title = sum(1 for p in papers if p.get('match') == 'title')
    print(f'{args.year}: {matched}/{len(papers)} papers have an OpenAlex citation count ({by_title} by title, {stats.get("requests", 0)} requests) -> {args.out}')


if __name__ == '__main__':
    main()
