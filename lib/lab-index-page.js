// /lab/ — the lab index (public/lab/index.html), rendered whole in the visitor's language:
// ?lang=ru|en|ka, else Accept-Language, else Russian (pickLang from lab-streets-page).
// Fills <html lang>, the head between <!--META--> and <!--/META-->, every element with data-t="key"
// (its content is replaced, so no nested element of the same tag inside) and the cards between
// <!--CARDS--> and <!--/CARDS-->. The language switch is plain ?lang= links, no script.
// ?sort=top|new|views|mine orders the cards (plain links in the bar, the server sorts; canonical stays the bare page).
// What /lab/admin/ sets (hidden cards, ratings, dates, my order, the default sort) comes in as state (lib/lab-index-admin.js).
// PROJECTS is the source of the cards; public/lab/more.js has the same list in short — add a project to both.
var pickLang = require('./lab-streets-page').pickLang;
var views = require('./lab-views');
var admin = require('./lab-index-admin');

var LANGS = ['ru', 'en', 'ka'];
var PATH = '/lab/';
var SITE = 'https://dimazvali.com';
var ALL = ['ru', 'en', 'ka'], RU_EN = ['ru', 'en'];

var META = {
    ru: {
        title: 'Лаборатория — dimazvali.com',
        desc: 'Карты, игры и прочие эксперименты: горы Грузии, нарисованные по рельефу, трамвай КТМ-5 в разобранном виде, Тифлис 1913D — старый план на рельефе, Тбилиси без света, подземный Тбилиси в 3D, чьи имена носят улицы Тбилиси, мозаика из Дзалиси камень за камнем, города-побратимы мира.',
        ogTitle: 'Лаборатория dimazvali.com',
        ogDesc: 'Карты, игры и прочие эксперименты про Тбилиси и не только.',
    },
    en: {
        title: 'Lab — dimazvali.com',
        desc: 'Maps, games and other experiments: the mountains of Georgia drawn from real terrain, a KTM-5 tram taken apart, Tiflis 1913D — an old city plan on the relief, Tbilisi blackout, underground Tbilisi in 3D, whose names Tbilisi streets bear, a Dzalisi mosaic stone by stone, the twin towns of the world.',
        ogTitle: 'dimazvali.com lab',
        ogDesc: 'Maps, games and other experiments about Tbilisi and beyond.',
    },
    ka: {
        title: 'ლაბორატორია — dimazvali.com',
        desc: 'რუკები, თამაშები და სხვა ექსპერიმენტები: საქართველოს მთები, ნამდვილი რელიეფის მიხედვით დახატული, ტრამვაი KTM-5 დაშლილი სახით, ტფილისი 1913D — ძველი გეგმა რელიეფზე, თბილისი შუქის გარეშე, მიწისქვეშა თბილისი 3D-ში, ვისი სახელებია თბილისის ქუჩებზე, ძალისის მოზაიკა ქვა-ქვა, მსოფლიოს დაძმობილებული ქალაქები.',
        ogTitle: 'dimazvali.com-ის ლაბორატორია',
        ogDesc: 'რუკები, თამაშები და სხვა ექსპერიმენტები თბილისზე და არა მარტო.',
    },
};

// interface strings, by data-t key; values are trusted HTML
var UI = {
    ru: {
        h1: 'Лаборатория',
        intro: 'Карты, игры и прочие эксперименты — про Тбилиси и&nbsp;не только.',
        cvEyebrow: 'Резюме-квест',
        cvTitle: 'Кто вам нужен? Бриф обо мне за&nbsp;три вопроса',
        cvDesc: 'Продукт, delivery, разработка, медиа, ивенты или фото — выберите своё.',
        projects: 'Проекты',
        count: function (n) { var a = n % 10, b = n % 100; return n + ' ' + (a === 1 && b !== 11 ? 'проект' : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 'проекта' : 'проектов'); },
        langs: 'Язык',
        sort: 'Порядок',
        sorts: { top: 'по-моему', new: 'новые', views: 'популярные', mine: 'любимые' },
        months: ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'],
        views: function (n) { var a = n % 10, b = n % 100; return n + ' ' + (a === 1 && b !== 11 ? 'просмотр' : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 'просмотра' : 'просмотров'); },
        mine: function (n) { return 'моя оценка: ' + n + ' из 5'; },
    },
    en: {
        h1: 'Lab',
        intro: 'Maps, games and other experiments — about Tbilisi and&nbsp;beyond.',
        cvEyebrow: 'CV quest',
        cvTitle: 'Who do you need? A&nbsp;brief about me in&nbsp;three questions',
        cvDesc: 'Product, delivery, engineering, media, events or photography — pick yours.',
        projects: 'Projects',
        count: function (n) { return n + (n === 1 ? ' project' : ' projects'); },
        langs: 'Language',
        sort: 'Order',
        sorts: { top: 'my pick', new: 'newest', views: 'popular', mine: 'favourites' },
        months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
        views: function (n) { return n + (n === 1 ? ' view' : ' views'); },
        mine: function (n) { return 'my rating: ' + n + ' out of 5'; },
    },
    ka: {
        h1: 'ლაბორატორია',
        intro: 'რუკები, თამაშები და სხვა ექსპერიმენტები — თბილისზე და&nbsp;არა მარტო.',
        cvEyebrow: 'რეზიუმე-კვესტი',
        cvTitle: 'ვინ გჭირდებათ? ჩემ შესახებ მოკლედ, სამ კითხვაში',
        cvDesc: 'პროდუქტი, delivery, დეველოპმენტი, მედია, ივენთები თუ ფოტო — აირჩიეთ თქვენი.',
        projects: 'პროექტები',
        count: function (n) { return n + ' პროექტი'; },
        langs: 'ენა',
        sort: 'რიგი',
        sorts: { top: 'ჩემი რჩევა', new: 'ახალი', views: 'პოპულარული', mine: 'რჩეული' },
        months: ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'],
        views: function (n) { return n + ' ნახვა'; },
        mine: function (n) { return 'ჩემი შეფასება: ' + n + ' / 5'; },
    },
};

