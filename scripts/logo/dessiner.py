"""Dessine le logo de Caboche en SVG : la carte (marque), le favicon et le logo complet.
Les lettres sont tirées de Bricolage Grotesque (graisse 800) et converties en tracés,
donc les SVG s'affichent pareil partout, sans charger la police.
Usage : pip install fonttools brotli, puis python3 scripts/logo/dessiner.py
Ensuite : node scripts/logo/rendre.mjs pour les PNG, l'ICO et l'image de partage."""
import pathlib

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = pathlib.Path(__file__).resolve().parents[2]
FONT = ROOT / 'client' / 'fonts' / 'bricolage-grotesque-latin-wght-normal.woff2'
CLIENT = ROOT / 'client'

# Les couleurs de base.css.
TAPIS = '#163543'
OMBRE = '#071820'
PAPIER = '#f6efe2'
ENCRE_CARTE = '#14262e'
MOUTARDE = '#f2c230'

font = instantiateVariableFont(TTFont(FONT), {'wght': 800})
GLYPHS = font.getGlyphSet()
CMAP = font.getBestCmap()
UPM = font['head'].unitsPerEm


def num(v):
    return ('%.2f' % v).rstrip('0').rstrip('.')


def glyph(ch, size, x=0.0):
    """Tracé SVG et boîte d'une lettre, ligne de base à y = 0."""
    name = CMAP[ord(ch)]
    s = size / UPM
    pen = SVGPathPen(GLYPHS, ntos=num)
    GLYPHS[name].draw(TransformPen(pen, (s, 0, 0, -s, x, 0)))
    bounds = BoundsPen(GLYPHS)
    GLYPHS[name].draw(TransformPen(bounds, (s, 0, 0, -s, x, 0)))
    return pen.getCommands(), bounds.bounds, font['hmtx'][name][0] * s


def letter(ch, cx, cy, height, fill):
    """Une lettre centrée sur (cx, cy), à la hauteur voulue."""
    d, b, _ = glyph(ch, 100)
    s = height / (b[3] - b[1])
    tx = cx - (b[0] + b[2]) / 2 * s
    ty = cy - (b[1] + b[3]) / 2 * s
    return f'<path transform="translate({num(tx)} {num(ty)}) scale({num(s)})" d="{d}" fill="{fill}"/>'


def card():
    """La carte penchée, dessinée dans un carré de 64 : bandeau moutarde et C à l'encre."""
    return (
        '<g transform="rotate(-8 32 32)">'
        f'<rect x="14.5" y="7.5" width="40" height="52" rx="6.5" fill="{OMBRE}"/>'
        f'<rect x="11" y="4" width="40" height="52" rx="6.5" fill="{PAPIER}"/>'
        f'<path d="M11 10.5a6.5 6.5 0 0 1 6.5-6.5h27a6.5 6.5 0 0 1 6.5 6.5v4H11z" fill="{MOUTARDE}"/>'
        + letter('C', 31, 36.5, 29, ENCRE_CARTE)
        + '</g>'
    )


def svg(w, h, body, title=None):
    t = f'<title>{title}</title>' if title else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {num(w)} {num(h)}">{t}{body}</svg>\n'


def wordmark(size, color=PAPIER, shadow=OMBRE):
    """« Caboche » en tracés, avec l'ombre portée dure du site. Renvoie (corps, largeur, hauteur)."""
    track = -0.05 * size
    x = 0.0
    paths = []
    top, bottom, right = 0.0, 0.0, 0.0
    for ch in 'Caboche':
        d, b, adv = glyph(ch, size, x)
        paths.append(d)
        top, bottom, right = min(top, b[1]), max(bottom, b[3]), max(right, b[2])
        x += adv + track
    d = ' '.join(paths)
    off = size * 0.05
    body = (
        f'<path transform="translate({num(off)} {num(-top + off * 1.15)})" d="{d}" fill="{shadow}"/>'
        f'<path transform="translate(0 {num(-top)})" d="{d}" fill="{color}"/>'
    )
    return body, right + off, bottom - top + off * 1.15


def main():
    mark = card()
    # La marque seule (en-têtes du site).
    (CLIENT / 'img' / 'marque.svg').write_text(svg(64, 64, mark))
    # Le favicon : la carte posée sur le tapis.
    (CLIENT / 'favicon.svg').write_text(
        svg(64, 64, f'<rect width="64" height="64" rx="14" fill="{TAPIS}"/>' + mark, 'Caboche')
    )
    # Icône d'application : carré plein (le téléphone arrondit lui-même), carte au centre
    # avec une marge assez large pour la zone sûre des icônes « maskable ».
    (ROOT / 'scripts' / 'logo' / 'icone.svg').write_text(
        svg(64, 64, f'<rect width="64" height="64" fill="{TAPIS}"/><g transform="translate(9.6 9.6) scale(0.7)">{mark}</g>')
    )
    # Le logo complet : la carte, puis le mot.
    body, w, h = wordmark(100)
    mark_size = 118
    lock = (
        f'<g transform="scale({num(mark_size / 64)})">{mark}</g>'
        f'<g transform="translate({mark_size + 6} {num((mark_size - h) / 2 + 6)})">{body}</g>'
    )
    (CLIENT / 'img' / 'logo.svg').write_text(svg(mark_size + 6 + w, mark_size, lock, 'Caboche'))


main()
