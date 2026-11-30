"""Télécharge depuis Wikimedia Commons l'image principale de chaque page Wikipédia de liste.py,
la convertit en WebP (800 x 600 au plus) dans client/img/q/ sous un nom opaque, et écrit
data/questions/eclair/images-<thème>.json avec l'auteur et la licence de chaque image.

- Seules les images sous licence libre ou du domaine public sont gardées.
- Les crédits sont gardés dans scripts/images/credits.json : une image déjà là n'est pas retéléchargée.
- Wikimedia demande un User-Agent qui permet de nous contacter, des requêtes une par une et lentes.

Usage : python3 scripts/images/fetch.py  (ImageMagick requis pour la conversion)"""
import hashlib, html, json, pathlib, re, subprocess, sys, time, urllib.error, urllib.parse, urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from liste import IMAGES

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT_IMG = ROOT / 'client' / 'img' / 'q'
OUT_DATA = ROOT / 'data' / 'questions' / 'eclair'
CREDITS = pathlib.Path(__file__).parent / 'credits.json'
API = 'https://fr.wikipedia.org/w/api.php'
UA = 'CabocheBot/1.0 (https://caboche.jimmybomy.fr) python-urllib'
FREE = re.compile(r'^(CC0|CC BY|CC-BY|Public domain|Domaine public|PD|No restrictions|Copyrighted free use|FAL|Attribution)', re.I)
FR_LICENSE = {'public domain': 'domaine public', 'no restrictions': 'domaine public'}
PAUSE = 1.5  # secondes entre deux requêtes


def opaque(qid):
    """Nom de fichier qui ne dit rien de la réponse."""
    return 'p-' + hashlib.sha256(('caboche-photo-' + qid).encode()).hexdigest()[:12] + '.webp'


def get(url):
    for attempt in range(6):
        time.sleep(PAUSE)
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or attempt == 5:
                raise
            wait = int(e.headers.get('Retry-After') or 0) or 15 * (attempt + 1)
            print(f'  {e.code}, nouvel essai dans {wait} s', flush=True)
            time.sleep(wait)


def api(**params):
    params.update(format='json', formatversion='2', maxlag='5')
    data = json.loads(get(API + '?' + urllib.parse.urlencode(params)))
    if 'error' in data:
        raise RuntimeError(data['error'])
    return data


def text(s):
    s = html.unescape(re.sub(r'<[^>]+>', ' ', s or ''))
    return re.sub(r'\s+', ' ', s).strip()


def fetch_one(page, files):
    """Renvoie (fichier Commons, crédit, licence, url de la vignette) ou une raison de refus.
    Essaie d'abord les fichiers donnés, puis l'image principale de la page."""
    for name in files:
        got = file_info(name)
        if not isinstance(got, str):
            return got
        print('  ', name, ':', got, flush=True)
    p = api(action='query', titles=page, prop='pageimages', piprop='name', redirects='1')['query']['pages'][0]
    name = p.get('pageimage')
    if not name:
        return 'pas d\'image principale'
    return file_info(name)


def file_info(name):
    info = api(action='query', titles='File:' + name, redirects='1', prop='imageinfo', iiprop='url|extmetadata', iiurlwidth='960')
    ii = (info['query']['pages'][0].get('imageinfo') or [None])[0]
    if not ii:
        return 'image introuvable'
    em = ii.get('extmetadata', {})
    license = text(em.get('LicenseShortName', {}).get('value'))
    if em.get('NonFree', {}).get('value') or not FREE.search(license):
        return 'licence non libre : ' + license
    artist = re.sub(r'\s*Unknown author\s*', ' ', text(em.get('Artist', {}).get('value'))).strip() or 'Auteur inconnu'
    if len(artist) > 100:
        artist = artist[:99].rsplit(' ', 1)[0] + '…'
    name = info['query']['pages'][0]['title'].split(':', 1)[1]
    return name, artist, license[:60], ii.get('thumburl') or ii['url']


def main():
    credits = json.loads(CREDITS.read_text()) if CREDITS.exists() else {}
    questions, missing = [], []
    for row in IMAGES:
        qid, theme, diff, prompt, answers, page, alt = row[:7]
        opts = row[7] if len(row) > 7 else {}
        file = opaque(qid)
        target = OUT_IMG / file
        files = opts.get('fichiers', [])
        key = ' | '.join(files + [page])
        c = credits.get(qid)
        if not (target.exists() and c and c.get('page') == key):
            print(qid, page, flush=True)
            target.unlink(missing_ok=True)
            got = fetch_one(page, files)
            if isinstance(got, str):
                missing.append((qid, page, got))
                continue
            name, artist, license, url = got
            raw = OUT_IMG / (file + '.src')
            raw.write_bytes(get(url))
            subprocess.run(['convert', str(raw) + '[0]', '-resize', '800x600>', '-strip', '-quality', '75', str(target)], check=True)
            raw.unlink()
            c = credits[qid] = {
                'page': key,
                'commons': name,
                'credit': artist,
                'license': license,
                'source': 'https://commons.wikimedia.org/wiki/File:' + urllib.parse.quote(name.replace(' ', '_')),
            }
            CREDITS.write_text(json.dumps(credits, ensure_ascii=False, indent=2) + '\n')
        q = {'id': qid, 'difficulty': diff, 'prompt': prompt, 'answers': answers}
        if opts.get('refus'):
            q['reject'] = opts['refus']
        if opts.get('nom'):
            q['lastNameOk'] = True
        q['image'] = {'file': file, 'alt': alt, 'credit': c['credit'], 'license': FR_LICENSE.get(c['license'].lower(), c['license'])}
        q['source'] = c['source']
        questions.append((theme, q))

    by_theme = {}
    for theme, q in questions:
        by_theme.setdefault(theme, []).append(q)
    for theme, qs in by_theme.items():
        (OUT_DATA / f'images-{theme}.json').write_text(json.dumps({'theme': theme, 'questions': qs}, ensure_ascii=False, indent=2) + '\n')
    print(len(questions), 'questions à image')
    for m in missing:
        print('MANQUE', *m)


if __name__ == '__main__':
    main()