// newest first; langs: the languages the project itself speaks (its link then carries ?lang=).
// born: when it went up (its first commit; /lab/admin/ can change it). Ratings, visibility and order are set in
// /lab/admin/; views come from GA (lib/lab-views.js).
// Texts are trusted HTML; alt is escaped.
var PROJECTS = [
    // hidden for now: the page stays up at /lab/wine/, unlisted (here, more.js, sitemap)
    // { href: '/lab/wine/', thumb: 'wine', born: '2026-12-08', n: '15', langs: RU_EN,
    //   ru: { kind: 'анимированная карта', title: 'Путь грузинского вина', text: '340 тысяч тонн винограда, 730 компаний, 71 страна. Как урожай едет из&nbsp;Кахетии на&nbsp;заводы, а&nbsp;вино — через Ларс, Поти и&nbsp;Каспий: в&nbsp;литрах и&nbsp;в&nbsp;долларах.', alt: 'Карта мира с маршрутами экспорта грузинского вина: толстая линия в Россию, тонкие — в Европу, Китай, США и Японию' } },
    {
        href: '/lab/dogs/', thumb: 'dogs', born: '2026-12-24', n: '19', langs: ALL,
        ru: { kind: 'игра', title: 'Bark &amp; Order', text: 'Пошаговая тактика в&nbsp;Тбилиси. За&nbsp;десять ходов выведите Бублика, Нану и&nbsp;Гелу из&nbsp;двора в&nbsp;Сололаки мимо двух патрульных. Дальше&nbsp;— дорога от&nbsp;озера Лиси в&nbsp;приют, а&nbsp;третья миссия идёт по&nbsp;всему проспекту Руставели: 23&nbsp;патрульных, подземные переходы и&nbsp;туман войны.', alt: 'Двор в Сололаки с балконами и деревьями, три собаки в углу, двое патрульных и красные зоны их обзора' },
        en: { kind: 'game', title: 'Bark &amp; Order', text: 'Turn-based tactics in&nbsp;Tbilisi. In&nbsp;ten turns, get Bublik, Nana and Gela out of&nbsp;a&nbsp;Sololaki courtyard past two patrol officers. Next comes the road from Lisi Lake to&nbsp;the shelter, and the third mission runs the whole of&nbsp;Rustaveli Avenue: 23&nbsp;officers, underpasses and fog of&nbsp;war.', alt: 'A Sololaki courtyard with balconies and trees, three dogs in a corner, two patrol officers and the red zones they can see' },
        ka: { kind: 'თამაში', title: 'Bark &amp; Order', text: 'ნაბიჯ-ნაბიჯ ტაქტიკა თბილისში. ათ სვლაში გაიყვანეთ ბუბლიკი, ნანა და გელა სოლოლაკის ეზოდან ორი პატრულის გვერდით. შემდეგ გზაა ლისის ტბიდან თავშესაფრამდე, მესამე მისია კი მთელ რუსთაველის გამზირზე გადის: 23 პატრული, მიწისქვეშა გადასასვლელები და ომის ნისლი.', alt: 'სოლოლაკის ეზო აივნებითა და ხეებით, სამი ძაღლი კუთხეში, ორი პატრული და მათი ხედვის წითელი ზონები' },
    },
    {
        href: '/lab/snowflake/', thumb: 'snowflake', born: '2026-12-24', n: '18', langs: ALL,
        ru: { kind: 'симуляция', title: 'Вырасти снежинку', text: 'Снежинка рождается в&nbsp;настоящих облаках над любой точкой Земли и&nbsp;падает до&nbsp;земли: снегом, дождём или никак. Или своя погода: наклон телефона, дыхание и&nbsp;тряска.', alt: 'Ветвистая шестилучевая снежинка на тёмно-синем фоне, рядом диаграмма Накаи и профиль температуры над городом' },
        en: { kind: 'simulation', title: 'Grow a&nbsp;snowflake', text: 'A&nbsp;snowflake is born in&nbsp;the real clouds over any place on&nbsp;Earth and falls to&nbsp;the ground: as&nbsp;snow, as&nbsp;rain or&nbsp;not at&nbsp;all. Or your own weather: the tilt of&nbsp;your phone, your breath and a&nbsp;shake.', alt: 'A branching six-armed snowflake on dark blue, next to the Nakaya diagram and a temperature profile over a city' },
        ka: { kind: 'სიმულაცია', title: 'გაზარდე ფიფქი', text: 'ფიფქი იბადება ნამდვილ ღრუბლებში დედამიწის ნებისმიერი ადგილის თავზე და მიწამდე ვარდება: თოვლად, წვიმად ან საერთოდ ვერა. ან შენი ამინდი: ტელეფონის დახრა, სუნთქვა და შენჯღრევა.', alt: 'დატოტვილი ექვსსხივიანი ფიფქი მუქ ლურჯ ფონზე, გვერდით ნაკაიას დიაგრამა და ტემპერატურის პროფილი ქალაქის თავზე' },
    },
    {
        href: '/lab/ssimulator/', thumb: 'ssimulator', born: '2026-12-22', n: '17', langs: ALL,
        ru: { kind: 'игра для телефона', title: 'Ссимулятор', text: 'Вы очень пьяны и&nbsp;пытаетесь попасть в&nbsp;писсуар. Человек качается, икает и&nbsp;шатается, а&nbsp;вы целитесь наклоном телефона.', alt: 'Пиксельный рисунок: пьяный мужчина в кожанке у писсуара, вид сзади снизу, между ног видна жёлтая струя' },
        en: { kind: 'phone game', title: 'Pissimulator', text: 'You are very drunk and trying to&nbsp;hit the urinal. The man sways, hiccups and stumbles, and you aim by&nbsp;tilting the phone.', alt: 'Pixel art: a drunk man in a leather jacket at a urinal, seen from behind and below, a yellow stream between his legs' },
        ka: { kind: 'თამაში ტელეფონისთვის', title: 'ფსიმულატორი', text: 'ძალიან მთვრალი ხართ და პისუარს ცდილობთ მოარტყათ. კაცი ქანაობს, სლოკინებს და ტორტმანებს, თქვენ კი ტელეფონის დახრით უმიზნებთ.', alt: 'პიქსელური ნახატი: მთვრალი კაცი ტყავის ქურთუკში პისუართან, ხედი უკნიდან და ქვემოდან, ფეხებს შორის ყვითელი ნაკადი' },
    },
    {
        href: '/lab/hamsi/', thumb: 'hamsi', born: '2026-12-22', n: '16', langs: ALL,
        ru: { kind: 'игра', title: 'Хамса идёт', text: 'Морской бой с&nbsp;рыбой. Кораблик забрасывает сеть, а&nbsp;вы ищете в&nbsp;Чёрном море у&nbsp;Батуми косяки хамсы, ставриды и&nbsp;пеламиды: у&nbsp;каждой рыбы своя глубина.', alt: 'Игрушечное море: баркас опускает сеть в прозрачный куб воды, где плавают косяки рыб и лежат на дне калканы' },
        en: { kind: 'game', title: 'The anchovy run', text: 'Battleship with fish. A&nbsp;little boat casts its net while you hunt the Black Sea off Batumi for schools of anchovy, horse mackerel and bonito: every fish keeps to&nbsp;its depth.', alt: 'A toy sea: a fishing boat lowers its net into a clear cube of water with schools of fish swimming and turbot lying on the bottom' },
        ka: { kind: 'თამაში', title: 'ქაფშია მოდის', text: 'საზღვაო ბრძოლა თევზით. გემი ბადეს უშვებს, თქვენ კი შავ ზღვაში ბათუმთან ქაფშიის, სტავრიდისა და პელამიდის გუნდებს ეძებთ: ყველა თევზს თავისი სიღრმე აქვს.', alt: 'სათამაშო ზღვა: გემი ბადეს უშვებს წყლის გამჭვირვალე კუბში, სადაც თევზის გუნდები დაცურავს, ფსკერზე კი კალკანი წევს' },
    },
    {
        href: '/lab/prospect/', thumb: 'prospect', born: '2026-12-22', n: '15', langs: ALL,
        ru: { kind: 'игра', title: 'Разведка недр', text: 'Морской бой под землёй, вдвоём или с&nbsp;компьютером. Ищите в&nbsp;толще марганец Чиатуры, медь Маднеули и&nbsp;золото Сакдриси: пласты лежат горизонтально, жилы уходят вглубь.', alt: 'Тёмный блок породы, в нём светятся найденные залежи: фиолетовый марганец, зелёная медь, золото' },
        en: { kind: 'game', title: 'Prospecting', text: 'Battleship underground, against a&nbsp;friend or the computer. Look for Chiatura manganese, Madneuli copper and Sakdrisi gold in&nbsp;the rock: seams lie flat, veins go down.', alt: 'A dark block of rock with the deposits found glowing inside: violet manganese, green copper, gold' },
        ka: { kind: 'თამაში', title: 'წიაღის ძიება', text: 'საზღვაო ბრძოლა მიწის ქვეშ, მეგობართან ან კომპიუტერთან. ეძებეთ ქანში ჭიათურის მარგანეცი, მადნეულის სპილენძი და საყდრისის ოქრო: ფენები ჰორიზონტალურად წევს, ძარღვები სიღრმეში მიდის.', alt: 'ქანის მუქი ბლოკი, რომელშიც ნაპოვნი საბადოები ანათებს: იისფერი მარგანეცი, მწვანე სპილენძი, ოქრო' },
    },
    {
        href: '/lab/books/', thumb: 'books', born: '2026-12-17', n: '14', langs: ALL,
        ru: { kind: 'карта', title: 'Куда улетели книги', text: 'Грузинские писатели стоят на&nbsp;карте там, где родились. Лучи ведут в&nbsp;города, где выходили их&nbsp;книги: от&nbsp;Кутаиси до&nbsp;Сантьяго.', alt: 'Глобус: из Грузии к Москве, Берлину, Парижу и Нью-Йорку тянутся красные дуги' },
        en: { kind: 'map', title: 'Where the books flew', text: 'Georgian writers stand on&nbsp;the map where they were born. Rays lead to&nbsp;the cities that published their books, from Kutaisi to&nbsp;Santiago.', alt: 'A globe: red arcs reach from Georgia to Moscow, Berlin, Paris and New York' },
        ka: { kind: 'რუკა', title: 'სად გაფრინდნენ წიგნები', text: 'ქართველი მწერლები რუკაზე იქ დგანან, სადაც დაიბადნენ. სხივები მიდის ქალაქებისკენ, სადაც მათი წიგნები გამოიცა: ქუთაისიდან სანტიაგომდე.', alt: 'გლობუსი: საქართველოდან მოსკოვისკენ, ბერლინისკენ, პარიზისკენ და ნიუ-იორკისკენ წითელი რკალები მიდის' },
    },
    {
        href: '/lab/harvest/', thumb: 'harvest', born: '2026-12-16', n: '13', langs: ALL,
        ru: { kind: 'карта и инфографика', title: 'Что растим, кого разводим', text: 'Сельское хозяйство Грузии за&nbsp;восемь лет. На&nbsp;карте каждая гроздь&nbsp;— тысяча тонн винограда, каждая овца&nbsp;— две тысячи овец.', alt: 'Карта Грузии, засаженная значками: Кахетия вся в виноградных гроздьях' },
        en: { kind: 'map &amp; charts', title: 'More grapes, fewer cows', text: 'Eight years of&nbsp;Georgian farming. On&nbsp;the map every bunch is&nbsp;a&nbsp;thousand tonnes of&nbsp;grapes, every sheep is&nbsp;two thousand sheep.', alt: 'A map of Georgia planted with icons: Kakheti is covered in grape bunches' },
        ka: { kind: 'რუკა და ინფოგრაფიკა', title: 'მეტი ყურძენი, ნაკლები ძროხა', text: 'საქართველოს სოფლის მეურნეობა რვა წლის განმავლობაში. რუკაზე ყოველი მტევანი ათასი ტონა ყურძენია, ყოველი ცხვარი&nbsp;— ორი ათასი ცხვარი.', alt: 'საქართველოს რუკა, ხატულებით მოფენილი: კახეთი მთლიანად ყურძნის მტევნებშია' },
    },
    {
        href: '/lab/snow/', thumb: 'snow', born: '2026-12-15', n: '12', langs: ALL,
        ru: { kind: 'открытка', title: 'Снежинка с&nbsp;письмом', text: 'Новогоднее пожелание, вырезанное в&nbsp;бумажной снежинке. Отправьте её сложенной, а&nbsp;получатель развернёт и&nbsp;прочитает.', alt: 'Белая бумажная снежинка с мелкими прорезями на синем фоне' },
        en: { kind: 'greeting card', title: 'A&nbsp;letter in&nbsp;a&nbsp;snowflake', text: 'A&nbsp;New Year wish cut into a&nbsp;paper snowflake. Send it folded, and the recipient unfolds it&nbsp;to&nbsp;read.', alt: 'A white paper snowflake with fine cuts on a blue background' },
        ka: { kind: 'ღია ბარათი', title: 'წერილი ფიფქში', text: 'საახალწლო მილოცვა, ქაღალდის ფიფქში ამოჭრილი. გაგზავნეთ დაკეცილი, ადრესატი გაშლის და წაიკითხავს.', alt: 'თეთრი ქაღალდის ფიფქი წვრილი ჭრილებით ლურჯ ფონზე' },
    },
    {
        href: 'https://home.dimazvali.com/', thumb: 'home', born: '2026-12-13', n: '11', langs: RU_EN,
        ru: { kind: 'сервис', title: 'Домашние дела', text: 'Общий список для тех, кто уезжает или живёт вместе: кто кормит кота и&nbsp;кто выносит мусор. Напоминает в&nbsp;Telegram, пока дело не&nbsp;сделают.', alt: 'Стартовая страница «Домашних дел»: плитки с делами на сегодня, две уже отмечены' },
        en: { kind: 'web app', title: 'Home Chores', text: 'A&nbsp;shared list for people who travel or&nbsp;live together: who feeds the cat and who takes out the rubbish. It&nbsp;keeps reminding in&nbsp;Telegram until the chore is&nbsp;done.', alt: 'The Home Chores start page: tiles with today’s chores, two already ticked' },
        ka: { kind: 'სერვისი', title: 'საოჯახო საქმეები', text: 'საერთო სია მათთვის, ვინც მიემგზავრება ან ერთად ცხოვრობს: ვინ აჭმევს კატას და ვინ გაიტანს ნაგავს. Telegram-ში შეგახსენებთ, სანამ საქმე არ შესრულდება.', alt: '„საოჯახო საქმეების“ საწყისი გვერდი: დღევანდელი საქმეების ფილები, ორი უკვე მონიშნულია' },
    },
    {
        href: '/lab/mountains/', thumb: 'mountains', born: '2026-12-08', n: '10', langs: ALL,
        ru: { kind: 'галерея и игра', title: 'Горы Грузии', text: 'Казбек от&nbsp;Гергети, Ушба с&nbsp;Корульди, Шхара из&nbsp;Ушгули — знаменитые виды, нарисованные по&nbsp;настоящему рельефу. И&nbsp;игра: по&nbsp;одному силуэту угадайте, откуда смотрите.', alt: 'Казбек от Гергети, нарисованный по рельефу слоями, как гравюра' },
        en: { kind: 'gallery &amp; game', title: 'Mountains of&nbsp;Georgia', text: 'Kazbek from Gergeti, Ushba from Koruldi, Shkhara from Ushguli — famous views drawn from the real terrain. And a&nbsp;game: guess where you are standing from a&nbsp;single silhouette.', alt: 'Kazbek from Gergeti, drawn from the terrain in layers, like an engraving' },
        ka: { kind: 'გალერეა და თამაში', title: 'საქართველოს მთები', text: 'ყაზბეგი გერგეტიდან, უშბა ქორულდიდან, შხარა უშგულიდან — ცნობილი ხედები, ნამდვილი რელიეფის მიხედვით დახატული. და თამაში: ერთი სილუეტით გამოიცანით, საიდან უყურებთ.', alt: 'ყაზბეგი გერგეტიდან, რელიეფის მიხედვით ფენებად დახატული, როგორც გრავიურა' },
    },
    {
        href: '/lab/tv-tower/', thumb: 'tv-tower', born: '2026-12-08', n: '09', langs: RU_EN,
        ru: { kind: '3D-модель', title: 'Телебашня в разобранном виде', text: '274,5 метра стали на&nbsp;Мтацминде: ствол, два подкоса, канатные раскосы, операторская и&nbsp;консольная мачта с&nbsp;антеннами. Разберите башню и&nbsp;включите ночную подсветку.', alt: 'Тбилисская телебашня в разобранном виде, с ночной подсветкой' },
        en: { kind: '3D model', title: 'The TV tower taken apart', text: '274.5 metres of&nbsp;steel on&nbsp;Mtatsminda: the shaft, two struts, cable braces, the operator cabin and the cantilever mast with its antennas. Take the tower apart and switch on&nbsp;the night lights.', alt: 'The Tbilisi TV tower taken apart, with its night lights on' },
        ka: { kind: '3D მოდელი', title: 'ტელეანძა დაშლილი სახით', text: '274,5 მეტრი ფოლადი მთაწმინდაზე: ღერო, ორი საყრდენი, ბაგირის კავშირები, საოპერატორო და კონსოლური ანძა ანტენებით. დაშალეთ ანძა და ჩართეთ ღამის განათება.', alt: 'თბილისის ტელეანძა დაშლილი სახით, ღამის განათებით' },
    },
    {
        href: '/lab/toponyms/', thumb: 'toponyms', born: '2026-12-07', n: '08', langs: ALL,
        ru: { kind: 'карта и игра', title: 'Что в имени', text: 'Волк, сыр, бурка, девять: выпадает слово, а на&nbsp;карте загораются сёла, горы, реки и&nbsp;перевалы Грузии, в&nbsp;названиях которых оно спрятано. Сто с&nbsp;лишним слов и&nbsp;шесть сотен мест.', alt: 'Слово «конь» и места Грузии, в названиях которых оно спрятано' },
        en: { kind: 'map &amp; game', title: 'What’s in&nbsp;a&nbsp;name', text: 'Wolf, cheese, felt cloak, nine: a&nbsp;word comes up, and the villages, mountains, rivers and passes of&nbsp;Georgia whose names hide it&nbsp;light up on&nbsp;the map. Over a&nbsp;hundred words and six hundred places.', alt: 'The word “horse” and the places in Georgia whose names hide it' },
        ka: { kind: 'რუკა და თამაში', title: 'რა არის სახელში', text: 'მგელი, ყველი, ნაბადი, ცხრა: ამოვარდება სიტყვა და რუკაზე ინთება საქართველოს სოფლები, მთები, მდინარეები და უღელტეხილები, რომელთა სახელებშიც ის იმალება. ასზე მეტი სიტყვა და ექვსასი ადგილი.', alt: 'სიტყვა „ცხენი“ და საქართველოს ადგილები, რომელთა სახელებშიც ის იმალება' },
    },
    {
        href: '/lab/ktm-5/', thumb: 'ktm-5', born: '2026-12-04', n: '07', langs: ALL,
        ru: { kind: '3D-модель', title: 'КТМ-5 в разобранном виде', text: 'Трамвай 71-605, ходивший по&nbsp;Тбилиси, по&nbsp;заводскому техописанию 1986 года. Разберите вагон до&nbsp;колёсных пар: двигатели, карданы, редукторы, тормоза, токоприёмник.', alt: 'Трамвай КТМ-5 в разобранном виде' },
        en: { kind: '3D model', title: 'KTM-5 taken apart', text: 'The 71-605 tram that ran in&nbsp;Tbilisi, built from the 1986 factory manual. Take the car apart down to&nbsp;the wheelsets: motors, cardan shafts, gearboxes, brakes, current collector.', alt: 'The KTM-5 tram taken apart' },
        ka: { kind: '3D მოდელი', title: 'KTM-5 დაშლილი სახით', text: 'ტრამვაი 71-605, რომელიც თბილისში დადიოდა, 1986 წლის ქარხნული ტექნიკური აღწერილობის მიხედვით. დაშალეთ ვაგონი თვლის წყვილებამდე: ძრავები, კარდნები, რედუქტორები, მუხრუჭები, დენის მიმღები.', alt: 'ტრამვაი KTM-5 დაშლილი სახით' },
    },
    {
        href: '/lab/tiflis-1913/', thumb: 'tiflis-1913', born: '2026-12-04', n: '06', langs: ALL,
        ru: { kind: '3D-модель', title: 'Тифлис 1913D', text: 'Старый «План города Тифлиса», привязанный к&nbsp;координатам и&nbsp;натянутый на&nbsp;настоящий рельеф: ущелье Куры, Сололаки под Мтацминдой, Авлабар на&nbsp;скале.', alt: 'План Тифлиса 1913 года, натянутый на рельеф' },
        en: { kind: '3D model', title: 'Tiflis 1913D', text: 'The old “Plan of&nbsp;the City of&nbsp;Tiflis”, tied to&nbsp;coordinates and draped over the real terrain: the Kura gorge, Sololaki under Mtatsminda, Avlabari on&nbsp;its cliff.', alt: 'The 1913 plan of Tiflis draped over the terrain' },
        ka: { kind: '3D მოდელი', title: 'ტფილისი 1913D', text: 'ძველი „ქალაქ ტფილისის გეგმა“, კოორდინატებზე მიბმული და ნამდვილ რელიეფზე გადაჭიმული: მტკვრის ხეობა, სოლოლაკი მთაწმინდის ძირას, ავლაბარი კლდეზე.', alt: 'ტფილისის 1913 წლის გეგმა, რელიეფზე გადაჭიმული' },
    },
    {
        href: '/lab/twins/', thumb: 'twins', born: '2026-11-24', n: '05', langs: RU_EN,
        ru: { kind: 'карта и игра', title: 'Побратимы', text: '20&nbsp;тысяч городов и&nbsp;29&nbsp;тысяч побратимских связей. Как далеко расходятся связи от&nbsp;вашего города и&nbsp;за&nbsp;сколько рукопожатий дойти от&nbsp;Тбилиси до&nbsp;Буэнос-Айреса.', alt: 'Карта мира с побратимскими связями Тбилиси' },
        en: { kind: 'map &amp; game', title: 'Twin towns', text: '20,000 cities and 29,000 twin-town links. How far the links spread from your city, and how many handshakes it&nbsp;takes to&nbsp;get from Tbilisi to&nbsp;Buenos Aires.', alt: 'A world map of Tbilisi’s twin-town links' },
        ka: { kind: 'რუკა და თამაში', title: 'დაძმობილებული ქალაქები', text: '20&nbsp;ათასი ქალაქი და 29&nbsp;ათასი დაძმობილების კავშირი. რამდენად შორს ვრცელდება კავშირები თქვენი ქალაქიდან და რამდენი ხელის ჩამორთმევაა თბილისიდან ბუენოს-აირესამდე.', alt: 'მსოფლიო რუკა თბილისის დაძმობილების კავშირებით' },
    },
    {
        href: '/lab/mosaic/', thumb: 'mosaic', born: '2026-11-23', n: '04', langs: ALL,
        ru: { kind: 'игра', title: 'Дионис и Ариадна', text: 'Римская мозаика III&nbsp;века из&nbsp;Дзалиси, разобранная на 4&nbsp;тысячи камешков. Восстановите её&nbsp;по&nbsp;участкам, камень за&nbsp;камнем.', alt: 'Мозаика «Дионис и Ариадна» из Дзалиси' },
        en: { kind: 'game', title: 'Dionysus and Ariadne', text: 'A&nbsp;3rd-century Roman mosaic from Dzalisi, broken into 4,000 tesserae. Put it&nbsp;back together section by&nbsp;section, stone by&nbsp;stone.', alt: 'The Dionysus and Ariadne mosaic from Dzalisi' },
        ka: { kind: 'თამაში', title: 'დიონისე და არიადნე', text: 'III&nbsp;საუკუნის რომაული მოზაიკა ძალისიდან, 4&nbsp;ათას კენჭად დაშლილი. აღადგინეთ ის უბან-უბან, ქვა-ქვა.', alt: 'მოზაიკა „დიონისე და არიადნე“ ძალისიდან' },
    },
    {
        href: '/lab/streets/', thumb: 'streets', born: '2026-11-20', n: '03', langs: ALL,
        ru: { kind: 'карта и угадайка', title: 'Чьи улицы Тбилиси', text: '2&nbsp;300&nbsp;км улиц, разложенных по&nbsp;тем, в&nbsp;честь кого они названы: писатели, цари, учёные, военные. И&nbsp;угадайка — кем был тот, чьё имя на&nbsp;табличке.', alt: 'Карта улиц Тбилиси, раскрашенная по профессиям' },
        en: { kind: 'map &amp; quiz', title: 'Whose streets are Tbilisi’s', text: '2,300&nbsp;km of&nbsp;streets, sorted by&nbsp;who they are named after: writers, kings, scientists, soldiers. And a&nbsp;quiz: who was the person on&nbsp;the street sign?', alt: 'A map of Tbilisi streets coloured by profession' },
        ka: { kind: 'რუკა და ვიქტორინა', title: 'ვისი ქუჩებია თბილისში', text: '2&nbsp;300&nbsp;კმ ქუჩა, დალაგებული იმის მიხედვით, ვის სახელსაც ატარებს: მწერლები, მეფეები, მეცნიერები, სამხედროები. და ვიქტორინა — ვინ იყო ის, ვისი სახელიც დაფაზე წერია?', alt: 'თბილისის ქუჩების რუკა, პროფესიების მიხედვით გაფერადებული' },
    },
    {
        href: '/lab/underground/', thumb: 'underground', born: '2026-11-20', n: '02', langs: ['ru'],
        ru: { kind: '3D-модель', title: 'Подземный Тбилиси', text: 'Метро с&nbsp;глубинами станций, реки в&nbsp;коллекторах, переходы и&nbsp;тоннели — вывернутые наружу: чем глубже сооружение, тем выше оно над картой.', alt: '3D-модель метро и подземных сооружений Тбилиси' },
        en: { kind: '3D model · in Russian', title: 'Underground Tbilisi', text: 'The metro with its station depths, rivers in&nbsp;culverts, underpasses and tunnels — turned inside out: the deeper a&nbsp;structure lies, the higher it&nbsp;floats above the map.', alt: 'A 3D model of the Tbilisi metro and underground structures' },
        ka: { kind: '3D მოდელი · რუსულად', title: 'მიწისქვეშა თბილისი', text: 'მეტრო სადგურების სიღრმეებით, მდინარეები კოლექტორებში, გადასასვლელები და გვირაბები — პირიქით ამობრუნებული: რაც უფრო ღრმაა ნაგებობა, მით უფრო მაღლაა რუკის ზემოთ.', alt: 'თბილისის მეტროსა და მიწისქვეშა ნაგებობების 3D მოდელი' },
    },
    {
        href: 'https://it.dimazvali.com/blackout', thumb: 'blackout', born: '2026-11-16', n: '01', langs: RU_EN, out: true,
        ru: { kind: 'игра, с которой всё началось', title: 'Тбилиси без света', text: 'Он же Kaladze Simulator. По&nbsp;районам отключают свет, воду и&nbsp;газ — успейте прислать нужного мастера, пока терпение горожан не&nbsp;кончилось.', alt: 'Kaladze Simulator — игра «Тбилиси без света»' },
        en: { kind: 'the game that started it all', title: 'Tbilisi blackout', text: 'Aka Kaladze Simulator. Districts lose power, water and gas — send the right repair crew before the city runs out of&nbsp;patience.', alt: 'Kaladze Simulator, the Tbilisi blackout game' },
        ka: { kind: 'თამაში, რომლითაც ყველაფერი დაიწყო', title: 'თბილისი შუქის გარეშე', text: 'იგივე Kaladze Simulator. უბნებში თიშავენ შუქს, წყალს და გაზს — მოასწარით საჭირო ხელოსნის გაგზავნა, სანამ მოქალაქეებს მოთმინება არ ამოეწურებათ.', alt: 'Kaladze Simulator — თამაში „თბილისი შუქის გარეშე“' },
    },
];

