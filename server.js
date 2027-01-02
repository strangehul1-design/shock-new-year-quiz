const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, "public");
const PORT = Number(process.env.PORT) || 4173;
const STATE_FILE = path.join(ROOT, "game-state.json");
const teams = [
  { id: "team-1", name: "Команда 1", players: null, color: "#e5b95e", balance: 500000 },
  { id: "team-2", name: "Команда 2", players: null, color: "#83c7a6", balance: 500000 },
  { id: "team-3", name: "Команда 3", players: null, color: "#93aee8", balance: 500000 },
  { id: "team-4", name: "Команда 4", players: null, color: "#e38a78", balance: 500000 },
];
const tasks = [
  {
    id: "boxes", number: 1, kicker: "Испытание 1 · выбор капитанов",
    title: "Обмен подарками",
    slides: [
      {
        description: "Капитаны команд по очереди выбирают себе коробку с подарком. Когда выбор сделан, коробки открываются — но содержимое увидят только командиры.",
        image: "/gifts.jpeg",
        rules: [
          "Четыре коробки: персональный подарок, +150 000 КР, −75 000 КР или без бонуса.",
          "Содержимое коробок видят только командиры команд.",
        ],
      },
      {
        description: "Коробки открыты, командиры знают, что внутри. Начинается аукцион обменов: команды могут предлагать друг другу обменяться коробками.",
        image: "/gifts.jpeg",
        rules: [
          "Если команде официально предложили обмен — она обязана его принять.",
          "Не более двух обменов за раунд.",
        ],
        shop: ["swap-1"],
      },
      {
        description: "Аукцион обменов продолжается. Кто ещё не рискнул — сейчас самое время: впереди последний обмен.",
        image: "/gifts.jpeg",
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
    id: "code", number: 2, kicker: "Испытание 2 · командная головоломка",
    title: "Код доступа",
    slides: [
      {
        description: "Пять загадок — пять цифр финального кода. Решаете всей командой. Кто быстрее соберёт код — тот заберёт больше всех.",
        image: "/code.jpeg",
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
    answers: ["2", "6", "3", "2", "5"],
    answerCode: "2 – 6 – 3 – 2 – 5",
    hostNotes: "Начисление по местам: 1-е +100 000, 2-е +75 000, 3-е +50 000, 4-е −50 000 КР.",
  },
  {
    id: "last-step", number: 3, kicker: "Испытание 3 · стратегия",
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
        race: true,
        shop: ["immunity", "back-step", "reset-joker"],
      },
    ],
    hostNotes: "Магазин этого испытания: иммунитет от шага назад — 100 000; шаг назад сопернику — 65 000; случайная команда возвращается на старт — 250 000 КР.",
  },
  {
    id: "break", number: null, kicker: "Пауза между испытаниями",
    title: "Перерыв",
    slides: [
      {
        description: "Передышка и большой магазин: тратьте КР на преимущества перед финальными испытаниями. Следите за остатком товаров!",
        shop: ["insurance", "spy-next", "sabotage", "lure", "golden-ticket", "music-slot", "hidden-lot", "mini-game"],
      },
    ],
    hostNotes: "Стандартный перерыв — 10 минут. «Скрытый лот» — позор ведущих: поют песню и танцуют. «Супер мини игра» — «Кенгуру», игра для всех. Игроки не видят их описаний.",
  },
  {
    id: "auction", number: 4, kicker: "Испытание 4 · открытый торг",
    title: "Аукцион подарков",
    slides: [
      {
        description: "Игроки выставляют реальные личные вещи, которые готовы передать. Другие команды могут выкупить лот по предложенной цене.",
        image: "/sale.jpeg",
        rules: [
          "Передача предмета — только по согласию владельца.",
          "Все лоты должны соответствовать правилам площадки и цензуре.",
          "После аукциона игроков ведущий выставляет свои призы.",
        ],
      },
      {
        description: "Торг идёт! Выкупайте лоты других команд и следите за призами ведущего.",
        image: "/sale.jpeg",
        rules: ["После аукциона игроков ведущий выставляет свои призы."],
      },
    ],
    hostNotes: "В черновике как идеи лотов ведущих указаны крем, печенье и «сиксевен». Цены пока не заданы.",
  },
  {
    id: "music", number: 5, kicker: "Испытание 5 · музыка и кино",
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
      },
    ],
    hostNotes: "Выберите команду, наберите ставку и нажмите клетку — ставка сгорает сразу. Ответ виден только вам; когда команда ответит, жмите «Показать ответ» — на экране заиграет песня с нужного момента. Затем «Верно» (+ставка ×1,5) или «Неверно» — начисление автоматическое. Бонусные клетки: +30 000, +20 000, +40 000, +50 000, +30 000 КР.",
  },
  {
    id: "envelope", number: 6, kicker: "Испытание 6 · закрытые конверты",
    title: "Тайное предложение",
    slides: [
      {
        description: "Каждая команда получает три закрытых конверта разной сложности и сама выбирает, какой открыть, не зная точного задания.",
        image: "/hush.jpeg",
        rules: [
          "Лёгкий конверт — награда 50 000 КР, ставка для открытия 0.",
          "Средний конверт — награда 150 000 КР, ставка 45 000 КР.",
          "Сложный конверт — награда 250 000 КР, ставка 75 000 КР.",
          "Последний шанс использовать купленные бонусы.",
        ],
      },
      {
        description: "Конверты вскрываются! Выполняйте задания и забирайте награды.",
        image: "/hush.jpeg",
        rules: ["Ставка списывается при открытии конверта."],
        shop: ["insurance", "spy-next", "lure"],
      },
    ],
    hostNotes: "Ставка списывается при открытии конверта. Пример лёгкого задания — «Новогодний счёт»: посчитать букву «о» в предложении (2 минуты, ответ 7). Пример сложного: расшифровать числа в буквы по алфавиту и прочитать слово задом наперёд.",
  },
  {
    id: "bag", number: 7, kicker: "Испытание 7 · риск-аукцион",
    title: "Кот в мешке",
    slides: [
      {
        description: "Финальный аукцион с риском, рулеткой и входным билетом. Участие по желанию: вход 50 000 КР, с собой можно взять до 200 000 КР.",
        image: "/bag.png",
        rules: [
          "Раунд 1 — рулетка: 30% удвоить ставку, 50% — ставка сгорает, 20% — персональный подарок.",
          "Раунд 2 — листочки: ставки на игроков, победитель забирает ставку проигравшего.",
          "Раунд 3 — аукцион вслепую: наибольшая ставка получает гарантированный приз, остальные ставки сгорают.",
        ],
      },
      {
        description: "Рулетка крутится, ставки растут. Финал игры — всё решается здесь.",
        image: "/bag.png",
        rules: ["Вход 50 000 КР, с собой — до 200 000 КР."],
        shop: ["insurance"],
      },
    ],
    hostNotes: "Входной билет 50 000 КР списывается с команды перед стартом. Приз третьего раунда — например, пицца.",
  },
  {
    id: "letters", number: 8, kicker: "Испытание 8 · словесный спринт",
    title: "Битва букв",
    slides: [
      {
        description: "Каждая команда по очереди за 10 секунд называет новогодние и зимние слова на свою букву. Каждое слово приносит +35 000 КР.",
        rules: [
          "10 секунд на команду.",
          "Только новогодние и зимние слова на свою букву.",
          "Запретные слова называть нельзя — иначе ответ не засчитывается.",
          "За каждое названное слово +35 000 КР.",
          "Балансы команд на этом испытании скрыты.",
        ],
      },
      {
        letter: {
          teamId: "team-1",
          letter: "С",
          forbidden: ["Снег", "Снеговик"],
          examples: ["Салат", "Свеча", "Серпантин", "Сюрприз", "Сани", "Селёдка под шубой", "Сапог для подарков", "Сказка"],
        },
      },
      {
        letter: {
          teamId: "team-2",
          letter: "П",
          forbidden: ["Подарок", "Праздник"],
          examples: ["Петарды", "Просекко", "Пряник", "Повар", "Письмо Деду Морозу", "Полночь", "Плед", "Проводы"],
        },
      },
      {
        letter: {
          teamId: "team-3",
          letter: "К",
          forbidden: ["Конфеты", "Куранты"],
          examples: ["Карамель", "Колпак", "Камин", "Карнавал", "Каникулы", "Кутерьма", "Коньяк", "Кот — символ года"],
        },
      },
      {
        letter: {
          teamId: "team-4",
          letter: "Г",
          forbidden: ["Гирлянда", "Гости"],
          examples: ["Глинтвейн", "Гусь", "Гороскоп", "Гном", "Гадание", "Градус", "Галстук для корпоратива"],
        },
      },
    ],
    hostNotes: "Жмите «Старт 10 секунд», затем вводите число засчитанных слов — начисление идёт команде текущего слайда. Примеры слов показаны только вам.",
  },
  {
    id: "finale", number: 9, kicker: "Финал · итоги вечера",
    title: "Победители",
    slides: [
      {
        finale: true,
      },
    ],
    hostNotes: "Открывайте слайд — на экране салют и итоговая таблица. Балансы снова видны.",
  },
];
const ITEM_STOCK = {
  "insurance": 1,
  "spy-next": 2,
  "sabotage": 2,
  "lure": 2,
  "golden-ticket": 1,
  "music-slot": 4,
  "hidden-lot": 1,
  "mini-game": 1,
};
const RACE_FINISH = 6;
const storeByTask = {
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
    { id: "reset-joker", name: "Джокер", description: "Случайная команда возвращается на старт", price: 150000 },
  ],
  auction: [],
  break: [
    { id: "insurance", name: "Страховка", description: "Отменяет одну потерю баланса", price: 70000 },
    { id: "spy-next", name: "Шпионаж", description: "Узнать часть информации о следующем задании", price: 95000 },
    { id: "sabotage", name: "Саботаж", description: "Соперник зарабатывает вдвое меньше чем мог бы (случайно, 1 раунд)", price: 130000 },
    { id: "lure", name: "Переманивание", description: "Заставить соперника отказаться от только что полученной покупки", price: 150000 },
    { id: "golden-ticket", name: "Золотой билет", description: "Гарантированный персональный подарок (для одного участника)", price: 170000 },
    { id: "music-slot", name: "Музыка", description: "Поставить свою песню на время перерыва", price: 50000 },
    { id: "hidden-lot", name: "Скрытый лот", description: "Позор ведущих: поют песню и танцуют", price: 250000, secret: true },
    { id: "mini-game", name: "Супер мини игра", description: "«Кенгуру» — игра для всех", price: 65000, secret: true },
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
const boxOutcomes = {
  1: "Персональный подарок",
  2: "+150 000 КР команде",
  3: "−75 000 КР команде",
  4: "«Счастливого Нового года!» — без бонуса",
};
const musicCells = [
  {
    n: 1, kind: "song",
    riddles: ["Счастливая цифра", "Цвет снега", "Животное из популярной песни группы «Любэ»"],
    answer: "Лариса Долина — «Три белых коня» (к/ф «Чародеи»)",
    audio: "./music/song1.mp3",
    audioStart: 39.919,
    audioEnd: 106.153,
  },
  { n: 2, kind: "movie", answer: "Умка", image: "./music/movie1.jpg" },
  { n: 3, kind: "bonus", amount: 30000 },
  {
    n: 4, kind: "song",
    riddles: ["Украшения колючей красавицы", "Огонёк, который задувают с желанием", "Громкий сюрприз с конфетти", "Тайник, который дед принёс летом"],
    answer: "Инна Маликова и «Новые Самоцветы» — «Новогодние игрушки»",
    audio: "./music/song2.mp3",
    audioStart: 63.411,
    audioEnd: 156.336,
  },
  { n: 5, kind: "movie", answer: "Один дома", image: "./music/movie2.jpg" },
  {
    n: 6, kind: "song",
    riddles: ["Одеяло с неба на все дворы", "Деревья, наряжаемые раз в год", "Бесплатный аттракцион от мороза", "Два бревна, летящие по снегу", "Карета, которую малыш везёт за верёвочку", "Головной убор с двусторонней акустикой"],
    answer: "«Дилижанс» — «Новогодняя»",
    audio: "./music/song3.mp3",
    audioStart: 34.5,
    audioEnd: 130.295,
  },
  { n: 7, kind: "bonus", amount: 20000 },
  { n: 8, kind: "movie", answer: "Ирония судьбы, или С лёгким паром!", image: "./music/movie3.jpg" },
  {
    n: 9, kind: "song",
    riddles: ["Праздник мандаринов и оливье", "Он не ползёт, а летит к нам", "Волшебство уже на пороге", "Желание из-под ёлки исполняется", "Вера в лучшее круглый год", "Гости подарили открытку без номинала"],
    answer: "«Дискотека Авария» — «Новогодняя»",
    audio: "./music/song4.mp3",
    audioStart: 37.4,
    audioEnd: 267.827,
  },
  { n: 10, kind: "movie", answer: "Морозко", image: "./music/movie4.jpg" },
  { n: 11, kind: "bonus", amount: 40000 },
  {
    n: 12, kind: "song",
    riddles: ["Акушерка из тайги вместо роддома", "Пять лет на ровном месте без переездов", "Гардероб, которому не нужны ни дублёнка, ни сарафан", "Фигура, как у школьной указки, и цвет, как у кузнечика"],
    answer: "«В лесу родилась ёлочка»",
    audio: "./music/song5.mp3",
    audioStart: 7.493,
    audioEnd: 84.978,
  },
  { n: 13, kind: "movie", answer: "Щелкунчик", image: "./music/movie5.jpg" },
  {
    n: 14, kind: "song",
    riddles: ["Три слога веселья", "Снежная особа цвета первого снега", "Визит без звонка — просто открылась дверь", "Дворник снежного царства вышла на работу"],
    answer: "София Ротару — «Белая зима»",
    audio: "./music/song6.mp3",
    audioStart: 44.9,
    audioEnd: 152.629,
  },
  { n: 15, kind: "bonus", amount: 50000 },
  { n: 16, kind: "movie", answer: "Снежная королева", image: "./music/movie6.jpg" },
  {
    n: 17, kind: "song",
    riddles: ["Где-то далеко, где даже летом минус тридцать", "Косолапые тяжеловесы качают планету, как кровать для малыша", "Мимо проплывают эпохи, как айсберги в океане", "Водные просторы дремлют под бронёй изо льда", "Снова качают — и наш шар с нами вместе крутится"],
    answer: "Аида Ведищева — «Песенка о медведях»",
    audio: "./music/song7.mp3",
    audioStart: 5.118,
    audioEnd: 155.256,
  },
  { n: 18, kind: "movie", answer: "Гринч — похититель Рождества", image: "./music/movie7.jpg" },
  {
    n: 19, kind: "song",
    riddles: ["Столько пальцев на одной руке и минут на перерыв", "Звон, который куранты подарят на пороге праздника", "Столько же пальцев — и снова минут", "Тех, кто дулся друг на друга, снова сделают одной командой"],
    answer: "Людмила Гурченко — «Пять минут» (к/ф «Карнавальная ночь»)",
    audio: "./music/song8.mp3",
    audioStart: 20.584,
    audioEnd: 176.704,
  },
  { n: 20, kind: "movie", answer: "Зима в Простоквашино", image: "./music/movie8.jpg" },
  {
    n: 21, kind: "song",
    riddles: ["Зима взвыла серебряным свистом", "Ливень отбивает дробь, упругий, как струна", "Звёзды кружат в хороводе вокруг полюса", "Улицы шумят, как пчелиные ульи", "Люди как люди — а видят только спины", "Все идут своей дорогой, не оборачиваясь", "Часть из них исчезает из жизни навсегда", "И потом уже никакие поиски не помогут"],
    answer: "Нина Бродская — «Звенит январская вьюга» (к/ф «Иван Васильевич меняет профессию»)",
    audio: "./music/song9.mp3",
    audioStart: 34.832,
    audioEnd: 117.641,
  },
  { n: 22, kind: "movie", answer: "Чебурашка. История новогоднего чуда", image: "./music/movie9.jpg" },
  { n: 23, kind: "bonus", amount: 30000 },
  {
    n: 24, kind: "song",
    riddles: ["Нам ни жарко, ни холодно, ни страшно", "Что делаем, даже когда дрожим", "Зубастый ночной хищник", "Птица, которая охотится в темноте", "Работа уже назначена, не отмазаться", "Самое страшное время суток", "Трава с магической репутацией, которую скашиваем с припевом"],
    answer: "Юрий Никулин — «Песня про зайцев» (к/ф «Бриллиантовая рука»)",
    audio: "./music/song10.mp3",
    audioStart: 32.625,
    audioEnd: 131.096,
  },
  { n: 25, kind: "movie", answer: "Серебряные коньки", image: "./music/movie10.jpg" },
];

function defaultState() {
  return {
    teams,
    playerCount: 30,
    tasks,
    activeTask: "boxes",
    slide: 0,
    timer: { remaining: 7200, running: false, startedAt: null },
    shopOpen: true,
    shopItems: storeByTask.boxes,
    openedBoxes: [],
    boxOutcomes: {},
    roulette: null,
    music: { opened: [], active: null, reveal: false, playing: false, bet: null },
    race: Object.fromEntries(teams.map((team) => [team.id, 0])),
    sprint: { running: false, startedAt: null },
    stock: { ...ITEM_STOCK },
    log: [],
  };
}

function loadState() {
  try {
    const saved = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
    const initial = defaultState();
    const merged = { ...initial, ...saved, tasks, shopItems: storeByTask[saved.activeTask] || [] };
    const slides = tasks.find((task) => task.id === merged.activeTask)?.slides || [];
    merged.slide = Math.min(Math.max(0, merged.slide || 0), Math.max(0, slides.length - 1));
    merged.music = { opened: [], active: null, reveal: false, playing: false, bet: null, ...(merged.music || {}) };
    merged.race = merged.race || Object.fromEntries(teams.map((team) => [team.id, 0]));
    merged.sprint = merged.sprint || { running: false, startedAt: null };
    merged.stock = { ...ITEM_STOCK, ...(merged.stock || {}) };
    return merged;
  } catch (error) {
    if (error.code === "ENOENT") return defaultState();
    throw new Error(`Не удалось загрузить сохранённое состояние игры: ${error.message}`);
  }
}

let state = loadState();
const clients = new Set();

function remainingTime() {
  if (!state.timer.running || !state.timer.startedAt) return state.timer.remaining;
  const remaining = Math.max(0, state.timer.remaining - Math.floor((Date.now() - state.timer.startedAt) / 1000));
  if (remaining === 0) state.timer = { remaining: 0, running: false, startedAt: null };
  return remaining;
}

function publicState(role) {
  const result = {
    ...state,
    timer: { ...state.timer, remaining: remainingTime() },
    boxOutcomes: role === "host" ? state.boxOutcomes : {},
    boxOptions: role === "host" ? boxOutcomes : undefined,
    roulette: state.roulette && role !== "host" && !state.roulette.appliedAt
      ? { ...state.roulette, outcome: null }
      : state.roulette,
    shopItems: state.shopItems.map((item) => {
      const left = item.id in ITEM_STOCK ? (state.stock[item.id] ?? ITEM_STOCK[item.id]) : null;
      const masked = item.secret && role !== "host"
        ? { ...item, description: "Сюрприз — содержимое узнаете после покупки" }
        : item;
      return { ...masked, left };
    }),
    musicCells: musicCells.map((cell) => {
      if (role === "host" || (state.music.reveal && state.music.active === cell.n)) return cell;
      const { answer, ...publicCell } = cell;
      return publicCell;
    }),
    log: role === "host" ? state.log : [],
    tasks: state.tasks.map((task) => {
      const { answers, answerCode, hostNotes, ...publicTask } = task;
      return role === "host" ? { ...publicTask, answers, answerCode, hostNotes } : publicTask;
    }),
  };
  return result;
}

function saveState() {
  state.timer.remaining = remainingTime();
  if (state.timer.running) state.timer.startedAt = Date.now();
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), "utf8");
}

