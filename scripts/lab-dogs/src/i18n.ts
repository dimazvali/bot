// Interface texts in Russian, English and Georgian. The language comes from ?lang=, then the lab-wide
// choice saved in localStorage ('lab-lang'), then <html lang> (the server sets it from the browser),
// then Russian. The kits' own texts (mission goals, endings, dog and action names, landmarks) are
// Russian; localizeKit() puts the chosen language over them after loading.
import type { Kit, MissionId } from './assets';

export type Lang = 'ru' | 'en' | 'ka';
export const LANGS: Lang[] = ['ru', 'en', 'ka'];

function pickLang(): Lang {
  if (typeof location === 'undefined') return 'ru'; // node: the tests
  const ok = (l: string | null | undefined): l is Lang => !!l && (LANGS as string[]).includes(l);
  const q = new URLSearchParams(location.search).get('lang');
  let stored: string | null = null;
  try { stored = localStorage.getItem('lab-lang'); } catch { /* storage off */ }
  return [q, stored, document.documentElement.lang].find(ok) ?? 'ru';
}

export const LANG: Lang = pickLang();

const ru = {
  ap: 'ОД', free: 'на свободе', on: 'вкл', off: 'выкл',
  soundOn: 'Включить звук', soundOff: 'Выключить звук',
  morning: 'Утро', day: 'День', evening: 'Вечер',
  timeTitle: '{label} — нажми, чтобы сменить время суток (L)', timeAria: 'Время суток: {label}',
  endEscape: 'Свобода!', endCapture: 'Поймали', endTimeout: 'Не успели',
  scoreEscape: 'Стая на свободе на {n}-м ходу из {max}.', scoreLost: 'Спасены {saved} из 3, ход {n} из {max}.',
  share: 'Поделиться', copied: 'Ссылка скопирована', pickMission: 'Другая миссия', next: 'дальше →', done: '✓ пройдена',
  shareWin: 'Bark & Order — {mission}: стая на свободе на {n}-м ходу из {max}. Сможешь быстрее?', shareLost: 'Bark & Order — {mission}: пошаговая тактика про собак в Тбилиси. Сможешь вывести стаю?',
  confirmRestart: 'Начать миссию заново? Сохранённая игра пропадёт.',
  resumed: 'Продолжаем с хода {n}. «Сначала» начнёт заново.',
  toPack: 'К стае', goto: 'Перейти…',
  fogged: '{place}: стая здесь ещё не была, всё в тумане.',
  patrolTurn: 'Ход патрулей',
  food: '{name} нашёл {what}: +{n} ОД.', foodF: '{name} нашла {what}: +{n} ОД.',
  news: '{name} понюхал угол. {line} +{n} ОД.', newsF: '{name} понюхала угол. {line} +{n} ОД.',
  laneOpened: 'Нинико открыла переулок у площади Свободы.',
  tagNoise: ' · шум 4', tagLink: ' · через переход', tagExit: ' · выход!', tagSeen: ' · на виду: {n}', tagNear: ' · рядом патруль',
  hintConfirm: 'Нажми на ту же клетку ещё раз, чтобы идти. Esc — отмена.',
  hintRun: 'Выбери конец рывка: ровно три клетки по прямой.',
  hintWalk: 'Нажми на клетку, чтобы проложить путь.',
  hintLink: ' Здесь вход в подземный переход: 2 ОД на ту сторону.',
  hintNoAp: 'У этой собаки кончились ОД. Выбери другую или заверши ход.',
  hintCover: '<b>Прикрытие:</b> до конца хода патрулей её не заметят.<br>',
  hintPick: 'Выбери собаку.',
  sniffCapture: '<b>Нюх:</b> {name} попадётся, если оставить как есть.<br>',
  sniffInfo: '<b>Нюх:</b> синим — куда пойдут патрули и куда будут смотреть.<br>',
  walkCost: '1 ОД / клетка', runNote: '3 клетки по прямой, шумно', noRoad: 'Нет прямой дороги',
  noteSniffFog: 'Прогноз и обзор шире', noteSniff: 'Прогноз патрулей', noteHelpCity: 'Откроет переулок', noteHelp: 'Откроет подъезд',
  noteBark: 'Шум на 9 клеток', oncePerGame: ' · раз за игру', oncePerRound: ' · раз за раунд',
  loadFail: 'Не получилось загрузить карту. Обнови страницу.',
  block_gone: 'Собака уже ушла', block_open: 'Уже открыто', block_far: 'Подойди вплотную к Нинико', block_used: 'Уже в этом раунде', block_ap: 'Не хватает ОД', block_none: 'Здесь некого звать',
  cornerOpen: 'Читать угол', cornerTitle: 'Угол · {place}', cornerLocal: 'Старая метка:', cornerEmpty: 'Здесь пока никто из игроков не отметился. Будь первым.', cornerLoading: 'Нюхаем…', cornerOffline: 'Метки других игроков сейчас не загрузились.', cornerName: 'Как тебя звать? Представься один раз', cornerNamePh: 'Например, Рыжий с Вардисубани', cornerYou: 'Ты — {name}', cornerTextPh: 'Оставь метку: новость, совет, сплетню (до 280 знаков)', cornerSend: 'Оставить метку', cornerClose: 'Дальше', cornerErr_name: 'Имя — хотя бы две буквы.', cornerErr_link: 'Без ссылок и адресов, пожалуйста.', cornerErr_empty: 'Напиши хоть пару слов.', cornerErr_rate: 'Слишком много меток подряд. Попробуй чуть позже.', cornerErr_token: 'Не узнали тебя. Представься ещё раз.', cornerErr_fail: 'Не получилось отправить. Попробуй ещё раз.',
  treeAction: 'Пометить дерево', treeNote: 'Почитать метки, оставить свою', treeNoteMarked: 'Меток здесь: {n}', treeTitle: 'Платан · {place}', treeTitleYard: 'Дерево во дворе', treeFar: 'Подойди к дереву вплотную, чтобы прочитать или оставить метку.',
  radio: 'Патрульный вызвал подмогу по рации: {n} идут проверить.', coverWalker: 'Прохожий прикрыл: {name} в этот раз не заметят.', tagWalker: ' · у прохожего', hintWalker: '<b>Рядом прохожий:</b> закончи ход здесь, и патруль собаку не заметит.<br>',
  // the page
  stageSololaki: 'Двор в Сололаки', stageRustaveli: 'Проспект Руставели', stageLisi: 'Дорога в приют у озера Лиси', chooseMission: 'Выбрать миссию', lab: 'Лаборатория', backLab: '← Лаборатория',
  saved: 'спасены', savedTitle: 'Спасены', round: 'ход', roundTitle: 'Ход', rules: 'Правила', restart: 'Сначала', menu: 'Меню',
  missions: 'Миссии', sololaki: 'Сололаки', rustaveli: 'Руставели', lisi: 'Лиси', subSololaki: 'двор, 10 ходов', subRustaveli: 'проспект, 132 хода', subLisi: 'озеро, 90 ходов',
  sound: 'Звук', time: 'Время суток', startOver: 'Начать заново', language: 'Язык',
  minimap: 'Карта: нажми, чтобы перейти', gotoAria: 'Перейти к месту', turnLeft: 'Повернуть влево (Q)', turnRight: 'Повернуть вправо (E)',
  pack: 'Стая', gotIt: 'Понятно', loading: 'Собираем двор…', loadingCity: 'Собираем проспект…', loadingLisi: 'Собираем берег…',
  helpTitle: 'Выведи стаю',
  legendView: 'видит патрульный — заметит собаку и пойдёт следом', legendCapture: 'рядом с патрульным — здесь ловят',
  legendExit: 'выход', legendForecast: 'прогноз Бублика',
  helpSololaki: [
    '<p>Бублик, Нана и Гела должны уйти из двора за 10 ходов. Двое патрульных обходят двор по кругу.</p>',
    '<li>В начале хода у каждой собаки <b>6 ОД</b>. <b>Шаг</b> — 1 ОД, <b>рывок</b> на 3 клетки — 2 ОД, но шумит.</li>',
    '<li>Первое нажатие прокладывает путь, второе — ведёт собаку. Esc отменяет.</li>',
    '<li>Арка на севере и переулок на востоке открыты. Подъезд на западе заперт: <b>Нана</b> может попросить Нинико открыть его.</li>',
    '<li><b>Бублик</b> берёт след и показывает, куда пойдут патрули. <b>Гела</b> лает, и патрульный идёт проверить место лая.</li>',
    '<li>Если в ход патруля собака окажется рядом с сотрудником, её поймают.</li>',
  ],
  helpRustaveli: [
    '<p>Стая начинает у Вардисубани и должна дойти по Руставели к площади Свободы за 132 хода. На проспекте 23 патрульных, а видно только то, что видят собаки: остальное скрыто туманом.</p>',
    '<li>В начале хода у каждой собаки <b>6 ОД</b>. <b>Шаг</b> — 1 ОД, <b>рывок</b> на 3 клетки — 2 ОД, но шумит.</li>',
    '<li>Первое нажатие прокладывает путь, второе — ведёт собаку. Esc отменяет.</li>',
    '<li>Выходы: на площадь Свободы и в парк. Переулок у площади заперт: его откроет <b>Нинико</b> у Парламента, если <b>Нана</b> подойдёт вплотную.</li>',
    '<li><b>Бублик</b> видит дальше всех, а взяв след, видит ещё дальше и показывает, куда пойдут патрули, которых видно. <b>Гела</b> лает, и патрульный идёт на звук.</li>',
    '<li>По городу разбросаны находки: <b>еда</b> (косточка, сосиски, миска) — +2 ОД. На углах и заборах прячутся <b>новости</b>: Бублик находит их нюхом, а кто наступит, получит +1 ОД и свежие сплетни. Каждый угол — доска объявлений, и каждый платан тоже: подойди к дереву и нажми на значок на стволе, чтобы почитать чужие метки и оставить свою. Облачко с числом над деревом — столько там уже меток.</li>',
    '<li>По проспекту гуляют <b>прохожие</b>: собаку, которая закончила ход вплотную к прохожему, патруль в этот раунд не заметит. Но патрульные тут шустрые: заметив собаку, они вызывают по рации всех в округе.</li>',
    '<li>Подземные переходы ведут на другую сторону проспекта за 2 ОД. Карта в углу: нажми на неё, чтобы перейти; Q и E поворачивают вид. Игра сохраняется сама.</li>',
    '<li>Если в ход патруля собака окажется рядом с сотрудником, её поймают.</li>',
  ],
  helpLisi: [
    '<p>Стая начинает на берегу Лиси и должна дойти до приюта D.O.G. за 90 ходов. Вдоль озера и по тропам ходят 10 патрульных, а видно только то, что видят собаки: остальное скрыто туманом.</p>',
    '<li>В начале хода у каждой собаки <b>6 ОД</b>. <b>Шаг</b> — 1 ОД, <b>рывок</b> на 3 клетки — 2 ОД, но шумит.</li>',
    '<li>Первое нажатие прокладывает путь, второе — ведёт собаку. Esc отменяет.</li>',
    '<li>Цель — ворота приюта на западе, за ними стаю ждут. Короткий путь идёт вдоль берега, там придётся подгадывать время; а можно обойти патрули через рощу.</li>',
    '<li><b>Бублик</b> видит дальше всех, а взяв след, видит ещё дальше и показывает, куда пойдут патрули, которых видно. <b>Гела</b> лает, и патрульный идёт на звук. Нинико здесь нет, так что <b>Нане</b> звать некого.</li>',
    '<li>По дороге попадаются находки: <b>еда</b> (косточка, сосиски, миска) — +2 ОД. <b>Новости</b> Бублик находит нюхом, а кто наступит, получит +1 ОД и свежие сплетни. Каждый платан — доска объявлений: подойди к дереву и нажми на значок на стволе, чтобы почитать чужие метки и оставить свою. Облачко с числом над деревом — столько там уже меток.</li>',
    '<li>У озера гуляют <b>прохожие</b>: собаку, которая закончила ход вплотную к прохожему, патруль в этот раунд не заметит. Но патрульные шустрые: заметив собаку, они вызывают по рации всех в округе.</li>',
    '<li>Карта в углу: нажми на неё, чтобы перейти; Q и E поворачивают вид. Игра сохраняется сама.</li>',
    '<li>Если в ход патруля собака окажется рядом с сотрудником, её поймают.</li>',
  ],
};

