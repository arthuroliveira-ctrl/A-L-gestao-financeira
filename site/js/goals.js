// Andamento da meta. O mês atual fica separado para o plano saber se o aporte já foi feito.
import { addMonths, currentMonth, monthOf, monthsBetween } from './dates.js';
import { sum } from './summary.js';

export function goalStatus(goal, contributions, month = currentMonth()) {
  const before = goal.initial_cents + sum(contributions.filter((c) => monthOf(c.contributed_on) < month));
  const thisMonth = sum(contributions.filter((c) => monthOf(c.contributed_on) >= month));
  const saved = before + thisMonth;
  const start = monthOf(goal.start_on);
  const term = goal.term_months;
  return {
    saved, before, thisMonth,
    left: Math.max(0, goal.target_cents - saved),
    share: Math.min(1, saved / goal.target_cents),
    done: saved >= goal.target_cents,
    remaining: term ? term - monthsBetween(start, month) : null,
    deadline: term ? addMonths(start, term) : null,
  };
}

// Eu e Parceiro: as individuais da pessoa e as do casal. Nós: só as do casal.
export const goalsOf = (goals, { view, person }) => goals.filter((g) => g.couple_id || (view !== 'nos' && g.owner_id === person.id));