function sendTo(client) {
  client.response.write(`data: ${JSON.stringify(publicState(client.role))}\n\n`);
}

function broadcast() {
  for (const client of clients) sendTo(client);
}

function getTeam(teamId) {
  const team = state.teams.find((item) => item.id === teamId);
  if (!team) throw new Error("Команда не найдена");
  return team;
}

const ROULETTE_SPIN_MS = 6000;
let rouletteTimer = null;

function settleRoulette(force = false) {
  const r = state.roulette;
  if (!r || r.appliedAt) return false;
  if (!force && Date.now() - r.at <= 15000) return false;
  const team = state.teams.find((item) => item.id === r.teamId);
  if (team) {
    if (r.outcome === "double") team.balance += r.amount;
    if (r.outcome === "burn") team.balance -= r.amount;
  }
  r.appliedAt = Date.now();
  return true;
}

function applyAction(action) {
  const previousState = state;
  state = JSON.parse(JSON.stringify(state));
  settleRoulette();
  try {
    switch (action.type) {
      case "game-reset":
        state = defaultState();
        break;
      case "timer-toggle":
        if (state.timer.running) {
          state.timer.remaining = remainingTime();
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
        if (!tasks.some((task) => task.id === action.taskId)) throw new Error("Испытание не найдено");
        state.activeTask = action.taskId;
        state.slide = 0;
        state.roulette = null;
        state.sprint = { running: false, startedAt: null };
        state.shopItems = storeByTask[action.taskId] || [];
        state.shopOpen = true;
        break;
      case "slide": {
        const task = tasks.find((item) => item.id === state.activeTask);
        const next = state.slide + action.delta;
        if (!task || next < 0 || next >= task.slides.length) throw new Error("Дальше слайдов нет");
        state.slide = next;
        state.roulette = null;
        state.sprint = { running: false, startedAt: null };
        break;
      }
      case "roulette": {
        if (state.activeTask !== "bag") throw new Error("Рулетка доступна в испытании «Кот в мешке»");
        if (state.roulette && !state.roulette.appliedAt) throw new Error("Дождитесь результата текущего броска");
        const team = getTeam(action.teamId);
        if (!Number.isSafeInteger(action.amount) || action.amount <= 0) throw new Error("Укажите ставку");
        if (action.amount > 200000) throw new Error("С собой можно взять до 200 000 КР");
        if (team.balance < action.amount) throw new Error("На балансе команды недостаточно КР");
        const roll = Math.random();
        const outcome = roll < 0.3 ? "double" : roll < 0.8 ? "burn" : "gift";
        state.roulette = { teamId: team.id, teamName: team.name, teamColor: team.color, amount: action.amount, outcome, at: Date.now(), appliedAt: null };
        clearTimeout(rouletteTimer);
        rouletteTimer = setTimeout(() => {
          if (settleRoulette(true)) {
            const outcomeText = state.roulette.outcome === "double"
              ? `удвоение +${state.roulette.amount} КР`
              : state.roulette.outcome === "burn"
                ? `ставка сгорела −${state.roulette.amount} КР`
                : "персональный подарок";
            state.log.unshift(`Рулетка · ${state.roulette.teamName}: ставка ${state.roulette.amount} КР → ${outcomeText}`);
            saveState();
            broadcast();
          }
        }, ROULETTE_SPIN_MS);
        break;
      }
      case "roulette-apply": {
        if (!state.roulette) throw new Error("Нет активного броска рулетки");
        if (settleRoulette(true)) {
          const outcomeText = state.roulette.outcome === "double"
            ? `удвоение +${state.roulette.amount} КР`
            : state.roulette.outcome === "burn"
              ? `ставка сгорела −${state.roulette.amount} КР`
              : "персональный подарок";
          state.log.unshift(`Рулетка · ${state.roulette.teamName}: ставка ${state.roulette.amount} КР → ${outcomeText}`);
        }
        break;
      }
      case "roulette-hide":
        state.roulette = null;
        break;
      case "toggle-shop":
        state.shopOpen = !state.shopOpen;
        break;
      case "balance": {
        const team = getTeam(action.teamId);
        if (!Number.isSafeInteger(action.amount) || action.amount === 0) throw new Error("Укажите сумму корректировки");
        if (team.balance + action.amount < 0) throw new Error("На балансе команды недостаточно КР");
        team.balance += action.amount;
        state.log.unshift(`${team.name}: ${action.amount > 0 ? "+" : "−"}${Math.abs(action.amount)} КР`);
        break;
      }
      case "award": {
        const team = getTeam(action.teamId);
        if (!Number.isSafeInteger(action.amount) || action.amount === 0) throw new Error("Некорректная награда");
        if (team.balance + action.amount < 0) throw new Error("На балансе команды недостаточно КР");
        team.balance += action.amount;
        state.log.unshift(`${team.name}: ${action.amount > 0 ? "+" : "−"}${Math.abs(action.amount)} КР`);
        break;
      }
      case "buy": {
        const team = getTeam(action.teamId);
        const item = state.shopItems.find((entry) => entry.id === action.itemId);
        const task = tasks.find((entry) => entry.id === state.activeTask);
        if (!item) throw new Error("Покупка недоступна для этого испытания");
        if (!task || !task.slides[state.slide] || !(task.slides[state.slide].shop || []).includes(item.id)) {
          throw new Error("Покупка недоступна на этом слайде");
        }
        if (!state.shopOpen) throw new Error("Сначала откройте магазин на экране");
        if (item.id in ITEM_STOCK && (state.stock[item.id] ?? ITEM_STOCK[item.id]) <= 0) throw new Error("Товар распродан");
        if (team.balance < item.price) throw new Error("На балансе команды недостаточно КР");
        team.balance -= item.price;
        if (item.id in ITEM_STOCK) state.stock[item.id] = (state.stock[item.id] ?? ITEM_STOCK[item.id]) - 1;
        state.log.unshift(`${team.name} купила: ${item.name} (−${item.price} КР)`);
        break;
      }
      case "open-box": {
        const box = Number(action.box);
        const team = getTeam(action.teamId);
        if (!boxOutcomes[box]) throw new Error("Коробка не найдена");
        if (state.openedBoxes.includes(box)) throw new Error("Эта коробка уже открыта");
        if (box === 3 && team.balance < 75000) throw new Error("На балансе команды недостаточно КР для этой коробки");
        state.openedBoxes.push(box);
        state.boxOutcomes[box] = `${team.name}: ${boxOutcomes[box]}`;
        if (box === 2) team.balance += 150000;
        if (box === 3) team.balance -= 75000;
        state.log.unshift(`Коробка ${box}: ${state.boxOutcomes[box]}`);
        break;
      }
      case "music-open": {
        if (state.activeTask !== "music") throw new Error("Поле доступно в испытании «Музыкальная биржа»");
        const cell = musicCells.find((item) => item.n === Number(action.cell));
        const team = getTeam(action.teamId);
        const amount = Number(action.amount);
        if (!cell) throw new Error("Клетка не найдена");
        if (state.music.opened.includes(cell.n)) throw new Error("Эта клетка уже открыта");
        if (state.music.active !== null) throw new Error("Сначала закройте текущую клетку");
        if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("Укажите ставку команды");
        if (team.balance < amount) throw new Error("На балансе команды недостаточно КР для ставки");
        team.balance -= amount;
        state.music.opened.push(cell.n);
        state.music.active = cell.n;
        state.music.reveal = false;
        state.music.playing = false;
        state.music.bet = { teamId: team.id, teamName: team.name, teamColor: team.color, amount };
        state.log.unshift(`Музыкальная биржа: ${team.name} поставила ${amount} КР на клетку ${cell.n}`);
        break;
      }
      case "music-judge": {
        const bet = state.music.bet;
        const cell = state.music.active !== null
          ? musicCells.find((item) => item.n === state.music.active)
          : undefined;
        if (!bet || !cell) throw new Error("Нет активной ставки");
        const team = state.teams.find((item) => item.id === bet.teamId);
        if (action.correct) {
          const payout = Math.round(bet.amount * 1.5);
          const bonus = cell.kind === "bonus" ? (cell.amount || 0) : 0;
          if (team) team.balance += payout + bonus;
          state.log.unshift(`Музыкальная биржа: верно! ${bet.teamName} получает ${payout} КР${bonus ? ` + бонус ${bonus} КР` : ""}`);
        } else {
          state.log.unshift(`Музыкальная биржа: неверно — ставка ${bet.amount} КР сгорела (${bet.teamName})`);
        }
        state.music.active = null;
        state.music.reveal = false;
        state.music.playing = false;
        state.music.bet = null;
        break;
      }
      case "music-reveal": {
        if (state.music.active === null) throw new Error("Сначала откройте клетку");
        const cell = musicCells.find((item) => item.n === state.music.active);
        state.music.reveal = true;
        if (cell && cell.kind === "song") state.music.playing = true;
        break;
      }
      case "music-close":
        state.music.active = null;
        state.music.reveal = false;
        state.music.playing = false;
        state.music.bet = null;
        break;
      case "race-move": {
        if (state.activeTask !== "last-step") throw new Error("Гонка доступна в испытании «Последний шаг»");
        const team = getTeam(action.teamId);
        const delta = Number(action.delta);
        if (delta !== 1 && delta !== -1) throw new Error("Фишка ходит на одну клетку");
        const current = state.race[team.id] || 0;
        const next = Math.min(RACE_FINISH, Math.max(0, current + delta));
        if (next === current) throw new Error(next === RACE_FINISH ? "Фишка уже на финише" : "Фишка на старте");
        state.race[team.id] = next;
        if (next === RACE_FINISH) state.log.unshift(`Гонка: ${team.name} на финише!`);
        break;
      }
      case "sprint-toggle":
        if (state.activeTask !== "letters") throw new Error("Спринт доступен в испытании «Битва букв»");
        state.sprint = state.sprint.running
          ? { running: false, startedAt: null }
          : { running: true, startedAt: Date.now() };
        break;
      default:
        throw new Error("Неизвестное действие");
    }
    saveState();
  } catch (error) {
    state = previousState;
    throw error;
  }
}

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
};