function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
// the Russian version is the bare address, as in /sitemap.xml
function url(lang) { return SITE + PATH + (lang && lang !== 'ru' ? '?lang=' + lang : ''); }

// a project's link in the page's language, when the project speaks it. Russian is the projects' own
// default, so ?lang=ru goes on only when the visitor picked Russian by hand (it beats their Accept-Language there too)
function href(base, langs, lang, chosen) {
    if (langs.indexOf(lang) < 0 || (lang === 'ru' && !chosen)) return base;
    return base + (base.indexOf('?') < 0 ? '?' : '&') + 'lang=' + lang;
}

function card(p, lang, chosen) {
    var t = p[lang];
    return '      <a class="item" href="' + esc(href(p.href, p.langs, lang, chosen)) + '">\n' +
        '        <div class="shot"><img src="/lab/thumbs/' + p.thumb + '.webp" alt="' + esc(t.alt) + '" width="960" height="600" loading="lazy"></div>\n' +
        '        <div class="meta"><span>' + p.n + ' — ' + t.kind + '</span><b>' + (p.out ? '↗' : '→') + '</b></div>\n' +
        '        <h3>' + t.title + '</h3>\n' +
        '        <p>' + t.text + '</p>\n' +
        stats(p, lang) +
        '      </a>';
}

