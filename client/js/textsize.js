/** Taille du texte réglable (3 niveaux), mémorisée sur l'appareil. */
const SIZES = ['1', '2', '3'];
const KEY = 'caboche.textSize';

function read() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setupTextSize(button) {
  let size = SIZES.includes(read()) ? read() : '1';
  const apply = () => {
    document.documentElement.dataset.textSize = size;
    button?.setAttribute('aria-pressed', String(size !== '1'));
    button?.setAttribute('title', `Taille du texte : ${size} sur 3`);
  };
  apply();
  button?.addEventListener('click', () => {
    size = SIZES[(SIZES.indexOf(size) + 1) % SIZES.length];
    try {
      localStorage.setItem(KEY, size);
    } catch {
      // Pas de stockage : le réglage vaut pour cette page seulement.
    }
    apply();
  });
}
