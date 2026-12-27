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

type Slide = {
	description?: string;
	image?: string;
	items?: string[];
	rules?: string[];
	payouts?: { place: string; amount: string }[];
	shop?: string[];
	board?: boolean;
};

type MusicCell = {
	n: number;
	kind: "song" | "movie" | "bonus";
	riddles?: string[];
	answer?: string;
	audio?: string;
	image?: string;
	amount?: number;
};

type MusicBoard = {
	opened: number[];
	active: number | null;
	reveal: boolean;
};

type Task = {
	id: string;
	number: number | null;
	kicker: string;
	title: string;
	slides: Slide[];
	hostNotes?: string;
	answers?: string[];
	answerCode?: string;
};

type Timer = {
	remaining: number;
	running: boolean;
	startedAt: number | null;
};

type RouletteResult = {
	teamId: string;
	teamName: string;
	teamColor: string;
	amount: number;
	outcome: "double" | "burn" | "gift";
	at: number;
	appliedAt: number | null;
};

type GameState = {
	teams: Team[];
	playerCount: number;
	tasks: Task[];
	activeTask: string;
	slide: number;
	timer: Timer;
	shopOpen: boolean;
	shopItems: ShopItem[];
	openedBoxes: number[];
	boxOutcomes: Record<string, string>;
	roulette: RouletteResult | null;
	music: MusicBoard;
	musicCells?: MusicCell[];
	log: string[];
};

type Action =
		| { type: "timer-toggle" | "timer-reset" | "toggle-shop" | "game-reset" | "roulette-hide" | "roulette-apply" | "music-reveal" | "music-close" }
	| { type: "select-task"; taskId: string }
	| { type: "slide"; delta: number }
	| { type: "roulette"; teamId: string; amount: number }
	| { type: "balance" | "award"; teamId: string; amount: number }
	| { type: "buy"; teamId: string; itemId: string }
	| { type: "open-box"; teamId: string; box: number }
	| { type: "music-open"; cell: number };

type PrivateData = {
	answers: string[];
	answerCode: string;
	boxOutcomes: Record<string, string>;
};

type SocketAttachment = {
	view: View;
	authenticated: boolean;
};

const ROULETTE_SPIN_MS = 6000;

const INITIAL_TEAMS: Team[] = [
	{ id: "team-1", name: "Команда 1", players: null, color: "#e5b95e", balance: 500000 },
	{ id: "team-2", name: "Команда 2", players: null, color: "#83c7a6", balance: 500000 },
	{ id: "team-3", name: "Команда 3", players: null, color: "#93aee8", balance: 500000 },
	{ id: "team-4", name: "Команда 4", players: null, color: "#e38a78", balance: 500000 },
];

