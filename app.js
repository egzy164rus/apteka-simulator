import { SCENARIOS } from './data/scenarios.js';
import { SCREENS, transition, getScenario, getRank, terminal } from './engine.js';
import { loadState, saveState } from './storage.js';

let state = loadState(SCENARIOS);
let storageWarning = false;
const app = document.getElementById('app');
const EXIT_MESSAGE = 'Выйти? Этот день начнётся заново с показателями на его начало. Награды и изменения репутации за незавершённый день не сохранятся. Дополнительного штрафа нет';

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function button(text, action, secondary = false) {
  const element = node('button', text, secondary ? 'button secondary' : 'button');
  element.type = 'button';
  // Обработчик только отправляет событие: никаких расчётов показателей.
  element.addEventListener('click', () => dispatch(action));
  return element;
}

function stats() {
  const box = node('dl', undefined, 'stats');
  for (const [label, value, id] of [
    ['День', `${state.screen === 'end' && state.daySummary ? state.daySummary.day : state.day} / 5`, 'day'],
    ['Монеты', String(state.money), 'money'],
    ['Репутация', `${state.reputation} / 100`, 'reputation']
  ]) {
    const item = node('div');
    const number = node('dd', value);
    number.dataset.testid = id;
    item.append(node('dt', label), number);
    box.append(item);
  }
  return box;
}

function refs(scenario) {
  const details = node('details', undefined, 'refs');
  details.append(node('summary', 'Источники и редакции инструкций'));
  const list = node('ul');
  for (const ref of scenario.refs) {
    const item = node('li');
    const link = node('a', ref.drug);
    link.href = ref.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    item.append(link, node('p', `РУ: ${ref.ru}. Источник: ${ref.source}. Редакция инструкции: ${ref.edition}.`));
    list.append(item);
  }
  details.append(list);
  return details;
}

function answerDetails() {
  const scenario = getScenario(state, SCENARIOS);
  if (!scenario || !state.lastAnswer) return node('div');
  const box = node('div', undefined, 'answer-details');
  const chosen = scenario.options[state.lastAnswer.optionIndex];
  const correct = scenario.options.find(option => option.correct);
  box.append(
    node('p', `Ваш выбор: ${chosen.label}. ${chosen.text}`),
    node('p', `Правильный вариант: ${correct.label}. ${correct.text}`, 'correct-answer'),
    node('p', scenario.explanation, 'explanation'), refs(scenario)
  );
  return box;
}

function render(screenName, focusHeading = true) {
  document.title = `Аптека — ${SCREENS[screenName]}`;
  const shell = node('section', undefined, 'screen');
  const content = node('div', undefined, 'screen__content');
  const top = node('div', undefined, 'eyebrow');
  top.append(node('span', 'АПТЕКА'), node('span', 'ПРОГОН 3a'));
  const title = node('h1', SCREENS[screenName]);
  title.id = 'screen-title';
  title.tabIndex = -1;
  shell.setAttribute('aria-labelledby', title.id);
  content.append(top, title, stats());
  const card = node('div', undefined, 'card');
  const actions = node('div', undefined, 'actions');
  const scenario = getScenario(state, SCENARIOS);

  switch (screenName) {
    case 'home':
      card.append(node('p', 'Учебная игра. Не предназначена для подбора лечения реальным пациентам.', 'notice'));
      if (terminal(state)) {
        card.append(node('h2', state.attemptStatus === 'failed' ? 'Попытка завершена' : 'Учебная смена завершена'));
        card.append(node('p', getRank(state), 'rank'));
        card.append(node('p', 'Игровое звание, не профессиональная квалификация', 'muted'));
        actions.append(button('Начать заново', { type: 'RESTART' }));
      } else {
        card.append(node('h2', `День ${state.day} из 5`));
        card.append(node('p', 'Сегодня клиентов: 5'));
        card.append(node('p', 'В прогоне 3a используется только один сценарий. Остальной контент пока не добавлен.', 'muted'));
        actions.append(button('Начать день', { type: 'START_DAY' }));
      }
      break;
    case 'day':
      card.append(node('h2', `День ${state.day} из 5`), node('p', 'Сегодня клиентов: 5'));
      actions.append(button('Принять клиента', { type: 'ACCEPT_CLIENT' }));
      break;
    case 'client':
      card.append(
        node('p', `Клиент ${state.currentClientIndex} из 5`, 'muted'),
        node('h2', scenario.title),
        node('p', `${scenario.client.age} лет, ${scenario.client.weight} кг.`),
        node('p', scenario.client.complaint), node('p', scenario.client.context)
      );
      actions.append(button('Выбрать препарат', { type: 'OPEN_CHOICE' }));
      break;
    case 'choice': {
      card.append(node('h2', scenario.title),
        node('p', `${scenario.client.age} лет, ${scenario.client.weight} кг.`),
        node('p', scenario.client.complaint), node('p', scenario.client.context));
      const options = node('div', undefined, 'options');
      options.setAttribute('role', 'group');
      options.setAttribute('aria-label', 'Варианты ответа');
      const order = state.currentDayClients[state.currentClientIndex - 1].optionOrder;
      for (const index of order) {
        const option = scenario.options[index];
        const optionButton = button(`${option.label}. ${option.text}`, { type: 'SELECT_OPTION', index }, true);
        optionButton.classList.add('option');
        optionButton.dataset.optionIndex = String(index);
        optionButton.setAttribute('aria-pressed', String(state.selectedOptionIndex === index));
        options.append(optionButton);
      }
      card.append(options);
      const check = button('Проверить', { type: 'CHECK_ANSWER' });
      check.disabled = state.selectedOptionIndex === null || state.answerLocked;
      actions.append(check, button('К карточке клиента', { type: 'VIEW_CLIENT' }, true));
      break;
    }
    case 'result': {
      const answer = state.lastAnswer;
      card.append(node('h2', answer.correct ? 'Подходит' : 'Не подходит', answer.correct ? 'success' : 'error'));
      card.append(node('p', answer.correct ? 'Верно. +100 монет, +5 репутации' : 'Есть ошибка. −10 репутации. Разберём причину'));
      if (answer.correct && answer.reputationDelta < 5) {
        card.append(node('p', 'Репутация ограничена потолком 100.', 'muted'));
      }
      card.append(answerDetails());
      actions.append(state.currentClientIndex === 5
        ? button('Завершить день', { type: 'FINISH_DAY' })
        : button('Следующий клиент', { type: 'NEXT_CLIENT' }));
      break;
    }
    case 'end': {
      const summary = state.daySummary;
      card.append(node('h2', state.attemptStatus === 'failed' ? 'Попытка завершена: репутация достигла нуля'
        : state.attemptStatus === 'won' ? 'Учебная смена завершена' : `День ${summary.day} завершён`));
      if (summary) {
        card.append(node('p', `Обслужено: ${summary.served} из 5. Верно: ${summary.correct}. Ошибок: ${summary.errors}.`),
          node('p', `Заработано за день: ${summary.earned} монет.`),
          node('p', `Репутация за день: ${summary.startReputation} → ${summary.endReputation}.`));
      }
      if (state.attemptStatus === 'failed') {
        card.append(node('p', 'Оставшиеся клиенты этого дня не обслуживаются.'), answerDetails());
      }
      if (terminal(state)) {
        card.append(node('p', getRank(state), 'rank'),
          node('p', 'Игровое звание, не профессиональная квалификация', 'muted'));
      }
      actions.append(button('На главный экран', { type: 'GO_HOME' }));
      break;
    }
  }
  if (state.dayInProgress) actions.append(button('На главный экран', { type: 'EXIT_DAY' }, true));
  content.append(card, actions);
  if (storageWarning) content.append(node('p', 'Не удалось записать сохранение. Прогресс может быть потерян при закрытии приложения.', 'error'));
  shell.append(content);
  const activeOption = document.activeElement?.dataset.optionIndex;
  app.replaceChildren(shell);
  if (focusHeading) {
    title.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  } else if (activeOption !== undefined) {
    app.querySelector(`[data-option-index="${activeOption}"]`)?.focus({ preventScroll: true });
  }
}

