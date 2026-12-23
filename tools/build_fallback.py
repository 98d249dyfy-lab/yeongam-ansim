"""data/*.json 을 data/fallback.js 하나로 묶는다.
index.html 을 더블클릭(file://)으로 열면 json 을 따로 읽을 수 없어서, 앱은 이 파일만 읽는다.
json 을 고쳤으면:  python tools/build_fallback.py"""
import json, pathlib
d = pathlib.Path(__file__).resolve().parent.parent / 'data'
names = dict(patients='patients.json', script='demo_script.json', photos='photo_presets.json', geo='yeongam_eupmyeon.geojson')
body = ',\n'.join('%s: %s' % (k, json.dumps(json.loads((d / f).read_text(encoding='utf-8')), ensure_ascii=False, separators=(',', ':')))
                  for k, f in names.items())
(d / 'fallback.js').write_text('/* tools/build_fallback.py 가 만든 파일. 직접 고치지 않는다. */\nwindow.YA_DATA = {\n' + body + '\n};\n', encoding='utf-8')
print('ok', (d / 'fallback.js').stat().st_size)
