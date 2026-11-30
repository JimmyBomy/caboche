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

def star_flag(w, h, bg, cx, cy, r, fill, extra=''):
    return svg(w, h, f'<rect width="{w}" height="{h}" fill="{bg}"/>' + extra + star(cx, cy, r, fill))

def with_star(base, cx, cy, r, fill):
    # Ajoute une étoile à un drapeau déjà dessiné (avant la balise fermante).
    return base.replace('</svg>', star(cx, cy, r, fill) + '</svg>')

def chine():
    u = 30
    out = '<rect width="900" height="600" fill="#EE1C25"/>' + star(5*u, 5*u, 3*u, '#FFFF00')
    for x, y in [(10, 2), (12, 4), (12, 7), (10, 9)]:
        rot = math.degrees(math.atan2(5 - y, 5 - x))
        out += star(x*u, y*u, u, '#FFFF00', rot=rot)
    return svg(900, 600, out)

def pentagramme(cx, cy, r, color, width):
    pts = [(cx + r*math.cos(math.radians(-90 + i*72)), cy + r*math.sin(math.radians(-90 + i*72))) for i in range(5)]
    order = [0, 2, 4, 1, 3, 0]
    d = 'M' + ' L'.join(f'{pts[i][0]:.1f},{pts[i][1]:.1f}' for i in order) + 'Z'
    return f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linejoin="miter"/>'

MAROC = svg(900, 600, '<rect width="900" height="600" fill="#C1272D"/>' + pentagramme(450, 300, 150, '#006233', 22))

TUNISIE = svg(900, 600, '<rect width="900" height="600" fill="#E70013"/><circle cx="450" cy="300" r="150" fill="#fff"/>'
    '<circle cx="430" cy="300" r="112" fill="#E70013"/><circle cx="458" cy="300" r="90" fill="#fff"/>' + star(478, 300, 68, '#E70013', rot=180))

ALGERIE = svg(900, 600, '<rect width="450" height="600" fill="#006233"/><rect x="450" width="450" height="600" fill="#fff"/>'
    '<circle cx="450" cy="300" r="150" fill="#D21034"/><circle cx="490" cy="300" r="120" fill="#fff"/>'
    + star(510, 300, 75, '#D21034', rot=180))

PAKISTAN = svg(900, 600, '<rect width="900" height="600" fill="#fff"/><rect x="225" width="675" height="600" fill="#01411C"/>'
    '<circle cx="562" cy="300" r="180" fill="#fff"/><circle cx="610" cy="250" r="160" fill="#01411C"/>' + star(660, 210, 60, '#fff', rot=-45))

ISRAEL = svg(880, 640, '<rect width="880" height="640" fill="#fff"/><rect y="60" width="880" height="100" fill="#0038B8"/><rect y="480" width="880" height="100" fill="#0038B8"/>'
    '<path d="M440,205 L540,378 L340,378 Z M440,435 L340,262 L540,262 Z" fill="none" stroke="#0038B8" stroke-width="20"/>')

BRESIL = svg(1000, 700, '<rect width="1000" height="700" fill="#009C3B"/><polygon points="500,85 915,350 500,615 85,350" fill="#FFDF00"/>'
    '<circle cx="500" cy="350" r="175" fill="#002776"/><path d="M330,320 Q500,280 668,400" fill="none" stroke="#fff" stroke-width="28"/>')

def argentine():
    rays = ''.join(f'<line x1="450" y1="300" x2="{450 + 75*math.cos(math.radians(a)):.1f}" y2="{300 + 75*math.sin(math.radians(a)):.1f}" stroke="#F6B40E" stroke-width="8"/>' for a in range(0, 360, 22))
    return svg(900, 600, '<rect width="900" height="600" fill="#74ACDF"/><rect y="200" width="900" height="200" fill="#fff"/>' + rays + '<circle cx="450" cy="300" r="42" fill="#F6B40E"/>')

def usa():
    out = ''.join(f'<rect y="{i*600/13:.2f}" width="1140" height="{600/13+0.5:.2f}" fill="{"#B22234" if i % 2 == 0 else "#fff"}"/>' for i in range(13))
    out += '<rect width="456" height="323.1" fill="#3C3B6E"/>'
    for row in range(9):
        cols = 6 if row % 2 == 0 else 5
        for c in range(cols):
            x = 38 + c*76 + (0 if row % 2 == 0 else 38)
            y = 32.3 + row*32.3
            out += star(x, y, 12.3, '#fff')
    return svg(1140, 600, out)

