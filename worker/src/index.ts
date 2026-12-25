import { DurableObject } from "cloudflare:workers";

type View = "screen" | "host";

type ShopItem = {
	id: string;
	name: string;
	description: string;
	price: number;
};

type Team = {
	id: string;
	name: string;
	players: number | null;
	color: string;
	balance: number;
};

type Task = {
	id: string;
	number: number;
	kicker: string;
	title: string;
	description: string;
	image?: string;
	items?: string[];
	rules?: string[];
	hostNotes?: string;
	answers?: string[];
	answerCode?: string;
};

type Timer = {
	remaining: number;
	running: boolean;
	startedAt: number | null;
};

type GameState = {
	teams: Team[];
	playerCount: number;
	tasks: Task[];
	activeTask: string;
	timer: Timer;
	shopOpen: boolean;
	shopItems: ShopItem[];
	openedBoxes: number[];
	boxOutcomes: Record<string, string>;
	log: string[];
};

type Action =
	| { type: "timer-toggle" | "timer-reset" | "toggle-shop" | "game-reset" }
	| { type: "select-task"; taskId: string }
	| { type: "balance" | "award"; teamId: string; amount: number }
	| { type: "buy"; teamId: string; itemId: string }
	| { type: "open-box"; teamId: string; box: number };

type PrivateData = {
	answers: string[];
	answerCode: string;
	boxOutcomes: Record<string, string>;
};

type SocketAttachment = {
	view: View;
	authenticated: boolean;
};

const INITIAL_TEAMS: Team[] = [
	{ id: "team-1", name: "Команда 1", players: null, color: "#e5b95e", balance: 500000 },
	{ id: "team-2", name: "Команда 2", players: null, color: "#83c7a6", balance: 500000 },
	{ id: "team-3", name: "Команда 3", players: null, color: "#93aee8", balance: 500000 },
	{ id: "team-4", name: "Команда 4", players: null, color: "#e38a78", balance: 500000 },
];

