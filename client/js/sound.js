/**
 * Les bruits de la table, fabriqués dans le navigateur (aucun fichier à charger) :
 * une carte qu'on pose, un toc de bois pour les dernières secondes, une clochette
 * quand on trouve. Coupables d'un appui sur le bouton Son, réglage gardé sur l'appareil.
 */
const KEY = 'caboche.son';

let ctx = null;
let master = null;
let on = read() !== 'off';

function read() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function audio() {
  if (!on) return null;
  if (!ctx) {
    const Ctx = window.AudioContext ?? window.webkitAudioContext;
    if (!Ctx) return null;
    ctx = new Ctx();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

// Les navigateurs n'ouvrent le son qu'après un geste : on le prépare au premier appui.
for (const type of ['pointerdown', 'keydown']) {
  window.addEventListener(type, () => audio(), { once: true, capture: true });
}

/** Une note : forme d'onde, fréquence (avec glissé éventuel), durée, volume. */
function note(freq, { at = 0, dur = 0.15, vol = 0.3, type = 'sine', to = null } = {}) {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime + at;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

/** Un souffle filtré : le papier d'une carte. */
function swish({ at = 0, dur = 0.12, vol = 0.25, freq = 2400 } = {}) {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime + at;
  const length = Math.ceil(a.sampleRate * dur);
  const buffer = a.createBuffer(1, length, a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
  const src = a.createBufferSource();
  src.buffer = buffer;
  const filter = a.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = 0.8;
  const gain = a.createGain();
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

export const sound = {
  /** Carte posée sur la table : nouvelle question. */
  deal() {
    swish({ dur: 0.14, vol: 0.35, freq: 1800 });
    note(180, { at: 0.06, dur: 0.07, vol: 0.18, type: 'triangle' });
  },
  /** Toc de bois : décompte et dernières secondes. */
  tick(strong = false) {
    note(strong ? 1100 : 820, { dur: 0.05, vol: strong ? 0.22 : 0.14, type: 'triangle' });
  },
  /** J'ai trouvé : deux notes qui montent. */
  found() {
    note(784, { dur: 0.16, vol: 0.28, type: 'triangle' });
    note(1175, { at: 0.09, dur: 0.32, vol: 0.28, type: 'triangle' });
    note(2350, { at: 0.09, dur: 0.25, vol: 0.05 });
  },
  /** Quelqu'un d'autre a trouvé : un petit pop discret. */
  other() {
    note(520, { dur: 0.08, vol: 0.12, type: 'sine', to: 760 });
  },
  /** Raté : un son sourd qui descend. */
  wrong() {
    note(220, { dur: 0.18, vol: 0.22, type: 'square', to: 140 });
  },
  /** Presque : deux notes hésitantes. */
  close() {
    note(587, { dur: 0.1, vol: 0.18, type: 'triangle' });
    note(554, { at: 0.11, dur: 0.16, vol: 0.18, type: 'triangle' });
  },
  /** Carte retournée : la réponse. */
  flip() {
    swish({ dur: 0.18, vol: 0.3, freq: 3000 });
  },
  /** Petite fanfare : entracte et podium. */
  fanfare(big = false) {
    const notes = big ? [523, 659, 784, 1047, 784, 1047] : [523, 659, 784];
    notes.forEach((f, i) => {
      note(f, { at: i * 0.11, dur: 0.22, vol: 0.2, type: 'triangle' });
    });
  },
  /** Roulement de tambour avant le premier du podium. */
  drumroll(seconds = 1.8) {
    const hits = Math.round(seconds / 0.055);
    for (let i = 0; i < hits; i++) {
      const k = i / hits;
      note(110 + k * 30, { at: i * 0.055, dur: 0.07, vol: 0.05 + k * 0.12, type: 'triangle' });
      if (i % 2 === 0) swish({ at: i * 0.055, dur: 0.05, vol: 0.04 + k * 0.1, freq: 900 });
    }
  },
  /** Un joueur s'assoit à la table. */
  join() {
    note(660, { dur: 0.08, vol: 0.12, type: 'sine' });
    note(880, { at: 0.07, dur: 0.1, vol: 0.12, type: 'sine' });
  },
};

/** Bouton Son : coupe et remet le son, mémorisé sur l'appareil. */
export function setupSoundButton(button) {
  if (!button) return;
  const paint = () => {
    button.setAttribute('aria-pressed', String(on));
    button.title = on ? 'Couper le son' : 'Remettre le son';
    button.classList.toggle('sound--off', !on);
  };
  paint();
  button.addEventListener('click', () => {
    on = !on;
    try {
      localStorage.setItem(KEY, on ? 'on' : 'off');
    } catch {
      // Pas de stockage : le réglage vaut pour cette page.
    }
    paint();
    if (on) sound.other();
  });
}