def cuba():
    out = ''.join(f'<rect y="{i*120}" width="1200" height="120.5" fill="{"#002A8F" if i % 2 == 0 else "#fff"}"/>' for i in range(5))
    out += '<polygon points="0,0 520,300 0,600" fill="#CF142B"/>' + star(173, 300, 75, '#fff')
    return svg(1200, 600, out)

SEYCHELLES = svg(1200, 600, '<polygon points="0,600 0,0 400,0" fill="#003F87"/><polygon points="0,600 400,0 800,0" fill="#FCD856"/>'
    '<polygon points="0,600 800,0 1200,0 1200,200" fill="#D62828"/><polygon points="0,600 1200,200 1200,400" fill="#fff"/>'
    '<polygon points="0,600 1200,400 1200,600" fill="#007A3D"/>')

BENIN = svg(900, 600, '<rect width="900" height="600" fill="#E8112D"/><rect width="900" height="300" fill="#FCD116"/><rect width="360" height="600" fill="#008751"/>')
MADAGASCAR = svg(900, 600, '<rect width="900" height="600" fill="#007E3A"/><rect width="900" height="300" fill="#FC3D32"/><rect width="300" height="600" fill="#fff"/>')
EMIRATS = svg(1200, 600, '<rect width="1200" height="200" fill="#00732F"/><rect y="200" width="1200" height="200" fill="#fff"/><rect y="400" width="1200" height="200" fill="#000"/><rect width="300" height="600" fill="#FF0000"/>')
CONGO = svg(900, 600, '<rect width="900" height="600" fill="#FBDE4A"/><polygon points="0,0 600,0 0,600" fill="#009543"/><polygon points="900,0 900,600 300,600" fill="#DC241F"/>')
TANZANIE = svg(900, 600, '<polygon points="0,0 900,0 0,600" fill="#1EB53A"/><polygon points="900,0 900,600 0,600" fill="#00A3DD"/>'
    '<path d="M0,600 L900,0" stroke="#FCD116" stroke-width="210"/><path d="M0,600 L900,0" stroke="#000" stroke-width="150"/>')
BOTSWANA = svg(900, 600, '<rect width="900" height="600" fill="#6DA9D2"/><rect y="250" width="900" height="100" fill="#fff"/><rect y="262" width="900" height="76" fill="#000"/>')

def macedoine():
    cx, cy, rays = 450, 225, ''
    for i in range(8):
        a = math.radians(i*45)
        b1 = a - math.radians(7); b2 = a + math.radians(7)
        rays += f'<polygon points="{cx},{cy} {cx + 900*math.cos(b1):.1f},{cy + 900*math.sin(b1):.1f} {cx + 900*math.cos(b2):.1f},{cy + 900*math.sin(b2):.1f}" fill="#F8E92E"/>'
    return svg(900, 450, '<rect width="900" height="450" fill="#D20000"/>' + rays + f'<circle cx="{cx}" cy="{cy}" r="75" fill="#D20000"/><circle cx="{cx}" cy="{cy}" r="62" fill="#F8E92E"/>')

PALAOS = svg(800, 500, '<rect width="800" height="500" fill="#0099FF"/><circle cx="360" cy="250" r="150" fill="#FFDE00"/>')

def inde():
    spokes = ''.join(f'<line x1="450" y1="300" x2="{450 + 85*math.cos(math.radians(i*15)):.1f}" y2="{300 + 85*math.sin(math.radians(i*15)):.1f}" stroke="#06038D" stroke-width="4"/>' for i in range(24))
    return svg(900, 600, '<rect width="900" height="200" fill="#FF9933"/><rect y="200" width="900" height="200" fill="#fff"/><rect y="400" width="900" height="200" fill="#138808"/>'
        '<circle cx="450" cy="300" r="88" fill="none" stroke="#06038D" stroke-width="10"/>' + spokes)

def qatar():
    pts = '0,0 320,0'
    n = 9; h = 400/n
    for i in range(n):
        pts += f' 440,{i*h + h/2:.1f} 320,{(i+1)*h:.1f}'
    pts += ' 0,400'
    return svg(1100, 400, '<rect width="1100" height="400" fill="#8A1538"/>' + f'<polygon points="{pts}" fill="#fff"/>')

