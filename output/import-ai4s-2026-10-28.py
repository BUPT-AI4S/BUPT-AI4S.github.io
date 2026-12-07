import hashlib,importlib.util,json,unicodedata
from collections import Counter
from datetime import date
from pathlib import Path

root=Path.cwd()
spec=importlib.util.spec_from_file_location('cleaner',root/'tools/clean_ai4s_metadata.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
key=lambda p:(''.join(c for c in unicodedata.normalize('NFKC',p['title']).casefold() if c.isalnum()),str(p.get('year','')))
existing=json.loads((root/'data/papers-index.json').read_text(encoding='utf-8'))['papers']
known={key(p):p for p in existing}
original_keys=set(known)
archive=Path('D:/Wechat/xwechat_files/wxid_dbbjdd4cmfv922_3d05/msg/file/2026-10/metadata(1).rar')
report={'date':'2026-10-28','archive':archive.name,'archiveSha256':hashlib.sha256(archive.read_bytes()).hexdigest(),'mode':'direct-import-no-candidate-filtering','existingSiteCount':len(existing),'years':{},'duplicateRows':[],'addedRecords':[]}
for year in ('2025','2026'):
 source=f'{archive.name}#metadata/{year}/ai4s.json'
 rows=json.loads((root/f'output/metadata-2026-10-28/metadata/{year}/ai4s.json').read_text(encoding='utf-8-sig'))
 target=root/f'data/imported/ai4s-{year}.json'
 catalog=json.loads(target.read_text(encoding='utf-8')) if target.exists() else {'schemaVersion':1,'source':source,'papers':[]}
 added=[];matched=set();repeated=0
 for raw in rows:
  assert str(raw['year'])==year
  identity=key(raw)
  if identity in known:
   match=known[identity]
   report['duplicateRows'].append({'year':year,'incomingId':raw['id'],'title':raw['title'],'existingId':match['id']})
   if identity in matched:repeated+=1
   matched.add(identity)
   continue
  # Reuse the site's field adapter, without calling candidate_decision or clean_candidates.
  item=m._merge([m._normalized_record(raw,as_of=date(2026,10,28))])
  item['id']=item['id'].replace('import-2026-',f'import-{year}-',1)
  item['title']=raw['title'];item['authors']=raw['authors'];item['abstract']=raw.get('abstract') or ''
  item['metadataProvenance']['source']=source
  item['metadataProvenance']['importedAt']='2026-10-28'
  item['metadataProvenance']['importMode']='direct-field-mapping-no-candidate-filter'
  item['metadataProvenance']['archiveSha256']=report['archiveSha256']
  known[identity]=item;added.append(item)
  report['addedRecords'].append({'id':item['id'],'title':item['title'],'year':year})
 catalog['papers'].extend(added)
 if added:
  target.write_text(json.dumps(catalog,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
 report['years'][year]={'inputRows':len(rows),'added':len(added),'duplicateRowsSkipped':len(rows)-len(added),'distinctExistingMatches':len(matched & original_keys),'extraDuplicateCopies':repeated,'importFileCount':len(catalog['papers'])}
report['addedCount']=len(report['addedRecords'])
report['expectedSiteCount']=len(existing)+report['addedCount']
(root/'docs/ai4s-upload-2026-10-28.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({k:v for k,v in report.items() if k not in ('duplicateRows','addedRecords')},ensure_ascii=False,indent=2))