// date · views · my rating; views only once GA has counted some, the rating only once I gave one
function stats(p, lang) {
    var ui = UI[lang], d = p.born.split('-'), v = views.get(p.href), out = [];
    out.push('<time datetime="' + p.born + '">' + (+d[2]) + ' ' + ui.months[d[1] - 1] + ' ' + d[0] + '</time>');
    if (v) out.push('<span>' + esc(ui.views(v)) + '</span>');
    if (p.mine) out.push('<span class="mine" role="img" aria-label="' + esc(ui.mine(p.mine)) + '">' +
        '●'.repeat(p.mine) + '<s>' + '●'.repeat(5 - p.mine) + '</s></span>');
    return '        <div class="stats">' + out.join('<i>·</i>') + '</div>\n';
}

var SORTS = admin.SORTS;
// list: the projects with the admin state on top. Ties (and 'new') go newest first, then in PROJECTS order;
// the unrated and uncounted last; 'top' is my order, projects not placed yet first
function sorted(list, sort, order) {
    var at = {};
    (order || []).forEach(function (k, i) { at[k] = i + 1; });
    function key(p) {
        if (sort === 'views') return views.get(p.href) || 0;
        if (sort === 'mine') return p.mine || 0;
        if (sort === 'top') return at[admin.id(p)] ? -at[admin.id(p)] : 1;
        return 0;
    }
    var rows = list.map(function (p, i) { return { p: p, i: i }; });
    rows.sort(function (a, b) { return key(b.p) - key(a.p) || (b.p.born > a.p.born) - (b.p.born < a.p.born) || a.i - b.i; });
    return rows.map(function (o) { return o.p; });
}