const TASKS: Task[] = [
	{
		id: "boxes",
		number: 1,
		kicker: "Испытание №1 · выбор капитанов",
		title: "Коробка: обмен подарками",
		description: "Капитаны по очереди выбирают коробки. Содержимое открывается, после чего начинается аукцион обменов.",
		image: "./gifts.jpeg",
		rules: [
			"Четыре коробки: персональный подарок, +150 000 КР, −75 000 КР или без бонуса.",
			"Не более двух обменов за раунд: первый стоит 75 000 КР, второй — 95 000 КР.",
			"Если команде официально предложили обмен, она обязана принять его.",
		],
		hostNotes: "В презентации сказано, что содержимое видят только командиры. Объявляйте результат вслух после выбора.",
	},
	{
		id: "code",
		number: 2,
		kicker: "Испытание №2 · командная головоломка",
		title: "Код доступа",
		description: "Решите пять загадок и составьте финальный код из полученных ответов.",
		items: [
			"Три игрушки висят сверху вниз: шар выше звезды, но ниже колокольчика. На какой позиции шар?",
			"Сколько лучей у классической снежинки?",
			"Все подарки красные, кроме двух; синие, кроме двух; зелёные, кроме двух. Сколько подарков?",
			"Продолжите ряд: 10, 8, 6, 4, …",
			"Сколько звуков в слове «ёлка»? Считайте звуки, не буквы.",
		],
		hostNotes: "Начисление по местам: 1-е +100 000, 2-е +75 000, 3-е +50 000, 4-е −50 000 КР.",
	},
	{
		id: "last-step",
		number: 3,
		kicker: "Испытание №3 · стратегия",
		title: "Последний шаг",
		description: "Команды выбирают соперника, чью фишку не хотят продвинуть. Все невыбранные фишки идут вперёд на одну клетку.",
		rules: [
			"Одного соперника нельзя выбирать повторно в рамках одного этапа.",
			"Команды могут тратить деньги, чтобы сдвинуть фишку на шаг назад.",
			"Побеждает команда, которая первой достигнет финиша и удержит позицию до конца контрольного хода.",
			"Победитель получает +105 000 КР.",
		],
		hostNotes: "Магазин: иммунитет — 100 000; шаг назад сопернику — 65 000; случайная команда на старт — 250 000 КР.",
	},
	{
		id: "auction",
		number: 4,
		kicker: "Испытание №4 · открытый торг",
		title: "Аукцион подарков",
		description: "Игроки выставляют реальные личные вещи, которые готовы передать. Другие команды могут выкупить лот по предложенной цене.",
		rules: [
			"Передача предмета — только по согласию владельца.",
			"Все лоты должны соответствовать правилам площадки и цензуре.",
			"После аукциона игроков ведущий выставляет свои призы.",
		],
		hostNotes: "В черновике как идеи лотов ведущих указаны крем, печенье и «сиксевен». Цены пока не заданы.",
	},
	{
		id: "music",
		number: 5,
		kicker: "Испытание №5 · музыка и кино",
		title: "Музыкальная биржа",
		description: "Ведущий включает короткие фрагменты песен. Команды называют исполнителя и название трека, отвечают на вопросы о новогодних фильмах и могут поставить часть капитала на ответ.",
		rules: [
			"Поле 5×5: в клетках — музыка, новогодние фильмы и денежные бонусы.",
			"Можно поставить часть капитала на ответ: верный ответ увеличивает ставку в 1,5 раза.",
			"Неверный ответ — поставленная сумма сгорает.",
		],
		hostNotes: "Ставки и выигрыши вносятся вручную через корректировку баланса команды.",
	},
	{
		id: "envelope",
		number: 6,
		kicker: "Испытание №6 · закрытые конверты",
		title: "Тайное предложение",
		description: "Каждая команда получает закрытый конверт с одним из трёх уровней сложности и сама выбирает, какой открыть, не зная точного задания.",
		rules: [
			"Лёгкий конверт — награда 50 000 КР, ставка для открытия 0.",
			"Средний конверт — награда 150 000 КР, ставка 45 000 КР.",
			"Сложный конверт — награда 250 000 КР, ставка 75 000 КР.",
			"Последний шанс использовать купленные бонусы.",
		],
		hostNotes: "Ставка списывается при открытии конверта. Пример лёгкого задания — «Новогодний счёт»: посчитать букву «о» в предложении (2 минуты, ответ 7). Пример сложного: расшифровать числа в буквы по алфавиту и прочитать слово задом наперёд.",
	},
	{
		id: "bag",
		number: 7,
		kicker: "Испытание №7 · риск-аукцион",
		title: "Кот в мешке",
		description: "Финальный аукцион с риском, рулеткой и входным билетом. Участие по желанию: вход 50 000 КР, с собой можно взять до 200 000 КР.",
		rules: [
			"Раунд 1 — рулетка: 30% удвоить ставку, 50% — ставка сгорает, 20% — персональный подарок.",
			"Раунд 2 — листочки: ставки на игроков, победитель забирает ставку проигравшего.",
			"Раунд 3 — аукцион вслепую: наибольшая ставка получает гарантированный приз, остальные ставки сгорают.",
		],
		hostNotes: "Входной билет 50 000 КР списывается с команды перед стартом. Приз третьего раунда — например, пицца.",
	},
];

