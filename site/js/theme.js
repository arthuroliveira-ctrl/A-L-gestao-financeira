import { h, icon } from './ui.js';

const root = document.documentElement;

export function themeButton() {
  const button = h('button', { type: 'button', class: 'icon-button', onclick: () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('al-tema', root.dataset.theme); } catch { /* vale só nesta visita */ }
    paint();
    window.paintThemeColor();
    dispatchEvent(new Event('al-tema')); // os gráficos releem as cores
  } });
  const paint = () => {
    const dark = root.dataset.theme === 'dark';
    const label = dark ? 'Usar tema claro' : 'Usar tema escuro';
    button.setAttribute('aria-label', label);
    button.title = label;
    button.replaceChildren(icon(dark ? 'sun' : 'moon'));
  };
  paint();
  return button;
}
