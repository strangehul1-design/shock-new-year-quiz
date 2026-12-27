const app = document.querySelector("#app");
const view = new URLSearchParams(location.search).get("view") === "host" ? "host" : "screen";
const API_BASE = location.hostname.endsWith("github.io")
  || new URLSearchParams(location.search).get("api") === "remote"
  ? "https://shock-new-year-quiz-api.asiyatort.workers.dev"
  : "";
const REMOTE = API_BASE.length > 0;
let hostToken = sessionStorage.getItem("shock-host-token") || "";
let needsAuth = false;
let socket = null;
let state;
let connected = false;
let busy = false;
let revealAnswers = false;
let selectedTeam = "team-1";
let customAmount = 50000;

const money = (value) => `${new Intl.NumberFormat("ru-RU").format(value)} КР`;
const timeText = (seconds) => {
  const safe = Math.max(0, seconds);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return [h, m, s].map((part) => String(part).padStart(2, "0")).join(":");
};
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));

async function post(action) {
  if (busy) return;
  busy = true;
  try {
    const response = await fetch(`${API_BASE}/api/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...action, token: hostToken }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Не удалось выполнить действие");
    state = result.state;
    render();
  } catch (error) {
    window.alert(error.message);
  } finally {
    busy = false;
  }
}

function leaderIds() {
  const best = Math.max(...state.teams.map((team) => team.balance));
  const top = state.teams.filter((team) => team.balance === best);
  return top.length === 1 ? [top[0].id] : [];
}

function timerRemaining() {
  if (!state.timer.running || !state.timer.startedAt) return state.timer.remaining;
  const elapsed = Math.floor((Date.now() - state.timer.startedAt) / 1000);
  return Math.max(0, state.timer.remaining - elapsed);
}

function activeTask() {
  return state.tasks.find((task) => task.id === state.activeTask) || state.tasks[0];
}

function activeSlide() {
  const task = activeTask();
  return (task.slides && task.slides[state.slide]) || task.slides?.[0] || {};
}

function slideShopItems() {
  const slide = activeSlide();
  if (!slide.shop?.length) return [];
  return state.shopItems.filter((item) => slide.shop.includes(item.id));
}

function musicCellFor(n) {
  return (state.musicCells || []).find((cell) => cell.n === n);
}

function musicActiveMarkup(cell, board, host) {
  const label = cell.kind === "song"
    ? "♪ Угадайте песню"
    : cell.kind === "movie"
      ? "Назовите фильм по кадру"
      : "Денежный бонус";
  let body = "";
  if (cell.kind === "song") {
    body = `${host ? "" : `<div class="music-playing">♪ фрагмент играет</div>`}
      <div class="music-riddles">${(cell.riddles || []).map((riddle) => `<span>${escapeHtml(riddle)}</span>`).join("<i>+</i>")}</div>`;
  } else if (cell.kind === "movie") {
    body = `<img class="music-frame" src="${cell.image}" alt="Кадр из новогоднего фильма">`;
  } else {
    body = `<div class="music-bonus">+${money(cell.amount)}</div>`;
  }
  const answer = cell.answer && (host || board.reveal)
    ? `<div class="music-answer">${escapeHtml(cell.answer)}</div>`
    : "";
  return `<div class="music-active">
    <span class="eyebrow">КЛЕТКА ${cell.n} · ${escapeHtml(label)}</span>
    ${body}
    ${answer}
  </div>`;
}

function musicBoardMarkup(host) {
  const board = state.music || { opened: [], active: null, reveal: false };
  if (board.active !== null) {
    const cell = musicCellFor(board.active);
    if (cell) return musicActiveMarkup(cell, board, host);
  }
  return `<div class="music-board ${host ? "music-board-host" : ""}">${(state.musicCells || []).map((cell) => {
    const opened = board.opened.includes(cell.n);
    const icon = !opened ? cell.n : cell.kind === "song" ? "♪" : cell.kind === "movie" ? "★" : "+";
    const tag = host ? "button" : "div";
    const attrs = host
      ? `data-action="music-open" data-cell="${cell.n}" ${opened ? "disabled" : ""}`
      : "";
    return `<${tag} class="music-cell ${opened ? `cell-opened cell-${cell.kind}` : ""}" ${attrs}><span>${icon}</span></${tag}>`;
  }).join("")}</div>`;
}

function taskLabel(task) {
  return task.number ? `Испытание ${task.number} · ${task.title}` : task.title;
}

function taskMarkup(task, host = false) {
  const slide = activeSlide();
  const image = slide.image ? `<img class="task-image" src="${slide.image}" alt="">` : "";
  const payouts = slide.payouts?.length
    ? `<div class="payouts">${slide.payouts.map((entry) => `<div class="payout">
        <span>${escapeHtml(entry.place)}</span><b>${escapeHtml(entry.amount)}</b>
      </div>`).join("")}</div>`
    : "";
  const details = slide.items?.length
    ? `<div class="riddle-grid">${slide.items.map((item, index) => `<article class="riddle">
        <span class="riddle-index">0${index + 1}</span><div>${escapeHtml(item)}</div>
      </article>`).join("")}</div>`
    : slide.description
      ? `<p class="task-description">${escapeHtml(slide.description)}</p>`
      : "";
  const hidden = host && task.answers?.length
    ? `<section class="answers ${revealAnswers ? "answers-open" : ""}">
        <button class="text-button" data-action="toggle-answers">${revealAnswers ? "Скрыть ответы" : "Показать ответы ведущему"}</button>
        ${revealAnswers ? `<ol>${task.answers.map((answer) => `<li>${escapeHtml(answer)}</li>`).join("")}</ol>
          <strong class="answer-code">Код: ${escapeHtml(task.answerCode)}</strong>` : ""}
      </section>`
    : "";
  const heading = host
    ? `<div class="task-heading">
    <span class="eyebrow">${escapeHtml(task.kicker)}</span>
    ${task.number ? `<span class="task-number">Слайд ${task.number}.${state.slide}</span>` : ""}
  </div>`
    : "";
  return `${heading}
  ${image}
  <h2>${escapeHtml(task.title)}</h2>
  ${details}
  ${payouts}
  ${slide.rules?.length ? `<ul class="rules">${slide.rules.map((rule) => `<li>${escapeHtml(rule)}</li>`).join("")}</ul>` : ""}
  ${hidden}`;
}

function header() {
  const task = state ? activeTask() : null;
  const center = view === "screen" && task
    ? `<div class="now-playing">${escapeHtml(taskLabel(task))}</div>`
    : `<div class="connection"><span class="connection-dot ${connected ? "is-live" : ""}"></span>${connected ? "СИНХРОНИЗИРОВАНО" : "ПОДКЛЮЧЕНИЕ…"}</div>`;
  return `<header class="topbar">
    <a class="brand" href="./" aria-label="Экран игры">
      <span class="brand-mark">Ш</span><span>ШОК<span class="brand-sub">НОВОГОДНИЙ КВИЗ</span></span>
    </a>
    ${center}
    <a class="mode-link" href="${view === "host" ? "./?view=screen" : "./?view=host"}">${view === "host" ? "ЭКРАН ↗" : "ПУЛЬТ ↗"}</a>
  </header>`;
}

let rouletteLocal = { key: 0, phase: "idle", timers: [] };

let audio = null;
let audioSrc = null;
let soundBlocked = false;

function stopAudio() {
  if (audio) {
    audio.pause();
    audio = null;
  }
  audioSrc = null;
}

function syncAudio() {
  if (view !== "screen" || !state) {
    stopAudio();
    return;
  }
  const task = activeTask();
  const slide = activeSlide();
  const board = state.music;
  let src = null;
  if (task.id === "music" && slide.board && board && board.active !== null) {
    const cell = musicCellFor(board.active);
    if (cell?.kind === "song" && cell.audio) src = cell.audio;
  }
  if (src === audioSrc) return;
  stopAudio();
  if (!src) {
    if (soundBlocked) {
      soundBlocked = false;
      render();
    }
    return;
  }
  audio = new Audio(src);
  audio.loop = true;
  audioSrc = src;
  audio.play()
    .then(() => {
      if (soundBlocked) {
        soundBlocked = false;
        render();
      }
    })
    .catch(() => {
      if (!soundBlocked) {
        soundBlocked = true;
        render();
      }
    });
}

function rouletteToIdle() {
  rouletteLocal.phase = "idle";
  render();
}

function roulettePhase() {
  const r = state.roulette;
  const key = r ? r.at : 0;
  if (key !== rouletteLocal.key) {
    rouletteLocal.timers.forEach(clearTimeout);
    rouletteLocal.timers = [];
    rouletteLocal.key = key;
    rouletteLocal.phase = !r ? "idle" : r.outcome ? "result" : "spin";
    if (rouletteLocal.phase === "result") {
      rouletteLocal.timers.push(setTimeout(rouletteToIdle, 3000));
    }
  } else if (r && rouletteLocal.phase === "spin" && r.outcome) {
    rouletteLocal.phase = "result";
    rouletteLocal.timers.push(setTimeout(rouletteToIdle, 3000));
  }
  return rouletteLocal.phase;
}

function rouletteBanner() {
  if (state.activeTask !== "bag") return "";
  const r = state.roulette;
  const phase = roulettePhase();
  if (phase === "spin" && r) {
    return `<div class="roulette-banner roulette-spinning" style="--team:${r.teamColor}">
      <div class="roulette-wheel"></div>
      <div class="roulette-info">
        <span class="roulette-team">${escapeHtml(r.teamName)}</span>
        <strong>Рулетка крутится…</strong>
        <small>ставка ${money(r.amount)}</small>
      </div>
    </div>`;
  }
  if (phase === "result" && r) {
    const text = r.outcome === "double"
      ? `Ставка удвоена · +${money(r.amount)}`
      : r.outcome === "burn"
        ? `Ставка сгорела · −${money(r.amount)}`
        : "Персональный подарок!";
    return `<div class="roulette-banner roulette-${r.outcome}" style="--team:${r.teamColor}">
      <div class="roulette-wheel roulette-wheel-stopped"></div>
      <div class="roulette-info">
        <span class="roulette-team">${escapeHtml(r.teamName)}</span>
        <strong>${escapeHtml(text)}</strong>
      </div>
    </div>`;
  }
  return `<div class="roulette-banner roulette-idle">
    <div class="roulette-wheel roulette-wheel-slow"></div>
    <div class="roulette-info">
      <span class="roulette-team">Раунд 1</span>
      <strong>Рулетка</strong>
      <small>30% удвоение · 50% ставка сгорит · 20% подарок</small>
    </div>
  </div>`;
}

function renderScreen() {
  const task = activeTask();
  const slide = activeSlide();
  const leaders = leaderIds();
  const items = slideShopItems();
  const shop = items.length
    ? items.map((item) => `<div class="shop-item">
        <span>${escapeHtml(item.name)}<small>${escapeHtml(item.description)}</small></span>
        <b>${money(item.price)}</b>
      </div>`).join("")
    : "";
  const taskContent = task.id === "music" && slide.board
    ? musicBoardMarkup(false)
    : taskMarkup(task);
  const soundOverlay = soundBlocked
    ? `<button class="sound-overlay" data-action="sound-enable">🔊 Нажмите, чтобы включить звук</button>`
    : "";
  app.innerHTML = `${header()}
    <main class="screen-layout">
      <section class="teams-row">
        ${state.teams.map((team) => `<article class="team-tile ${leaders.includes(team.id) ? "team-leader" : ""}" style="--team:${team.color}">
          <strong class="tile-balance">${money(team.balance)}</strong>
        </article>`).join("")}
      </section>
      <section class="screen-panels ${items.length ? "" : "panels-single"}">
        <div class="task-card">${taskContent}</div>
        ${items.length ? `<aside class="shop-panel">
          <div class="shop-head"><span class="eyebrow">МАГАЗИН</span><h2>Подсказки за КР</h2></div>
          <div class="shop-list">${shop}</div>
        </aside>` : ""}
      </section>
      ${rouletteBanner()}
      ${soundOverlay}
    </main>`;
}

function hostTeamControls(task) {
  const selected = state.teams.find((team) => team.id === selectedTeam) || state.teams[0];
  return `<section class="control-card">
    <div class="section-title"><div><span class="eyebrow">КОМАНДНЫЕ БАЛАНСЫ</span><h2>Счёт и начисления</h2></div>
      <span class="pill">${state.playerCount} игроков</span></div>
    <div class="team-control-list">${state.teams.map((team) => `<div class="team-control" style="--team:${team.color}">
      <button class="select-team ${team.id === selectedTeam ? "selected" : ""}" data-action="select-team" data-team="${team.id}">
        <span class="team-dot"></span><span>${escapeHtml(team.name)}</span><b>${money(team.balance)}</b>
      </button>
      <div class="quick-actions">
        <button data-action="balance" data-team="${team.id}" data-amount="-25000" aria-label="Списать 25 тысяч">−25k</button>
        <button data-action="balance" data-team="${team.id}" data-amount="25000" aria-label="Начислить 25 тысяч">+25k</button>
      </div>
    </div>`).join("")}</div>
    <label class="field-label">Точная корректировка для ${escapeHtml(selected.name)}</label>
    <div class="keypad-display">${money(customAmount)}</div>
    <div class="keypad">${["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "back"].map((key) => `<button class="keypad-key" data-action="keypad" data-key="${key}">${key === "back" ? "⌫" : key}</button>`).join("")}</div>
    <div class="amount-row">
      <button class="button button-outline" data-action="custom-balance" data-sign="1">Начислить</button>
      <button class="button button-quiet" data-action="custom-balance" data-sign="-1">Списать</button></div>
    ${task.id === "code" ? `<div class="quick-actions award-actions">
      <span class="field-label">Награды испытания 2</span>
      ${[100000, 75000, 50000, -50000].map((amount, index) => `<button data-action="award" data-team="${selected.id}" data-amount="${amount}">${index === 3 ? "−" : "+"}${money(Math.abs(amount))} · ${index === 3 ? "4-е" : `${index + 1}-е`}</button>`).join("")}
    </div>` : ""}
  </section>`;
}

function hostStore() {
  const selected = state.teams.find((team) => team.id === selectedTeam) || state.teams[0];
  const items = slideShopItems();
  return `<section class="control-card">
    <div class="section-title"><div><span class="eyebrow">МАГАЗИН</span><h2>Подсказки и покупки</h2></div></div>
    <p class="muted">Списание с команды: <b>${escapeHtml((state.teams.find((team) => team.id === selectedTeam) || state.teams[0]).name)}</b></p>
    <div class="store-list">${items.map((item) => `<button class="store-item" data-action="buy" data-team="${selectedTeam}" data-item="${item.id}" ${selected.balance < item.price ? "disabled" : ""}>
      <span><b>${escapeHtml(item.name)}</b><small>${escapeHtml(item.description)}</small></span><strong>${money(item.price)}</strong>
    </button>`).join("") || `<p class="muted">На этом слайде магазин закрыт. Переключите слайд, чтобы открыть покупки.</p>`}</div>
  </section>`;
}

function hostTaskControl(task) {
  let extra = "";
  if (task.id === "boxes") {
    extra = `<div class="box-control"><span class="field-label">Открыть коробку для выбранной команды</span>
      <div class="box-buttons">${[1, 2, 3, 4].map((box) => `<button class="box-button ${state.openedBoxes.includes(box) ? "box-open" : ""}" data-action="open-box" data-team="${selectedTeam}" data-box="${box}" ${state.openedBoxes.includes(box) ? "disabled" : ""}>
        <span>0${box}</span>${state.openedBoxes.includes(box) ? escapeHtml(state.boxOutcomes[box]) : "Открыть"}
      </button>`).join("")}</div></div>`;
  } else if (task.id === "last-step") {
    extra = `<div class="special-award"><span class="field-label">Победитель испытания 3</span>
      <button class="button button-gold" data-action="award" data-team="${selectedTeam}" data-amount="105000">Начислить +105 000 КР команде ${escapeHtml((state.teams.find((team) => team.id === selectedTeam) || state.teams[0]).name)}</button>
    </div>`;
  } else if (task.id === "auction") {
    extra = `<div class="auction-note"><span class="field-label">Лоты от ведущих</span><b>Крем · печенье · «сиксевен»</b><small>Сумму ставки или покупки ведущий фиксирует через корректировку баланса.</small></div>`;
  } else if (task.id === "envelope") {
    extra = `<div class="special-award"><span class="field-label">Награда за открытый конверт (ставку спишите корректировкой баланса)</span>
      <div class="quick-actions">${[[50000, "Лёгкий"], [150000, "Средний"], [250000, "Сложный"]].map(([amount, label]) => `<button data-action="award" data-team="${selectedTeam}" data-amount="${amount}">+${money(amount)} · ${label}</button>`).join("")}</div></div>`;
  } else if (task.id === "music") {
    const board = state.music || { opened: [], active: null, reveal: false };
    const cell = board.active !== null ? musicCellFor(board.active) : null;
    extra = `<div class="music-control"><span class="field-label">Игровое поле · открыто ${board.opened.length} из 25 клеток</span>
      ${cell ? `<div class="music-active-info">
        <b>Клетка ${cell.n}</b> · ${cell.kind === "song" ? "песня" : cell.kind === "movie" ? "кадр из фильма" : `бонус +${money(cell.amount)}`}
        ${cell.answer ? `<p class="host-note"><b>Ответ:</b> ${escapeHtml(cell.answer)}</p>` : ""}
        ${cell.kind === "song" ? `<p class="muted">Фрагмент играет на экране проектора.</p>` : ""}
        <div class="quick-actions">
          ${cell.answer && !board.reveal ? `<button data-action="music-reveal">Показать ответ на экране</button>` : ""}
          ${cell.kind === "bonus" ? `<span class="muted">Начислите бонус выбранной команде кнопкой «Начислить».</span>` : ""}
          <button data-action="music-close">Закрыть клетку</button>
        </div>
      </div>` : musicBoardMarkup(true)}
    </div>`;
  } else if (task.id === "bag") {
    const r = state.roulette;
    const pending = r && !r.appliedAt;
    const rName = (state.teams.find((team) => team.id === selectedTeam) || state.teams[0]).name;
    extra = `<div class="special-award"><span class="field-label">Входной билет испытания 7</span>
      <button class="button button-quiet" data-action="balance" data-team="${selectedTeam}" data-amount="-50000" ${pending ? "disabled" : ""}>Списать −50 000 КР с команды ${escapeHtml(rName)}</button>
    </div>
    <div class="roulette-control"><span class="field-label">Рулетка · ставка берётся из поля суммы (сейчас ${money(customAmount)}, максимум 200 000 КР)</span>
      <button class="button button-gold" data-action="roulette" data-team="${selectedTeam}" data-amount="${customAmount}" ${customAmount <= 0 || pending ? "disabled" : ""}>Крутить рулетку для ${escapeHtml(rName)}</button>
      ${pending ? `<div class="roulette-result"><b>${escapeHtml(r.teamName)}</b> · колесо крутится… результат применится при остановке
        <button class="text-button" data-action="roulette-apply">Остановить и показать результат</button></div>` : ""}
      ${r && r.appliedAt ? `<div class="roulette-result roulette-${r.outcome}"><b>${escapeHtml(r.teamName)}</b> · ${r.outcome === "double" ? `удвоение +${money(r.amount)}` : r.outcome === "burn" ? `ставка сгорела −${money(r.amount)}` : "персональный подарок"}
        <button class="text-button" data-action="roulette-hide">Скрыть с экрана</button></div>` : ""}
    </div>`;
  }
  const totalSlides = task.slides?.length || 1;
  const slideControls = `<div class="slide-controls">
      <button class="button button-outline" data-action="slide" data-delta="-1" ${state.slide <= 0 ? "disabled" : ""}>◀ Назад</button>
      <span class="pill">Слайд ${state.slide + 1} / ${totalSlides}</span>
      <button class="button button-outline" data-action="slide" data-delta="1" ${state.slide >= totalSlides - 1 ? "disabled" : ""}>Вперёд ▶</button>
    </div>`;
  return `<section class="control-card">
    <div class="section-title"><div><span class="eyebrow">ТЕКУЩЕЕ ИСПЫТАНИЕ</span><h2>Управление заданием</h2></div>
      <span class="pill">${task.number ? `0${task.number} / 07` : "ПЕРЕРЫВ"}</span></div>
    <div class="task-select">${state.tasks.map((item) => `<button class="task-option ${item.id === task.id ? "task-option-active" : ""}" data-action="select-task" data-task="${item.id}">
      <span>${item.number ? `0${item.number}` : "❄"}</span><b>${escapeHtml(item.title)}</b>
    </button>`).join("")}</div>
    ${totalSlides > 1 ? slideControls : ""}
    ${extra}
    ${task.hostNotes ? `<p class="host-note"><b>Ведущему:</b> ${escapeHtml(task.hostNotes)}</p>` : ""}
    ${taskMarkup(task, true)}
  </section>`;
}

function renderHost() {
  const task = activeTask();
  app.innerHTML = `${header()}
    <main class="host-layout">
      <section class="host-welcome"><div><span class="eyebrow">ПУЛЬТ ВЕДУЩЕГО · 7 ИСПЫТАНИЙ</span><h1>Всё под<br><em>контролем.</em></h1></div>
        <div class="host-counter"><span class="eyebrow">ОСТАЛОСЬ ВЕЧЕРА</span><strong id="host-timer">${timeText(timerRemaining())}</strong>
          <div class="timer-actions">
            <button class="button button-gold" data-action="timer-toggle">${state.timer.running ? "Пауза" : "Старт таймера"}</button>
            <button class="button button-outline" data-action="timer-reset">Сброс 2:00</button>
            <button class="button button-quiet" data-action="game-reset">Сброс игры</button>
          </div>
        </div>
      </section>
      <div class="host-grid">
        <div class="host-main">${hostTaskControl(task)}</div>
        <aside class="host-side">${hostTeamControls(task)}${hostStore()}</aside>
      </div>
      <footer class="host-footer">Изменения синхронизируются с экраном проектора автоматически · ${escapeHtml(location.host)}</footer>
    </main>`;
}

function renderAuth(error = "") {
  app.innerHTML = `${header()}
    <main class="auth-layout">
      <form class="auth-card" id="auth-form">
        <span class="brand-mark">Ш</span>
        <h1>Пульт ведущего</h1>
        <p>Введите код ведущего, чтобы управлять игрой</p>
        <input type="password" id="auth-input" autocomplete="off" placeholder="Код ведущего" required>
        ${error ? `<p class="auth-error">${escapeHtml(error)}</p>` : ""}
        <button class="button button-gold" type="submit">Войти</button>
      </form>
    </main>`;
  document.querySelector("#auth-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    hostToken = document.querySelector("#auth-input").value.trim();
    sessionStorage.setItem("shock-host-token", hostToken);
    const ok = await loadState();
    if (ok) {
      connectEvents();
    } else {
      hostToken = "";
      sessionStorage.removeItem("shock-host-token");
      renderAuth("Неверный код, попробуйте ещё раз");
    }
  });
}

function render() {
  if (needsAuth) {
    renderAuth();
    return;
  }
  if (!state) return;
  view === "host" ? renderHost() : renderScreen();
  syncAudio();
}

app.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-action]");
  if (!button || button.disabled) return;
  const action = button.dataset.action;
  if (action === "toggle-answers") {
    revealAnswers = !revealAnswers;
    render();
    return;
  }
  if (action === "select-team") {
    selectedTeam = button.dataset.team;
    render();
    return;
  }
  if (action === "sound-enable") {
    soundBlocked = false;
    if (audio) audio.play().catch(() => { soundBlocked = true; });
    render();
    return;
  }
  if (action === "keypad") {
    const key = button.dataset.key;
    if (key === "back") customAmount = Math.floor(customAmount / 10);
    else if (key === "00") customAmount = Math.min(99999999, customAmount * 100);
    else customAmount = Math.min(99999999, customAmount * 10 + Number(key));
    render();
    return;
  }
  if (action === "custom-balance") {
    const amount = Math.max(0, Math.floor(customAmount)) * Number(button.dataset.sign);
    if (amount) await post({ type: "balance", teamId: selectedTeam, amount });
    return;
  }
  if (action === "game-reset" && !window.confirm("Сбросить всю игру к началу: балансы, таймер, задания и покупки?")) return;
  const payload = { type: action };
  if (button.dataset.team) payload.teamId = button.dataset.team;
  if (button.dataset.amount) payload.amount = Number(button.dataset.amount);
  if (button.dataset.item) payload.itemId = button.dataset.item;
  if (button.dataset.task) payload.taskId = button.dataset.task;
  if (button.dataset.box) payload.box = Number(button.dataset.box);
  if (button.dataset.cell) payload.cell = Number(button.dataset.cell);
  if (button.dataset.delta) payload.delta = Number(button.dataset.delta);
  await post(payload);
});

async function loadState() {
  const response = await fetch(`${API_BASE}/api/state?view=${view}&token=${encodeURIComponent(hostToken)}`);
  if (response.status === 401) {
    needsAuth = true;
    render();
    return false;
  }
  if (!response.ok) throw new Error("Сервер игры недоступен");
  state = await response.json();
  needsAuth = false;
  connected = true;
  render();
  return true;
}

function connectEvents() {
  if (socket) {
    socket.onclose = null;
    socket.close();
    socket = null;
  }
  if (!REMOTE) {
    const events = new EventSource(`/api/events?view=${view}`);
    events.onopen = () => { connected = true; render(); };
    events.onmessage = (event) => {
      state = JSON.parse(event.data);
      connected = true;
      render();
    };
    events.onerror = () => { connected = false; render(); };
    return;
  }
  const url = `${API_BASE.replace(/^http/, "ws")}/api/events?view=${view}`;
  const ws = new WebSocket(url);
  socket = ws;
  ws.onopen = () => { connected = true; render(); };
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.type === "auth_required") {
      ws.send(JSON.stringify({ type: "auth", token: hostToken }));
      return;
    }
    if (message.type === "auth_error") {
      needsAuth = true;
      connected = false;
      render();
      return;
    }
    if (message.type === "state") {
      state = message.state;
      needsAuth = false;
      connected = true;
      render();
    }
  };
  ws.onclose = () => {
    if (socket !== ws) return;
    socket = null;
    connected = false;
    render();
    if (!needsAuth) setTimeout(connectEvents, 3000);
  };
  ws.onerror = () => { connected = false; render(); };
}

setInterval(() => {
  const timer = document.querySelector(view === "host" ? "#host-timer" : "#screen-timer");
  if (timer && state) timer.textContent = timeText(timerRemaining());
}, 1000);

async function boot() {
  try {
    const ok = await loadState();
    if (!ok && !REMOTE) throw new Error("Сервер игры недоступен");
    connectEvents();
  } catch (error) {
    app.innerHTML = `<main class="offline"><span class="brand-mark">Ш</span><h1>Пульт ещё не запущен</h1>
      <p>${escapeHtml(error.message)}. Запустите сервер командой <code>node server.js</code>.</p></main>`;
  }
}

boot();
