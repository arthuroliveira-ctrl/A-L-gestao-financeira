// Cria elementos sem innerHTML: texto do usuário nunca vira HTML.
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === false || value == null) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false));
  return node;
}

const ICONS = {
  home: ['M3 11.5 12 4l9 7.5', 'M5.5 10v10h13V10'],
  invest: ['M4 19V5M4 19h16', 'M8 15l4-4 3 3 5-6'],
  goal: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z'],
  user: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', 'M4.5 20.5a7.5 7.5 0 0 1 15 0'],
  plus: ['M12 5v14M5 12h14'],
  close: ['M6 6l12 12M18 6 6 18'],
  left: ['M14.5 6 8.5 12l6 6'],
  right: ['M9.5 6l6 6-6 6'],
  in: ['M12 4v12M7 11l5 5 5-5', 'M5 20h14'],
  out: ['M12 16V4M7 9l5-5 5 5', 'M5 20h14'],
  repeat: ['M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3', 'M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3'],
  moon: ['M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z'],
  sun: ['M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', 'M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19'],
};
const GOOGLE = [
  ['#4285F4', 'M22.5 12.3c0-.8-.1-1.5-.2-2.2H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.8h3.6c2-1.9 3.2-4.8 3.2-8.2Z'],
  ['#34A853', 'M12 23c3 0 5.5-1 7.3-2.6l-3.6-2.8a6.6 6.6 0 0 1-9.8-3.5H2.2V17A11 11 0 0 0 12 23Z'],
  ['#FBBC05', 'M5.9 14.1a6.6 6.6 0 0 1 0-4.2V7H2.2a11 11 0 0 0 0 10l3.7-2.9Z'],
  ['#EA4335', 'M12 5.4c1.6 0 3.1.6 4.2 1.6l3.2-3.1A11 11 0 0 0 2.2 7l3.7 2.9A6.6 6.6 0 0 1 12 5.4Z'],
];

// A marca: ele em índigo, ela em coral. Os ícones saem daqui (scripts/icons.mjs).
export const MARK = [
  ['indigo', 'M8.25 3a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2ZM2.75 11.4h11V29H9.25v-7h-2v7h-4.5Z'],
  ['coral', 'M22.75 5.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8ZM20.5 13.6h4.5L29.25 29h-13Z'],
];

function svg(size) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true' })) node.setAttribute(k, v);
  return node;
}
function path(d, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  for (const [k, v] of Object.entries({ d, ...attrs })) node.setAttribute(k, v);
  return node;
}

export function icon(name, size = 22) {
  const node = svg(size);
  node.append(...ICONS[name].map((d) => path(d, { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round' })));
  return node;
}

export function brandMark(size) {
  const node = svg(size);
  node.setAttribute('viewBox', '2 2 28 28');
  node.setAttribute('class', 'mark');
  node.append(...MARK.map(([color, d]) => path(d, { class: `mark-${color}` })));
  return node;
}

export function googleLogo() {
  const node = svg(20);
  node.append(...GOOGLE.map(([fill, d]) => path(d, { fill })));
  return node;
}
