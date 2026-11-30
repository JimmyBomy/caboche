"""Télécharge l'image principale de chaque page Wikipédia de liste.py depuis Wikimedia Commons,
la convertit en WebP (800 px max) dans client/img/q/ et écrit data/questions/eclair/images.json
avec l'auteur et la licence. Seules les images sous licence libre ou du domaine public sont gardées.
Usage : python3 scripts/images/fetch.py"""
import json, pathlib, re, subprocess, sys, urllib.parse, urllib.request, html, time
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from liste import IMAGES

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT_IMG = ROOT / 'client' / 'img' / 'q'
OUT_IMG.mkdir(parents=True, exist_ok=True)
UA = {'User-Agent': 'QuizImageFetch/0.1 (one-off import of a few dozen freely licensed images; python-urllib)'}
FREE = re.compile(r'(^|\b)(CC0|CC BY|CC-BY|Public domain|Domaine public|PD|GFDL|FAL|Copyrighted free use|Attribution)', re.I)

def get(url):
    for attempt in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
                return r.read()
        except Exception as e:
            print('429/erreur', url[:90], e, flush=True)
            if attempt == 5: raise
            time.sleep(20 * (attempt + 1))

def api(base, **params):
    params.update(format='json', formatversion='2')
    return json.loads(get(base + '?' + urllib.parse.urlencode(params)))

def strip(s):
    return html.unescape(re.sub(r'<[^>]+>', '', s or '')).strip()

questions, missing = [], []
for row in IMAGES:
    qid, theme, diff, prompt, answers, page, alt = row[:7]
    last = len(row) > 7 and row[7]
    target = OUT_IMG / f'{qid}.webp'
    meta_file = OUT_IMG / f'{qid}.json'
    if not (target.exists() and meta_file.exists()):
        p = api('https://fr.wikipedia.org/w/api.php', action='query', titles=page, prop='pageimages', piprop='name', redirects='1')['query']['pages'][0]
        name = p.get('pageimage')
        if not name:
            missing.append((qid, page, 'pas d\'image')); continue
        info = api('https://fr.wikipedia.org/w/api.php', action='query', titles='File:' + name, prop='imageinfo', iiprop='url|extmetadata', iiurlwidth='900')['query']['pages'][0]
        if 'imageinfo' not in info:
            missing.append((qid, page, 'image hors Commons')); continue
        ii = info['imageinfo'][0]
        em = ii.get('extmetadata', {})
        license = strip(em.get('LicenseShortName', {}).get('value'))
        if not FREE.search(license):
            missing.append((qid, page, 'licence ' + license)); continue
        artist = strip(em.get('Artist', {}).get('value')) or 'Auteur inconnu'
        artist = re.sub(r'\s+', ' ', artist)[:120]
        raw = OUT_IMG / f'{qid}.src'
        raw.write_bytes(get((ii.get('thumburl') or ii['url']).replace('://thumb.wikimedia.org/', '://upload.wikimedia.org/').split('?')[0]))
        subprocess.run(['convert', str(raw), '-resize', '800x600>', '-strip', '-quality', '72', str(target)], check=True)
        raw.unlink()
        meta_file.write_text(json.dumps({'credit': artist, 'license': license, 'source': 'https://commons.wikimedia.org/wiki/File:' + urllib.parse.quote(name)}, ensure_ascii=False))
        time.sleep(5)
    meta = json.loads(meta_file.read_text())
    q = {'id': qid, 'theme': theme, 'difficulty': diff, 'prompt': prompt, 'answers': answers,
         'image': {'file': f'{qid}.webp', 'alt': alt, 'credit': meta['credit'], 'license': meta['license']},
         'source': meta['source']}
    if last: q['lastNameOk'] = True
    questions.append(q)

by_theme = {}
for q in questions:
    by_theme.setdefault(q.pop('theme'), []).append(q)
for theme, qs in by_theme.items():
    (ROOT / 'data' / 'questions' / 'eclair' / f'images-{theme}.json').write_text(json.dumps({'theme': theme, 'questions': qs}, ensure_ascii=False, indent=2) + '\n')
print(len(questions), 'questions à image')
for m in missing: print('MANQUE', *m)