const server = http.createServer((request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  if (request.method === "GET" && url.pathname === "/api/state") {
    response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify(publicState(url.searchParams.get("view"))));
    return;
  }
  if (request.method === "GET" && url.pathname === "/api/events") {
    const client = { response, role: url.searchParams.get("view") };
    clients.add(client);
    response.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    sendTo(client);
    request.on("close", () => clients.delete(client));
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/action") {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 10000) request.destroy();
    });
    request.on("end", () => {
      try {
        applyAction(JSON.parse(body));
        response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        response.end(JSON.stringify({ state: publicState("host") }));
        broadcast();
      } catch (error) {
        response.writeHead(error.code ? 500 : 400, { "Content-Type": "application/json; charset=utf-8" });
        response.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }
  const relative = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1));
  const file = path.resolve(PUBLIC, relative);
  if (!file.startsWith(`${PUBLIC}${path.sep}`)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }
  fs.readFile(file, (error, content) => {
    if (error) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }
    response.writeHead(200, { "Content-Type": mimeTypes[path.extname(file)] || "application/octet-stream" });
    response.end(content);
  });
});

function networkAddresses() {
  return Object.values(os.networkInterfaces()).flat()
    .filter((item) => item && item.family === "IPv4" && !item.internal)
    .map((item) => item.address)
    .filter((address) => address.startsWith("10.") || address.startsWith("192.168.") || /^172\.(1[6-9]|2\d|3[01])\./.test(address));
}

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Экран: http://localhost:${PORT}/`);
  console.log(`Пульт: http://localhost:${PORT}/?view=host`);
  for (const address of networkAddresses()) console.log(`Для телефона в той же сети: http://${address}:${PORT}/?view=host`);
});

process.on("SIGINT", () => {
  saveState();
  server.close(() => process.exit(0));
});