// a /lab/ address with the sort (none for the default one) and, when picked by hand, the language
var DEF = 'new';
function self(lang, chosen, sort, def) {
    var q = [];
    if (sort && sort !== (def || DEF)) q.push('sort=' + sort);
    if (chosen) q.push('lang=' + lang);
    return PATH + (q.length ? '?' + q.join('&') : '');
}

function sorter(lang, chosen, sort, state) {
    var ui = UI[lang];
    return '<nav class="sort" aria-label="' + esc(ui.sort) + '">' + SORTS.filter(function (k) { return k !== 'top' || state.order.length; }).map(function (k) {
        return '<a href="' + esc(self(lang, chosen, k, state.def)) + '" rel="nofollow"' + (k === sort ? ' aria-current="true"' : '') + '>' + ui.sorts[k] + '</a>';
    }).join('') + '</nav>';
}

function switcher(lang, sort, def) {
    return '<nav class="langs" aria-label="' + esc(UI[lang].langs) + '">' + LANGS.map(function (l) {
        return '<a href="' + esc(self(l, true, sort, def)) + '" hreflang="' + l + '" lang="' + l + '"' + (l === lang ? ' aria-current="true"' : '') + '>' + l.toUpperCase() + '</a>';
    }).join('') + '</nav>';
}

