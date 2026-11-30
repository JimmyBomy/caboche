/** Pseudo et avatar mémorisés sur l'appareil ; jeton de session par salon et par onglet. */

export const SHAPES = ['rond', 'carre', 'triangle', 'losange', 'etoile', 'goutte'];
export const COLORS = ['braise', 'moutarde', 'menthe', 'lagon', 'prune', 'craie'];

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
    avatar = {
      shape: SHAPES[Math.floor(Math.random() * SHAPES.length)],
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
    };
  }
  return { nickname, avatar };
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
