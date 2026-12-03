/**
 * Chaque thème est une famille de cartes : une couleur et un pictogramme.
 * La couleur n'est jamais seule à porter l'information : le nom et le pictogramme l'accompagnent.
 */
export const THEME_LOOK = {
  geographie: {
    color: '#72b8ff',
    icon: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.5 3 3.5 15 0 18M12 3c-3.5 3-3.5 15 0 18"/>',
  },
  histoire: {
    color: '#e8c27a',
    icon: '<path d="M6 3h12M6 21h12M7.5 3c0 6 9 6 9 9s-9 3-9 9M16.5 3c0 6-9 6-9 9s9 3 9 9"/>',
  },
  sciences: {
    color: '#6fd8e0',
    icon: '<path d="M9 3h6M10 3v6l-5.6 9.6A1.6 1.6 0 0 0 5.8 21h12.4a1.6 1.6 0 0 0 1.4-2.4L14 9V3"/><path d="M7.5 15h9"/>',
  },
  cinema: {
    color: '#ff8f7d',
    icon: '<rect x="3" y="10" width="18" height="11" rx="1.5"/><path d="M3.5 10 5 4.5l15.5 1.5-1 4M9 5l-1.5 5M14 5.5l-1.5 4.5"/>',
  },
  musique: {
    color: '#e79ae0',
    icon: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  },
  sport: {
    color: '#c4e46c',
    icon: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18M5.8 5.8c3.2 3.2 3.2 9.2 0 12.4M18.2 5.8c-3.2 3.2-3.2 9.2 0 12.4"/>',
  },
  'jeux-video': {
    color: '#9ea6ff',
    icon: '<path d="M7 8h10a4 4 0 0 1 4 4v3a3 3 0 0 1-5.4 1.8L14.5 15h-5l-1.1 1.8A3 3 0 0 1 3 15v-3a4 4 0 0 1 4-4z"/><path d="M8 10.5v3M6.5 12h3M15.5 11h.01M17.5 13h.01"/>',
  },
  internet: {
    color: '#6fe0b5',
    icon: '<path d="M5 3l13 7.5-5.5 1.6L10 18z"/><path d="M13 13l5 5"/>',
  },
  langue: {
    color: '#f5c6a5',
    icon: '<path d="M4 5h16v11H10l-5 4v-4H4z"/><path d="M9 9.5l-1.5 1.5L9 12.5M15 9.5l1.5 1.5-1.5 1.5"/>',
  },
  gastronomie: {
    color: '#ffad66',
    icon: '<path d="M6 3v6a2 2 0 0 0 4 0V3M8 11v10M17 21V3c-2 0-3.5 3-3.5 8H17"/>',
  },
  art: {
    color: '#ff9fc0',
    icon: '<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2s-1-1.5-1-2.5 1-1.5 2-1.5h2a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7" r="1"/><circle cx="15.5" cy="8" r="1"/>',
  },
  wr308d: {
    color: '#7fd1d8',
    icon: '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M10 8.5l5 2.5-5 2.5zM8 21h8"/>',
  },
  ardennes: {
    color: '#8fcf8f',
    icon: '<path d="M12 3l5.5 7H15l4 6H5l4-6H6.5z"/><path d="M12 16v5"/>',
  },
  streaming: {
    color: '#bf9bff',
    icon: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M10 8l5 2.5-5 2.5zM8 21h8"/>',
  },
  animaux: {
    color: '#d7b97c',
    icon: '<circle cx="5.5" cy="10" r="2"/><circle cx="9.5" cy="5.5" r="2"/><circle cx="14.5" cy="5.5" r="2"/><circle cx="18.5" cy="10" r="2"/><path d="M12 12c-3 0-6 4-6 6.5S8.5 21 12 19.5 18 21 18 18.5 15 12 12 12z"/>',
  },
  marques: {
    color: '#f0e08a',
    icon: '<path d="M3 12V3h9l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  },
  monuments: {
    color: '#d6cbb8',
    icon: '<path d="M3 9h18L12 3zM4 21h16M6 18h12M7 9v9M10.3 9v9M13.7 9v9M17 9v9"/>',
  },
  france: {
    color: '#7fa7e8',
    icon: '<path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z"/><circle cx="12" cy="12" r="1.6"/>',
  },
  mythologie: {
    color: '#e6b85c',
    icon: '<path d="M13 2 6 13h5l-1 9 8-12h-5z"/>',
  },
  espace: {
    color: '#a9b8ff',
    icon: '<circle cx="12" cy="12" r="5"/><path d="M3.5 15.5c-1.5 2.5 1 3.5 5.5 2.2 4.4-1.3 9.4-4.6 11-7.4 1.4-2.5-.9-3.4-5-2.4"/>',
  },
  corps: {
    color: '#ff8fa3',
    icon: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/><path d="M6 12h3l1.5-2.5 2 5 1.5-2.5H18"/>',
  },
  inventions: {
    color: '#f2d06b',
    icon: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  },
  bd: {
    color: '#ffb48a',
    icon: '<path d="M4 4h16v11H11l-5 4v-4H4z"/><path d="M8 8.5h8M8 11.5h5"/>',
  },
  transports: {
    color: '#9fd3c7',
    icon: '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M8 21l1.5-4M16 21l-1.5-4"/><circle cx="8.5" cy="14" r=".8"/><circle cx="15.5" cy="14" r=".8"/>',
  },
  nature: {
    color: '#8fd18a',
    icon: '<path d="M5 20c0-8 5-14 15-15-1 10-7 15-15 15z"/><path d="M5 20l7-7"/>',
  },
  jeux: {
    color: '#f29b8f',
    icon: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2"/><circle cx="15" cy="15" r="1.2"/><circle cx="15" cy="9" r="1.2"/><circle cx="9" cy="15" r="1.2"/>',
  },
  fetes: {
    color: '#ffcf6e',
    icon: '<path d="M4 20l5-14 9 9z"/><path d="M14 4l1 2M19 6l-2 1M20 11l-2-.5"/>',
  },
  langues: {
    color: '#9cc4ff',
    icon: '<circle cx="12" cy="12" r="9"/><path d="M8 9h8M12 7v2M9.5 9c0 3 2 5.5 5 7M14.5 9c-.5 3-2.5 5.5-5.5 7"/>',
  },
  maths: {
    color: '#c9a7ff',
    icon: '<path d="M5 7h5M7.5 4.5v5M14 7h5M5 16.5l4 4M9 16.5l-4 4M14 16h5M14 19h5"/>',
  },
  philo: {
    color: '#d9c2a0',
    icon: '<path d="M7 21h10M9 21V9M15 21V9M6 9h12l-6-5z"/>',
  },
  religions: {
    color: '#b8d4e8',
    icon: '<path d="M12 3v18M7 8h10"/><circle cx="12" cy="17" r="2"/>',
  },
  mode: {
    color: '#ff9ed2',
    icon: '<path d="M9 3l3 3 3-3 5 3-2 4-2-1v12H8V9l-2 1-2-4z"/>',
  },
  regions: {
    color: '#f7b2c4',
    icon: '<path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>',
  },
  pays: {
    color: '#5fc4f0',
    icon: '<path d="M5 21V3M5 4c3-1.5 5 1.5 8 0s5-1 6 0v8c-1-1-3-1.5-6 0s-5-1.5-8 0"/>',
  },
};

/** Pictogramme d'un thème, décoratif (le nom du thème est toujours écrit à côté). */
export function themeIcon(theme, className = 'glyph') {
  const look = THEME_LOOK[theme];
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  // Contenu statique défini ci-dessus, jamais une donnée venue du réseau.
  svg.innerHTML = look ? look.icon : '';
  return svg;
}

export function themeColor(theme) {
  return THEME_LOOK[theme]?.color ?? '#f6efe2';
}