function updateUrl(push) {
  const hash = `#${state.screen}`;
  if (location.hash === hash && history.state?.aptekaRoute) return;
  try {
    if (push && location.hash !== hash) history.pushState({ aptekaRoute: true }, '', hash);
    else history.replaceState({ aptekaRoute: true }, '', hash);
  } catch {
    // WebKit ограничивает частоту History API; это не должно останавливать движок.
    // При следующем обычном переходе URL снова синхронизируется.
  }
}

function dispatch(action, fromHistory = false) {
  if (action.type === 'REQUEST_SCREEN' && action.screen === 'home' && state.dayInProgress) {
    action = { type: 'EXIT_DAY' };
  }
  if (action.type === 'EXIT_DAY' && state.dayInProgress && !window.confirm(EXIT_MESSAGE)) {
    updateUrl(false);
    return;
  }
  if (action.type === 'RESTART' && !window.confirm('Начать заново? Результаты текущей попытки будут сброшены.')) return;
  if (action.type === 'RESTART' || (action.type === 'START_DAY' && !state.attemptPlan.length)) {
    // Источник случайности расположен на границе приложения, не в чистом движке.
    action = { ...action, entropy: Array.from({ length: 128 }, () => Math.random()) };
  }
  const previous = state;
  state = transition(state, action, SCENARIOS);
  if (state !== previous) {
    // Чекпоинт начала дня нужен для восстановления снимка и порядка вариантов.
    // Ответы не пишутся в storage; исключение — немедленный терминальный провал.
    const becameFailed = previous.attemptStatus !== 'failed' && state.attemptStatus === 'failed';
    if (['START_DAY', 'FINISH_DAY', 'EXIT_DAY', 'RESTART'].includes(action.type) || becameFailed) {
      storageWarning = !saveState(state);
    }
  }
  updateUrl(!fromHistory);
  render(state.screen, previous.screen !== state.screen);
}

function syncHistory() {
  if (history.state?.aptekaGuard) history.pushState({ aptekaRoute: true }, '', '#home');
  dispatch({ type: 'REQUEST_SCREEN', screen: location.hash.slice(1) || 'home' }, true);
}

// При запуске hash не восстанавливает незавершённый ответ: решение принимает loadState.
if (!history.state?.aptekaRoute && !history.state?.aptekaGuard) {
  history.replaceState({ aptekaGuard: true }, '', '#home');
  history.pushState({ aptekaRoute: true }, '', `#${state.screen}`);
} else if (history.state?.aptekaGuard) {
  history.pushState({ aptekaRoute: true }, '', `#${state.screen}`);
} else updateUrl(false);
window.addEventListener('popstate', syncHistory);
window.addEventListener('hashchange', syncHistory);
// Возврат страницы из BFCache также считается новым открытием, а не продолжением дня.
window.addEventListener('pageshow', event => {
  if (event.persisted) {
    state = loadState(SCENARIOS);
    updateUrl(false);
    render(state.screen);
  }
});
render(state.screen);

window.addEventListener('load', () => {
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('./service-worker.js').catch(() => {});
  }
});
