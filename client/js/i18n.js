import fr from '../i18n/fr.json' with { type: 'json' };

/** Renvoie la chaîne traduite, ou la clé elle même si elle manque (visible en test). Remplace les `{nom}`. */
export function t(key, vars) {
  const text = fr[key] ?? key;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m));
}

/** Remplit les éléments marqués `data-i18n` (texte) et `data-i18n-placeholder`. */
export function translatePage(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  }
}
