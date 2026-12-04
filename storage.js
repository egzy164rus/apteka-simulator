import { SCREENS, STATUSES, clamp, createInitialState, rollbackDay, terminal } from './engine.js';

export const SAVE_KEY = 'apteka_save_v1';
const numberOr = (value, fallback, min, max = Infinity) =>
  typeof value === 'number' && Number.isFinite(value)
    ? clamp(Math.trunc(value), min, max) : fallback;
const statusOr = (value, fallback) => STATUSES.includes(value) ? value : fallback;

function validEntry(entry, scenarios) {
  const scenario = scenarios.find(item => item.id === entry?.scenarioId);
  const order = entry?.optionOrder;
  return Boolean(scenario && Array.isArray(order) &&
    order.length === scenario.options.length && new Set(order).size === order.length &&
    order.every(i => Number.isInteger(i) && i >= 0 && i < scenario.options.length));
}

export function normalizeSavedState(saved, scenarios) {
  const defaults = createInitialState();
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return defaults;
  const s = {
    ...defaults,
    screen: Object.hasOwn(SCREENS, saved.screen) ? saved.screen : defaults.screen,
    day: numberOr(saved.day, defaults.day, 1, 5),
    money: numberOr(saved.money, defaults.money, 0),
    reputation: numberOr(saved.reputation, defaults.reputation, 0, 100),
    attemptStatus: statusOr(saved.attemptStatus, defaults.attemptStatus),
    currentClientIndex: numberOr(saved.currentClientIndex, 1, 1, 5),
    currentDayStartMoney: numberOr(saved.currentDayStartMoney, defaults.money, 0),
    currentDayStartReputation: numberOr(saved.currentDayStartReputation, defaults.reputation, 0, 100),
    currentDayStartStatus: STATUSES.includes(saved.attemptStatus) &&
      ['idle', 'active'].includes(saved.currentDayStartStatus)
      ? saved.currentDayStartStatus : defaults.attemptStatus,
    dayInProgress: saved.dayInProgress === true,
    answerLocked: saved.answerLocked === true,
    dayCorrectAnswers: numberOr(saved.dayCorrectAnswers, 0, 0, 5),
    dayAnsweredCount: numberOr(saved.dayAnsweredCount, 0, 0, 5)
  };
  if (Array.isArray(saved.attemptPlan) && saved.attemptPlan.length === 5 &&
      saved.attemptPlan.every(day => Array.isArray(day) && day.length === 5 &&
        day.every(entry => validEntry(entry, scenarios)))) {
    s.attemptPlan = saved.attemptPlan.map(day => day.map(entry => ({
      scenarioId: entry.scenarioId, optionOrder: [...entry.optionOrder]
    })));
  }
  if (Array.isArray(saved.currentDayClients) && saved.currentDayClients.length === 5 &&
      saved.currentDayClients.every(entry => validEntry(entry, scenarios))) {
    s.currentDayClients = saved.currentDayClients.map(entry => ({
      scenarioId: entry.scenarioId, optionOrder: [...entry.optionOrder]
    }));
  }
  if (saved.daySummary && typeof saved.daySummary === 'object') {
    const summary = saved.daySummary;
    const served = numberOr(summary.served, 0, 0, 5);
    const correct = numberOr(summary.correct, 0, 0, served);
    s.daySummary = {
      day: numberOr(summary.day, s.day, 1, 5), served, correct,
      errors: served - correct, earned: numberOr(summary.earned, 0, 0),
      startReputation: numberOr(summary.startReputation, 25, 0, 100),
      endReputation: numberOr(summary.endReputation, s.reputation, 0, 100)
    };
  }
  const answer = saved.lastAnswer;
  const scenario = scenarios.find(item => item.id === answer?.scenarioId);
  if (scenario && Number.isInteger(answer.optionIndex) && scenario.options[answer.optionIndex]) {
    const correct = scenario.options[answer.optionIndex].correct === true;
    s.lastAnswer = {
      scenarioId: scenario.id, clientIndex: numberOr(answer.clientIndex, 1, 1, 5),
      optionIndex: answer.optionIndex, correct, moneyDelta: correct ? 100 : 0,
      reputationDelta: numberOr(answer.reputationDelta, 0, -10, 5)
    };
  }
  return s;
}

export function loadState(scenarios, storage) {
  try {
    const s = normalizeSavedState(JSON.parse((storage ?? globalThis.localStorage).getItem(SAVE_KEY)), scenarios);
    // Терминальный провал никогда не откатывается к началу дня.
    if (terminal(s)) return { ...s, screen: 'end', dayInProgress: false };
    if (s.dayInProgress) return rollbackDay(s);
    return { ...s, screen: 'home', selectedOptionIndex: null, answerLocked: false, lastAnswer: null };
  } catch {
    return createInitialState();
  }
}

export function saveState(state, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(SAVE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