type Dict = typeof ru;

const en: Dict = {
  ap: 'AP', free: 'free', on: 'on', off: 'off',
  soundOn: 'Sound on', soundOff: 'Sound off',
  morning: 'Morning', day: 'Day', evening: 'Evening',
  timeTitle: '{label}: tap to change the time of day (L)', timeAria: 'Time of day: {label}',
  endEscape: 'Free!', endCapture: 'Caught', endTimeout: 'Too late',
  scoreEscape: 'The pack was free on turn {n} of {max}.', scoreLost: '{saved} of 3 saved, turn {n} of {max}.',
  share: 'Share', copied: 'Link copied', pickMission: 'Another mission', next: 'next →', done: '✓ done',
  shareWin: 'Bark & Order — {mission}: the pack was free on turn {n} of {max}. Can you do it faster?', shareLost: 'Bark & Order — {mission}: turn-based tactics with dogs in Tbilisi. Can you get the pack out?',
  confirmRestart: 'Start this mission over? The saved game will be lost.',
  resumed: 'Picking up at turn {n}. “Restart” begins again.',
  toPack: 'Back to the pack', goto: 'Go to…',
  fogged: '{place}: the pack has not been here yet, it is all fog.',
  patrolTurn: 'Patrols move',
  food: '{name} found {what}: +{n} AP.', foodF: '{name} found {what}: +{n} AP.',
  news: '{name} sniffed the corner. {line} +{n} AP.', newsF: '{name} sniffed the corner. {line} +{n} AP.',
  laneOpened: 'Niniko opened the lane by Freedom Square.',
  tagNoise: ' · noise 4', tagLink: ' · via underpass', tagExit: ' · exit!', tagSeen: ' · in view: {n}', tagNear: ' · patrol nearby',
  hintConfirm: 'Tap the same cell again to go. Esc cancels.',
  hintRun: 'Pick where the dash ends: exactly three cells in a straight line.',
  hintWalk: 'Tap a cell to plot a path.',
  hintLink: ' This is an underpass entrance: 2 AP to the other side.',
  hintNoAp: 'This dog is out of AP. Pick another one or end the turn.',
  hintCover: '<b>Covered:</b> nobody notices this dog until the patrols have moved.<br>',
  hintPick: 'Pick a dog.',
  sniffCapture: '<b>Nose:</b> {name} gets caught if you leave it like this.<br>',
  sniffInfo: '<b>Nose:</b> blue shows where the patrols will go and where they will look.<br>',
  walkCost: '1 AP / cell', runNote: '3 cells straight, noisy', noRoad: 'No straight path',
  noteSniffFog: 'Forecast, sees farther', noteSniff: 'Patrol forecast', noteHelpCity: 'Opens the lane', noteHelp: 'Opens the back door',
  noteBark: 'Noise over 9 cells', oncePerGame: ' · once a game', oncePerRound: ' · once a round',
  loadFail: 'The map did not load. Please reload the page.',
  block_gone: 'This dog is already out', block_open: 'Already open', block_far: 'Get right next to Niniko', block_used: 'Already used this round', block_ap: 'Not enough AP', block_none: 'Nobody to call here',
  cornerOpen: 'Read the corner', cornerTitle: 'Corner · {place}', cornerLocal: 'An old mark:', cornerEmpty: 'No player has left a mark here yet. Be the first.', cornerLoading: 'Sniffing…', cornerOffline: 'Other players’ marks did not load right now.', cornerName: 'What do they call you? Introduce yourself once', cornerNamePh: 'Say, the ginger one from Vardisubani', cornerYou: 'You are {name}', cornerTextPh: 'Leave a mark: news, a tip, gossip (up to 280 characters)', cornerSend: 'Leave a mark', cornerClose: 'Move on', cornerErr_name: 'A name needs at least two letters.', cornerErr_link: 'No links or handles, please.', cornerErr_empty: 'Write at least a couple of words.', cornerErr_rate: 'Too many marks in a row. Try again a bit later.', cornerErr_token: 'We did not recognise you. Introduce yourself again.', cornerErr_fail: 'Could not send it. Try again.',
  treeAction: 'Mark the tree', treeNote: 'Read the marks, leave yours', treeNoteMarked: 'Marks here: {n}', treeTitle: 'Plane tree · {place}', treeTitleYard: 'The tree in the yard', treeFar: 'Come right up to the tree to read or leave a mark.',
  radio: 'An officer radioed for backup: {n} coming to check.', coverWalker: 'A passer-by covered {name}: nobody notices this time.', tagWalker: ' · by a passer-by', hintWalker: '<b>A passer-by is next to you:</b> end the turn here and the patrol will not notice the dog.<br>',
  stageSololaki: 'A courtyard in Sololaki', stageRustaveli: 'Rustaveli Avenue', stageLisi: 'The road to the shelter by Lisi Lake', chooseMission: 'Choose a mission', lab: 'Lab', backLab: '← Lab',
  saved: 'free', savedTitle: 'Dogs free', round: 'turn', roundTitle: 'Turn', rules: 'Rules', restart: 'Restart', menu: 'Menu',
  missions: 'Missions', sololaki: 'Sololaki', rustaveli: 'Rustaveli', lisi: 'Lisi', subSololaki: 'courtyard, 10 turns', subRustaveli: 'avenue, 132 turns', subLisi: 'lake, 90 turns',
  sound: 'Sound', time: 'Time of day', startOver: 'Start over', language: 'Language',
  minimap: 'Map: tap to go there', gotoAria: 'Go to a place', turnLeft: 'Turn left (Q)', turnRight: 'Turn right (E)',
  pack: 'The pack', gotIt: 'Got it', loading: 'Setting up the courtyard…', loadingCity: 'Setting up the avenue…', loadingLisi: 'Setting up the lakeside…',
  helpTitle: 'Get the pack out',
  legendView: 'an officer sees here: will spot a dog and follow it', legendCapture: 'next to an officer: dogs get caught here',
  legendExit: 'exit', legendForecast: 'Bublik’s forecast',
  helpSololaki: [
    '<p>Bublik, Nana and Gela have to leave the courtyard within 10 turns. Two patrol officers walk rounds of the yard.</p>',
    '<li>Each turn every dog has <b>6 AP</b>. A <b>step</b> costs 1 AP; a <b>dash</b> of 3 cells costs 2 AP, but it is noisy.</li>',
    '<li>The first tap plots a path, the second sends the dog. Esc cancels.</li>',
    '<li>The arch to the north and the lane to the east are open. The back door to the west is locked: <b>Nana</b> can ask Niniko to open it.</li>',
    '<li><b>Bublik</b> picks up the scent and shows where the patrols will go. <b>Gela</b> barks, and an officer goes to check the spot.</li>',
    '<li>If a dog ends up next to an officer during the patrols’ move, it is caught.</li>',
  ],
  helpRustaveli: [
    '<p>The pack starts by Vardisubani and has to get down Rustaveli to Freedom Square within 132 turns. There are 23 officers on the avenue, and you only see what the dogs see: the rest is fog.</p>',
    '<li>Each turn every dog has <b>6 AP</b>. A <b>step</b> costs 1 AP; a <b>dash</b> of 3 cells costs 2 AP, but it is noisy.</li>',
    '<li>The first tap plots a path, the second sends the dog. Esc cancels.</li>',
    '<li>Exits: onto Freedom Square and into the park. The lane by the square is locked: <b>Niniko</b> at Parliament opens it if <b>Nana</b> comes right up to her.</li>',
    '<li><b>Bublik</b> sees farthest; after sniffing he sees even farther and shows where the officers in sight will go. <b>Gela</b> barks, and an officer goes towards the sound.</li>',
    '<li>Things lie about the city: <b>food</b> (a bone, sausages, a bowl) is +2 AP. Corners and fences hide <b>news</b>: Bublik finds it by nose, and whoever steps on it gets +1 AP and fresh gossip. Every corner is a notice board, and so is every plane tree: come up to a tree and tap the sign on its trunk to read the marks and leave yours. A bubble with a number over a tree says how many marks it has.</li>',
    '<li><b>Passers-by</b> stroll the avenue: a dog that ends its turn right next to one goes unnoticed by the patrol that round. But the officers here are quick: one who spots a dog radios everyone around.</li>',
    '<li>Underpasses lead to the other side of the avenue for 2 AP. The map in the corner: tap it to go there; Q and E turn the view. The game saves itself.</li>',
    '<li>If a dog ends up next to an officer during the patrols’ move, it is caught.</li>',
  ],
  helpLisi: [
    '<p>The pack starts on the shore of Lisi Lake and has to reach the D.O.G. shelter within 90 turns. Ten officers walk the lakeside and the trails, and you only see what the dogs see: the rest is fog.</p>',
    '<li>Each turn every dog has <b>6 AP</b>. A <b>step</b> costs 1 AP; a <b>dash</b> of 3 cells costs 2 AP, but it is noisy.</li>',
    '<li>The first tap plots a path, the second sends the dog. Esc cancels.</li>',
    '<li>The goal is the shelter gate in the west, where the pack is expected. The short way runs along the shore and needs good timing; or go round the patrols through the grove.</li>',
    '<li><b>Bublik</b> sees farthest; after sniffing he sees even farther and shows where the officers in sight will go. <b>Gela</b> barks, and an officer goes towards the sound. Niniko is not here, so <b>Nana</b> has nobody to call.</li>',
    '<li>Things lie along the way: <b>food</b> (a bone, sausages, a bowl) is +2 AP. Bublik finds <b>news</b> by nose, and whoever steps on it gets +1 AP and fresh gossip. Every plane tree is a notice board: come up to a tree and tap the sign on its trunk to read the marks and leave yours. A bubble with a number over a tree says how many marks it has.</li>',
    '<li><b>Passers-by</b> stroll by the lake: a dog that ends its turn right next to one goes unnoticed by the patrol that round. But the officers are quick: one who spots a dog radios everyone around.</li>',
    '<li>The map in the corner: tap it to go there; Q and E turn the view. The game saves itself.</li>',
    '<li>If a dog ends up next to an officer during the patrols’ move, it is caught.</li>',
  ],
};

