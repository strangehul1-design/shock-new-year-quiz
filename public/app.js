const app = document.querySelector("#app");
const view = new URLSearchParams(location.search).get("view") === "host" ? "host" : "screen";
const API_BASE = location.hostname.endsWith("github.io")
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
    const headers = { "Content-Type": "application/json" };
    if (hostToken) headers.Authorization = `Bearer ${hostToken}`;
    const response = await fetch(`${API_BASE}/api/action`, {
      method: "POST",
      headers,
      body: JSON.stringify(action),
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

function scoreboard(compact = false) {
  const leaders = leaderIds();
  return `<div class="scoreboard ${compact ? "scoreboard-compact" : ""}">
    ${state.teams.map((team, index) => `<article class="team-card ${leaders.includes(team.id) ? "team-leader" : ""}" style="--team:${team.color}">
      <div class="team-rank">${String(index + 1).padStart(2, "0")}</div>
      <div class="team-identity">
        <span class="team-dot"></span>
        <span class="team-name">${escapeHtml(team.name)}</span>
        <span class="team-size">${team.players ? `${team.players} игроков` : "состав не задан"}</span>
      </div>
      ${leaders.includes(team.id) ? '<span class="leader-chip">ЛИДЕР</span>' : ""}
      <strong class="team-balance">${money(team.balance)}</strong>
      ${compact ? "" : `<div class="balance-meter"><i style="width:${Math.max(3, Math.min(100, team.balance / 12000))}%"></i></div>`}
    </article>`).join("")}
  </div>`;
}

function timerRemaining() {
  if (!state.timer.running || !state.timer.startedAt) return state.timer.remaining;
  const elapsed = Math.floor((Date.now() - state.timer.startedAt) / 1000);
  return Math.max(0, state.timer.remaining - elapsed);
}

function activeTask() {
  return state.tasks.find((task) => task.id === state.activeTask) || state.tasks[0];
}

function taskMarkup(task, host = false) {
  const image = task.image ? `<img class="task-image" src="${task.image}" alt="">` : "";
  const details = task.items?.length
    ? `<div class="riddle-grid">${task.items.map((item, index) => `<article class="riddle">
        <span class="riddle-index">0${index + 1}</span><div>${escapeHtml(item)}</div>
      </article>`).join("")}</div>`
    : `<p class="task-description">${escapeHtml(task.description)}</p>`;
  const hidden = host && task.answers?.length
    ? `<section class="answers ${revealAnswers ? "answers-open" : ""}">
        <button class="text-button" data-action="toggle-answers">${revealAnswers ? "Скрыть ответы" : "Показать ответы ведущему"}</button>
        ${revealAnswers ? `<ol>${task.answers.map((answer) => `<li>${escapeHtml(answer)}</li>`).join("")}</ol>
          <strong class="answer-code">Код: ${escapeHtml(task.answerCode)}</strong>` : ""}
      </section>`
    : "";
  return `<div class="task-heading">
    <span class="eyebrow">${escapeHtml(task.kicker)}</span>
    <span class="task-number">0${task.number} <i>/ 0${state.tasks.length}</i></span>
  </div>
  ${image}
  <h2>${escapeHtml(task.title)}</h2>
  ${details}
  ${task.rules?.length ? `<ul class="rules">${task.rules.map((rule) => `<li>${escapeHtml(rule)}</li>`).join("")}</ul>` : ""}
  ${hidden}`;
}

function header() {
  return `<header class="topbar">
    <a class="brand" href="./" aria-label="Экран игры">
      <span class="brand-mark">Ш</span><span>ШОК<span class="brand-sub">НОВОГОДНИЙ КВИЗ</span></span>
    </a>
    <div class="connection"><span class="connection-dot ${connected ? "is-live" : ""}"></span>${connected ? "СИНХРОНИЗИРОВАНО" : "ПОДКЛЮЧЕНИЕ…"}</div>
    <a class="mode-link" href="${view === "host" ? "./?view=screen" : "./?view=host"}">${view === "host" ? "ЭКРАН ↗" : "ПУЛЬТ ↗"}</a>
  </header>`;
}

function renderScreen() {
  const task = activeTask();
  const shop = state.shopOpen && state.shopItems.length ? `<section class="shop-banner">
    <div><span class="eyebrow">МАГАЗИН ПОДСКАЗОК</span><h2>Покупайте преимущество за КР</h2></div>
    <div class="shop-items">${state.shopItems.map((item) => `<div class="shop-item">
      <span>${escapeHtml(item.name)}</span><b>${money(item.price)}</b>
    </div>`).join("")}</div>
  </section>` : "";
  app.innerHTML = `${header()}
    <main class="screen-layout">
      <section class="screen-hero">
        <div class="hero-copy"><span class="eyebrow">НОВОГОДНИЙ КВИЗ · 30 ИГРОКОВ</span>
          <h1>Играем<br><em>на победу.</em></h1>
          <p>Четыре команды. Один общий банк. Решает каждый ход.</p>
        </div>
        <div class="timer-card">
          <span class="eyebrow">ДО ФИНИША ВЕЧЕРА</span>
          <strong id="screen-timer">${timeText(timerRemaining())}</strong>
          <span class="timer-state">${state.timer.running ? "ИГРА ИДЁТ" : "ОЖИДАНИЕ СТАРТА"}</span>
        </div>
      </section>
      <section class="screen-columns">
        <div class="main-column">
          <section class="task-card">${taskMarkup(task)}</section>
          ${shop}
        </div>
        <aside class="leader-panel">
          <div class="section-title"><span class="eyebrow">БАЛАНСЫ КОМАНД</span><span>КР</span></div>
          ${scoreboard(true)}
          <div class="progress-block">
            <div class="progress-label"><span>ПРОГРЕСС ИГРЫ</span><b>${task.number} / ${state.tasks.length}</b></div>
            <div class="progress-track"><i style="width:${(task.number / state.tasks.length) * 100}%"></i></div>
          </div>
          <div class="screen-footer"><span>ПУЛЬТ ВЕДУЩЕГО</span><b>${escapeHtml(`${location.origin}${location.pathname}?view=host`)}</b></div>
        </aside>
      </section>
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
    <label class="field-label" for="custom-amount">Точная корректировка для ${escapeHtml(selected.name)}</label>
    <div class="amount-row"><input id="custom-amount" type="number" min="1" step="5000" value="${customAmount}">
      <button class="button button-outline" data-action="custom-balance" data-sign="1">Начислить</button>
      <button class="button button-quiet" data-action="custom-balance" data-sign="-1">Списать</button></div>
    ${task.id === "code" ? `<div class="quick-actions award-actions">
      <span class="field-label">Награды испытания №2</span>
      ${[100000, 75000, 50000, -50000].map((amount, index) => `<button data-action="award" data-team="${selected.id}" data-amount="${amount}">${index === 3 ? "−" : "+"}${money(Math.abs(amount))} · ${index === 3 ? "4-е" : `${index + 1}-е`}</button>`).join("")}
    </div>` : ""}
  </section>`;
}

function hostStore() {
  const selected = state.teams.find((team) => team.id === selectedTeam) || state.teams[0];
  return `<section class="control-card">
    <div class="section-title"><div><span class="eyebrow">МАГАЗИН</span><h2>Подсказки и покупки</h2></div>
      <button class="toggle ${state.shopOpen ? "toggle-on" : ""}" data-action="toggle-shop">${state.shopOpen ? "НА ЭКРАНЕ" : "ОТКРЫТЬ"}</button></div>
    <p class="muted">Списание с команды: <b>${escapeHtml((state.teams.find((team) => team.id === selectedTeam) || state.teams[0]).name)}</b></p>
    <div class="store-list">${state.shopItems.map((item) => `<button class="store-item" data-action="buy" data-team="${selectedTeam}" data-item="${item.id}" ${!state.shopOpen || selected.balance < item.price ? "disabled" : ""}>
      <span><b>${escapeHtml(item.name)}</b><small>${escapeHtml(item.description)}</small></span><strong>${money(item.price)}</strong>
    </button>`).join("") || `<p class="muted">Для этого испытания магазин не задан.</p>`}</div>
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
    extra = `<div class="special-award"><span class="field-label">Победитель испытания №3</span>
      <button class="button button-gold" data-action="award" data-team="${selectedTeam}" data-amount="105000">Начислить +105 000 КР команде ${escapeHtml((state.teams.find((team) => team.id === selectedTeam) || state.teams[0]).name)}</button>
    </div>`;
  } else if (task.id === "auction") {
    extra = `<div class="auction-note"><span class="field-label">Лоты от ведущих</span><b>Крем · печенье · «сиксевен»</b><small>Сумму ставки или покупки ведущий фиксирует через корректировку баланса.</small></div>`;
  } else if (task.id === "envelope") {
    extra = `<div class="special-award"><span class="field-label">Награда за открытый конверт (ставку спишите корректировкой баланса)</span>
      <div class="quick-actions">${[[50000, "Лёгкий"], [150000, "Средний"], [250000, "Сложный"]].map(([amount, label]) => `<button data-action="award" data-team="${selectedTeam}" data-amount="${amount}">+${money(amount)} · ${label}</button>`).join("")}</div></div>`;
  } else if (task.id === "bag") {
    extra = `<div class="special-award"><span class="field-label">Входной билет испытания №7</span>
      <button class="button button-quiet" data-action="balance" data-team="${selectedTeam}" data-amount="-50000">Списать −50 000 КР с команды ${escapeHtml((state.teams.find((team) => team.id === selectedTeam) || state.teams[0]).name)}</button>
    </div>`;
  }
  return `<section class="control-card">
    <div class="section-title"><div><span class="eyebrow">ТЕКУЩЕЕ ИСПЫТАНИЕ</span><h2>Управление заданием</h2></div>
      <span class="pill">0${task.number} / 0${state.tasks.length}</span></div>
    <div class="task-select">${state.tasks.map((item) => `<button class="task-option ${item.id === task.id ? "task-option-active" : ""}" data-action="select-task" data-task="${item.id}">
      <span>0${item.number}</span><b>${escapeHtml(item.title)}</b>
    </button>`).join("")}</div>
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
  const input = document.querySelector("#custom-amount");
  if (input) input.addEventListener("input", () => { customAmount = Number(input.value) || 0; });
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
  await post(payload);
});

async function loadState() {
  const headers = {};
  if (hostToken) headers.Authorization = `Bearer ${hostToken}`;
  const response = await fetch(`${API_BASE}/api/state?view=${view}`, { headers });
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
