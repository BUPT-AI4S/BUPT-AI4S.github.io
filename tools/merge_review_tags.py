"""Append the AI4S review vocabulary to data/paper-tags.yml.

The screening team tags every included paper against
``ai4s-paper-review/references/tag-vocabulary.json`` (axis / label / label_en /
definition).  Only a small curated core of that vocabulary lived in
``data/paper-tags.yml``, so ``build_paper_index`` silently dropped every review
label it could not resolve — including whole axes such as ``contribution``.

Usage:
    python tools/merge_review_tags.py path/to/tag-vocabulary.json

The command is idempotent: labels that already resolve (by Chinese name, English
name or alias) are left alone, so re-running it after a vocabulary update only
adds what is genuinely new.
"""
import argparse
import json
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from build_paper_index import tag_key  # noqa: E402

# Domain labels duplicate the `disciplines` field, which the catalog already
# exposes as a first-class facet.  Keeping them as tags would double-count.
DOMAIN_PREFIXES = ('AI 用于', 'AI for ')


def slug(value, taken):
    base = re.sub(r'[^a-z0-9]+', '-', value.casefold()).strip('-')
    if not base or not base[0].isalpha():
        base = 'tag-' + (base or 'entry')
    candidate = base[:60].strip('-') or 'tag'
    number = 2
    while candidate in taken:
        candidate = f'{base[:56]}-{number}'
        number += 1
    return candidate


def existing_keys(core, keywords):
    keys = set()
    for tag in core + keywords:
        for name in [tag.get('id'), tag.get('nameEn'), tag.get('nameZh'), *(tag.get('aliases') or [])]:
            if isinstance(name, str) and name.strip():
                keys.add(tag_key(name))
    return keys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('vocabulary', type=Path, help='tag-vocabulary.json from ai4s-paper-review')
    parser.add_argument('--tags', type=Path, default=ROOT / 'data/paper-tags.yml')
    parser.add_argument('--keywords', type=Path, default=ROOT / 'data/keyword-tag-vocabulary.json')
    parser.add_argument('--write', action='store_true', help='Rewrite data/paper-tags.yml')
    args = parser.parse_args()

    document = yaml.safe_load(args.tags.read_text(encoding='utf-8-sig'))
    core = document['tags']
    keywords = json.loads(args.keywords.read_text(encoding='utf-8'))['tags'] if args.keywords.exists() else []
    review = json.loads(args.vocabulary.read_text(encoding='utf-8'))['tags']

    keys = existing_keys(core, keywords)
    keyword_owner = {}
    for tag in keywords:
        for name in [tag.get('nameEn'), tag.get('nameZh'), *(tag.get('aliases') or [])]:
            if isinstance(name, str) and name.strip():
                keyword_owner.setdefault(tag_key(name), tag)
    taken = {tag['id'] for tag in core}
    added, skipped_domain, known, aliased = [], [], 0, []
    for tag in review:
        label = (tag.get('label') or '').strip()
        english = (tag.get('label_en') or '').strip()
        if not label or not english:
            continue
        if label.startswith(DOMAIN_PREFIXES) or english.startswith(DOMAIN_PREFIXES):
            skipped_domain.append(label)
            continue
        if tag_key(label) in keys:
            known += 1
            continue
        if tag_key(english) in keys:
            # Same concept under another Chinese name (Transformer 架构 vs
            # Transformer模型): keep one canonical tag and add the review label
            # as an alias instead of creating a duplicate.
            owner = keyword_owner.get(tag_key(english))
            if owner is not None:
                aliases = owner.setdefault('aliases', [])
                if label not in aliases:
                    aliases.append(label)
                    aliased.append((owner['id'], label))
                keys.add(tag_key(label))
                continue
        identifier = slug(english, taken)
        taken.add(identifier)
        added.append({
            'id': identifier,
            'nameEn': english,
            'nameZh': label,
            'axis': tag.get('axis') or '',
            'descriptionZh': (tag.get('definition') or '').strip(),
            'source': 'ai4s-review',
        })
        keys.add(tag_key(label))
        keys.add(tag_key(english))

    print(f'review labels {len(review)}; already resolvable {known}; aliased {len(aliased)}; '
          f'domain labels skipped {len(skipped_domain)}; to add {len(added)}')
    if not args.write:
        return
    if aliased:
        args.keywords.write_text(json.dumps({'schemaVersion': 1, 'tags': keywords}, ensure_ascii=False, indent=2) + '\n',
                                 encoding='utf-8', newline='\n')
        print(f'updated {args.keywords} (+{len(aliased)} aliases)')
    if not added:
        return

    lines = ['', '# AI4S review vocabulary (tools/merge_review_tags.py)']
    for tag in added:
        lines.append(f"- id: {tag['id']}")
        lines.append(f"  nameEn: {json.dumps(tag['nameEn'], ensure_ascii=False)}")
        lines.append(f"  nameZh: {json.dumps(tag['nameZh'], ensure_ascii=False)}")
        lines.append('  aliases: []')
        if tag['axis']:
            lines.append(f"  axis: {tag['axis']}")
        if tag['descriptionZh']:
            lines.append(f"  descriptionZh: {json.dumps(tag['descriptionZh'], ensure_ascii=False)}")
        lines.append('  source: ai4s-review')
    text = args.tags.read_text(encoding='utf-8-sig').rstrip('\n') + '\n' + '\n'.join(lines) + '\n'
    args.tags.write_text(text, encoding='utf-8', newline='\n')
    print(f'wrote {args.tags} (+{len(added)} tags)')


if __name__ == '__main__':
    main()
