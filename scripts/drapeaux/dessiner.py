"""Dessine les drapeaux en SVG (motifs du domaine public, redessinés ici), les convertit
en SVG dans client/img/q/ et écrit data/questions/eclair/images-drapeaux.json.
Usage : python3 scripts/drapeaux/dessiner.py"""
import hashlib, json, math, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'client' / 'img' / 'q'
OUT.mkdir(parents=True, exist_ok=True)

def svg(w, h, body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">{body}</svg>'

def vert(*colors):
    n = len(colors)
    return svg(900, 600, ''.join(f'<rect x="{i*900/n}" width="{900/n+0.5}" height="600" fill="{c}"/>' for i, c in enumerate(colors)))

def horiz(*colors, w=900, h=600):
    n = len(colors)
    return svg(w, h, ''.join(f'<rect y="{i*h/n}" width="{w}" height="{h/n+0.5}" fill="{c}"/>' for i, c in enumerate(colors)))

def bands(spec, w=900, h=600):
    # spec : liste (couleur, part)
    total = sum(p for _, p in spec); y = 0; out = ''
    for c, p in spec:
        out += f'<rect y="{y}" width="{w}" height="{h*p/total+0.5}" fill="{c}"/>'; y += h*p/total
    return svg(w, h, out)

def star(cx, cy, r, fill, rot=-90):
    pts = []
    for i in range(10):
        rr = r if i % 2 == 0 else r * 0.382
        a = math.radians(rot + i * 36)
        pts.append(f'{cx + rr*math.cos(a):.1f},{cy + rr*math.sin(a):.1f}')
    return f'<polygon points="{" ".join(pts)}" fill="{fill}"/>'

def nordic(w, h, bg, cross, x, cw, inner=None, ix=None, iw=None):
    y = (h - cw) / 2
    b = f'<rect width="{w}" height="{h}" fill="{bg}"/><rect x="{x}" width="{cw}" height="{h}" fill="{cross}"/><rect y="{y}" width="{w}" height="{cw}" fill="{cross}"/>'
    if inner:
        iy = (h - iw) / 2
        b += f'<rect x="{ix}" width="{iw}" height="{h}" fill="{inner}"/><rect y="{iy}" width="{w}" height="{iw}" fill="{inner}"/>'
    return svg(w, h, b)

UK = svg(1200, 600, '<clipPath id="t"><path d="M600,300 h600 v300 z v300 h-600 z h-600 v-300 z v-300 h600 z"/></clipPath>'
    '<rect width="1200" height="600" fill="#012169"/>'
    '<path d="M0,0 L1200,600 M1200,0 L0,600" stroke="#fff" stroke-width="120"/>'
    '<path d="M0,0 L1200,600 M1200,0 L0,600" clip-path="url(#t)" stroke="#C8102E" stroke-width="80"/>'
    '<path d="M600,0 v600 M0,300 h1200" stroke="#fff" stroke-width="200"/>'
    '<path d="M600,0 v600 M0,300 h1200" stroke="#C8102E" stroke-width="120"/>')

GRECE = svg(27, 18, ''.join(f'<rect y="{i*2}" width="27" height="2" fill="{"#0D5EAF" if i % 2 == 0 else "#fff"}"/>' for i in range(9))
    + '<rect width="10" height="10" fill="#0D5EAF"/><rect x="4" width="2" height="10" fill="#fff"/><rect y="4" width="10" height="2" fill="#fff"/>')

TURQUIE = svg(1200, 800, '<rect width="1200" height="800" fill="#E30A17"/><circle cx="425" cy="400" r="200" fill="#fff"/>'
    '<circle cx="475" cy="400" r="160" fill="#E30A17"/>' + star(583, 400, 100, '#fff', rot=180))

JAMAIQUE = svg(1200, 600, '<rect width="1200" height="600" fill="#000"/><path d="M0,0 L600,300 L1200,0 Z M0,600 L600,300 L1200,600 Z" fill="#009B3A"/>'
    '<path d="M0,0 L1200,600 M1200,0 L0,600" stroke="#FED100" stroke-width="80"/>')

PANAMA = svg(900, 600, '<rect width="900" height="600" fill="#fff"/><rect x="450" width="450" height="300" fill="#DA121A"/>'
    '<rect y="300" width="450" height="300" fill="#072357"/>' + star(225, 150, 80, '#072357') + star(675, 450, 80, '#DA121A'))

CHILI = svg(900, 600, '<rect width="900" height="600" fill="#fff"/><rect y="300" width="900" height="300" fill="#D52B1E"/>'
    '<rect width="300" height="300" fill="#0039A6"/>' + star(150, 150, 75, '#fff'))

TCHEQUIE = svg(900, 600, '<rect width="900" height="300" fill="#fff"/><rect y="300" width="900" height="300" fill="#D7141A"/>'
    '<polygon points="0,0 450,300 0,600" fill="#11457E"/>')

D = "De quel pays est ce drapeau ?"
FLAGS = [
 ('japon', 1, ['Japon'], svg(900, 600, '<rect width="900" height="600" fill="#fff"/><circle cx="450" cy="300" r="180" fill="#BC002D"/>'), ['Bangladesh']),
 ('suisse', 1, ['Suisse'], svg(32, 32, '<rect width="32" height="32" fill="#DA291C"/><rect x="13" y="6" width="6" height="20" fill="#fff"/><rect x="6" y="13" width="20" height="6" fill="#fff"/>'), ['Danemark']),
 ('italie', 1, ['Italie'], vert('#009246', '#fff', '#CE2B37'), ['Irlande', 'Mexique']),
 ('allemagne', 1, ['Allemagne'], horiz('#000', '#DD0000', '#FFCE00'), ['Belgique']),
 ('royaume-uni', 1, ['Royaume-Uni', 'Royaume Uni', 'Grande-Bretagne', 'Angleterre', 'UK'], UK, None),
 ('belgique', 2, ['Belgique'], vert('#000', '#FDDA24', '#EF3340'), ['Allemagne']),
 ('irlande', 2, ['Irlande'], vert('#169B62', '#fff', '#FF883E'), ["Côte d'Ivoire", 'Italie']),
 ('cote-ivoire', 3, ["Côte d'Ivoire", 'Cote dIvoire', 'Cote d Ivoire'], vert('#F77F00', '#fff', '#009E60'), ['Irlande']),
 ('pays-bas', 2, ['Pays-Bas', 'Pays Bas', 'Hollande'], horiz('#AE1C28', '#fff', '#21468B'), ['Luxembourg', 'France']),
 ('russie', 2, ['Russie'], horiz('#fff', '#0039A6', '#D52B1E'), ['Slovaquie', 'Slovénie']),
 ('autriche', 2, ['Autriche'], horiz('#C8102E', '#fff', '#C8102E'), ['Lettonie']),
 ('hongrie', 3, ['Hongrie'], horiz('#CD2A3E', '#fff', '#436F4D'), ['Italie']),
 ('bulgarie', 3, ['Bulgarie'], horiz('#fff', '#00966E', '#D62612'), ['Hongrie']),
 ('estonie', 3, ['Estonie'], horiz('#0072CE', '#000', '#fff'), None),
 ('lituanie', 3, ['Lituanie'], horiz('#FDB913', '#006A44', '#C1272D'), ['Bolivie']),
 ('ukraine', 1, ['Ukraine'], horiz('#0057B7', '#FFD700'), ['Suède']),
 ('pologne', 2, ['Pologne'], horiz('#fff', '#DC143C', w=800, h=500), ['Indonésie', 'Monaco']),
 ('colombie', 2, ['Colombie'], bands([('#FCD116', 2), ('#003893', 1), ('#CE1126', 1)]), ['Équateur', 'Venezuela']),
 ('armenie', 3, ['Arménie', 'Armenie'], horiz('#D90012', '#0033A0', '#F2A800'), None),
 ('gabon', 3, ['Gabon'], horiz('#009E60', '#FCD116', '#3A75C4'), None),
 ('nigeria', 2, ['Nigeria', 'Nigéria'], vert('#008751', '#fff', '#008751'), ['Niger']),
 ('mali', 3, ['Mali'], vert('#14B53A', '#FCD116', '#CE1126'), ['Guinée', 'Sénégal']),
 ('guinee', 3, ['Guinée', 'Guinee'], vert('#CE1126', '#FCD116', '#009460'), ['Mali']),
 ('yemen', 3, ['Yémen', 'Yemen'], horiz('#CE1126', '#fff', '#000'), ['Égypte', 'Irak', 'Syrie']),
 ('maurice', 3, ['Maurice', 'Île Maurice', 'Ile Maurice'], horiz('#EA2839', '#1A206D', '#FFD500', '#00A551'), None),
 ('thailande', 2, ['Thaïlande', 'Thailande'], bands([('#A51931', 1), ('#F4F5F8', 1), ('#2D2A4A', 2), ('#F4F5F8', 1), ('#A51931', 1)]), ['Costa Rica']),
 ('laos', 3, ['Laos'], svg(900, 600, '<rect width="900" height="600" fill="#CE1126"/><rect y="150" width="900" height="300" fill="#002868"/><circle cx="450" cy="300" r="120" fill="#fff"/>'), None),
 ('bangladesh', 2, ['Bangladesh'], svg(1000, 600, '<rect width="1000" height="600" fill="#006A4E"/><circle cx="450" cy="300" r="200" fill="#F42A41"/>'), ['Japon']),
 ('danemark', 2, ['Danemark'], nordic(37, 28, '#C8102E', '#fff', 12, 4), ['Suisse', 'Norvège']),
 ('suede', 1, ['Suède', 'Suede'], nordic(16, 10, '#006AA7', '#FECC02', 5, 2), ['Ukraine']),
 ('finlande', 2, ['Finlande'], nordic(18, 11, '#fff', '#002F6C', 5, 3), ['Grèce']),
 ('norvege', 2, ['Norvège', 'Norvege'], nordic(22, 16, '#BA0C2F', '#fff', 6, 4, '#00205B', 7, 2), ['Islande', 'Danemark']),
 ('islande', 3, ['Islande'], nordic(25, 18, '#02529C', '#fff', 7, 4, '#DC1E35', 8, 2), ['Norvège']),
 ('grece', 2, ['Grèce', 'Grece'], GRECE, ['Finlande', 'Uruguay']),
 ('turquie', 1, ['Turquie'], TURQUIE, ['Tunisie']),
 ('jamaique', 2, ['Jamaïque', 'Jamaique'], JAMAIQUE, None),
 ('panama', 3, ['Panama'], PANAMA, None),
 ('chili', 2, ['Chili'], CHILI, ['Texas']),
 ('tchequie', 3, ['Tchéquie', 'Tchequie', 'République tchèque', 'Republique tcheque'], TCHEQUIE, ['Philippines', 'Slovaquie']),
 ('france', 1, ['France'], vert('#002654', '#fff', '#ED2939'), None),
]

questions = []
if True:
    for slug, diff, answers, art, reject in FLAGS:
        qid = f'img-drapeau-{slug}'
        # Nom de fichier opaque : l'adresse de l'image ne doit pas donner la réponse.
        file = 'd-' + hashlib.sha256(('caboche-' + slug).encode()).hexdigest()[:12] + '.svg'
        (OUT / file).write_text(art + '\n')
        q = {'id': qid, 'difficulty': diff, 'prompt': D, 'answers': answers}
        if reject: q['reject'] = reject
        q['image'] = {'file': file, 'alt': 'Un drapeau national', 'credit': 'Dessin Caboche', 'license': 'domaine public'}
        q['source'] = 'https://fr.wikipedia.org/wiki/Liste_des_drapeaux_nationaux_des_États_souverains'
        questions.append(q)
(ROOT / 'data' / 'questions' / 'eclair' / 'images-drapeaux.json').write_text(json.dumps({'theme': 'geographie', 'questions': questions}, ensure_ascii=False, indent=2) + '\n')
print(len(questions), 'drapeaux')