// chosen: the language came from ?lang= (see href); sort: ?sort=, one of SORTS (anything else: the default);
// state: what /lab/admin/ set (lib/lab-index-admin.js), empty when left out
function render(html, lang, chosen, sort, state) {
    var m = META[lang], ui = UI[lang];
    state = state || admin.empty();
    if (SORTS.indexOf(sort) < 0 || (sort === 'top' && !state.order.length)) sort = state.def;
    var shown = admin.apply(PROJECTS, state).filter(function (p) { return !p.hidden; });
    var head = [
        '<title>' + esc(m.title) + '</title>',
        '<meta name="description" content="' + esc(m.desc) + '">',
        '<meta property="og:title" content="' + esc(m.ogTitle) + '">',
        '<meta property="og:description" content="' + esc(m.ogDesc) + '">',
        '<meta property="og:type" content="website">',
        '<meta property="og:image" content="' + SITE + '/lab/thumbs/mosaic.webp">',
        '<meta property="og:url" content="' + esc(url(lang)) + '">',
        '<meta property="og:locale" content="' + { ru: 'ru_RU', en: 'en_US', ka: 'ka_GE' }[lang] + '">',
        '<link rel="canonical" href="' + esc(url(lang)) + '">',
    ].concat(LANGS.map(function (l) { return '<link rel="alternate" hreflang="' + l + '" href="' + esc(url(l)) + '">'; }))
        .concat(['<link rel="alternate" hreflang="x-default" href="' + esc(url()) + '">']);
    var strings = Object.assign({}, ui, { count: ui.count(shown.length) });
    return html
        .replace(/<html lang="[^"]*">/, '<html lang="' + lang + '">')
        .replace(/<!--META-->[\s\S]*?<!--\/META-->/, head.join('\n  '))
        .replace(/<!--LANGS-->[\s\S]*?<!--\/LANGS-->/, switcher(lang, sort, state.def))
        .replace(/(<([a-z0-9]+)\b[^>]*\sdata-t="([A-Za-z0-9]+)"[^>]*>)[\s\S]*?(<\/\2>)/g, function (all, open, tag, key, close) {
            return typeof strings[key] === 'string' ? open + strings[key] + close : all;
        })
        .replace(/(<a class="cv-banner" href=")[^"]*/, '$1' + esc(href('https://it.dimazvali.com/cv', RU_EN, lang, chosen)))
        .replace(/<!--SORT-->[\s\S]*?<!--\/SORT-->/, sorter(lang, chosen, sort, state))
        .replace(/<!--CARDS-->[\s\S]*?<!--\/CARDS-->/, sorted(shown, sort, state.order).map(function (p) { return card(p, lang, chosen); }).join('\n\n'));
}

function lang(req) {
    return pickLang(req.query, function (l) { return req.acceptsLanguages(l); }, !!req.get('accept-language'), LANGS);
}

module.exports = { LANGS: LANGS, PATH: PATH, PROJECTS: PROJECTS, SORTS: SORTS, render: render, lang: lang, url: url };