TRINITE = svg(1000, 600, '<rect width="1000" height="600" fill="#DA1A35"/><path d="M80,0 L920,600" stroke="#fff" stroke-width="230"/><path d="M80,0 L920,600" stroke="#000" stroke-width="160"/>')
BAHAMAS = svg(1200, 600, '<rect width="1200" height="600" fill="#00778B"/><rect y="200" width="1200" height="200" fill="#FFC72C"/><polygon points="0,0 520,300 0,600" fill="#000"/>')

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
 ('espagne', 1, ['Espagne'], bands([('#AA151B', 1), ('#F1BF00', 2), ('#AA151B', 1)]), None),
 ('perou', 2, ['Pérou', 'Perou'], vert('#D91023', '#fff', '#D91023'), ['Canada']),
 ('luxembourg', 3, ['Luxembourg'], horiz('#EF3340', '#fff', '#00A3E0'), ['Pays-Bas']),
 ('lettonie', 3, ['Lettonie'], bands([('#9E3039', 2), ('#fff', 1), ('#9E3039', 2)]), ['Autriche']),
 ('sierra-leone', 3, ['Sierra Leone', 'Sierra-Leone'], horiz('#1EB53A', '#fff', '#0072C6'), None),
 ('bolivie', 3, ['Bolivie'], horiz('#D52B1E', '#F9E300', '#007934'), ['Ghana', 'Lituanie']),
 ('senegal', 2, ['Sénégal', 'Senegal'], with_star(vert('#00853F', '#FDEF42', '#E31B23'), 450, 300, 90, '#00853F'), ['Mali', 'Cameroun']),
 ('cameroun', 2, ['Cameroun'], with_star(vert('#007A5E', '#CE1126', '#FCD116'), 450, 300, 90, '#FCD116'), ['Sénégal', 'Guinée']),
 ('ghana', 2, ['Ghana'], with_star(horiz('#CE1126', '#FCD116', '#006B3F'), 450, 300, 90, '#000'), ['Bolivie']),
 ('vietnam', 2, ['Vietnam', 'Viêt Nam', 'Viet Nam'], star_flag(900, 600, '#DA251D', 450, 300, 180, '#FFFF00'), ['Chine']),
 ('chine', 1, ['Chine'], chine(), ['Vietnam']),
 ('somalie', 3, ['Somalie'], star_flag(900, 600, '#4189DD', 450, 300, 150, '#fff'), None),
 ('burkina-faso', 3, ['Burkina Faso', 'Burkina'], with_star(horiz('#EF2B2D', '#009E49'), 450, 300, 100, '#FCD116'), None),
 ('maroc', 2, ['Maroc'], MAROC, None),
 ('tunisie', 2, ['Tunisie'], TUNISIE, ['Turquie']),
 ('algerie', 2, ['Algérie', 'Algerie'], ALGERIE, None),
 ('pakistan', 3, ['Pakistan'], PAKISTAN, None),
 ('israel', 2, ['Israël', 'Israel'], ISRAEL, None),
 ('bresil', 1, ['Brésil', 'Bresil'], BRESIL, None),
 ('argentine', 2, ['Argentine'], argentine(), ['Uruguay']),
 ('etats-unis', 1, ['États-Unis', 'Etats-Unis', 'USA', 'Amérique'], usa(), ['Libéria', 'Liberia']),
 ('cuba', 2, ['Cuba'], cuba(), ['Porto Rico']),
 ('seychelles', 3, ['Seychelles'], SEYCHELLES, None),
 ('benin', 3, ['Bénin', 'Benin'], BENIN, None),
 ('madagascar', 3, ['Madagascar'], MADAGASCAR, None),
 ('emirats', 3, ['Émirats arabes unis', 'Emirats arabes unis', 'Émirats', 'Emirats', 'EAU'], EMIRATS, ['Koweït', 'Jordanie']),
 ('congo', 3, ['Congo', 'République du Congo', 'Congo-Brazzaville'], CONGO, None),
 ('tanzanie', 3, ['Tanzanie'], TANZANIE, None),
 ('botswana', 3, ['Botswana'], BOTSWANA, None),
 ('macedoine-nord', 3, ['Macédoine du Nord', 'Macedoine du Nord', 'Macédoine', 'Macedoine'], macedoine(), None),
 ('palaos', 3, ['Palaos', 'Palau'], PALAOS, ['Japon', 'Bangladesh']),
 ('inde', 1, ['Inde'], inde(), ['Niger']),
 ('qatar', 3, ['Qatar'], qatar(), ['Bahreïn', 'Bahrein']),
 ('trinite-et-tobago', 3, ['Trinité-et-Tobago', 'Trinite et Tobago', 'Trinidad'], TRINITE, None),
 ('bahamas', 3, ['Bahamas'], BAHAMAS, ['Jamaïque']),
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
