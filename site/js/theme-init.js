// Roda antes do CSS pintar a tela, para não piscar o tema errado.
(() => {
  let saved = null;
  try { saved = localStorage.getItem('al-tema'); } catch { /* armazenamento bloqueado */ }
  const system = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = saved === 'dark' || saved === 'light' ? saved : system;
})();
