import collections
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from build_paper_index import keyword_key, validate_tag_vocabulary

folder = Path(__file__).parent
def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))

original = read(folder / 'original-vocabulary.json')
counts = {r['id']: r['count'] for r in read(folder / 'all.json')}
rows = {r['id']: r for n in range(1, 4) for r in read(folder / f'translated-{n}.json')}
for name in ('review-fixes.json', 'common-fixes.json'):
    if (folder / name).exists():
        for row in read(folder / name):
            rows[row['id']] = row
for row in rows.values():
    if row['nameEn'] == 'Forecasting': row['nameZh'] = '时序预测'
    if row['nameEn'] == 'Non-aperiodic substructures': row['nameZh'] = '周期性子结构'
    if row['nameEn'] == 'Explainability': row['nameZh'] = '模型解释能力'
    if row['nameEn'] == 'Steering': row['nameZh'] = '行为调控'
    if row['nameEn'] == 'Neural encoding': row['nameEn'] = 'Neural coding'
assert set(rows) == {r['id'] for r in original}
groups = collections.defaultdict(list)
for tag in original:
    groups[keyword_key(rows[tag['id']]['nameEn'])].append(tag)
tags = []
for group in groups.values():
    group.sort(key=lambda t: (t['id'].startswith('keyword-'), -counts[t['id']], t['id']))
    base = group[0]
    translated = rows[base['id']]
    if len({rows[t['id']]['nameZh'] for t in group}) != 1:
        print('Standardizing:', [(rows[t['id']]['nameEn'], rows[t['id']]['nameZh']) for t in group])
    name_en = base['nameEn'] if not base['id'].startswith('keyword-') else translated['nameEn']
    name_zh = base['nameZh'] if not base['id'].startswith('keyword-') else translated['nameZh']
    assert re.search(r'[\u3400-\u9fff]', name_zh), translated
    aliases = set()
    for tag in group:
        aliases.update([tag['id'], tag['nameEn'], *tag.get('aliases', []), rows[tag['id']]['nameEn']])
    aliases.difference_update([base['id'], name_en, name_zh])
    tags.append({'id': base['id'], 'nameEn': name_en, 'nameZh': name_zh,
                 'aliases': sorted(aliases), 'source': 'metadata-keywords'})
result = {'schemaVersion': 1, 'tags': sorted(tags, key=lambda t: t['id'])}
lookup = validate_tag_vocabulary(result)
assert all(t['id'].casefold() in lookup for t in original)
(ROOT / 'data/keyword-tag-vocabulary.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(f'{len(original)} original tags -> {len(tags)} bilingual tags; all old IDs preserved')
