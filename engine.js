// Чистые функции: без DOM, хранилища, Math.random и сетевых запросов.
export const SCREENS = {
  home: 'Главный экран', day: 'Экран дня', client: 'Карточка клиента',
  choice: 'Выбор препарата', result: 'Результат', end: 'Конец дня / конец игры'
};
export const STATUSES = ['idle', 'active', 'won', 'failed'];
export const terminal = s => ['won', 'failed'].includes(s.attemptStatus);
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function createInitialState() {
  return {
    screen: 'home', day: 1, money: 0, reputation: 25, attemptStatus: 'idle',
    currentClientIndex: 1, currentDayClients: [], attemptPlan: [],
    currentDayStartMoney: 0, currentDayStartReputation: 25,
    currentDayStartStatus: 'idle', dayInProgress: false,
    selectedOptionIndex: null, answerLocked: false, lastAnswer: null,
    dayCorrectAnswers: 0, dayAnsweredCount: 0, daySummary: null
  };
}

// Одни и те же входные данные и entropy дают один и тот же план.
export function createPlan(scenarios, entropy) {
  let cursor = 0;
  function shuffled(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const value = entropy[cursor++];
      if (!Number.isFinite(value) || value < 0 || value >= 1) {
        throw new Error('Недостаточно корректных значений entropy');
      }
      const j = Math.floor(value * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
  // Только для 3a: пять экземпляров одного сценария в каждом дне.
  const scenario = scenarios[0];
  return Array.from({ length: 5 }, () => shuffled(
    Array.from({ length: 5 }, () => ({
      scenarioId: scenario.id,
      optionOrder: shuffled(scenario.options.map((_, i) => i))
    }))
  ));
}

export function rollbackDay(s) {
  if (!s.dayInProgress || terminal(s)) return s;
  return {
    ...s, screen: 'home', money: s.currentDayStartMoney,
    reputation: s.currentDayStartReputation,
    attemptStatus: s.currentDayStartStatus,
    currentClientIndex: 1, currentDayClients: [], dayInProgress: false,
    selectedOptionIndex: null, answerLocked: false, lastAnswer: null,
    dayCorrectAnswers: 0, dayAnsweredCount: 0, daySummary: null
  };
}

export function getScenario(s, scenarios) {
  const entry = s.currentDayClients[s.currentClientIndex - 1];
  return scenarios.find(item => item.id === entry?.scenarioId) || null;
}

export function getRank(s) {
  if (s.attemptStatus !== 'won') return 'Стажёр';
  if (s.money >= 2200 && s.reputation >= 70) return 'Провизор';
  if (s.money >= 1800 && s.reputation >= 40) return 'Фармацевт';
  return 'Стажёр';
}

function summarize(s) {
  return {
    day: s.day, served: s.dayAnsweredCount, correct: s.dayCorrectAnswers,
    errors: s.dayAnsweredCount - s.dayCorrectAnswers,
    earned: s.money - s.currentDayStartMoney,
    startReputation: s.currentDayStartReputation, endReputation: s.reputation
  };
}

export function checkAnswer(s, scenarios) {
  if (s.screen !== 'choice' || !s.dayInProgress || s.answerLocked || terminal(s)) return s;
  const scenario = getScenario(s, scenarios);
  const option = scenario?.options[s.selectedOptionIndex];
  if (!option) return s;
  const correct = option.correct === true;
  const reputation = clamp(s.reputation + (correct ? 5 : -10), 0, 100);
  const next = {
    ...s, money: s.money + (correct ? 100 : 0), reputation,
    answerLocked: true, screen: 'result',
    dayCorrectAnswers: s.dayCorrectAnswers + Number(correct),
    dayAnsweredCount: s.dayAnsweredCount + 1,
    lastAnswer: {
      scenarioId: scenario.id, clientIndex: s.currentClientIndex,
      optionIndex: s.selectedOptionIndex, correct,
      moneyDelta: correct ? 100 : 0,
      reputationDelta: reputation - s.reputation
    }
  };
  if (reputation === 0) {
    return {
      ...next, screen: 'end', attemptStatus: 'failed', dayInProgress: false,
      daySummary: summarize(next)
    };
  }
  return next;
}

export function transition(s, action, scenarios) {
  switch (action.type) {
    case 'RESTART':
      return { ...createInitialState(), attemptPlan: createPlan(scenarios, action.entropy) };
    case 'START_DAY': {
      if (s.screen !== 'home' || terminal(s) || s.dayInProgress) return s;
      const plan = s.attemptPlan.length ? s.attemptPlan : createPlan(scenarios, action.entropy);
      return {
        ...s, screen: 'day', attemptStatus: 'active', attemptPlan: plan,
        currentDayStartMoney: s.money, currentDayStartReputation: s.reputation,
        currentDayStartStatus: s.attemptStatus,
        currentDayClients: plan[s.day - 1], currentClientIndex: 1,
        dayInProgress: true, selectedOptionIndex: null, answerLocked: false,
        lastAnswer: null, dayCorrectAnswers: 0, dayAnsweredCount: 0, daySummary: null
      };
    }
    case 'ACCEPT_CLIENT':
      return s.screen === 'day' && s.dayInProgress && !s.answerLocked
        ? { ...s, screen: 'client' } : s;
    case 'OPEN_CHOICE':
      return s.screen === 'client' && s.dayInProgress && !s.answerLocked
        ? { ...s, screen: 'choice' } : s;
    case 'VIEW_CLIENT':
      return s.screen === 'choice' && !s.answerLocked ? { ...s, screen: 'client' } : s;
    case 'SELECT_OPTION': {
      if (s.screen !== 'choice' || s.answerLocked || !s.dayInProgress) return s;
      const scenario = getScenario(s, scenarios);
      return Number.isInteger(action.index) && scenario?.options[action.index]
        ? { ...s, selectedOptionIndex: action.index } : s;
    }
    case 'CHECK_ANSWER':
      return checkAnswer(s, scenarios);
    case 'NEXT_CLIENT':
      if (s.screen !== 'result' || !s.dayInProgress || !s.answerLocked ||
          s.currentClientIndex >= 5 || terminal(s)) return s;
      return {
        ...s, screen: 'client', currentClientIndex: s.currentClientIndex + 1,
        selectedOptionIndex: null, answerLocked: false, lastAnswer: null
      };
    case 'FINISH_DAY': {
      if (s.screen !== 'result' || !s.dayInProgress || !s.answerLocked ||
          s.currentClientIndex !== 5 || terminal(s)) return s;
      const status = s.day === 5 ? 'won' : 'active';
      return {
        ...s, screen: 'end', day: Math.min(5, s.day + 1), attemptStatus: status,
        daySummary: summarize(s), dayInProgress: false,
        currentClientIndex: 1, currentDayClients: [],
        currentDayStartMoney: s.money, currentDayStartReputation: s.reputation,
        currentDayStartStatus: status,
        selectedOptionIndex: null, answerLocked: false, lastAnswer: null,
        dayCorrectAnswers: 0, dayAnsweredCount: 0
      };
    }
    case 'EXIT_DAY':
      return rollbackDay(s);
    case 'GO_HOME':
      return !s.dayInProgress ? { ...s, screen: 'home' } : s;
    case 'REQUEST_SCREEN': {
      const target = action.screen;
      if (target === s.screen) return s;
      if (!s.dayInProgress) {
        if (target === 'home') return { ...s, screen: 'home' };
        if (target === 'end' && (terminal(s) || s.daySummary)) return { ...s, screen: 'end' };
        return s;
      }
      // Возврат к уже проверенному ответу не открывает выбор повторно.
      if (s.answerLocked) return target === 'result' ? { ...s, screen: 'result' } : s;
      if (['day', 'client', 'choice'].includes(target)) return { ...s, screen: target };
      return s;
    }
    default:
      return s;
  }
}