const MUSIC_CELLS: MusicCell[] = [
	{
		n: 1,
		kind: "song",
		riddles: ["Счастливая цифра", "Цвет снега", "Животное из популярной песни группы «Любэ»"],
		answer: "Лариса Долина — «Три белых коня» (к/ф «Чародеи»)",
		audio: "./music/song1.mp3",
	},
	{ n: 2, kind: "movie", answer: "Умка", image: "./music/movie1.jpg" },
	{ n: 3, kind: "bonus", amount: 100000 },
	{
		n: 4,
		kind: "song",
		riddles: ["Украшения колючей красавицы", "Огонёк, который задувают с желанием", "Громкий сюрприз с конфетти", "Тайник, который дед принёс летом"],
		answer: "Инна Маликова и «Новые Самоцветы» — «Новогодние игрушки»",
		audio: "./music/song2.mp3",
	},
	{ n: 5, kind: "movie", answer: "Один дома", image: "./music/movie2.jpg" },
	{
		n: 6,
		kind: "song",
		riddles: ["Одеяло с неба на все дворы", "Деревья, наряжаемые раз в год", "Бесплатный аттракцион от мороза", "Два бревна, летящие по снегу", "Карета, которую малыш везёт за верёвочку", "Головной убор с двусторонней акустикой"],
		answer: "«Дилижанс» — «Новогодняя»",
		audio: "./music/song3.mp3",
	},
	{ n: 7, kind: "bonus", amount: 75000 },
	{ n: 8, kind: "movie", answer: "Ирония судьбы, или С лёгким паром!", image: "./music/movie3.jpg" },
	{
		n: 9,
		kind: "song",
		riddles: ["Праздник мандаринов и оливье", "Он не ползёт, а летит к нам", "Волшебство уже на пороге", "Желание из-под ёлки исполняется", "Вера в лучшее круглый год", "Гости подарили открытку без номинала"],
		answer: "«Дискотека Авария» — «Новогодняя»",
		audio: "./music/song4.mp3",
	},
	{ n: 10, kind: "movie", answer: "Морозко", image: "./music/movie4.jpg" },
	{ n: 11, kind: "bonus", amount: 50000 },
	{
		n: 12,
		kind: "song",
		riddles: ["Акушерка из тайги вместо роддома", "Пять лет на ровном месте без переездов", "Гардероб, которому не нужны ни дублёнка, ни сарафан", "Фигура, как у школьной указки, и цвет, как у кузнечика"],
		answer: "«В лесу родилась ёлочка»",
		audio: "./music/song5.mp3",
	},
	{ n: 13, kind: "movie", answer: "Щелкунчик", image: "./music/movie5.jpg" },
	{
		n: 14,
		kind: "song",
		riddles: ["Три слога веселья", "Снежная особа цвета первого снега", "Визит без звонка — просто открылась дверь", "Дворник снежного царства вышла на работу"],
		answer: "София Ротару — «Белая зима»",
		audio: "./music/song6.mp3",
	},
	{ n: 15, kind: "bonus", amount: 150000 },
	{ n: 16, kind: "movie", answer: "Снежная королева", image: "./music/movie6.jpg" },
	{
		n: 17,
		kind: "song",
		riddles: ["Где-то далеко, где даже летом минус тридцать", "Косолапые тяжеловесы качают планету, как кровать для малыша", "Мимо проплывают эпохи, как айсберги в океане", "Водные просторы дремлют под бронёй изо льда", "Снова качают — и наш шар с нами вместе крутится"],
		answer: "Аида Ведищева — «Песенка о медведях»",
		audio: "./music/song7.mp3",
	},
	{ n: 18, kind: "movie", answer: "Гринч — похититель Рождества", image: "./music/movie7.jpg" },
	{
		n: 19,
		kind: "song",
		riddles: ["Столько пальцев на одной руке и минут на перерыв", "Звон, который куранты подарят на пороге праздника", "Столько же пальцев — и снова минут", "Тех, кто дулся друг на друга, снова сделают одной командой"],
		answer: "Людмила Гурченко — «Пять минут» (к/ф «Карнавальная ночь»)",
		audio: "./music/song8.mp3",
	},
	{ n: 20, kind: "movie", answer: "Зима в Простоквашино", image: "./music/movie8.jpg" },
	{
		n: 21,
		kind: "song",
		riddles: ["Зима взвыла серебряным свистом", "Ливень отбивает дробь, упругий, как струна", "Звёзды кружат в хороводе вокруг полюса", "Улицы шумят, как пчелиные ульи", "Люди как люди — а видят только спины", "Все идут своей дорогой, не оборачиваясь", "Часть из них исчезает из жизни навсегда", "И потом уже никакие поиски не помогут"],
		answer: "Нина Бродская — «Звенит январская вьюга» (к/ф «Иван Васильевич меняет профессию»)",
		audio: "./music/song9.mp3",
	},
	{ n: 22, kind: "movie", answer: "Чебурашка. История новогоднего чуда", image: "./music/movie9.jpg" },
	{ n: 23, kind: "bonus", amount: 200000 },
	{
		n: 24,
		kind: "song",
		riddles: ["Нам ни жарко, ни холодно, ни страшно", "Что делаем, даже когда дрожим", "Зубастый ночной хищник", "Птица, которая охотится в темноте", "Работа уже назначена, не отмазаться", "Самое страшное время суток", "Трава с магической репутацией, которую скашиваем с припевом"],
		answer: "Юрий Никулин — «Песня про зайцев» (к/ф «Бриллиантовая рука»)",
		audio: "./music/song10.mp3",
	},
	{ n: 25, kind: "movie", answer: "Серебряные коньки", image: "./music/movie10.jpg" },
];