const STORE_BY_TASK: Record<string, ShopItem[]> = {
	boxes: [
		{ id: "swap-1", name: "Обмен коробки", description: "Первый обмен за раунд", price: 75000 },
		{ id: "swap-2", name: "Второй обмен", description: "Не более двух обменов за раунд", price: 95000 },
	],
	code: [
		{ id: "small-hint", name: "Маленькая подсказка", description: "Небольшой намёк к загадкам", price: 30000 },
		{ id: "big-hint", name: "Большая подсказка", description: "Сильный намёк от ведущего", price: 67000 },
		{ id: "spy", name: "Шпионаж", description: "Случайное уже открытое число соперника", price: 90000 },
		{ id: "joker", name: "Джокер", description: "Узнать любое одно число", price: 100000 },
	],
	"last-step": [
		{ id: "immunity", name: "Иммунитет", description: "Защита от шага назад на один ход", price: 100000 },
		{ id: "back-step", name: "Шаг назад сопернику", description: "Сдвинуть фишку соперника", price: 65000 },
		{ id: "reset-joker", name: "Джокер", description: "Случайная команда возвращается на старт", price: 250000 },
	],
	auction: [
		{ id: "golden-ticket", name: "Золотой билет", description: "Гарантированный персональный подарок одному участнику", price: 190000 },
		{ id: "insurance", name: "Страховка", description: "Отменяет одну потерю баланса", price: 70000 },
		{ id: "music-slot", name: "Музло", description: "Своя песня на время перерыва", price: 50000 },
	],
	music: [
		{ id: "music-slot", name: "Музло", description: "Своя песня на время перерыва", price: 50000 },
		{ id: "spy-next", name: "Шпионаж", description: "Часть информации о следующем задании", price: 95000 },
		{ id: "sabotage", name: "Саботаж", description: "Соперник зарабатывает вдвое меньше, 1 раунд", price: 130000 },
	],
	envelope: [
		{ id: "insurance", name: "Страховка", description: "Отменяет одну потерю баланса", price: 70000 },
		{ id: "spy-next", name: "Шпионаж", description: "Часть информации о следующем задании", price: 95000 },
		{ id: "lure", name: "Переманивание", description: "Соперник теряет только что купленную покупку", price: 150000 },
	],
	bag: [
		{ id: "insurance", name: "Страховка", description: "Отменяет одну потерю баланса", price: 70000 },
	],
};

function createInitialState(): GameState {
	return {
		teams: INITIAL_TEAMS.map((team) => ({ ...team })),
		playerCount: 30,
		tasks: TASKS,
		activeTask: "boxes",
		timer: { remaining: 7200, running: false, startedAt: null },
		shopOpen: true,
		shopItems: STORE_BY_TASK.boxes,
		openedBoxes: [],
		boxOutcomes: {},
		log: [],
	};
}

function parsePrivateData(raw: string): PrivateData {
	const data: unknown = JSON.parse(raw);
	if (
		!data
		|| typeof data !== "object"
		|| !("answers" in data)
		|| !Array.isArray(data.answers)
		|| !data.answers.every((answer) => typeof answer === "string")
		|| !("answerCode" in data)
		|| typeof data.answerCode !== "string"
		|| !("boxOutcomes" in data)
		|| !data.boxOutcomes
		|| typeof data.boxOutcomes !== "object"
	) {
		throw new Error("Секрет PRIVATE_DATA заполнен неверно");
	}
	return {
		answers: data.answers,
		answerCode: data.answerCode,
		boxOutcomes: data.boxOutcomes as Record<string, string>,
	};
}

async function tokensMatch(provided: string, expected: string): Promise<boolean> {
	const encoder = new TextEncoder();
	const [providedHash, expectedHash] = await Promise.all([
		crypto.subtle.digest("SHA-256", encoder.encode(provided)),
		crypto.subtle.digest("SHA-256", encoder.encode(expected)),
	]);
	return crypto.subtle.timingSafeEqual(providedHash, expectedHash);
}

function parseSocketAttachment(socket: WebSocket): SocketAttachment {
	const value: unknown = socket.deserializeAttachment();
	if (!value || typeof value !== "object" || !("view" in value) || !("authenticated" in value)) {
		return { view: "screen", authenticated: true };
	}
	return {
		view: value.view === "host" ? "host" : "screen",
		authenticated: value.authenticated === true,
	};
}