const ka: Dict = {
  ap: 'მქ', free: 'თავისუფალია', on: 'ჩართ.', off: 'გამორთ.',
  soundOn: 'ხმის ჩართვა', soundOff: 'ხმის გამორთვა',
  morning: 'დილა', day: 'დღე', evening: 'საღამო',
  timeTitle: '{label} — დააჭირე დღის დროის შესაცვლელად (L)', timeAria: 'დღის დრო: {label}',
  endEscape: 'თავისუფლება!', endCapture: 'დაიჭირეს', endTimeout: 'ვერ მოასწარით',
  scoreEscape: 'ხროვა თავისუფალია მე-{n} სვლაზე, {max}-დან.', scoreLost: 'გადარჩა {saved} სამიდან, სვლა {n} / {max}.',
  share: 'გაზიარება', copied: 'ბმული დაკოპირდა', pickMission: 'სხვა მისია', next: 'შემდეგი →', done: '✓ გავლილია',
  shareWin: 'Bark & Order — {mission}: ხროვა თავისუფალია მე-{n} სვლაზე, {max}-დან. უფრო სწრაფად შეძლებ?', shareLost: 'Bark & Order — {mission}: ნაბიჯ-ნაბიჯ ტაქტიკა ძაღლებზე თბილისში. შეძლებ ხროვის გაყვანას?',
  confirmRestart: 'მისია თავიდან დავიწყოთ? შენახული თამაში დაიკარგება.',
  resumed: 'ვაგრძელებთ {n}-ე სვლიდან. «თავიდან» ახლიდან დაიწყებს.',
  toPack: 'ხროვასთან', goto: 'გადასვლა…',
  fogged: '{place}: ხროვა აქ ჯერ არ ყოფილა, ყველაფერი ნისლშია.',
  patrolTurn: 'პატრულის სვლა',
  food: '{name} იპოვა: {what}. +{n} მქ.', foodF: '{name} იპოვა: {what}. +{n} მქ.',
  news: '{name} კუთხე დაყნოსა. {line} +{n} მქ.', newsF: '{name} კუთხე დაყნოსა. {line} +{n} მქ.',
  laneOpened: 'ნინიკომ თავისუფლების მოედანთან შესახვევი გააღო.',
  tagNoise: ' · ხმაური 4', tagLink: ' · გადასასვლელით', tagExit: ' · გასასვლელი!', tagSeen: ' · ჩანს: {n}', tagNear: ' · პატრული ახლოსაა',
  hintConfirm: 'სიარულისთვის იმავე უჯრას კიდევ ერთხელ დააჭირე. Esc — გაუქმება.',
  hintRun: 'აირჩიე ნახტომის ბოლო: ზუსტად სამი უჯრა სწორ ხაზზე.',
  hintWalk: 'დააჭირე უჯრას, რომ გზა გაკვალო.',
  hintLink: ' აქ მიწისქვეშა გადასასვლელია: მეორე მხარეს 2 მქ.',
  hintNoAp: 'ამ ძაღლს მქ გაუთავდა. აირჩიე სხვა ან დაასრულე სვლა.',
  hintCover: '<b>საფარი:</b> პატრულის სვლის ბოლომდე ამ ძაღლს ვერ შეამჩნევენ.<br>',
  hintPick: 'აირჩიე ძაღლი.',
  sniffCapture: '<b>ყნოსვა:</b> ასე თუ დატოვებ, {name} დაიჭირეს.<br>',
  sniffInfo: '<b>ყნოსვა:</b> ლურჯად ჩანს, სად წავა პატრული და საით გაიხედავს.<br>',
  walkCost: '1 მქ / უჯრა', runNote: '3 უჯრა სწორად, ხმაურით', noRoad: 'სწორი გზა არ არის',
  noteSniffFog: 'პროგნოზი, შორს ხედვა', noteSniff: 'პატრულის პროგნოზი', noteHelpCity: 'შესახვევს გააღებს', noteHelp: 'სადარბაზოს გააღებს',
  noteBark: 'ხმაური 9 უჯრაზე', oncePerGame: ' · ერთხელ თამაშში', oncePerRound: ' · ერთხელ რაუნდში',
  loadFail: 'რუკა ვერ ჩაიტვირთა. განაახლე გვერდი.',
  block_gone: 'ძაღლი უკვე გავიდა', block_open: 'უკვე ღიაა', block_far: 'ნინიკოსთან ახლოს მიდი', block_used: 'ამ რაუნდში უკვე გამოიყენე', block_ap: 'მქ არ გყოფნის', block_none: 'აქ დასაძახებელი არავინაა',
  cornerOpen: 'კუთხის წაკითხვა', cornerTitle: 'კუთხე · {place}', cornerLocal: 'ძველი ნიშანი:', cornerEmpty: 'აქ ჯერ არცერთ მოთამაშეს არ დაუტოვებია ნიშანი. იყავი პირველი.', cornerLoading: 'ვყნოსავთ…', cornerOffline: 'სხვა მოთამაშეების ნიშნები ახლა ვერ ჩაიტვირთა.', cornerName: 'რა გქვია? ერთხელ გაგვეცანი', cornerNamePh: 'მაგალითად, ვარდისუბნელი წითურა', cornerYou: 'შენ ხარ {name}', cornerTextPh: 'დატოვე ნიშანი: ამბავი, რჩევა, ჭორი (280 სიმბოლომდე)', cornerSend: 'ნიშნის დატოვება', cornerClose: 'გავაგრძელოთ', cornerErr_name: 'სახელს მინიმუმ ორი ასო სჭირდება.', cornerErr_link: 'ბმულების გარეშე, თუ შეიძლება.', cornerErr_empty: 'დაწერე ერთი-ორი სიტყვა მაინც.', cornerErr_rate: 'ზედმეტად ბევრი ნიშანი ზედიზედ. ცოტა მოგვიანებით სცადე.', cornerErr_token: 'ვერ გიცანით. თავიდან გაგვეცანი.', cornerErr_fail: 'ვერ გაიგზავნა. თავიდან სცადე.',
  treeAction: 'ხის მონიშვნა', treeNote: 'წაიკითხე ნიშნები, დატოვე შენი', treeNoteMarked: 'ნიშნები აქ: {n}', treeTitle: 'ჭადარი · {place}', treeTitleYard: 'ხე ეზოში', treeFar: 'ხესთან ახლოს მიდი, რომ ნიშანი წაიკითხო ან დატოვო.',
  radio: 'პატრულმა რაციით დახმარება გამოიძახა: {n} მოდის შესამოწმებლად.', coverWalker: 'გამვლელმა დაფარა: {name} ამჯერად ვერ შეამჩნიეს.', tagWalker: ' · გამვლელთან', hintWalker: '<b>გვერდით გამვლელია:</b> აქ დაასრულე სვლა და პატრული ძაღლს ვერ შეამჩნევს.<br>',
  stageSololaki: 'სოლოლაკის ეზო', stageRustaveli: 'რუსთაველის გამზირი', stageLisi: 'გზა თავშესაფრისკენ ლისის ტბასთან', chooseMission: 'მისიის არჩევა', lab: 'ლაბორატორია', backLab: '← ლაბორატორია',
  saved: 'გაიქცა', savedTitle: 'გაქცეული ძაღლები', round: 'სვლა', roundTitle: 'სვლა', rules: 'წესები', restart: 'თავიდან', menu: 'მენიუ',
  missions: 'მისიები', sololaki: 'სოლოლაკი', rustaveli: 'რუსთაველი', lisi: 'ლისი', subSololaki: 'ეზო, 10 სვლა', subRustaveli: 'გამზირი, 132 სვლა', subLisi: 'ტბა, 90 სვლა',
  sound: 'ხმა', time: 'დღის დრო', startOver: 'თავიდან დაწყება', language: 'ენა',
  minimap: 'რუკა: დააჭირე გადასასვლელად', gotoAria: 'ადგილზე გადასვლა', turnLeft: 'მარცხნივ შემობრუნება (Q)', turnRight: 'მარჯვნივ შემობრუნება (E)',
  pack: 'ხროვა', gotIt: 'გასაგებია', loading: 'ეზოს ვაწყობთ…', loadingCity: 'გამზირს ვაწყობთ…', loadingLisi: 'ტბის ნაპირს ვაწყობთ…',
  helpTitle: 'გაიყვანე ხროვა',
  legendView: 'აქ პატრული ხედავს — ძაღლს შეამჩნევს და გაჰყვება', legendCapture: 'პატრულის გვერდით — აქ იჭერენ',
  legendExit: 'გასასვლელი', legendForecast: 'ბუბლიკის პროგნოზი',
  helpSololaki: [
    '<p>ბუბლიკი, ნანა და გელა ეზოდან 10 სვლაში უნდა გავიდნენ. ორი პატრული ეზოს წრეზე უვლის.</p>',
    '<li>სვლის დასაწყისში ყველა ძაღლს <b>6 მქ</b> (მოქმედების ქულა) აქვს. <b>ნაბიჯი</b> — 1 მქ, 3 უჯრის <b>ნახტომი</b> — 2 მქ, მაგრამ ხმაურიანია.</li>',
    '<li>პირველი დაჭერა გზას კვალავს, მეორე ძაღლს გზას უყენებს. Esc აუქმებს.</li>',
    '<li>თაღი ჩრდილოეთით და შესახვევი აღმოსავლეთით ღიაა. სადარბაზო დასავლეთით ჩაკეტილია: <b>ნანას</b> შეუძლია ნინიკოს სთხოვოს გაღება.</li>',
    '<li><b>ბუბლიკი</b> კვალს იღებს და აჩვენებს, სად წავა პატრული. <b>გელა</b> ყეფს და პატრული ყეფის ადგილის შესამოწმებლად მიდის.</li>',
    '<li>თუ პატრულის სვლისას ძაღლი პატრულის გვერდით აღმოჩნდება, დაიჭერენ.</li>',
  ],
  helpRustaveli: [
    '<p>ხროვა ვარდისუბანთან იწყებს და რუსთაველზე თავისუფლების მოედნამდე 132 სვლაში უნდა ჩავიდეს. გამზირზე 23 პატრულია, ჩანს მხოლოდ ის, რასაც ძაღლები ხედავენ: დანარჩენი ნისლშია.</p>',
    '<li>სვლის დასაწყისში ყველა ძაღლს <b>6 მქ</b> (მოქმედების ქულა) აქვს. <b>ნაბიჯი</b> — 1 მქ, 3 უჯრის <b>ნახტომი</b> — 2 მქ, მაგრამ ხმაურიანია.</li>',
    '<li>პირველი დაჭერა გზას კვალავს, მეორე ძაღლს გზას უყენებს. Esc აუქმებს.</li>',
    '<li>გასასვლელები: თავისუფლების მოედანზე და პარკში. მოედანთან შესახვევი ჩაკეტილია: მას <b>ნინიკო</b> პარლამენტთან გააღებს, თუ <b>ნანა</b> ახლოს მივა.</li>',
    '<li><b>ბუბლიკი</b> ყველაზე შორს ხედავს, კვალის აღების შემდეგ კიდევ უფრო შორს და აჩვენებს, სად წავა ხილული პატრული. <b>გელა</b> ყეფს და პატრული ხმისკენ მიდის.</li>',
    '<li>ქალაქში ნაპოვნი რამ ყრია: <b>საჭმელი</b> (ძვალი, სოსისი, ჯამი) +2 მქ-ია. კუთხეებსა და ღობეებზე <b>ამბები</b> იმალება: ბუბლიკი ყნოსვით პოულობს, ვინც დააბიჯებს, +1 მქ-ს და ახალ ჭორებს მიიღებს. ყოველი კუთხე განცხადებების დაფაა, ყოველი ჭადარიც: ხესთან მიდი და ღეროზე ნიშანს დააჭირე, წაიკითხე ნიშნები და დატოვე შენი. ღრუბელი რიცხვით ხის თავზე გვიჩვენებს, რამდენი ნიშანია იქ უკვე.</li>',
    '<li>გამზირზე <b>გამვლელები</b> დადიან: ძაღლს, რომელიც გამვლელის გვერდით დაასრულებს სვლას, პატრული ამ რაუნდში ვერ შეამჩნევს. მაგრამ აქაური პატრულები სწრაფები არიან: ძაღლს თუ შეამჩნევენ, რაციით ყველას იძახებენ.</li>',
    '<li>მიწისქვეშა გადასასვლელები გამზირის მეორე მხარეს 2 მქ-ად გადაგიყვანთ. რუკა კუთხეში: დააჭირე გადასასვლელად; Q და E ხედს აბრუნებს. თამაში თავად ინახება.</li>',
    '<li>თუ პატრულის სვლისას ძაღლი პატრულის გვერდით აღმოჩნდება, დაიჭერენ.</li>',
  ],
  helpLisi: [
    '<p>ხროვა ლისის ტბის ნაპირზე იწყებს და D.O.G.-ის თავშესაფრამდე 90 სვლაში უნდა მივიდეს. ტბის გასწვრივ და ბილიკებზე 10 პატრული დადის, ჩანს მხოლოდ ის, რასაც ძაღლები ხედავენ: დანარჩენი ნისლშია.</p>',
    '<li>სვლის დასაწყისში ყველა ძაღლს <b>6 მქ</b> (მოქმედების ქულა) აქვს. <b>ნაბიჯი</b> — 1 მქ, 3 უჯრის <b>ნახტომი</b> — 2 მქ, მაგრამ ხმაურიანია.</li>',
    '<li>პირველი დაჭერა გზას კვალავს, მეორე ძაღლს გზას უყენებს. Esc აუქმებს.</li>',
    '<li>მიზანი დასავლეთით თავშესაფრის ჭიშკარია, იქ ხროვას ელიან. მოკლე გზა ნაპირს მიუყვება და დროის შერჩევა სჭირდება; ან პატრულს კორომით შემოუარე.</li>',
    '<li><b>ბუბლიკი</b> ყველაზე შორს ხედავს, კვალის აღების შემდეგ კიდევ უფრო შორს და აჩვენებს, სად წავა ხილული პატრული. <b>გელა</b> ყეფს და პატრული ხმისკენ მიდის. ნინიკო აქ არ არის, ამიტომ <b>ნანას</b> დასაძახებელი არავინ ჰყავს.</li>',
    '<li>გზაზე ნაპოვნი რამ ყრია: <b>საჭმელი</b> (ძვალი, სოსისი, ჯამი) +2 მქ-ია. <b>ამბებს</b> ბუბლიკი ყნოსვით პოულობს, ვინც დააბიჯებს, +1 მქ-ს და ახალ ჭორებს მიიღებს. ყოველი ჭადარი განცხადებების დაფაა: ხესთან მიდი და ღეროზე ნიშანს დააჭირე, წაიკითხე ნიშნები და დატოვე შენი. ღრუბელი რიცხვით ხის თავზე გვიჩვენებს, რამდენი ნიშანია იქ უკვე.</li>',
    '<li>ტბასთან <b>გამვლელები</b> დადიან: ძაღლს, რომელიც გამვლელის გვერდით დაასრულებს სვლას, პატრული ამ რაუნდში ვერ შეამჩნევს. მაგრამ პატრულები სწრაფები არიან: ძაღლს თუ შეამჩნევენ, რაციით ყველას იძახებენ.</li>',
    '<li>რუკა კუთხეში: დააჭირე გადასასვლელად; Q და E ხედს აბრუნებს. თამაში თავად ინახება.</li>',
    '<li>თუ პატრულის სვლისას ძაღლი პატრულის გვერდით აღმოჩნდება, დაიჭერენ.</li>',
  ],
};

