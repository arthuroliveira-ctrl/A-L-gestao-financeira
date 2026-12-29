// Regras financeiras do plano da meta. Taxas NÃO ficam aqui: vêm da tabela `rates`.

// IR regressivo sobre o rendimento, pela idade de cada aporte em dias corridos.
export const INCOME_TAX = [
  { upToDays: 180, rate: 0.225 },
  { upToDays: 360, rate: 0.2 },
  { upToDays: 720, rate: 0.175 },
  { upToDays: Infinity, rate: 0.15 },
];
export const DAYS_PER_MONTH = 30; // conservador: arredonda a idade para baixo

// Códigos das séries do Banco Central (SGS).
export const SERIES = { selic: 432, cdi: 4389, ipca: 13522, savings: 195 };

// `liquid`: dá para resgatar a qualquer momento. Isentos para pessoa física: poupança e LCI/LCA.
export const PRODUCTS = [
  { id: 'poupanca', name: 'Poupança', source: 'savings', taxed: false, liquid: true },
  { id: 'tesouro_selic', name: 'Tesouro Selic', source: 'selic', taxed: true, liquid: true },
  { id: 'cdb', name: 'CDB 100% do CDI', source: 'cdi', cdi: 100, taxed: true, liquid: true },
  { id: 'lci_lca', name: 'LCI ou LCA', source: 'cdi', cdi: 'custom', taxed: false, liquid: false },
];
export const DEFAULT_LCI_PERCENT = 90; // ponto de partida editável na tela, não uma taxa de mercado
export const MIN_MONTHS_WITHOUT_LIQUIDITY = 12; // abaixo disso, a carência da LCI/LCA atrapalha
export const MAX_MONTHS = 1200;
export const STALE_RATE_DAYS = 3;
export const REVIEW_EVERY_MONTHS = 3;
