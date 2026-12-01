"""Fetch OpenAlex citation counts for one publication year of the catalog.

The output is the snapshot that tools/build_paper_rankings.mjs expects:
{"retrieved_at": ..., "papers": [{"id", "year", "cited_by_count", ...}]}.

DOIs come from the site record itself (paperUrl / pdfUrl), from the matching
ai4s-crawler record (same URL, or same normalised title and year), or from an
arXiv identifier (10.48550/arXiv.<id>). Lookups are batched 100 DOIs per
request and cached, so an interrupted run resumes where it stopped; the run
stops early when the OpenAlex daily budget is nearly spent.

    python tools/fetch_openalex_citations.py --year 2025 \
        --crawler ../tmp-crawler-check --out .tmp/openalex/citations-2025.json
"""
import argparse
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


def crawler_index(crawler, year):
    rows = json.loads((crawler / 'metadata' / year / 'ai4s.json').read_text(encoding='utf-8'))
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


def fetch(dois, cache, stats):
    url = API + '?' + urllib.parse.urlencode({
        'filter': 'doi:' + '|'.join(dois),
        'select': 'id,doi,cited_by_count,publication_date',
        'per_page': BATCH,
    }, safe=':|/')
    request = urllib.request.Request(url, headers={'User-Agent': 'ai4s-site-tools'})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                stats['remaining'] = int(response.headers.get('X-RateLimit-Remaining') or 0)
                data = json.load(response)
            break
        except urllib.error.HTTPError as error:
            if error.code == 429:
                raise SystemExit('OpenAlex daily budget exhausted; rerun later to resume.') from error
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)
    found = {norm_doi(work.get('doi')): work for work in data['results']}
    for doi in dois:
        work = found.get(doi)
        cache[doi] = None if work is None else {
            'cited_by_count': work['cited_by_count'], 'openalex_id': work['id'].rsplit('/', 1)[-1],
            'publication_date': work.get('publication_date')}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--year', required=True)
    parser.add_argument('--crawler', type=Path, required=True, help='Local ai4s-crawler checkout')
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--cache', type=Path, default=ROOT / '.tmp/openalex/doi-cache.json')
    parser.add_argument('--reserve', type=int, default=20, help='Stop when this many requests remain today')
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
        papers.append({'id': row['id'], 'year': int(args.year), 'doi': doi})

    args.cache.parent.mkdir(parents=True, exist_ok=True)
    cache = json.loads(args.cache.read_text(encoding='utf-8')) if args.cache.exists() else {}
    pending = sorted({p['doi'] for p in papers if p['doi'] and p['doi'] not in cache})
    stats = {'remaining': None}
    print(f'{args.year}: {len(papers)} papers, {sum(1 for p in papers if p["doi"])} with DOI, {len(pending)} to fetch')
    complete = True
    for start in range(0, len(pending), BATCH):
        if stats['remaining'] is not None and stats['remaining'] <= args.reserve:
            complete = False
            print(f'Stopping with {stats["remaining"]} requests left today; rerun to resume.')
            break
        fetch(pending[start:start + BATCH], cache, stats)
        if start // BATCH % 10 == 0:
            args.cache.write_text(json.dumps(cache), encoding='utf-8')
            print(f'  {min(start + BATCH, len(pending))}/{len(pending)} (requests left today: {stats["remaining"]})')
    args.cache.write_text(json.dumps(cache), encoding='utf-8')

    for paper in papers:
        work = cache.get(paper['doi']) if paper['doi'] else None
        paper['cited_by_count'] = work['cited_by_count'] if work else None
        if work:
            paper['openalex_id'] = work['openalex_id']
            paper['publication_date'] = work['publication_date']
    matched = sum(1 for p in papers if p['cited_by_count'] is not None)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps({
        'retrieved_at': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'source': 'OpenAlex works API, matched by DOI', 'complete': complete, 'papers': papers,
    }, ensure_ascii=False), encoding='utf-8')
    print(f'{args.year}: {matched}/{len(papers)} papers have an OpenAlex citation count -> {args.out}')


if __name__ == '__main__':
    main()
