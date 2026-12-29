// Pinta também a barra do navegador com o fundo do tema.
window.paintThemeColor = () => {
  const dark = document.documentElement.dataset.theme === 'dark';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#141416' : '#f2f6f3';
};
// Roda antes do CSS pintar a tela, para não piscar o tema errado.
(() => {
  let saved = null;
  try { saved = localStorage.getItem('al-tema'); } catch { /* armazenamento bloqueado */ }
  const system = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = saved === 'dark' || saved === 'light' ? saved : system;
  window.paintThemeColor();
})();