export const DICTS: Record<Lang, Dict> = { ru, en, ka };
export const T: Dict = DICTS[LANG];

export type StringKey = { [K in keyof Dict]: Dict[K] extends string ? K : never }[keyof Dict];

/** A text with {placeholders} filled in. */
export function t(k: StringKey, vars: Record<string, string | number> = {}) {
  return (T[k] as string).replace(/\{(\w+)\}/g, (_, v) => String(vars[v] ?? ''));
}

/** A dog as the subject of a transitive verb (found, sniffed): Georgian puts it in the ergative. */
export function agent(id: string, label: string) {
  return LANG === 'ka' ? ({ bublik: 'ბუბლიკმა', nana: 'ნანამ', gela: 'გელამ' } as Record<string, string>)[id] ?? label : label;
}

// ---------- the kits' texts ----------

export const KIT: Record<Exclude<Lang, 'ru'>, {
  dogs: Record<string, string>;
  actions: Record<string, string>;
  ui: Record<MissionId, Record<string, string>>;
  landmarks: Record<string, string>;
}> = {
  en: {
    dogs: { bublik: 'Bublik', nana: 'Nana', gela: 'Gela' },
    actions: { walk: 'Step', run: 'Dash', sniff: 'Sniff', help: 'Call Niniko', bark: 'Bark' },
    ui: {
      sololaki: {
        select: 'Pick a dog', end_turn: 'End turn', restart: 'Restart',
        escape: 'Nobody is left in the yard. The whole pack is free!', capture: 'A dog got caught. Try another way?',
        timeout: 'The second van has arrived. The yard is sealed off.', locked: 'Nana can ask Niniko to open the door.',
        goal: 'Get all three out of the courtyard in 10 turns.',
      },
      rustaveli: {
        select: 'Pick a dog', end_turn: 'End turn', restart: 'Restart',
        escape: 'All three made it off Rustaveli!', capture: 'A dog got caught. Try another way?',
        timeout: 'The avenue is sealed off.', locked: 'Niniko at Parliament can open the lane by Freedom Square.',
        goal: 'Lead the pack down Rustaveli to Freedom Square in 132 turns.',
      },
      lisi: {
        select: 'Pick a dog', end_turn: 'End turn', restart: 'Restart',
        escape: 'The whole pack made it to the shelter!', capture: 'A dog got caught. Try another way?',
        timeout: 'Night fell, and the shelter has closed.', locked: '',
        goal: 'Lead the pack from the shore of Lisi Lake to the D.O.G. shelter in 90 turns.',
      },
    },
    landmarks: {
      parliament: 'Parliament and Kashveti', station: 'Rustaveli metro', azaryants: 'Azaryants House', republic: 'First Republic Square',
      biltmore: 'Biltmore and IMEL', opera: 'Opera', theatre: 'Rustaveli Theatre', gallery: 'Gallery and April 9 Park',
      church: 'Kashveti Church', museum: 'National Museum', galleria: 'Galleria Tbilisi', liberty: 'Freedom Square',
      shore: 'Lisi Lake shore', shelter: 'D.O.G. shelter', shed: 'Old shed',
    },
  },
  ka: {
    dogs: { bublik: 'ბუბლიკი', nana: 'ნანა', gela: 'გელა' },
    actions: { walk: 'ნაბიჯი', run: 'ნახტომი', sniff: 'კვალის აღება', help: 'ნინიკოს დაძახება', bark: 'ყეფა' },
    ui: {
      sololaki: {
        select: 'აირჩიე ძაღლი', end_turn: 'სვლის დასრულება', restart: 'თავიდან',
        escape: 'ეზოში აღარავინ დარჩა. მთელი ხროვა თავისუფალია!', capture: 'ძაღლი დაიჭირეს. სხვა გზა ვცადოთ?',
        timeout: 'მეორე მანქანა მოვიდა. ეზო ჩაკეტილია.', locked: 'ნანას შეუძლია ნინიკოს კარის გაღება სთხოვოს.',
        goal: 'ათ სვლაში სამივე ეზოდან გაიყვანე.',
      },
      rustaveli: {
        select: 'აირჩიე ძაღლი', end_turn: 'სვლის დასრულება', restart: 'თავიდან',
        escape: 'სამივე გაიქცა რუსთაველიდან!', capture: 'ძაღლი დაიჭირეს. სხვა გზა ვცადოთ?',
        timeout: 'გამზირი გადაკეტილია.', locked: 'ნინიკოს პარლამენტთან შეუძლია თავისუფლების მოედანთან შესახვევის გაღება.',
        goal: 'გაიყვანე ხროვა რუსთაველზე თავისუფლების მოედნამდე 132 სვლაში.',
      },
      lisi: {
        select: 'აირჩიე ძაღლი', end_turn: 'სვლის დასრულება', restart: 'თავიდან',
        escape: 'მთელი ხროვა თავშესაფრამდე მივიდა!', capture: 'ძაღლი დაიჭირეს. სხვა გზა ვცადოთ?',
        timeout: 'დაღამდა და თავშესაფარი დაიკეტა.', locked: '',
        goal: 'მიიყვანე ხროვა ლისის ტბის ნაპირიდან D.O.G.-ის თავშესაფრამდე 90 სვლაში.',
      },
    },
    landmarks: {
      parliament: 'პარლამენტი და ქაშვეთი', station: 'მეტრო «რუსთაველი»', azaryants: 'აზარიანცის სახლი', republic: 'პირველი რესპუბლიკის მოედანი',
      biltmore: 'ბილტმორი და იმელი', opera: 'ოპერა', theatre: 'რუსთაველის თეატრი', gallery: 'გალერეა და 9 აპრილის პარკი',
      church: 'ქაშვეთის ეკლესია', museum: 'ეროვნული მუზეუმი', galleria: 'გალერია თბილისი', liberty: 'თავისუფლების მოედანი',
      shore: 'ლისის ტბის ნაპირი', shelter: 'D.O.G.-ის თავშესაფარი', shed: 'ძველი ფარდული',
    },
  },
};