export class GameRoom extends DurableObject<Env> {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		ctx.blockConcurrencyWhile(async () => {
			this.ctx.storage.sql.exec(`
				CREATE TABLE IF NOT EXISTS game_state (
					id INTEGER PRIMARY KEY CHECK (id = 1),
					payload TEXT NOT NULL
				)
			`);
			const rows = this.ctx.storage.sql.exec<{ id: number }>("SELECT id FROM game_state WHERE id = 1").toArray();
			if (rows.length === 0) {
				this.writeState(createInitialState());
			}
		});
	}

	private readState(): GameState {
		const rows = this.ctx.storage.sql.exec<{ payload: string }>(
			"SELECT payload FROM game_state WHERE id = 1",
		).toArray();
		if (!rows[0]) throw new Error("Состояние игры не найдено");
		const state = JSON.parse(rows[0].payload) as GameState;
		state.tasks = TASKS;
		state.shopItems = STORE_BY_TASK[state.activeTask] ?? [];
		return state;
	}

	private writeState(state: GameState): void {
		this.ctx.storage.sql.exec(
			"INSERT OR REPLACE INTO game_state (id, payload) VALUES (1, ?)",
			JSON.stringify(state),
		);
	}

	private remainingTime(state: GameState): number {
		if (!state.timer.running || !state.timer.startedAt) return state.timer.remaining;
		const remaining = Math.max(0, state.timer.remaining - Math.floor((Date.now() - state.timer.startedAt) / 1000));
		if (remaining === 0) {
			state.timer = { remaining: 0, running: false, startedAt: null };
			this.writeState(state);
		}
		return remaining;
	}

	private presentState(state: GameState, view: View): GameState {
		const remaining = this.remainingTime(state);
		const privateData = view === "host" ? parsePrivateData(this.env.PRIVATE_DATA) : null;
		const result: GameState = {
			...state,
			timer: { ...state.timer, remaining },
			openedBoxes: view === "host" ? state.openedBoxes : [],
			boxOutcomes: view === "host" ? state.boxOutcomes : {},
			log: view === "host" ? state.log : [],
			tasks: state.tasks.map((task) => {
				const { answers, answerCode, hostNotes, ...publicTask } = task;
				if (view === "screen") return publicTask;
				return {
					...publicTask,
					hostNotes,
					...(task.id === "code"
						? { answers: privateData?.answers, answerCode: privateData?.answerCode }
						: {}),
				};
			}),
		};
		return result;
	}

	async getState(view: View): Promise<GameState> {
		const state = this.readState();
		return this.presentState(state, view);
	}

	async applyAction(action: Action): Promise<GameState> {
		const state = this.readState();
		switch (action.type) {
			case "game-reset": {
				const fresh = createInitialState();
				this.writeState(fresh);
				this.broadcast(fresh);
				return this.presentState(fresh, "host");
			}
			case "timer-toggle":
				if (state.timer.running) {
					state.timer.remaining = this.remainingTime(state);
					state.timer.running = false;
					state.timer.startedAt = null;
				} else if (state.timer.remaining > 0) {
					state.timer.startedAt = Date.now();
					state.timer.running = true;
				}
				break;
			case "timer-reset":
				state.timer = { remaining: 7200, running: false, startedAt: null };
				break;
			case "select-task":
				if (!TASKS.some((task) => task.id === action.taskId)) throw new Error("Испытание не найдено");
				state.activeTask = action.taskId;
				state.shopItems = STORE_BY_TASK[action.taskId];
				state.shopOpen = true;
				break;
			case "toggle-shop":
				state.shopOpen = !state.shopOpen;
				break;
			case "balance":
			case "award": {
				const team = state.teams.find((item) => item.id === action.teamId);
				if (!team) throw new Error("Команда не найдена");
				if (!Number.isSafeInteger(action.amount) || action.amount === 0) throw new Error("Укажите сумму корректировки");
				if (team.balance + action.amount < 0) throw new Error("На балансе команды недостаточно КР");
				team.balance += action.amount;
				state.log.unshift(`${team.name}: ${action.amount > 0 ? "+" : "−"}${Math.abs(action.amount)} КР`);
				break;
			}
			case "buy": {
				const team = state.teams.find((item) => item.id === action.teamId);
				const item = state.shopItems.find((entry) => entry.id === action.itemId);
				if (!team) throw new Error("Команда не найдена");
				if (!item) throw new Error("Покупка недоступна для этого испытания");
				if (!state.shopOpen) throw new Error("Сначала откройте магазин на экране");
				if (team.balance < item.price) throw new Error("На балансе команды недостаточно КР");
				team.balance -= item.price;
				state.log.unshift(`${team.name} купила: ${item.name} (−${item.price} КР)`);
				break;
			}
			case "open-box": {
				const team = state.teams.find((item) => item.id === action.teamId);
				const privateData = parsePrivateData(this.env.PRIVATE_DATA);
				const key = String(action.box);
				if (!team) throw new Error("Команда не найдена");
				if (!privateData.boxOutcomes[key]) throw new Error("Коробка не найдена");
				if (state.openedBoxes.includes(action.box)) throw new Error("Эта коробка уже открыта");
				if (action.box === 3 && team.balance < 75000) {
					throw new Error("На балансе команды недостаточно КР для этой коробки");
				}
				state.openedBoxes.push(action.box);
				state.boxOutcomes[key] = `${team.name}: ${privateData.boxOutcomes[key]}`;
				if (action.box === 2) team.balance += 150000;
				if (action.box === 3) team.balance -= 75000;
				state.log.unshift(`Коробка ${action.box}: ${state.boxOutcomes[key]}`);
				break;
			}
		}
		state.log = state.log.slice(0, 100);
		this.writeState(state);
		this.broadcast(state);
		return this.presentState(state, "host");
	}

	private broadcast(state: GameState): void {
		let hostState: GameState | undefined;
		for (const socket of this.ctx.getWebSockets()) {
			try {
				const attachment = parseSocketAttachment(socket);
				if (attachment.view === "host" && !attachment.authenticated) continue;
				const current = attachment.view === "host"
					? (hostState ??= this.presentState(state, "host"))
					: this.presentState(state, "screen");
				socket.send(JSON.stringify({ type: "state", state: current }));
			} catch {
				socket.close(1011, "State update failed");
			}
		}
	}

	async fetch(request: Request): Promise<Response> {
		if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
			return new Response("WebSocket upgrade required", { status: 426 });
		}
		const view: View = new URL(request.url).searchParams.get("view") === "host" ? "host" : "screen";
		const pair = new WebSocketPair();
		const [client, server] = Object.values(pair);
		server.serializeAttachment({ view, authenticated: view === "screen" });
		this.ctx.acceptWebSocket(server);
		if (view === "screen") {
			server.send(JSON.stringify({ type: "state", state: await this.getState("screen") }));
		} else {
			server.send(JSON.stringify({ type: "auth_required" }));
		}
		return new Response(null, { status: 101, webSocket: client });
	}

	async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): Promise<void> {
		const attachment = parseSocketAttachment(socket);
		if (attachment.view !== "host" || attachment.authenticated || typeof message !== "string") {
			socket.close(1008, "Unexpected message");
			return;
		}
		try {
			const payload: unknown = JSON.parse(message);
			if (
				!payload
				|| typeof payload !== "object"
				|| !("type" in payload)
				|| payload.type !== "auth"
				|| !("token" in payload)
				|| typeof payload.token !== "string"
				|| !await tokensMatch(payload.token, this.env.HOST_PASSWORD)
			) {
				socket.send(JSON.stringify({ type: "auth_error" }));
				socket.close(1008, "Unauthorized");
				return;
			}
			socket.serializeAttachment({ view: "host", authenticated: true });
			socket.send(JSON.stringify({ type: "state", state: await this.getState("host") }));
		} catch {
			socket.send(JSON.stringify({ type: "auth_error" }));
			socket.close(1008, "Unauthorized");
		}
	}

	async webSocketClose(socket: WebSocket, code: number, reason: string): Promise<void> {
		if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
			socket.close(code, reason);
		} else {
			socket.close();
		}
	}
}

