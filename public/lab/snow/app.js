// /lab/snow/ — the page: writing, unfolding and reading the snowflake. The code itself is in flake.js.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var T = {
    ru: { title: 'Снежинка с письмом — новогоднее пожелание, вырезанное из бумаги',
      feastsH: 'Ближайшие грузинские праздники', feasts1: 'Нажмите на поздравление, и оно вырастет на букве.', today: 'Сегодня', soon: 'Ближайший праздник: ',
      months: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
      name: 'Снежинка с письмом', lab: 'Лаборатория', lead: 'Напишите пожелание. Оно станет прорезями в снежинке.', ph: 'С Новым годом!', other: 'Другое пожелание',
      left: function (n) { return 'Осталось знаков: ' + n; }, full: 'Не помещается на лист. Сократите текст или уберите эмодзи.',
      paper: 'Бумага', p0: 'белая', p1: 'в клетку', p2: 'салфетка', send: 'Отправить снежинку', save: 'Скачать картинку',
      copied: 'Ссылка скопирована. Вставьте её в сообщение: снежинка придёт сложенной.', manual: 'Скопируйте ссылку: ', saved: 'Картинка скачана. Пожелание можно прочитать прямо с неё, на этой же странице.',
      share: 'Вам снежинка. Разверните:', got: 'Вам прислали снежинку', gotLead: 'Она пока сложена, внутри пожелание.', open: 'Развернуть', reading: 'В ней вырезано:', reply: 'Ответить снежинкой',
      howH: 'Где тут буквы', how1: 'Каждая буква — это несколько прорезей подряд, широких и узких. Выберите букву, и её прорези загорятся на снежинке.',
      how2: 'Лист сложен в двенадцать слоёв, поэтому каждая прорезь повторяется по кругу шесть или двенадцать раз. Если мессенджер сожмёт картинку, копии помогут восстановить текст. Чем длиннее пожелание, тем тоньше кружево.',
      how3: 'Ссылка тоже несёт текст в себе. На сервер он не попадает.',
      readH: 'Снежинка пришла картинкой?', read1: 'Выберите картинку или скриншот, перетащите сюда или вставьте из буфера. Снежинка должна быть видна целиком и стоять ровно, а буква ღ — вместе с рамкой. Следы нужны вместе со всем кругом снега.', pick: 'Прочитать с картинки',
      busy: 'Читаю…', none: 'Не получилось прочитать. Проверьте, что рисунок виден целиком, не повёрнут и не размыт.', bad: 'Ссылка повреждена: похоже, она скопировалась не целиком. Попросите прислать её ещё раз.',
      cap: 'Здесь вырезано пожелание. Прочитать:', aria: 'Бумажная снежинка', ariaFold: 'Сложенная снежинка', space: 'пробел',
      beams: { lead: 'Напишите пожелание. Оно станет лучами в снежинке.', copied: 'Ссылка скопирована. Вставьте её в сообщение: снежинку останется зажечь.', share: 'Вам снежинка. Зажгите:',
        gotLead: 'Она пока не горит, внутри пожелание.', open: 'Зажечь', reading: 'В ней светится:', cap: 'Здесь светится пожелание. Прочитать:', aria: 'Снежинка из лучей', ariaFold: 'Незажжённая снежинка',
        full: 'Не помещается в снежинку. Сократите текст или уберите эмодзи.',
        how1: 'Каждая буква — это несколько лучей подряд, толстых и тонких. Выберите букву, и её лучи загорятся оранжевым.',
        how2: 'Лучи отражаются, как в калейдоскопе, поэтому каждый повторяется по кругу шесть или двенадцать раз. Если мессенджер сожмёт картинку, копии помогут восстановить текст. Чем длиннее пожелание, тем тоньше лучи.' },
      letter: { lead: 'Напишите пожелание. Оно вырастет завитками на грузинской букве ღ.', copied: 'Ссылка скопирована. Вставьте её в сообщение: завитки проступят у получателя.', share: 'Вам письмо в букве ღ:',
        got: 'Вам прислали букву ღ', gotLead: 'Завитков пока не видно, в них пожелание.', open: 'Проявить завитки', reading: 'В завитках написано:', send: 'Отправить букву', reply: 'Ответить буквой',
        cap: 'В завитках спрятано пожелание. Прочитать:', aria: 'Буква ღ с завитками', ariaFold: 'Буква ღ без завитков',
        full: function (n) { return 'На букве поместилось знаков: ' + n + '. Сократите текст.'; },
        how1: 'Каждая буква пожелания — это несколько завитков подряд. Важно, в какую сторону закручен каждый. Выберите букву, и её завитки загорятся оранжевым.',
        how2: 'Начало пожелания лежит в крупных завитках, продолжение — в средних и мелких, которые растут из крупных. Копий здесь нет, но соседние линии помогают друг друга распознать, поэтому текст можно прочитать и с картинки.' },
      paws: { lead: 'Напишите пожелание. Собака вытопчет его на снегу.', copied: 'Ссылка скопирована. Вставьте её в сообщение: снег будет нетронутым, пока получатель не пустит собаку.', share: 'Вам письмо собачьими лапами:',
        got: 'Вам прислали собачьи следы', gotLead: 'Снег пока нетронут. Пустите собаку, и она вытопчет пожелание.', open: 'Пустить собаку', reading: 'Собака натоптала:', send: 'Отправить следы', reply: 'Ответить следами',
        cap: 'В следах спрятано пожелание. Прочитать:', aria: 'Собачьи следы на снегу и спящая собака', ariaFold: 'Нетронутый снег',
        full: 'Не помещается на снегу. Сократите текст или уберите эмодзи.',
        how1: 'Лапы идут по очереди, левая и правая, но шаг неровный: одна встаёт чуть раньше, другая чуть позже. В этом ритме и записан текст, несколько следов на каждую букву. Выберите букву, и её следы загорятся оранжевым.',
        how2: 'Собака идёт по спирали к центру, а потом ложится спать. Чем длиннее пожелание, тем мельче следы. Их можно прочитать и с картинки.',
        wishes: ['С Новым годом! Гав!', 'Тёплого подъезда каждому псу', 'Каждому псу по дивану', 'Пусть найдётся тот самый человек', 'Косточек, снега и добрых рук', 'Почешите за ухом первого встречного пса'] },
      aid: 'Что происходит и как помочь',
      aidH: 'Кому помочь',
      aid1: 'Вот два приюта, которым нужны деньги, корм и руки.',
      plea: 'Уличные собаки — часть Тбилиси: их знают по именам и кормят всем кварталом. В декабре парламент ужесточил закон о бездомных животных, и зоозащитники и многие горожане боятся за их жизнь. Это письмо — в поддержку собак.',
      whyH: 'Что происходит с собаками Тбилиси',
      why1: 'В Тбилиси уличных собак часто не считают ничьими: о них заботятся целые кварталы, у многих есть имена. Клипса в ухе значит, что собаку стерилизовали и привили от бешенства.',
      why2: '10 декабря 2026 года парламент Грузии принял поправки о бездомных животных. Они упрощают усыпление собак за укусы, которых человек не провоцировал. Штраф за помехи отлову вырастает с 500 до 2000 лари, а за повторный случай может грозить тюрьма, до двух лет. Правила начнут действовать в 2027 году.',
      why3: 'Зоозащитники и многие горожане боятся, что собак станут усыплять массово. Некоторые уже прячут их от отлова, а 20 декабря в Тбилиси на марш вышли тысячи людей. Власти это отрицают: по их словам, закон не позволяет просто забрать собаку с улицы и усыпить, а главным методом остаётся стерилизация.',
      march: 'Фотографии с марша 20 декабря',
      src: 'Источники на английском:',
      dogT: 'Волонтёрский приют у озера Лиси, 30–35 собак. С ними можно гулять, а ещё взять собаку на передержку или домой.', dogA: 'Помочь деньгами', dogB: 'Стать волонтёром',
      tamazH: 'Приют Тамаза Элизбарашвили', tamazT: 'Около трёхсот собак. Не хватает корма и лекарств. Сайт на грузинском.', tamazA: 'Помочь приюту', tamazB: 'Посмотреть собак',
      copyLink: 'Скопировать ссылку', shareFail: 'Окно «Поделиться» не открылось, поэтому ссылка скопирована. Вставьте её в сообщение.',
      style: 'Вид', sPaper: 'Бумага', sBeams: 'Лучи', sLetter: 'Буква ღ', sPaws: 'Лапы',
      wishes: ['С Новым годом!', 'Пусть всё получится с первого раза', 'Тепла, снега и мандаринов', 'Пусть ёлка стоит до марта', 'Меньше созвонов, больше снега', 'Пусть найдётся второй носок', 'Высыпайтесь в новом году', 'Хороших новостей каждый день', 'Обнимаю. Увидимся в новом году!'] },
    en: { title: 'A letter in a snowflake — a New Year wish cut out of paper',
      feastsH: 'Coming up in Georgia', feasts1: 'Tap a greeting and it grows on the letter.', today: 'Today', soon: 'Next Georgian holiday: ',
      months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
      name: 'A letter in a snowflake', lab: 'The lab', lead: 'Write a wish. It becomes the cuts in a paper snowflake.', ph: 'Happy New Year!', other: 'Another wish',
      left: function (n) { return 'Characters left: ' + n; }, full: 'It does not fit the sheet. Shorten the text or remove the emoji.',
      paper: 'Paper', p0: 'white', p1: 'squared', p2: 'napkin', send: 'Send the snowflake', save: 'Download the picture',
      copied: 'Link copied. Paste it into a message: the snowflake will arrive folded.', manual: 'Copy the link: ', saved: 'Picture downloaded. The wish can be read straight from it, on this page.',
      share: 'A snowflake for you. Unfold it:', got: 'Someone sent you a snowflake', gotLead: 'It is still folded, with a wish inside.', open: 'Unfold', reading: 'It is cut to say:', reply: 'Send one back',
      howH: 'Where the letters are', how1: 'Every letter is a few cuts in a row, wide and narrow. Pick a letter and its cuts light up on the snowflake.',
      how2: 'The sheet is folded into twelve layers, so every cut repeats six or twelve times around. If a messenger squeezes the picture, the copies help restore the text. The longer the wish, the finer the lace.',
      how3: 'The link carries the text too. It never reaches the server.',
      readH: 'Got a snowflake as a picture?', read1: 'Choose a picture or a screenshot, drop it here or paste it. The whole snowflake should be visible and upright; the letter ღ, together with its frame, and paw prints, with the whole circle of snow.', pick: 'Read a picture',
      busy: 'Reading…', none: 'Could not read it. Check that the whole snowflake is visible, upright and sharp.', bad: 'This link is damaged: part of it seems to be missing. Ask for it to be sent again.',
      cap: 'There is a wish cut into this. Read it:', aria: 'Paper snowflake', ariaFold: 'Folded snowflake', space: 'space',
      beams: { lead: 'Write a wish. It becomes the beams of a snowflake.', copied: 'Link copied. Paste it into a message: the snowflake will be waiting to be lit.', share: 'A snowflake for you. Light it up:',
        gotLead: 'It is not lit yet, with a wish inside.', open: 'Light it up', reading: 'It glows to say:', cap: 'There is a wish glowing in this. Read it:', aria: 'Snowflake made of light', ariaFold: 'Unlit snowflake',
        full: 'It does not fit the snowflake. Shorten the text or remove the emoji.',
        how1: 'Every letter is a few beams in a row, thick and thin. Pick a letter and its beams turn orange.',
        how2: 'The beams are mirrored as in a kaleidoscope, so each one repeats six or twelve times around. If a messenger squeezes the picture, the copies help restore the text. The longer the wish, the finer the beams.' },
      letter: { lead: 'Write a wish. It grows as curls on the Georgian letter ღ.', copied: 'Link copied. Paste it into a message: the curls will appear for your friend.', share: 'A letter for you, in the letter ღ:',
        got: 'Someone sent you the letter ღ', gotLead: 'The curls are still hidden, with a wish in them.', open: 'Reveal the curls', reading: 'The curls say:', send: 'Send the letter', reply: 'Send one back',
        cap: 'There is a wish in the curls. Read it:', aria: 'The letter ღ with curls', ariaFold: 'The letter ღ without curls',
        full: function (n) { return 'Characters that fit the letter: ' + n + '. Shorten the text.'; },
        how1: 'Every character of the wish is a few curls in a row. What matters is which way each one winds. Pick a character and its curls turn orange.',
        how2: 'The wish begins in the big curls and goes on in the middle and small ones that grow from them. There are no copies here, but neighbouring lines help to tell each other apart, so the text can be read from a picture too.' },
      paws: { lead: 'Write a wish. A dog will walk it into the snow.', copied: 'Link copied. Paste it into a message: the snow stays untouched until your friend lets the dog in.', share: 'A message for you, in paw prints:',
        got: 'Someone sent you a trail of paw prints', gotLead: 'The snow is still untouched. Let the dog in and it will walk out a wish.', open: 'Let the dog in', reading: 'The paw prints say:', send: 'Send the paw prints', reply: 'Send some back',
        cap: 'There is a wish in the paw prints. Read it:', aria: 'Paw prints in the snow and a sleeping dog', ariaFold: 'Untouched snow',
        full: 'It does not fit the snow. Shorten the text or remove the emoji.',
        how1: 'The paws take turns, left and right, but the stride is uneven: some land a little early, some a little late. The text is in that rhythm, a few prints for every letter. Pick a letter and its prints turn orange.',
        how2: 'The dog walks in a spiral towards the middle and then lies down to sleep. The longer the wish, the smaller the prints. They can be read from a picture too.',
        wishes: ['Happy New Year! Woof!', 'A sofa for every street dog', 'May the right human turn up', 'Bones, snow and kind hands', 'Scratch the next dog behind the ear'] },
      aid: 'What is happening and how to help',
      aidH: 'Who to help',
      aid1: 'Here are two shelters that need money, food and helping hands.',
      plea: 'Street dogs are part of Tbilisi: people know them by name, and whole neighbourhoods feed them. In December parliament toughened the law on stray animals, and animal advocates and many residents fear for the dogs’ lives. This letter is in support of the dogs.',
      whyH: 'What is happening to the dogs of Tbilisi',
      why1: 'In Tbilisi street dogs are often not seen as nobody’s: whole neighbourhoods look after them, and many have names. A tag in the ear means that the dog has been neutered and vaccinated against rabies.',
      why2: 'On 10 December 2026 the Georgian parliament passed amendments on stray animals. They make it easier to put dogs down for bites that the person did not provoke. The fine for hindering a capture goes up from 500 to 2,000 lari, and a repeat offence may mean prison, up to two years. The rules come into force in 2027.',
      why3: 'Animal advocates and many residents fear that dogs will be put down en masse. Some are already hiding them from the catchers, and on 20 December thousands of people marched in Tbilisi. The authorities deny this: they say that the law does not let anyone simply take a dog off the street and put it down, and that neutering remains the main method.',
      march: 'Photos from the march on 20 December',
      src: 'Sources:',
      dogT: 'A volunteer shelter by Lisi Lake with 30–35 dogs. You can walk them, foster one or take one home.', dogA: 'Donate', dogB: 'Volunteer',
      tamazH: 'Tamaz Elizbarashvili’s shelter', tamazT: 'About three hundred dogs, short of food and medicine. The site is in Georgian.', tamazA: 'Help the shelter', tamazB: 'See the dogs',
      copyLink: 'Copy the link', shareFail: 'The share window did not open, so the link is copied. Paste it into a message.',
      style: 'Style', sPaper: 'Paper', sBeams: 'Light', sLetter: 'Letter ღ', sPaws: 'Paws',
      wishes: ['Happy New Year!', 'May it all work out the first time', 'Warmth, snow and mandarins', 'Fewer calls, more snow', 'May the other sock turn up', 'Sleep well all year long', 'Good news every single day', 'Hugs. See you next year!'] },
    ka: { title: 'წერილი ფიფქში — ქაღალდისგან ამოჭრილი საახალწლო სურვილი',
      feastsH: 'უახლოესი ქართული დღესასწაულები', feasts1: 'დააჭირეთ მილოცვას და ის ასოზე გაიზრდება.', today: 'დღეს', soon: 'უახლოესი დღესასწაული: ',
      months: ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'],
      name: 'წერილი ფიფქში', lab: 'ლაბორატორია', lead: 'დაწერეთ სურვილი. ის ქაღალდის ფიფქის ჭრილებად იქცევა.', ph: 'გილოცავთ ახალ წელს!', other: 'სხვა სურვილი',
      left: function (n) { return 'დარჩა სიმბოლო: ' + n; }, full: 'ფურცელზე არ ეტევა. შეამოკლეთ ტექსტი ან წაშალეთ ემოჯი.',
      paper: 'ქაღალდი', p0: 'თეთრი', p1: 'უჯრიანი', p2: 'ხელსახოცი', send: 'ფიფქის გაგზავნა', save: 'სურათის ჩამოტვირთვა',
      copied: 'ბმული დაკოპირდა. ჩასვით შეტყობინებაში: ფიფქი დაკეცილი მივა.', manual: 'დააკოპირეთ ბმული: ', saved: 'სურათი ჩამოიტვირთა. სურვილის წაკითხვა პირდაპირ სურათიდან შეიძლება, ამავე გვერდზე.',
      share: 'თქვენთვის ფიფქია. გაშალეთ:', got: 'ფიფქი გამოგიგზავნეს', gotLead: 'ჯერ დაკეცილია, შიგნით სურვილია.', open: 'გაშლა', reading: 'მასში ამოჭრილია:', reply: 'ფიფქით პასუხი',
      howH: 'სად არის ასოები', how1: 'ყოველი ასო რამდენიმე ჭრილია, განიერი და ვიწრო. აირჩიეთ ასო და მისი ჭრილები ფიფქზე აინთება.',
      how2: 'ფურცელი თორმეტ ფენად არის დაკეცილი, ამიტომ ყოველი ჭრილი წრეზე ექვსჯერ ან თორმეტჯერ მეორდება. თუ მესენჯერი სურათს შეკუმშავს, ასლები ტექსტის აღდგენას უწყობს ხელს. რაც უფრო გრძელია სურვილი, მით უფრო წვრილია მაქმანი.',
      how3: 'ბმულიც თავად ატარებს ტექსტს. სერვერზე ის არ ხვდება.',
      readH: 'ფიფქი სურათად მოგივიდათ?', read1: 'აირჩიეთ სურათი ან სქრინშოტი, ჩააგდეთ აქ ან ჩასვით. ფიფქი მთლიანად და სწორად უნდა ჩანდეს, ასო ღ კი ჩარჩოსთან ერთად. ნაკვალევი თოვლის მთელ წრესთან ერთად უნდა ჩანდეს.', pick: 'სურათიდან წაკითხვა',
      busy: 'ვკითხულობ…', none: 'წაკითხვა ვერ მოხერხდა. შეამოწმეთ, რომ ფიფქი მთლიანად ჩანს, არ არის მობრუნებული ან ბუნდოვანი.', bad: 'ბმული დაზიანებულია: როგორც ჩანს, სრულად არ დაკოპირდა. სთხოვეთ, თავიდან გამოგიგზავნონ.',
      cap: 'აქ სურვილია ამოჭრილი. წასაკითხად:', aria: 'ქაღალდის ფიფქი', ariaFold: 'დაკეცილი ფიფქი', space: 'ჰარი',
      beams: { lead: 'დაწერეთ სურვილი. ის ფიფქის სხივებად იქცევა.', copied: 'ბმული დაკოპირდა. ჩასვით შეტყობინებაში: ფიფქს მხოლოდ ანთება დასჭირდება.', share: 'თქვენთვის ფიფქია. აანთეთ:',
        gotLead: 'ჯერ არ ანათებს, შიგნით სურვილია.', open: 'ანთება', reading: 'მასში ანათებს:', cap: 'აქ სურვილი ანათებს. წასაკითხად:', aria: 'სხივების ფიფქი', ariaFold: 'ჩამქრალი ფიფქი',
        full: 'ფიფქში არ ეტევა. შეამოკლეთ ტექსტი ან წაშალეთ ემოჯი.',
        how1: 'ყოველი ასო რამდენიმე სხივია, სქელი და წვრილი. აირჩიეთ ასო და მისი სხივები ნარინჯისფრად აინთება.',
        how2: 'სხივები კალეიდოსკოპივით ირეკლება, ამიტომ ყოველი წრეზე ექვსჯერ ან თორმეტჯერ მეორდება. თუ მესენჯერი სურათს შეკუმშავს, ასლები ტექსტის აღდგენას უწყობს ხელს. რაც უფრო გრძელია სურვილი, მით უფრო წვრილია სხივები.' },
      letter: { lead: 'დაწერეთ სურვილი. ის ასო ღ-ზე ხვეულებად გაიზრდება.', copied: 'ბმული დაკოპირდა. ჩასვით შეტყობინებაში: ხვეულები მიმღებთან გამოჩნდება.', share: 'თქვენთვის წერილია ასო ღ-ში:',
        got: 'ასო ღ გამოგიგზავნეს', gotLead: 'ხვეულები ჯერ არ ჩანს, მათში სურვილია.', open: 'ხვეულების გამოჩენა', reading: 'ხვეულებში წერია:', send: 'ასოს გაგზავნა', reply: 'ასოთი პასუხი',
        cap: 'ხვეულებში სურვილია დამალული. წასაკითხად:', aria: 'ასო ღ ხვეულებით', ariaFold: 'ასო ღ ხვეულების გარეშე',
        full: function (n) { return 'ასოზე დაეტია სიმბოლო: ' + n + '. შეამოკლეთ ტექსტი.'; },
        how1: 'სურვილის ყოველი ასო რამდენიმე ხვეულია. მნიშვნელოვანია, საით არის დახვეული თითოეული. აირჩიეთ ასო და მისი ხვეულები ნარინჯისფრად აინთება.',
        how2: 'სურვილი დიდ ხვეულებში იწყება და მათგან ამოზრდილ საშუალო და პატარა ხვეულებში გრძელდება. ასლები აქ არ არის, მაგრამ მეზობელი ხაზები ერთმანეთის ამოცნობას უწყობს ხელს, ამიტომ ტექსტი სურათიდანაც იკითხება.' },
      paws: { lead: 'დაწერეთ სურვილი. ძაღლი მას თოვლზე თათებით დაწერს.', copied: 'ბმული დაკოპირდა. ჩასვით შეტყობინებაში: თოვლი ხელუხლებელი იქნება, სანამ მიმღები ძაღლს არ შემოუშვებს.', share: 'თქვენთვის ძაღლის თათებით დაწერილი წერილია:',
        got: 'ძაღლის ნაკვალევი გამოგიგზავნეს', gotLead: 'თოვლი ჯერ ხელუხლებელია. შემოუშვით ძაღლი და ის სურვილს დაწერს.', open: 'ძაღლის შემოშვება', reading: 'ნაკვალევში წერია:', send: 'ნაკვალევის გაგზავნა', reply: 'ნაკვალევით პასუხი',
        cap: 'ნაკვალევში სურვილია დამალული. წასაკითხად:', aria: 'ძაღლის ნაკვალევი თოვლზე და მძინარე ძაღლი', ariaFold: 'ხელუხლებელი თოვლი',
        full: 'თოვლზე არ ეტევა. შეამოკლეთ ტექსტი ან წაშალეთ ემოჯი.',
        how1: 'თათები რიგრიგობით მიდის, მარცხენა და მარჯვენა, მაგრამ ნაბიჯი უსწორმასწოროა: ზოგი ცოტა ადრე დგება, ზოგი ცოტა გვიან. ტექსტი სწორედ ამ რიტმშია, თითო ასოზე რამდენიმე ნაკვალევი. აირჩიეთ ასო და მისი ნაკვალევი ნარინჯისფრად აინთება.',
        how2: 'ძაღლი სპირალურად მიდის ცენტრისკენ და მერე იძინებს. რაც უფრო გრძელია სურვილი, მით უფრო პატარაა ნაკვალევი. მისი წაკითხვა სურათიდანაც შეიძლება.',
        wishes: ['გილოცავთ ახალ წელს! ჰავ!', 'თბილი სახლი ყველა ძაღლს', 'ძვლები, თოვლი და კეთილი ხელები'] },
      aid: 'რა ხდება და როგორ დავეხმაროთ',
      aidH: 'ვის დავეხმაროთ',
      aid1: 'აი ორი თავშესაფარი, რომლებსაც თანხა, საკვები და დამხმარე ხელი სჭირდება.',
      plea: 'ქუჩის ძაღლები თბილისის ნაწილია: მათ სახელებით იცნობენ და მთელი უბანი კვებავს. დეკემბერში პარლამენტმა მიუსაფარი ცხოველების კანონი გაამკაცრა და ცხოველთა დამცველები და ბევრი მოქალაქე ძაღლების სიცოცხლის გამო შიშობს. ეს წერილი ძაღლების მხარდასაჭერადაა.',
      whyH: 'რა ხდება თბილისელი ძაღლების თავს',
      why1: 'თბილისში ქუჩის ძაღლებს ხშირად უპატრონოდ არ მიიჩნევენ: მათზე მთელი უბნები ზრუნავს და ბევრს სახელიც აქვს. საყურე ნიშნავს, რომ ძაღლი სტერილიზებულია და ცოფზე აცრილი.',
      why2: '2026 წლის 10 დეკემბერს საქართველოს პარლამენტმა მიუსაფარი ცხოველების შესახებ ცვლილებები მიიღო. ისინი ამარტივებს ძაღლის ევთანაზიას ისეთი დაკბენის გამო, რომელიც ადამიანის მიერ არ იყო პროვოცირებული. ჯარიმა დაჭერისთვის ხელის შეშლაზე 500-დან 2000 ლარამდე იზრდება, განმეორებით შემთხვევას კი შეიძლება ორ წლამდე პატიმრობა მოჰყვეს. წესები 2027 წელს ამოქმედდება.',
      why3: 'ცხოველთა დამცველები და ბევრი მოქალაქე შიშობს, რომ ძაღლებს მასობრივად დააძინებენ. ზოგი მათ უკვე მალავს, 20 დეკემბერს კი თბილისში მსვლელობაზე ათასობით ადამიანი გამოვიდა. ხელისუფლება ამას უარყოფს: მათი თქმით, კანონი არ უშვებს, რომ ძაღლი უბრალოდ ქუჩიდან წაიყვანონ და დააძინონ, მთავარ მეთოდად კი სტერილიზაცია რჩება.',
      march: 'ფოტოები 20 დეკემბრის მსვლელობიდან',
      src: 'წყაროები ინგლისურად:',
      dogT: 'მოხალისეების თავშესაფარი ლისის ტბასთან, 30–35 ძაღლი. შეგიძლიათ გაასეირნოთ ისინი, დროებით შეიფაროთ ან სახლში წაიყვანოთ.', dogA: 'თანხით დახმარება', dogB: 'მოხალისეობა',
      tamazH: 'თამაზ ელიზბარაშვილის თავშესაფარი', tamazT: 'დაახლოებით სამასი ძაღლი. აკლიათ საკვები და წამლები.', tamazA: 'თავშესაფრის დახმარება', tamazB: 'ძაღლების ნახვა',
      copyLink: 'ბმულის კოპირება', shareFail: 'გაზიარების ფანჯარა არ გაიხსნა, ამიტომ ბმული დაკოპირდა. ჩასვით შეტყობინებაში.',
      style: 'სახე', sPaper: 'ქაღალდი', sBeams: 'სხივები', sLetter: 'ასო ღ', sPaws: 'თათები',
      wishes: ['გილოცავთ ახალ წელს!', 'სითბო, თოვლი და მანდარინები', 'კარგი ამბები ყოველდღე', 'ბედნიერ ახალ წელს გისურვებთ!'] },
  };
  // msg.paper: 0–2 paper, 3 light beams, 4 the letter ღ, 5 paw prints
  var BEAMS = 3, LETTER = 4, PAWS = 5, GROUND = { paper: '#2a46a8', beams: '#0d1650', letter: '#26070f', paws: '#123a35' }, PAPERS = ['#fbfbf7', '#fbfbf7', '#ffcfdc'];
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function track(ev, o) { if (window.gtag) gtag('event', ev, o || {}); }

  /* ---------- state ---------- */
  var lang = (function () {
    var q = /[?&]lang=(ru|en|ka)\b/.exec(location.search), s = null;
    try { s = localStorage.getItem('snow-lang'); } catch (e) {}
    return q ? q[1] : T[s] ? s : T[document.documentElement.lang] ? document.documentElement.lang : 'ru';
  })();
  var t = T[lang], skin = 'paper'; // skin: what the page is dressed for now, 'paper' | 'beams' | 'letter' | 'paws'
  function tr(k) { return skin !== 'paper' && t[skin][k] || t[k]; }
  var mode = 'write';           // 'write' | 'folded' | 'open'
  var msg = null, flake = null; // what is on the sheet now; both null for a blank sheet; flake is Letter.cut() for the letter, Paws.cut() for the prints
  function cutOf(m) { return (m.paper === LETTER ? Letter : m.paper === PAWS ? Paws : Flake).cut(m); }
  var lit = -1;                 // index of the character shown in orange
  var fold = 3;                 // 0 = folded wedge … 3 = open sheet
  var run = 0;                  // bumping it stops whatever animation is going on
  var wishAt = Math.floor(Math.random() * t.wishes.length), litTimer;

  /* ---------- drawing ---------- */
  var cv = $('cv'), cv2 = $('cv2'), ctx = cv.getContext('2d'), sheetCv = document.createElement('canvas'), shadeCv = document.createElement('canvas');
  var rad = Math.PI / 180;
  function trace(c, polys, R) {
    polys.forEach(function (p) { p.forEach(function (q, i) { c[i ? 'lineTo' : 'moveTo'](q[0] * R, q[1] * R); }); c.closePath(); });
  }
  function paintSheet(target, size, R, fl, paper) {
    target.width = target.height = size;
    var c = target.getContext('2d'); c.translate(size / 2, size / 2);
    c.beginPath(); trace(c, Flake.sheet(fl ? fl.shape : 0), R);
    if (fl) for (var i = 0; i < fl.cells.length; i++) trace(c, Flake.cutPolys(fl, i), R);
    c.fillStyle = PAPERS[paper] || PAPERS[0]; c.fill('evenodd');
    c.globalCompositeOperation = 'source-atop';
    if (paper === 1) {
      c.save(); c.rotate(.12); c.strokeStyle = '#b4cdf3'; c.lineWidth = Math.max(1, R / 420); c.beginPath();
      for (var g = -13; g <= 13; g++) { var d = g * R / 13; c.moveTo(d, -R); c.lineTo(d, R); c.moveTo(-R, d); c.lineTo(R, d); }
      c.stroke(); c.restore();
    }
    for (var s = 0; s < 12; s += 2) { // the creases: every other facet is turned away from the light
      c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R * 1.1, s * Math.PI / 6 - Math.PI / 2, (s + 1) * Math.PI / 6 - Math.PI / 2); c.closePath();
      c.fillStyle = 'rgba(42,70,168,.055)'; c.fill();
    }
  }
  function paintShade() { // the sheet's silhouette in dark: laid over a flap while it turns
    shadeCv.width = shadeCv.height = sheetCv.width;
    var c = shadeCv.getContext('2d'); c.drawImage(sheetCv, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = '#14225e'; c.fillRect(0, 0, shadeCv.width, shadeCv.height);
  }
  // part of the sheet between two angles, turned around a crease; k: 1 = flat, -1 = folded over
  function sector(a0, a1, crease, k, R) {
    var o = -sheetCv.width / 2;
    ctx.save();
    ctx.rotate(crease * rad); ctx.scale(k || .001, 1); ctx.rotate(-crease * rad);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R * 1.1, (a0 - 90.15) * rad, (a1 - 89.85) * rad); ctx.closePath(); ctx.clip();
    ctx.drawImage(sheetCv, o, o);
    if (k < 1) { ctx.globalAlpha = .34 * (1 - Math.abs(k)) + (k < 0 ? .08 : 0); ctx.drawImage(shadeCv, o, o); }
    ctx.restore();
  }
  // where the middle of the folded paper is, so that it stays in the middle of the view
  var MIDS = [[15, .52], [30, .46], [30, .26], [30, 0]];
  function middle(u) {
    var i = Math.min(2, Math.floor(u)), f = u - i, p = MIDS.slice(i, i + 2).map(function (m) { return [Math.sin(m[0] * rad) * m[1], -Math.cos(m[0] * rad) * m[1]]; });
    return [p[0][0] + (p[1][0] - p[0][0]) * f, p[0][1] + (p[1][1] - p[0][1]) * f];
  }
  function radius() { return cv.width * .485; }

  /* the same flake made of light: a wide cut is a thick ray, a slit is a thin one */
  var waveCv = document.createElement('canvas');
  function style() { var p = msg ? msg.paper : paper(); return p === BEAMS ? 'beams' : p === LETTER ? 'letter' : p === PAWS ? 'paws' : 'paper'; }
  function flaky() { return style() === 'paper' || beams(); } // a real snowflake: six-fold, painted on sheetCv
  function beams() { return style() === 'beams'; }
  function paintBeams(target, size, R, fl, hot) {
    target.width = target.height = size;
    var c = target.getContext('2d'), s = fl ? R / fl.K : 0; c.translate(size / 2, size / 2);
    c.lineJoin = 'round'; c.shadowColor = hot ? '#7fd0ff' : '#3f6dff'; c.shadowBlur = hot ? R / 9 : R / 26;
    c.strokeStyle = hot ? '#fff' : '#b9ccff'; c.lineWidth = R / 150; c.beginPath(); trace(c, Flake.sheet(fl ? fl.shape : 0), R); c.stroke();
    if (!fl) return;
    ['0', '1'].forEach(function (bit) {
      if (hot && bit === '0') return;
      c.beginPath();
      for (var i = 0; i < fl.cells.length; i++) if (fl.bits[i] === bit) Flake.cutPolys(fl, i).forEach(function (p) { c.moveTo(p[0][0] * R, p[0][1] * R); c.lineTo(p[2][0] * R, p[2][1] * R); });
      c.lineWidth = s * (bit === '1' ? .3 : .11); c.strokeStyle = bit === '1' ? '#fff' : 'rgba(150,180,255,.6)'; c.stroke();
    });
  }
  function drawBeams(W, R) {
    var now = calm ? 0 : performance.now() / 1000, breath = .5 + .5 * Math.sin(now * 1.5), i, g;
    if (fold < 3) { // twelve mirrored rays sweep from the axes to the middle lines and leave the drawing behind
      var p = fold / 3, a = 30 * p;
      ctx.save(); ctx.beginPath();
      for (i = 0; i < 6; i++) { ctx.moveTo(0, 0); ctx.arc(0, 0, R * 1.2, (i * 60 - a - 90) * rad, (i * 60 + a - 90) * rad); ctx.closePath(); }
      ctx.clip(); ctx.drawImage(sheetCv, -W / 2, -W / 2); ctx.restore();
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = p ? Math.min(1, (1 - p) * 6) : .4 + .4 * breath;
      g = ctx.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, '#fff'); g.addColorStop(.5, '#9fc0ff'); g.addColorStop(1, 'rgba(63,109,255,0)');
      ctx.strokeStyle = g; ctx.lineWidth = R / 110; ctx.shadowColor = '#3f6dff'; ctx.shadowBlur = R / 16; ctx.beginPath();
      for (i = 0; i < 12; i++) { var b = (Math.floor(i / 2) * 60 + (i % 2 ? a : -a)) * rad, l = p ? R : R * (.42 + .06 * breath); ctx.moveTo(0, 0); ctx.lineTo(Math.sin(b) * l, -Math.cos(b) * l); }
      ctx.stroke(); ctx.restore();
      return;
    }
    ctx.drawImage(sheetCv, -W / 2, -W / 2);
    if (calm) return;
    // the pulse: the light breathes, and every few seconds a wave runs along the rays from the centre
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = .35 * breath; ctx.drawImage(sheetCv, -W / 2, -W / 2);
    var at = (now % 3.6) / 2.4 * 1.5; // of R
    if (at < 1.5) {
      if (waveCv.width !== W) waveCv.width = waveCv.height = W;
      var c = waveCv.getContext('2d'); c.globalCompositeOperation = 'copy'; c.drawImage(shadeCv, 0, 0);
      c.globalCompositeOperation = 'destination-in';
      g = c.createRadialGradient(W / 2, W / 2, Math.max(0, at - .45) * R, W / 2, W / 2, (at + .06) * R + 1);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.85, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(0, 0, W, W);
      ctx.globalAlpha = .9; ctx.drawImage(waveCv, -W / 2, -W / 2);
    }
    ctx.restore();
  }
  /* the letter ღ in a frame; the curls come out in three waves: fold 0–1 big, 1–2 middle, 2–3 small */
  var LINE = [3, 1.9, 1.3], TINT = ['#f3dfb4', '#dcb774', '#c4955a'], IVORY = '#fbf3e0';
  function line(c, pts, R, upto) {
    var n = (pts.length - 1) * upto, i = 1; c.moveTo(pts[0][0] * R, pts[0][1] * R);
    for (; i <= n; i++) c.lineTo(pts[i][0] * R, pts[i][1] * R);
    if (i < pts.length && n > i - 1) { var k = n - i + 1, a = pts[i - 1], b = pts[i]; c.lineTo((a[0] + (b[0] - a[0]) * k) * R, (a[1] + (b[1] - a[1]) * k) * R); }
  }
  function drawLetter(c, R, l, grown, span) { // span: curls to show in orange
    var u = R / Letter.HALF; c.lineCap = c.lineJoin = 'round';
    c.strokeStyle = TINT[1]; c.lineWidth = R / 150; c.strokeRect(-R, -R, 2 * R, 2 * R);
    if (l) [0, 1, 2].forEach(function (lv) {
      var k = Math.min(1, grown - lv); if (k <= 0) return;
      c.beginPath(); l.curls.forEach(function (q) { if (q.lv === lv) line(c, q.pts, R, k); });
      c.strokeStyle = TINT[lv]; c.lineWidth = LINE[lv] * u; c.stroke();
    });
    c.beginPath(); Letter.base.forEach(function (p) { line(c, p, R, 1); }); c.strokeStyle = IVORY; c.lineWidth = 6.6 * u; c.stroke();
    if (span) l.curls.slice(span[0], span[1]).forEach(function (q) {
      c.beginPath(); line(c, q.pts, R, 1); c.strokeStyle = '#ff7a1a'; c.shadowColor = '#ff5a00'; c.shadowBlur = 14 * u; c.lineWidth = (LINE[q.lv] + 2.6) * u; c.stroke(); c.shadowBlur = 0;
    });
  }
  /* paw prints on a round patch of snow; fold 0–2.7: the dog walks, 2.7–3: it lies down */
  var DOG = Paws.DOG.map(function (s) { return { path: new Path2D(s.d), fill: s.fill, stroke: s.stroke, w: s.w }; });
  function drawPaws(c, R, trail, grown, span) { // span: prints to show in orange
    var g = c.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, '#f8f5ee'); g.addColorStop(.6, '#eef1f3'); g.addColorStop(1, '#dfe6ee');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, R, 0, 2 * Math.PI); c.fill();
    if (trail) {
      var n = Math.min(1, grown / 2.7) * trail.prints.length;
      for (var i = 0; i < n; i++) { c.globalAlpha = Math.min(1, n - i); Paws.LAYERS.forEach(function (l, k) { c.beginPath(); trace(c, Paws.polys(trail, i, k), R); c.fillStyle = l.fill; c.fill(); }); }
      c.globalAlpha = 1;
      if (span) {
        c.beginPath(); for (var b = span[0]; b < span[1]; b++) trace(c, Paws.polys(trail, b), R);
        c.fillStyle = c.strokeStyle = '#f26a00'; c.lineWidth = trail.prints[0].s * R * .04; c.lineJoin = 'round'; c.fill(); c.stroke();
      }
    }
    var here = Math.max(0, Math.min(1, (grown - 2.7) / .3)), k = Paws.DOG_SIZE * R * (.9 + .1 * here); if (!here) return;
    c.save(); c.scale(k, k); c.lineCap = 'round';
    c.globalAlpha = here * .2; c.fillStyle = '#1d3a5c'; c.beginPath(); c.ellipse(7, 7, 81, 80, 0, 0, 2 * Math.PI); c.fill();
    c.globalAlpha = here;
    DOG.forEach(function (s) { if (s.fill) { c.fillStyle = s.fill; c.fill(s.path); } else { c.strokeStyle = s.stroke; c.lineWidth = s.w; c.stroke(s.path); } });
    c.restore();
  }
  function onScreen(el) { var r = el.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; }
  var pulsing = false;
  function pulse() {
    if (pulsing || calm) return; pulsing = true;
    (function tick() {
      if (!beams()) { pulsing = false; return; }
      if ((fold === 0 || fold >= 3) && (onScreen(cv) || onScreen(cv2))) draw(); // in between, unfold() draws
      requestAnimationFrame(tick);
    })();
  }
  // the page follows the style: paper at dusk, beams at night, the letter on pomegranate, paws on fir green
  function dress() {
    var s = style(); if (s === 'beams') pulse(); if (s === skin) return;
    document.documentElement.classList.remove(skin); document.documentElement.classList.add(s); skin = s;
    document.querySelector('meta[name=theme-color]').content = GROUND[s];
    words();
  }
  function draw() {
    var W = cv.width, R = radius();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, W); ctx.translate(W / 2, W / 2);
    if (spin && flaky()) ctx.rotate(spin);
    if (style() === 'letter') drawLetter(ctx, R, flake, fold, lit >= 0 && fold >= 3 && msg && msg.spans[lit]);
    else if (style() === 'paws') drawPaws(ctx, R, flake, fold, lit >= 0 && fold >= 3 && msg && msg.spans[lit]);
    else if (beams()) drawBeams(W, R);
    else if (fold >= 3) ctx.drawImage(sheetCv, -W / 2, -W / 2);
    else {
      // twelfth → sixth → half → whole: the way the paper was folded, backwards
      var m = middle(fold), st = Math.floor(fold), k = -Math.cos((fold - st) * Math.PI);
      var zoom = 1 + .55 * Math.pow(1 - fold / 3, 1.5); ctx.scale(zoom, zoom); // the small wedge is held closer
      ctx.translate(-m[0] * R, -m[1] * R);
      if (st === 0) { sector(0, 30, 0, 1, R); sector(30, 60, 30, k, R); }
      else if (st === 1) { sector(0, 60, 0, 1, R); sector(60, 120, 60, k, R); sector(-60, 0, 0, k, R); }
      else { sector(-60, 120, 0, 1, R); sector(120, 300, 120, k, R); }
    }
    if (lit >= 0 && flake && fold >= 3 && msg.spans[lit] && flaky()) {
      ctx.beginPath();
      for (var i = msg.spans[lit][0]; i < msg.spans[lit][1]; i++) trace(ctx, Flake.cutPolys(flake, i), R);
      if (beams()) { ctx.shadowColor = '#ff8b1a'; ctx.shadowBlur = R / 14; }
      ctx.fillStyle = ctx.strokeStyle = '#ff8b1a'; ctx.lineWidth = R / (beams() ? 60 : 95); ctx.lineJoin = 'round'; ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
    }
    if (cv2.clientWidth) { // phones: a copy next to the key, the big one is off the screen there
      var w2 = Math.round(Math.min(W, cv2.clientWidth * 2.5)), c2 = cv2.getContext('2d'); if (cv2.width !== w2) cv2.width = cv2.height = w2;
      c2.clearRect(0, 0, w2, w2); c2.drawImage(cv, 0, 0, w2, w2);
    }
  }
  function repaint() {
    dress();
    var w = Math.round(cv.clientWidth * Math.min(2.5, window.devicePixelRatio || 1)); if (!w) return;
    if (cv.width !== w || cv.height !== w) cv.width = cv.height = w;
    if (!flaky()) { draw(); return; } // light enough to be drawn afresh every time
    if (beams()) { paintBeams(sheetCv, w, radius(), flake); paintBeams(shadeCv, w, radius(), flake, true); }
    else { paintSheet(sheetCv, w, radius(), flake, msg ? msg.paper : paper()); paintShade(); }
    draw();
  }
  function unfold(then) {
    var id = ++run, t0 = performance.now(), walk = style() === 'paws', STEP = walk ? 1100 : 620;
    if (calm) { fold = 3; draw(); if (then) then(); return; }
    (function tick(now) {
      if (id !== run) return;
      var u = Math.max(0, now - t0) / STEP, i = Math.floor(u), f = u - i;
      if (walk) fold = Math.min(3, u) || 1e-6; // an even pace
      else if (beams()) { f = Math.min(1, u / 3); fold = 3 * (f < .5 ? 2 * f * f : 1 - Math.pow(2 - 2 * f, 2) / 2) || 1e-6; } // one even sweep
      else fold = i >= 3 ? 3 : Math.min(2.9999, i + (f < .5 ? 2 * f * f : 1 - Math.pow(2 - 2 * f, 2) / 2));
      draw();
      if (fold < 3) requestAnimationFrame(tick); else if (then) then();
    })(t0);
  }

  /* ---------- a small secret: on a touch screen the flake, paper or light, spins like a wheel ----------
     Sideways strokes turn it, vertical ones still scroll the page (touch-action in the CSS). */
  var spin = 0, spinRun = 0, grip = null, SLOW = 1.3; // SLOW: seconds in which the speed falls e times
  function angleAt(e) {
    var r = cv.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
    return Math.hypot(x, y) < r.width * .06 ? null : Math.atan2(y, x); // at the very centre the angle means nothing
  }
  cv.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' || !e.isPrimary || !flaky() || fold < 3 || mode === 'folded') return;
    spinRun++; grip = { id: e.pointerId, a: angleAt(e), log: [[e.timeStamp, spin]] };
  });
  cv.addEventListener('pointermove', function (e) {
    if (!grip || e.pointerId !== grip.id) return;
    var a = angleAt(e);
    if (a !== null && grip.a !== null) spin += Math.atan2(Math.sin(a - grip.a), Math.cos(a - grip.a));
    grip.a = a; grip.log.push([e.timeStamp, spin]);
    while (grip.log.length > 2 && e.timeStamp - grip.log[0][0] > 90) grip.log.shift();
    draw();
  });
  function letGo(e) {
    if (!grip || e.pointerId !== grip.id) return;
    var first = grip.log[0], last = grip.log[grip.log.length - 1], dt = (last[0] - first[0]) / 1000;
    var v = dt > .005 && e.timeStamp - last[0] < 80 ? (last[1] - first[1]) / dt : 0, id = ++spinRun, STEP = Math.PI / 3;
    grip = null; v = Math.max(-26, Math.min(26, v)); // radians a second, four turns at most
    // it would coast v·SLOW further: bend that to the nearest sixth of a turn, so that it stops upright and stays readable
    var from = spin, way = Math.round((from + v * SLOW) / STEP) * STEP - from, t0 = performance.now();
    if (Math.abs(v) > 3) track('snow_spin');
    (function tick(now) {
      if (id !== spinRun) return;
      var k = calm ? 0 : Math.exp(-Math.max(0, now - t0) / 1000 / SLOW);
      if (Math.abs(way * k) < .002) { spin = 0; draw(); return; } // a whole number of sixths looks the same as none
      spin = from + way * (1 - k); draw(); requestAnimationFrame(tick);
    })(t0);
  }
  cv.addEventListener('pointerup', letGo);
  cv.addEventListener('pointercancel', letGo);

  /* ---------- writing ---------- */
  var text = $('text');
  function paper() { return $('beamsOn').checked ? BEAMS : $('letterOn').checked ? LETTER : $('pawsOn').checked ? PAWS : +document.querySelector('[name=paper]:checked').value; }
  function setPaper(p) { // the style switch and the paper, from one number
    $('beamsOn').checked = p === BEAMS; $('letterOn').checked = p === LETTER; $('pawsOn').checked = p === PAWS; $('paperOn').checked = p < BEAMS;
    if (p < BEAMS) document.querySelector('[name=paper][value="' + p + '"]').checked = true;
  }
  function size(el, n) { el.classList.toggle('m', n > 18 && n <= 32); el.classList.toggle('s', n > 32); }
  function grow() { text.style.height = 'auto'; text.style.height = text.scrollHeight + 'px'; }
  function compose() {
    var s = Flake.clean(text.value), m = s ? Flake.encode(s, paper()) : null, f = m && cutOf(m);
    size(text, text.value.length); grow();
    var tooLong = !!m && !f, fits = 0;
    if (tooLong) for (fits = m.chars.length - 1; fits > 0 && !f; fits--) { msg = Flake.encode(m.chars.slice(0, fits).join(''), paper()); f = cutOf(msg); } // show what fits
    var free = text.maxLength - text.value.length;
    $('left').textContent = tooLong ? full(fits + 1) : free <= 12 ? t.left(free) : '';
    $('send').disabled = $('copy').disabled = $('save').disabled = !m || tooLong;
    $('sent').textContent = '';
    if (!tooLong) msg = m;
    flake = f;
    key(); repaint();
  }
  function full(n) { var f = (t[style()] || t).full || t.full; return typeof f === 'function' ? f(n) : f; }
  function flash(i) { lit = i; draw(); clearTimeout(litTimer); litTimer = setTimeout(function () { lit = -1; draw(); }, 700); }
  text.addEventListener('input', function (e) {
    if (/\n/.test(text.value)) text.value = text.value.replace(/\s*\n\s*/g, ' ');
    run++; fold = 3; lit = -1; compose();
    if (flake && e.data && text.selectionStart === text.value.length) flash(msg.chars.length - 1);
  });
  text.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); text.blur(); } });
  $('papers').addEventListener('change', function (e) {
    run++; fold = 3; lit = -1;
    // one of ours is too long for the letter, or is about dogs and there is no dog any more: take another
    if (ours() && (wishes().indexOf(text.value) < 0 || !cutOf(Flake.encode(text.value, paper())))) nextWish();
    compose(); if (e.target.name === 'style') address();
    if (e.target.name === 'style' && paper() >= BEAMS) { fold = calm ? 3 : 1e-6; draw(); unfold(); track('snow_' + style()); }
  });
  function wishes() { return paper() === PAWS ? t.paws.wishes : t.wishes; }
  function ours() { return t.wishes.concat(t.paws.wishes).indexOf(text.value) >= 0; }
  function nextWish() {
    var w = wishes();
    do wishAt = (wishAt + 1) % w.length; while (!cutOf(Flake.encode(w[wishAt], paper())));
    text.value = w[wishAt];
  }
  $('other').onclick = function () { nextWish(); run++; fold = 3; lit = -1; compose(); };

  // s and l are for the preview in the messenger only, see lib/lab-snow-page.js; l goes even for Russian,
  // because the messenger's robot may ask for English
  function link() { return location.origin + '/lab/snow/?s=' + style() + '&l=' + lang + '#' + Flake.toCode(msg); }
  // the address of the writing page names the look and the language, so that a link copied from the browser previews right
  function address() {
    if (mode !== 'write' || location.hash) return;
    var q = new URLSearchParams(location.search), s = style(); q.delete('s'); q.delete('l');
    q.set('lang', lang); if (s === 'paper') q.delete('style'); else q.set('style', s);
    history.replaceState(null, '', location.pathname + '?' + q);
  }
  function copy(url, note) {
    var ok = function () { $('sent').textContent = note || tr('copied'); }, no = function () { $('sent').textContent = t.manual + url; };
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(ok, no); else no();
  }
  $('copy').onclick = function () { track('snow_send', { paper: msg.paper, way: 'copy' }); copy(link()); };
  $('send').onclick = function () {
    var url = link(), kind = msg.paper;
    if (!navigator.share) { $('copy').onclick(); return; } // Firefox on a computer, some in-app browsers
    // with the picture where possible; the link goes inside the text, because apps that take a file often drop the url field
    var data = { text: tr('share'), url: url }, file = pictureFile(), whole = file && { files: [file], text: tr('share') + ' ' + url };
    if (whole && navigator.canShare && navigator.canShare(whole)) data = whole;
    navigator.share(data).then(function () {
      track('snow_send', { paper: kind, way: data.files ? 'picture' : 'share' });
    }, function (e) {
      if (e.name === 'AbortError') return; // closed without sending
      track('snow_share_fail', { error: e.name }); copy(url, t.shareFail);
    });
  };

  // 1280 px is the side messengers keep; the cuts stay readable after their recompression
  function picture() {
    var W = 1280, out = document.createElement('canvas'), s = document.createElement('canvas'), c;
    out.width = out.height = W; c = out.getContext('2d');
    c.fillStyle = GROUND[style()]; c.fillRect(0, 0, W, W);
    if (style() === 'letter') { // the same velvet light as on the page
      var g = c.createRadialGradient(640, 560, 0, 640, 560, 900); g.addColorStop(0, '#54142a'); g.addColorStop(1, '#26070f'); c.fillStyle = g; c.fillRect(0, 0, W, W);
      c.save(); c.translate(640, 588); drawLetter(c, 560, flake, 3); c.restore(); }
    else if (style() === 'paws') { c.save(); c.translate(640, 588); drawPaws(c, 566, flake, 3); c.restore(); }
    else if (beams()) paintBeams(s, 1160, 566, flake); else paintSheet(s, 1160, 572, flake, msg.paper);
    if (flaky()) c.drawImage(s, 60, 8);
    c.fillStyle = style() === 'letter' ? '#e6cf9f' : '#c9d6ff'; c.textAlign = 'center'; c.font = '600 28px Onest, "Noto Sans Georgian", sans-serif';
    c.fillText(tr('cap') + ' dimazvali.com/lab/snow', W / 2, 1238);
    return out;
  }
  function fileName() { return { letter: 'letter.png', paws: 'paws.png' }[style()] || 'snowflake.png'; }
  // at once, not through toBlob: a phone opens its share sheet only straight from the tap
  function pictureFile() {
    try {
      var b = atob(picture().toDataURL('image/png').split(',')[1]), a = new Uint8Array(b.length);
      for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
      return new File([a], fileName(), { type: 'image/png' });
    } catch (e) { return null; }
  }
  $('save').onclick = $('save2').onclick = function () {
    picture().toBlob(function (b) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = fileName(); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      if (mode === 'write') $('sent').textContent = t.saved;
    }, 'image/png');
    track('snow_save', { paper: msg.paper });
  };

  /* ---------- the key: which cuts are which letter ---------- */
  function key() {
    var ul = $('key'); ul.textContent = '';
    if (!flake) return;
    msg.chars.forEach(function (ch, i) {
      var bits = msg.bits.slice(msg.spans[i][0], msg.spans[i][1]), li = document.createElement('li'), b = document.createElement('button');
      b.type = 'button'; b.append(ch === ' ' ? ' ' : ch); if (ch === ' ') b.setAttribute('aria-label', t.space);
      if (msg.paper === LETTER) b.insertAdjacentHTML('beforeend', '<svg class="curl" aria-hidden="true" width="' + bits.length * 13 + '" height="13" viewBox="0 0 ' + bits.length * 13 + ' 13">' +
        flake.sides.slice(msg.spans[i][0], msg.spans[i][1]).map(function (w, n) { // the same hook, wound one way or the other
          return '<path transform="translate(' + (n * 13 + 6.5) + ' 0) scale(' + w + ' 1)" d="M-4.5 12C-5.5 4 -2 1.2 1.2 1.6C5 2 5.2 8 1.6 8C-.6 8 -.6 5 1.2 5"/>';
        }).join('') + '</svg>');
      else if (msg.paper === PAWS) b.insertAdjacentHTML('beforeend', '<svg aria-hidden="true" width="' + bits.length * 9 + '" height="13" viewBox="0 0 ' + bits.length * 9 + ' 13">' +
        Array.from(bits).map(function (x, n) { // the trail seen from above, going right: a print is short of its place or past it
          return '<ellipse cx="' + (n * 9 + 4.5 + (x === '1' ? 2 : -2)) + '" cy="' + ((msg.spans[i][0] + n) % 2 ? 10 : 3) + '" rx="2.5" ry="2.2"/>';
        }).join('') + '</svg>');
      else b.insertAdjacentHTML('beforeend', '<svg aria-hidden="true" width="' + bits.length * 9 + '" height="13" viewBox="0 0 ' + bits.length * 9 + ' 13">' +
        Array.from(bits).map(function (x, n) {
          var cx = n * 9 + 4.5, w = x === '1' ? 4 : 1, h = x === '1' ? 6.5 : 3.5;
          return '<path d="M' + cx + ' ' + (6.5 - h) + 'l' + w + ' ' + h + 'l' + -w + ' ' + h + 'l' + -w + ' ' + -h + 'z"/>';
        }).join('') + '</svg>');
      b.onmouseenter = b.onfocus = b.onclick = function () { if (fold < 3 || lit !== i) run++; fold = 3; clearTimeout(litTimer); lit = i; mark(); draw(); };
      b.onmouseleave = b.onblur = function () { if (lit === i) { lit = -1; mark(); draw(); } };
      li.append(b); ul.append(li);
    });
  }
  function mark() { $('key').querySelectorAll('button').forEach(function (b, i) { b.classList.toggle('on', i === lit); }); }

  /* ---------- receiving ---------- */
  function setMode(m) {
    mode = m;
    $('write').hidden = m !== 'write'; $('got').hidden = m === 'write';
    $('open').hidden = m !== 'folded'; $('reply').hidden = $('save2').hidden = m !== 'open';
    $('how').hidden = m === 'folded'; // it would give the greeting away
    $('feasts').hidden = $('soon').hidden = m !== 'write' || skin !== 'letter';
    $('help').hidden = m === 'folded' || skin !== 'paws'; $('aid').hidden = $('plea').hidden = m !== 'write' || skin !== 'paws';
    $('sky').classList.toggle('folded', m === 'folded');
    $('gotLead').textContent = m === 'folded' ? tr('gotLead') : tr('reading');
    if (m === 'folded') { $('gotText').textContent = tr('got'); size($('gotText'), tr('got').length); }
    cv.setAttribute('aria-label', m === 'folded' ? tr('ariaFold') : tr('aria'));
  }
  function take(got) {
    run++; spinRun++; spin = 0; grip = null; clearTimeout(litTimer); lit = -1;
    msg = Flake.encode(got.text, got.paper); flake = cutOf(msg); key();
  }
  // the whole text takes its place at once, so that nothing jumps; letters not read yet are transparent
  function layOut(read) {
    var out = $('gotText'), a = document.createElement('span'), b = document.createElement('span');
    a.textContent = msg.chars.slice(0, read).join(''); b.textContent = msg.chars.slice(read).join(''); b.style.opacity = 0;
    out.replaceChildren(a, b);
    size(out, msg.chars.length);
    $('gotActs').classList.toggle('wait', read < msg.chars.length);
  }
  // the greeting is read off the sheet: letters appear as their cuts light up
  function readOut() {
    var id = ++run, mine = msg, n = msg.chars.length, pace = Math.max(60, Math.min(150, 3600 / n));
    if (calm) { layOut(n); return; }
    (function next(i) {
      if (id !== run) { if (mode === 'open' && mine === msg) layOut(n); return; } // interrupted: show it all
      layOut(Math.min(n, i + 1));
      lit = i < n ? i : -1; draw();
      if (lit >= 0) setTimeout(next, pace, i + 1);
    })(0);
  }
  function openIt() {
    if (mode !== 'folded') return;
    setMode('open'); layOut(0); $('gotText').focus({ preventScroll: true }); track('snow_open');
    unfold(readOut);
  }
  $('open').onclick = $('sky').onclick = openIt;
  $('reply').onclick = function () {
    history.replaceState(null, '', location.pathname);
    run++; lit = -1; fold = 3; setPaper(msg.paper); setMode('write'); text.value = ''; compose(); address(); text.focus(); track('snow_reply');
  };
  function readable(got) { return got && cutOf(Flake.encode(got.text, got.paper)); }
  function fromHash() {
    var code = location.hash.slice(1), got = code && Flake.fromCode(code); if (!code) return false;
    if (!readable(got)) { if (mode !== 'write') { setMode('write'); compose(); } $('sent').textContent = t.bad; return false; }
    take(got); fold = 0; mode = 'folded'; dress(); setMode(mode); repaint(); scrollTo(0, 0);
    return true;
  }
  addEventListener('hashchange', fromHash);

  async function readPicture(file) {
    var note = $('readNote'), got = null; note.textContent = t.busy;
    await new Promise(function (r) { setTimeout(r, 30); }); // let the note show: reading blocks the page for a moment
    try {
      var bmp = await createImageBitmap(file), k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      var x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high';
      x.fillStyle = GROUND.paper; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
      var px = x.getImageData(0, 0, c.width, c.height); got = Letter.read(px) || Paws.read(px) || Flake.read(px);
    } catch (e) { console.error(e); }
    track('snow_read', { ok: got ? 1 : 0 });
    if (!readable(got)) { note.textContent = t.none; return; }
    note.textContent = '';
    take(got); fold = 3; mode = 'open'; dress(); setMode(mode); repaint(); scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }); readOut();
  }
  function image(list) { return Array.from(list || []).find(function (f) { return /^image\//.test(f.type); }); }
  $('file').onchange = function () { var f = this.files[0]; if (f) readPicture(f).then(function () { $('file').value = ''; }); };
  addEventListener('paste', function (e) { var f = image(e.clipboardData && e.clipboardData.files); if (f) { e.preventDefault(); readPicture(f); } });
  addEventListener('dragover', function (e) { e.preventDefault(); document.body.classList.add('over'); });
  addEventListener('dragleave', function (e) { if (!e.relatedTarget) document.body.classList.remove('over'); });
  addEventListener('drop', function (e) { e.preventDefault(); document.body.classList.remove('over'); var f = image(e.dataTransfer.files); if (f) readPicture(f); });

  /* ---------- Georgian holidays, next to the letter ---------- */
  function feasts() {
    var ul = $('feastList'), list = Holidays.next(Date.now(), 6); ul.textContent = '';
    function when(f) { return f.day + ' ' + t.months[f.month]; }
    $('soon').textContent = list[0].today ? t.today + ': ' + list[0].h[lang][0] : t.soon + list[0].h[lang][0] + ', ' + when(list[0]);
    list.forEach(function (f) {
      var li = document.createElement('li'), date = document.createElement('span'), h = document.createElement('h3'), p = document.createElement('p'), says = document.createElement('div');
      date.className = 'when'; date.textContent = f.today ? t.today : when(f); h.textContent = f.h[lang][0]; p.textContent = f.h[lang][1]; says.className = 'says';
      (lang === 'ka' ? ['ka'] : [lang, 'ka']).forEach(function (l) { // the Georgian greeting is always there
        var b = document.createElement('button'); b.type = 'button'; b.className = 'plain'; b.lang = l; b.textContent = f.h[l][2];
        b.onclick = function () {
          text.value = f.h[l][2]; lit = -1; compose(); fold = calm ? 3 : 1e-6; draw(); unfold();
          scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }); track('snow_holiday', { holiday: f.h.en[0], greeting: l });
        };
        says.append(b);
      });
      li.append(date, h, p, says); ul.append(li);
    });
  }
  $('soon').onclick = function () { $('feasts').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); };

  $('aid').onclick = function () { $('help').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); track('snow_aid'); };
  $('help').addEventListener('click', function (e) { var a = e.target.closest('a'); if (a) track('snow_help', { link: a.href }); });

  /* ---------- language ---------- */
  function words() {
    document.querySelectorAll('[data-t]').forEach(function (e) { e.textContent = tr(e.dataset.t); });
    setMode(mode);
  }
  function speak(l) {
    var mine = ours();
    lang = l; t = T[l]; document.documentElement.lang = l; document.title = t.title; feasts();
    document.querySelectorAll('[data-a]').forEach(function (e) { e.setAttribute('aria-label', t[e.dataset.a]); });
    document.querySelectorAll('#langs button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.l === l); });
    $('march').href = 'https://photo.dimazvali.com' + (l === 'ru' ? '' : '/en') + '/shoot/stray-dogs-march';
    text.placeholder = t.ph; words();
    if (mine) { wishAt = wishAt % wishes().length - 1; nextWish(); }
    if (mode === 'write') compose();
  }
  $('langs').onclick = function (e) {
    var l = e.target.dataset.l; if (!l) return;
    try { localStorage.setItem('snow-lang', l); } catch (x) {}
    speak(l); address();
  };

  // ?style=beams|letter|paws opens the page in that look (the tile on photo.dimazvali.com links this way)
  var asked = { beams: BEAMS, letter: LETTER, paws: PAWS }[(/[?&]style=(\w+)/.exec(location.search) || [])[1]];
  if (asked && !location.hash) setPaper(asked);
  text.value = wishes()[wishAt %= wishes().length]; if (!cutOf(Flake.encode(text.value, paper()))) nextWish();
  var served = document.documentElement.lang; speak(lang);
  if (served !== lang) setTimeout(address); // the remembered language is not the one the server chose
  if (!fromHash() && !location.hash) { fold = 0; draw(); setTimeout(unfold, calm ? 0 : 350); }
  new ResizeObserver(function () { if (mode === 'write') grow(); repaint(); }).observe(cv);
  if (document.fonts) document.fonts.ready.then(grow);
})();
