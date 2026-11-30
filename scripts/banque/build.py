"""Génère data/questions/eclair/<theme>.json depuis les fichiers banque/t_<theme>*.py (plusieurs fichiers par thème possibles).
Chaque fichier définit THEME, PREFIX et Q = [(difficulte, question, [reponses], page_wikipedia, fait, rejets, nom_ok)]."""
import json, pathlib, runpy, urllib.parse, sys
root = pathlib.Path(__file__).resolve().parents[2]
out = root / 'data' / 'questions' / 'eclair'
out.mkdir(parents=True, exist_ok=True)
total = 0
by_theme = {}
for f in sorted(pathlib.Path(__file__).parent.glob('t_*.py')):
    ns = runpy.run_path(str(f))
    qs = []
    for i, row in enumerate(ns['Q'], 1):
        row = list(row) + [None] * (7 - len(row))
        diff, prompt, answers, page, fact, reject, last = row
        q = {'id': f"{ns['PREFIX']}-{i:03d}", 'difficulty': diff, 'prompt': prompt, 'answers': answers}
        if reject: q['reject'] = reject
        if last: q['lastNameOk'] = True
        if fact: q['fact'] = fact
        q['source'] = page if page.startswith('http') else 'https://fr.wikipedia.org/wiki/' + urllib.parse.quote(page.replace(' ', '_'))
        qs.append(q)
    by_theme.setdefault(ns['THEME'], []).extend(qs)
for theme, qs in by_theme.items():
    (out / f"{theme}.json").write_text(json.dumps({'theme': theme, 'questions': qs}, ensure_ascii=False, indent=1) + '\n')
    total += len(qs)
    print(theme, len(qs))
print('total', total)
