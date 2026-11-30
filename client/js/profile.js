/** Pseudo et avatar mémorisés sur l'appareil ; jeton de session par salon et par onglet. */

export const SHAPES = ['rond', 'carre', 'triangle', 'losange', 'etoile', 'goutte'];
export const COLORS = ['braise', 'moutarde', 'menthe', 'lagon', 'prune', 'craie'];
export const EYES = ['points', 'ronds', 'rieurs', 'clin', 'mi-clos', 'coeurs'];
export const MOUTHS = ['sourire', 'rire', 'oh', 'langue', 'moue', 'dents'];
export const EXTRAS = ['aucun', 'lunettes', 'moustache', 'beret', 'casquette', 'noeud', 'antennes'];

const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** Un pion tiré au hasard ; un accessoire une fois sur deux, pour garder des pions sobres. */
export function randomAvatar() {
  return {
    shape: pick(SHAPES),
    color: pick(COLORS),
    eyes: pick(EYES),
    mouth: pick(MOUTHS),
    extra: Math.random() < 0.5 ? 'aucun' : pick(EXTRAS.slice(1)),
  };
}

function read(storage, key) {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function write(storage, key, value) {
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
  } catch {
    // Stockage indisponible (navigation privée stricte) : on continue sans mémoriser.
  }
}

export function loadProfile() {
  const nickname = read(localStorage, 'caboche:nickname') ?? '';
  let avatar = null;
  try {
    avatar = JSON.parse(read(localStorage, 'caboche:avatar') ?? 'null');
  } catch {
    avatar = null;
  }
  if (!avatar || !SHAPES.includes(avatar.shape) || !COLORS.includes(avatar.color)) {
    avatar = randomAvatar();
  }
  // Pion d'avant les visages : il garde sa forme et sa couleur, et gagne un visage simple.
  return {
    nickname,
    avatar: {
      shape: avatar.shape,
      color: avatar.color,
      eyes: EYES.includes(avatar.eyes) ? avatar.eyes : 'points',
      mouth: MOUTHS.includes(avatar.mouth) ? avatar.mouth : 'sourire',
      extra: EXTRAS.includes(avatar.extra) ? avatar.extra : 'aucun',
    },
  };
}

export function saveProfile({ nickname, avatar }) {
  write(localStorage, 'caboche:nickname', nickname);
  write(localStorage, 'caboche:avatar', JSON.stringify(avatar));
}

export const loadToken = (code) => read(sessionStorage, `caboche:token:${code}`);
export const saveToken = (code, token) => write(sessionStorage, `caboche:token:${code}`, token);

const SEEN_KEY = 'caboche:vues';
const SEEN_MAX = 3000;

/** Questions déjà vues sur cet appareil, des plus anciennes aux plus récentes. */
export function loadSeen() {
  try {
    const list = JSON.parse(read(localStorage, SEEN_KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((id) => /^[a-z0-9-]{1,40}$/.test(id)) : [];
  } catch {
    return [];
  }
}

export function rememberSeen(id) {
  const list = loadSeen().filter((x) => x !== id);
  list.push(id);
  write(localStorage, SEEN_KEY, JSON.stringify(list.slice(-SEEN_MAX)));
}

const PLAYER_KEY = 'caboche:joueur';

/**
 * Identifiant secret de cet appareil pour le classement (128 bits, jamais affiché).
 * Créé au premier passage ; s'il est effacé, le classement repart de zéro pour cet appareil.
 */
export function loadPlayerId() {
  const existing = read(localStorage, PLAYER_KEY);
  if (existing && /^[A-Za-z0-9_-]{22}$/.test(existing)) return existing;
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const id = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  write(localStorage, PLAYER_KEY, id);
  return read(localStorage, PLAYER_KEY) === id ? id : null;
}