const TASKS: Task[] = [
	{
		id: "boxes",
		number: 1,
		kicker: "Испытание 1 · выбор капитанов",
		title: "Обмен подарками",
		slides: [
			{
				description: "Капитаны команд по очереди выбирают себе коробку с подарком. Когда выбор сделан, коробки открываются — но содержимое увидят только командиры.",
				image: "./gifts.jpeg",
				rules: [
					"Четыре коробки: персональный подарок, +150 000 КР, −75 000 КР или без бонуса.",
					"Содержимое коробок видят только командиры команд.",
				],
			},
			{
				description: "Коробки открыты, командиры знают, что внутри. Начинается аукцион обменов: команды могут предлагать друг другу обменяться коробками.",
				image: "./gifts.jpeg",
				rules: [
					"Если команде официально предложили обмен — она обязана его принять.",
					"Не более двух обменов за раунд.",
				],
				shop: ["swap-1"],
			},
			{
				description: "Аукцион обменов продолжается. Кто ещё не рискнул — сейчас самое время: впереди последний обмен.",
				image: "./gifts.jpeg",
				rules: [
					"Если команде официально предложили обмен — она обязана его принять.",
					"После второго обмена коробки остаются у команд до конца игры.",
				],
				shop: ["swap-2"],
			},
		],
		hostNotes: "Содержимое видят только командиры. Объявляйте результат вслух после выбора. Открытие коробок — кнопками на пульте.",
	},
	{
		id: "code",
		number: 2,
		kicker: "Испытание 2 · командная головоломка",
		title: "Код доступа",
		slides: [
			{
				description: "Пять загадок — пять цифр финального кода. Решаете всей командой. Кто быстрее соберёт код — тот заберёт больше всех.",
				image: "./code.jpeg",
				payouts: [
					{ place: "1 место", amount: "+100 000 КР" },
					{ place: "2 место", amount: "+75 000 КР" },
					{ place: "3 место", amount: "+50 000 КР" },
					{ place: "4 место", amount: "−50 000 КР" },
				],
			},
			{
				items: [
					"Три игрушки висят сверху вниз: шар выше звезды, но ниже колокольчика. На какой позиции шар?",
					"Сколько лучей у классической снежинки?",
					"Все подарки красные, кроме двух; синие, кроме двух; зелёные, кроме двух. Сколько подарков?",
					"Продолжите ряд: 10, 8, 6, 4, …",
					"Сколько звуков в слове «ёлка»? Считайте звуки, не буквы.",
				],
				rules: ["Составьте код из пяти ответов и первыми назовите его ведущему."],
				shop: ["small-hint", "big-hint", "spy", "joker"],
			},
		],
		hostNotes: "Начисление по местам: 1-е +100 000, 2-е +75 000, 3-е +50 000, 4-е −50 000 КР.",
	},
	{
		id: "last-step",
		number: 3,
		kicker: "Испытание 3 · стратегия",
		title: "Последний шаг",
		slides: [
			{
				description: "Команды выбирают соперника, чью фишку не хотят продвинуть. Все невыбранные фишки идут вперёд на одну клетку.",
				rules: [
					"Одного соперника нельзя выбирать повторно в рамках одного этапа.",
					"Команды могут тратить деньги, чтобы сдвинуть фишку на шаг назад.",
					"Побеждает команда, которая первой достигнет финиша и удержит позицию до конца контрольного хода.",
					"Победитель получает +105 000 КР.",
				],
			},
			{
				description: "Этап идёт: выбирайте, кого не пустить вперёд, и не забывайте про магазин — он может решить исход гонки.",
				rules: [
					"Все невыбранные фишки идут вперёд на одну клетку.",
					"Победитель получает +105 000 КР.",
				],
				shop: ["immunity", "back-step", "reset-joker"],
			},
		],
		hostNotes: "Магазин: иммунитет — 100 000; шаг назад сопернику — 65 000; случайная команда на старт — 250 000 КР.",
	},
	{
		id: "auction",
		number: 4,
		kicker: "Испытание 4 · открытый торг",
		title: "Аукцион подарков",
		slides: [
			{
				description: "Игроки выставляют реальные личные вещи, которые готовы передать. Другие команды могут выкупить лот по предложенной цене.",
				image: "./sale.jpeg",
				rules: [
					"Передача предмета — только по согласию владельца.",
					"Все лоты должны соответствовать правилам площадки и цензуре.",
					"После аукциона игроков ведущий выставляет свои призы.",
				],
			},
			{
				description: "Торг идёт! Выкупайте лоты других команд и следите за призами ведущего.",
				image: "./sale.jpeg",
				rules: ["После аукциона игроков ведущий выставляет свои призы."],
				shop: ["golden-ticket", "insurance", "music-slot"],
			},
		],
		hostNotes: "В черновике как идеи лотов ведущих указаны крем, печенье и «сиксевен». Цены пока не заданы.",
	},
	{
		id: "break",
		number: null,
		kicker: "Пауза между испытаниями",
		title: "Перерыв",
		slides: [
			{
				description: "Короткая передышка. Подкрепитесь, обсудите стратегию — а команда, купившая «Музло», выбирает песню на этот перерыв.",
				shop: ["music-slot"],
			},
		],
		hostNotes: "Стандартный перерыв — 10 минут. «Музло» можно продать только одной команде.",
	},
	{
		id: "music",
		number: 5,
		kicker: "Испытание 5 · музыка и кино",
		title: "Музыкальная биржа",
		slides: [
			{
				description: "Игровое поле 5×5: за клетками спрятаны песни, кадры из новогодних фильмов и денежные бонусы. Команда выбирает клетку и делает ставку на свой ответ.",
				rules: [
					"В клетках с песней звучит фрагмент — угадайте её по подсказкам и музыке.",
					"В клетках с кадром — назовите новогодний фильм по кадру.",
					"Верный ответ увеличивает ставку в 1,5 раза, неверный — ставка сгорает.",
					"Бонусные клетки сразу приносят команде КР.",
				],
			},
			{
				board: true,
				shop: ["music-slot", "spy-next", "sabotage"],
			},
		],
		hostNotes: "Открывайте клетки кнопками на пульте: фрагмент играет на экране, ответ виден только вам — жмите «Показать ответ», когда команда ответит. Выигрыш (ставка ×1,5) и сгоревшую ставку вносите корректировкой баланса. Бонусные клетки: +100 000, +75 000, +50 000, +150 000, +200 000 КР.",
	},
	{
		id: "envelope",
		number: 6,
		kicker: "Испытание 6 · закрытые конверты",
		title: "Тайное предложение",
		slides: [
			{
				description: "Каждая команда получает три закрытых конверта разной сложности и сама выбирает, какой открыть, не зная точного задания.",
				image: "./hush.jpeg",
				rules: [
					"Лёгкий конверт — награда 50 000 КР, ставка для открытия 0.",
					"Средний конверт — награда 150 000 КР, ставка 45 000 КР.",
					"Сложный конверт — награда 250 000 КР, ставка 75 000 КР.",
					"Последний шанс использовать купленные бонусы.",
				],
			},
			{
				description: "Конверты вскрываются! Выполняйте задания и забирайте награды.",
				image: "./hush.jpeg",
				rules: ["Ставка списывается при открытии конверта."],
				shop: ["insurance", "spy-next", "lure"],
			},
		],
		hostNotes: "Ставка списывается при открытии конверта. Пример лёгкого задания — «Новогодний счёт»: посчитать букву «о» в предложении (2 минуты, ответ 7). Пример сложного: расшифровать числа в буквы по алфавиту и прочитать слово задом наперёд.",
	},
	{
		id: "bag",
		number: 7,
		kicker: "Испытание 7 · риск-аукцион",
		title: "Кот в мешке",
		slides: [
			{
				description: "Финальный аукцион с риском, рулеткой и входным билетом. Участие по желанию: вход 50 000 КР, с собой можно взять до 200 000 КР.",
				image: "./bag.png",
				rules: [
					"Раунд 1 — рулетка: 30% удвоить ставку, 50% — ставка сгорает, 20% — персональный подарок.",
					"Раунд 2 — листочки: ставки на игроков, победитель забирает ставку проигравшего.",
					"Раунд 3 — аукцион вслепую: наибольшая ставка получает гарантированный приз, остальные ставки сгорают.",
				],
			},
			{
				description: "Рулетка крутится, ставки растут. Финал игры — всё решается здесь.",
				image: "./bag.png",
				rules: ["Вход 50 000 КР, с собой — до 200 000 КР."],
				shop: ["insurance"],
			},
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
	break: [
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
		slide: 0,
		timer: { remaining: 7200, running: false, startedAt: null },
		shopOpen: true,
		shopItems: STORE_BY_TASK.boxes,
		openedBoxes: [],
		boxOutcomes: {},
		roulette: null,
		music: { opened: [], active: null, reveal: false },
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

async function tokenHashMatches(provided: string, expectedHashHex: string): Promise<boolean> {
	const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(provided)));
	const bytes = expectedHashHex.match(/[0-9a-f]{2}/gi) ?? [];
	const expected = new Uint8Array(bytes.map((pair) => parseInt(pair, 16)));
	if (digest.length !== expected.length || expected.length === 0) return false;
	return crypto.subtle.timingSafeEqual(digest, expected);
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
		state.slide ??= 0;
		state.roulette ??= null;
		state.music ??= { opened: [], active: null, reveal: false };
		if (state.roulette && !state.roulette.appliedAt && Date.now() - state.roulette.at > 15000) {
			this.applyRoulette(state);
			this.writeState(state);
		}
		const slides = TASKS.find((task) => task.id === state.activeTask)?.slides ?? [];
		state.slide = Math.min(Math.max(0, state.slide), Math.max(0, slides.length - 1));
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
			roulette: state.roulette && view === "screen" && !state.roulette.appliedAt
				? { ...state.roulette, outcome: null } as unknown as RouletteResult
				: state.roulette,
			musicCells: MUSIC_CELLS.map((cell) => {
				if (view === "host" || (state.music.reveal && state.music.active === cell.n)) return cell;
				const { answer, ...publicCell } = cell;
				return publicCell;
			}),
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

	private applyRoulette(state: GameState): boolean {
		const r = state.roulette;
		if (!r || r.appliedAt) return false;
		const team = state.teams.find((item) => item.id === r.teamId);
		if (team) {
			if (r.outcome === "double") team.balance += r.amount;
			if (r.outcome === "burn") team.balance -= r.amount;
		}
		r.appliedAt = Date.now();
		const outcomeText = r.outcome === "double"
			? `удвоение +${r.amount} КР`
			: r.outcome === "burn"
				? `ставка сгорела −${r.amount} КР`
				: "персональный подарок";
		state.log.unshift(`Рулетка · ${r.teamName}: ставка ${r.amount} КР → ${outcomeText}`);
		return true;
	}

	async alarm(): Promise<void> {
		const state = this.readState();
		if (this.applyRoulette(state)) {
			state.log = state.log.slice(0, 100);
			this.writeState(state);
			this.broadcast(state);
		}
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
				state.slide = 0;
				state.roulette = null;
				state.shopItems = STORE_BY_TASK[action.taskId];
				state.shopOpen = true;
				break;
			case "slide": {
				const task = TASKS.find((item) => item.id === state.activeTask);
				if (!task) throw new Error("Испытание не найдено");
				const next = state.slide + action.delta;
				if (next < 0 || next >= task.slides.length) throw new Error("Дальше слайдов нет");
				state.slide = next;
				state.roulette = null;
				break;
			}
			case "roulette": {
				if (state.activeTask !== "bag") throw new Error("Рулетка доступна в испытании «Кот в мешке»");
				if (state.roulette && !state.roulette.appliedAt) throw new Error("Дождитесь результата текущего броска");
				const team = state.teams.find((item) => item.id === action.teamId);
				if (!team) throw new Error("Команда не найдена");
				if (!Number.isSafeInteger(action.amount) || action.amount <= 0) throw new Error("Укажите ставку");
				if (action.amount > 200000) throw new Error("С собой можно взять до 200 000 КР");
				if (team.balance < action.amount) throw new Error("На балансе команды недостаточно КР");
				const roll = Math.random();
				const outcome: RouletteResult["outcome"] = roll < 0.3 ? "double" : roll < 0.8 ? "burn" : "gift";
				state.roulette = {
					teamId: team.id,
					teamName: team.name,
					teamColor: team.color,
					amount: action.amount,
					outcome,
					at: Date.now(),
					appliedAt: null,
				};
				await this.ctx.storage.setAlarm(Date.now() + ROULETTE_SPIN_MS);
				break;
			}
			case "roulette-apply": {
				if (!state.roulette) throw new Error("Нет активного броска рулетки");
				this.applyRoulette(state);
				break;
			}
			case "roulette-hide":
				state.roulette = null;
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
				const task = TASKS.find((entry) => entry.id === state.activeTask);
				if (!team) throw new Error("Команда не найдена");
				if (!item) throw new Error("Покупка недоступна для этого испытания");
				if (!task?.slides[state.slide]?.shop?.includes(item.id)) {
					throw new Error("Покупка недоступна на этом слайде");
				}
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
			case "music-open": {
				if (state.activeTask !== "music") throw new Error("Поле доступно в испытании «Музыкальная биржа»");
				const cell = MUSIC_CELLS.find((item) => item.n === action.cell);
				if (!cell) throw new Error("Клетка не найдена");
				if (state.music.opened.includes(cell.n)) throw new Error("Эта клетка уже открыта");
				if (state.music.active !== null) throw new Error("Сначала закройте текущую клетку");
				state.music.opened.push(cell.n);
				state.music.active = cell.n;
				state.music.reveal = false;
				state.log.unshift(`Музыкальная биржа: открыта клетка ${cell.n}`);
				break;
			}
			case "music-reveal": {
				if (state.music.active === null) throw new Error("Сначала откройте клетку");
				state.music.reveal = true;
				break;
			}
			case "music-close":
				state.music.active = null;
				state.music.reveal = false;
				break;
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
				|| !await tokenHashMatches(payload.token, this.env.HOST_PASSWORD_HASH)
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
		case "roulette-hide":
		case "roulette-apply":
		case "music-reveal":
		case "music-close":
			return true;
		case "select-task":
			return "taskId" in value && typeof value.taskId === "string";
		case "slide":
			return "delta" in value
				&& typeof value.delta === "number"
				&& (value.delta === 1 || value.delta === -1);
		case "roulette":
			return "teamId" in value
				&& typeof value.teamId === "string"
				&& "amount" in value
				&& typeof value.amount === "number"
				&& Number.isSafeInteger(value.amount);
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
		case "music-open":
			return "cell" in value
				&& typeof value.cell === "number"
				&& Number.isInteger(value.cell)
				&& value.cell >= 1
				&& value.cell <= 25;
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
			if (view === "host" && !await isAuthorized(request, env.HOST_PASSWORD_HASH)) {
				return jsonResponse({ error: "Неверный код ведущего" }, 401, headers);
			}
			return jsonResponse(await room.getState(view), 200, headers);
		}
		if (url.pathname === "/api/action" && request.method === "POST") {
			const length = Number(request.headers.get("Content-Length") ?? 0);
			if (length > 4096) return jsonResponse({ error: "Слишком большой запрос" }, 413, headers);
			try {
				const action: unknown = await request.json();
				if (!await isAuthorized(request, env.HOST_PASSWORD_HASH, (action as { token?: unknown })?.token)) {
					return jsonResponse({ error: "Неверный код ведущего" }, 401, headers);
				}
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

async function isAuthorized(request: Request, expectedHashHex: string, bodyToken?: unknown): Promise<boolean> {
	const url = new URL(request.url);
	const header = request.headers.get("Authorization");
	const candidates = [
		typeof bodyToken === "string" ? bodyToken : null,
		url.searchParams.get("token"),
		header?.startsWith("Bearer ") ? header.slice(7) : null,
	];
	for (const candidate of candidates) {
		if (candidate && await tokenHashMatches(candidate, expectedHashHex)) return true;
	}
	return false;
}
