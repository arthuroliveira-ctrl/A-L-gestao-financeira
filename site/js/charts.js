// Chart.js só é baixado quando há gráfico. Sem ele, os números seguem na tela em texto.
import { h } from './ui.js';
import { formatMoney } from './money.js';

let library;
function loadLibrary() {
  library ??= new Promise((ok, fail) => {
    document.head.append(h('script', {
      src: 'https://cdn.jsdelivr.net/npm/chart.js@4.6.4/dist/chart.umd.min.js',
      integrity: 'sha384-QNblkbyxBIEDBeWMlGbRmPym07awAt0w3j/IL6gBfgQ85NJYarUUYonyyUpT8zPS',
      crossorigin: 'anonymous', onload: () => ok(window.Chart), onerror: () => { library = null; fail(new Error('Chart.js não carregou')); },
    }));
  });
  return library;
}

const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const live = new Set();

function chart(label, className, config) {
  const canvas = h('canvas', { role: 'img', 'aria-label': label });
  const box = h('div', { class: className }, canvas);
  const item = {
    canvas,
    draw(Chart) {
      item.chart?.destroy();
      Chart.defaults.font.family = 'Inter, system-ui, sans-serif';
      Chart.defaults.color = token('--muted');
      const { options, ...rest } = config();
      item.chart = new Chart(canvas, { ...rest, options: { animation: false, maintainAspectRatio: false, ...options } });
      canvas.dataset.ready = '';
    },
  };
  loadLibrary().then((Chart) => requestAnimationFrame(() => {
    for (const old of live) if (!old.canvas.isConnected) { old.chart?.destroy(); live.delete(old); }
    if (!canvas.isConnected) return;
    live.add(item);
    item.draw(Chart);
  })).catch((error) => { console.error(error); box.remove(); });
  return box;
}
addEventListener('al-tema', () => live.forEach((item) => window.Chart && item.canvas.isConnected && item.draw(window.Chart)));

const tooltip = (label) => ({ displayColors: false, padding: 10, callbacks: { label } });

export const categoryChart = (rows) => chart('Rosca de gastos por categoria. Os valores estão na lista.', 'chart-donut', () => ({
  type: 'doughnut',
  data: { labels: rows.map((r) => r.name), datasets: [{ data: rows.map((r) => r.total / 100), backgroundColor: rows.map((r) => token(`--cat-${r.slot}`)),
    borderColor: token('--surface'), borderWidth: rows.length > 1 ? 2 : 0 }] },
  options: { cutout: '64%', plugins: { legend: { display: false }, tooltip: tooltip((item) => formatMoney(rows[item.dataIndex].total)) } },
}));

const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
export const evolutionChart = (rows, labels) => chart('Barras de receitas e despesas dos últimos 6 meses. Os valores estão na tabela.', 'chart-bars', () => {
  const series = (label, key, color) => ({ label, data: rows.map((r) => r[key] / 100), backgroundColor: token(color),
    borderRadius: 4, maxBarThickness: 22, categoryPercentage: 0.7, barPercentage: 0.9 });
  return {
    type: 'bar',
    data: { labels, datasets: [series('Receitas', 'income', '--green'), series('Despesas', 'expense', '--control')] },
    options: {
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { grid: { display: false }, border: { color: token('--line') } },
        y: { beginAtZero: true, border: { display: false }, grid: { color: token('--line') }, ticks: { maxTicksLimit: 5, callback: (v) => compact.format(v) } },
      },
      plugins: { legend: { display: false }, tooltip: tooltip((item) => `${item.dataset.label}: ${formatMoney(Math.round(item.raw * 100))}`) },
    },
  };
});
