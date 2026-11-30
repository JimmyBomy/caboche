import { t } from './i18n.js';
import { loadProfile } from './profile.js';
import { setupTextSize } from './textsize.js';

const $ = (id) => document.getElementById(id);
setupTextSize($('text-size'));

const THEMES = [
  'geographie',
  'pays',
  'monuments',
  'france',
  'regions',
  'histoire',
  'philo',
  'religions',
  'mythologie',
  'sciences',
  'maths',
  'espace',
  'corps',
  'inventions',
  'cinema',
  'bd',
  'musique',
  'sport',
  'transports',
  'jeux-video',
  'jeux',
  'internet',
  'streaming',
  'langue',
  'langues',
  'gastronomie',
  'fetes',
  'art',
  'animaux',
  'nature',
  'marques',
  'mode',
  'ardennes',
];
for (const theme of THEMES) {
  const option = document.createElement('option');
  option.value = theme;
  option.textContent = t(`theme.${theme}`);
  $('s-theme').append(option);
}
$('s-author').value = loadProfile().nickname ?? '';

const status = $('s-status');

$('suggest').addEventListener('submit', async (event) => {
  event.preventDefault();
  const body = {
    prompt: $('s-prompt').value.trim(),
    answers: $('s-answers').value.trim(),
    theme: $('s-theme').value,
    source: $('s-source').value.trim(),
    author: $('s-author').value.trim(),
  };
  status.className = 'status';
  if (body.prompt.length < 10) {
    status.textContent = 'Ta question doit faire au moins 10 caractères.';
    status.classList.add('error');
    $('s-prompt').focus();
    return;
  }
  if (!body.answers) {
    status.textContent = 'Il manque la réponse.';
    status.classList.add('error');
    $('s-answers').focus();
    return;
  }
  try {
    const res = await fetch('/api/suggestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.status === 429) {
      status.textContent = 'Tu as déjà envoyé beaucoup de questions. Réessaie dans 10 minutes.';
      status.classList.add('error');
      return;
    }
    if (!res.ok) throw new Error(String(res.status));
    status.textContent = 'Question envoyée, merci ! Tu peux en proposer une autre.';
    $('s-prompt').value = '';
    $('s-answers').value = '';
    $('s-source').value = '';
    $('s-prompt').focus();
  } catch {
    status.textContent = "L'envoi n'a pas marché. Vérifie ta connexion et réessaie.";
    status.classList.add('error');
  }
});