/** Put the chosen language over the kit's Russian texts. */
export function localizeKit(kit: Kit) {
  if (LANG === 'ru') return;
  const k = KIT[LANG];
  for (const [id, label] of Object.entries(k.dogs)) if (kit.rules.dogs[id as keyof typeof kit.rules.dogs]) kit.rules.dogs[id as keyof typeof kit.rules.dogs].label = label;
  for (const [id, label] of Object.entries(k.actions)) {
    const a = kit.rules.actions[id as keyof typeof kit.rules.actions];
    if (a) a.label = label;
  }
  Object.assign(kit.rules.ui, k.ui[kit.mission.id]);
  for (const l of kit.level.landmarks ?? []) l.label = k.landmarks[l.id] ?? l.label;
}

/** Translate the page itself: [data-i18n] text, [data-i18n-aria] aria-label (and title, if any). */
export function localizeDom(mission: MissionId) {
  document.documentElement.lang = LANG;
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n as StringKey); });
  document.querySelectorAll<HTMLInputElement>('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh as StringKey); });
  document.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach((el) => {
    const v = t(el.dataset.i18nAria as StringKey);
    el.setAttribute('aria-label', v);
    if (el.hasAttribute('title')) el.title = v;
  });
  const help = { sololaki: T.helpSololaki, lisi: T.helpLisi, rustaveli: T.helpRustaveli }[mission];
  document.getElementById('help-body')!.innerHTML = help[0] + '<ul>' + help.slice(1).join('') + '</ul>';
  document.getElementById('stage')!.setAttribute('aria-label', t(({ sololaki: 'stageSololaki', lisi: 'stageLisi', rustaveli: 'stageRustaveli' } as const)[mission]));
  document.getElementById('loading-text')!.textContent = t(({ sololaki: 'loading', lisi: 'loadingLisi', rustaveli: 'loadingCity' } as const)[mission]);
  // The language switch: the choice is remembered lab-wide and the page reloads in it.
  document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.lang === LANG));
    b.addEventListener('click', () => {
      try { localStorage.setItem('lab-lang', b.dataset.lang as string); } catch { /* storage off */ }
      const u = new URL(location.href);
      if (b.dataset.lang === 'ru') u.searchParams.delete('lang'); else u.searchParams.set('lang', b.dataset.lang as string);
      location.href = u.toString();
    });
  });
  // Links between missions keep the language.
  if (LANG !== 'ru') document.querySelectorAll<HTMLAnchorElement>('[data-mission-tab]').forEach((a) => {
    const u = new URL(a.getAttribute('href') as string, location.href);
    u.searchParams.set('lang', LANG);
    a.href = u.pathname + u.search;
  });
}