function isAllowedOrigin(origin: string, allowedOrigin: string): boolean {
	return origin === allowedOrigin
		|| origin === "http://localhost:4173"
		|| origin === "http://127.0.0.1:4173"
		|| origin === "http://localhost:5173"
		|| origin === "http://127.0.0.1:5173";
}

function corsHeaders(origin: string): HeadersInit {
	return {
		"Access-Control-Allow-Origin": origin,
		"Access-Control-Allow-Methods": "GET, POST, OPTIONS",
		"Access-Control-Allow-Headers": "Authorization, Content-Type",
		"Access-Control-Max-Age": "86400",
		"Vary": "Origin",
	};
}

function jsonResponse(body: unknown, status: number, headers: HeadersInit): Response {
	return Response.json(body, { status, headers });
}

function isAction(value: unknown): value is Action {
	if (!value || typeof value !== "object" || !("type" in value) || typeof value.type !== "string") return false;
	switch (value.type) {
		case "timer-toggle":
		case "timer-reset":
		case "toggle-shop":
		case "game-reset":
			return true;
		case "select-task":
			return "taskId" in value && typeof value.taskId === "string";
		case "balance":
		case "award":
			return "teamId" in value
				&& typeof value.teamId === "string"
				&& "amount" in value
				&& typeof value.amount === "number"
				&& Number.isSafeInteger(value.amount);
		case "buy":
			return "teamId" in value && typeof value.teamId === "string" && "itemId" in value && typeof value.itemId === "string";
		case "open-box":
			return "teamId" in value
				&& typeof value.teamId === "string"
				&& "box" in value
				&& typeof value.box === "number"
				&& Number.isInteger(value.box);
		default:
			return false;
	}
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);
		const origin = request.headers.get("Origin") ?? "";
		if (url.pathname.startsWith("/api/") && !isAllowedOrigin(origin, env.ALLOWED_ORIGIN)) {
			return Response.json({ error: "Origin is not allowed" }, { status: 403 });
		}
		const headers = corsHeaders(origin);
		if (request.method === "OPTIONS" && url.pathname.startsWith("/api/")) {
			return new Response(null, { status: 204, headers });
		}
		if (!url.pathname.startsWith("/api/")) {
			return jsonResponse({ error: "Not found" }, 404, headers);
		}
		const room = env.GAME_ROOM.getByName("new-year-quiz");
		if (url.pathname === "/api/events" && request.method === "GET") {
			const websocketRequest = new Request(request);
			return room.fetch(websocketRequest);
		}
		if (url.pathname === "/api/state" && request.method === "GET") {
			const view: View = url.searchParams.get("view") === "host" ? "host" : "screen";
			if (view === "host" && !await isAuthorized(request, env.HOST_PASSWORD)) {
				return jsonResponse({ error: "Неверный код ведущего" }, 401, headers);
			}
			return jsonResponse(await room.getState(view), 200, headers);
		}
		if (url.pathname === "/api/action" && request.method === "POST") {
			if (!await isAuthorized(request, env.HOST_PASSWORD)) {
				return jsonResponse({ error: "Неверный код ведущего" }, 401, headers);
			}
			const length = Number(request.headers.get("Content-Length") ?? 0);
			if (length > 4096) return jsonResponse({ error: "Слишком большой запрос" }, 413, headers);
			try {
				const action: unknown = await request.json();
				if (!isAction(action)) return jsonResponse({ error: "Некорректное действие" }, 400, headers);
				return jsonResponse({ state: await room.applyAction(action) }, 200, headers);
			} catch (error) {
				console.error(JSON.stringify({
					message: "game action failed",
					error: error instanceof Error ? error.message : String(error),
					path: url.pathname,
				}));
				return jsonResponse({ error: error instanceof Error ? error.message : "Не удалось выполнить действие" }, 400, headers);
			}
		}
		return jsonResponse({ error: "Not found" }, 404, headers);
	},
} satisfies ExportedHandler<Env>;

async function isAuthorized(request: Request, expected: string): Promise<boolean> {
	const header = request.headers.get("Authorization");
	if (!header?.startsWith("Bearer ")) return false;
	return tokensMatch(header.slice(7), expected);
}
