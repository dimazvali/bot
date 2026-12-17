// /lab/snow/ — Georgian holidays for the letter ღ: when they are, what they are, what to write. No DOM here.
// on: [month, day], or a number: days from the Orthodox Easter. say: greetings, each must fit the letter (see the test).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.Holidays = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var LIST = [
    { on: [1, 1], ru: ['Новый год', 'Дома ставят чичилаки, кудрявое деревце, выструганное из ветки орешника, и ждут меквле: первый гость приносит удачу на год.', 'С Новым годом!'],
      en: ['New Year', 'Homes have a chichilaki, a curly little tree carved from a hazel branch, and wait for the mekvle: the first guest brings the year’s luck.', 'Happy New Year!'],
      ka: ['ახალი წელი', 'სახლში ჩიჩილაკს დგამენ და მეკვლეს ელიან: პირველ სტუმარს მთელი წლის იღბალი მოაქვს.', 'გილოცავთ ახალ წელს!'] },
    { on: [1, 2], ru: ['Бедоба', 'День судьбы: как его проведёшь, таким будет и весь год.', 'Удачи на весь год!'],
      en: ['Bedoba', 'The day of fate: the way you spend it is the way the whole year will go.', 'Good luck all year!'],
      ka: ['ბედობა', 'როგორც ამ დღეს გაატარებ, ისეთი იქნება მთელი წელი.', 'გილოცავთ ბედობას!'] },
    { on: [1, 7], ru: ['Рождество', 'По улицам с песнопениями идёт шествие Алило. По дороге собирают пожертвования для детских домов.', 'С Рождеством!'],
      en: ['Christmas', 'The Alilo procession goes through the streets with chants, collecting donations for children’s homes.', 'Merry Christmas!'],
      ka: ['შობა', 'ქუჩებში გალობით გადის საზეიმო მსვლელობა ალილო. გზაში შემოწირულობას აგროვებენ ბავშვთა სახლებისთვის.', 'გილოცავთ შობას!'] },
    { on: [1, 14], ru: ['Старый Новый год', 'Новый год по старому календарю. Повод поздравить тех, кого не успели в первый раз.', 'Со старым Новым годом!'],
      en: ['Old New Year', 'New Year by the old calendar. A chance to greet everyone you missed the first time.', 'Happy Old New Year!'],
      ka: ['ძველით ახალი წელი', 'ახალი წელი ძველი კალენდრით. კარგი საბაბია, მიულოცოთ მათ, ვისაც პირველად ვერ მიულოცეთ.', 'გილოცავთ ძველით ახალ წელს!'] },
    { on: [1, 19], ru: ['Крещение', 'По-грузински Натлисгеба. В церквях освящают воду и несут её домой.', 'С Крещением!'],
      en: ['Epiphany', 'Natlisgheba in Georgian. Water is blessed in churches and taken home.', 'Happy Epiphany!'],
      ka: ['ნათლისღება', 'ეკლესიებში წყალს აკურთხებენ და სახლში მიაქვთ.', 'გილოცავთ ნათლისღებას!'] },
    { on: [1, 27], ru: ['Нинооба', 'День святой Нино, которая принесла в Грузию христианство. Нино — самое частое женское имя в стране.', 'С Нинообой!'],
      en: ['Ninooba', 'The day of Saint Nino, who brought Christianity to Georgia. Nino is the most common woman’s name in the country.', 'Happy Ninooba!'],
      ka: ['ნინოობა', 'წმინდა ნინოს ხსენების დღე. ნინო ქვეყანაში ქალის ყველაზე გავრცელებული სახელია.', 'გილოცავთ ნინოობას!'] },
    { on: [3, 3], ru: ['День матери', 'Выходной. Праздник учредили в 1991 году.', 'Мама, с праздником!'],
      en: ['Mother’s Day', 'A day off. The holiday was established in 1991.', 'Happy Mother’s Day!'],
      ka: ['დედის დღე', 'დასვენების დღეა. დღესასწაული 1991 წელს დაწესდა.', 'გილოცავთ დედის დღეს!'] },
    { on: [3, 8], ru: ['Женский день', 'Тоже выходной, через пять дней после Дня матери. Повод поздравить ещё раз.', 'С 8 Марта!'],
      en: ['Women’s Day', 'Another day off, five days after Mother’s Day. A reason to send greetings again.', 'Happy Women’s Day!'],
      ka: ['ქალთა დღე', 'ესეც დასვენების დღეა, დედის დღიდან ხუთ დღეში. კარგი საბაბია, კიდევ ერთხელ მიულოცოთ.', 'გილოცავთ 8 მარტს!'] },
    { on: [4, 14], ru: ['День родного языка', 'В этот день в 1978 году люди вышли на улицы Тбилиси и отстояли грузинский как государственный язык.', 'Люблю букву ღ!'],
      en: ['Mother Language Day', 'On this day in 1978 people took to the streets of Tbilisi and kept Georgian as the state language.', 'I love the letter ღ!'],
      ka: ['დედაენის დღე', '1978 წლის ამ დღეს თბილისში ხალხი ქუჩაში გამოვიდა და ქართულს სახელმწიფო ენის სტატუსი შეუნარჩუნა.', 'გილოცავთ დედაენის დღეს!'] },
    { on: [4, 15], ru: ['День любви', 'Его придумали в 1990-х как грузинский ответ Дню святого Валентина. А ღ как раз похожа на сердце.', 'Я тебя люблю!'],
      en: ['Day of Love', 'It was invented in the 1990s as Georgia’s answer to Valentine’s Day. And ღ does look like a heart.', 'I love you!'],
      ka: ['სიყვარულის დღე', '1990-იან წლებში „ვალენტინობის“ ქართულ ალტერნატივად დაწესდა. ასო ღ კი გულს ჰგავს.', 'მიყვარხარ!'] },
    { on: -7, ru: ['Бзоба', 'Вербное воскресенье. В церквях освящают веточки самшита, по-грузински «бза». Отсюда и название.', 'С Бзобой!'],
      en: ['Bzoba', 'Palm Sunday. Sprigs of box are blessed in churches. Box is “bza” in Georgian, hence the name.', 'Happy Bzoba!'],
      ka: ['ბზობა', 'ეკლესიიდან სახლში ნაკურთხი ბზის ტოტები მიაქვთ.', 'გილოცავთ ბზობას!'] },
    { on: 0, ru: ['Пасха', 'Яйца красят корнем марены, к столу ставят проросшую пшеницу. На приветствие отвечают: «Чешмаритад агдга!»', 'Христос воскресе!'],
      en: ['Easter', 'Eggs are dyed with madder root, and sprouted wheat stands on the table. The answer to the greeting is “Cheshmaritad aghdga!”', 'Christ is risen!'],
      ka: ['აღდგომა', 'კვერცხებს ენდროთი ღებავენ, სუფრაზე კი ჯეჯილს დგამენ. მილოცვაზე პასუხობენ: „ჭეშმარიტად აღდგა!“', 'ქრისტე აღდგა!'] },
    { on: [5, 12], ru: ['День апостола Андрея', 'По преданию, Андрей Первозванный первым проповедовал в Грузии. Выходной.', 'С днём Андрея!'],
      en: ['Saint Andrew’s Day', 'Tradition says that Andrew the Apostle was the first to preach in Georgia. A day off.', 'Happy St Andrew’s Day!'],
      ka: ['ანდრია მოციქულის დღე', 'გადმოცემით, საქართველოში პირველმა სწორედ ანდრია პირველწოდებულმა იქადაგა. დასვენების დღეა.', 'გილოცავთ ანდრიაობას!'] },
    { on: [5, 14], ru: ['Тамароба', 'День царицы Тамары, при которой Грузия пережила свой золотой век. Поздравляют и всех Тамар.', 'С Тамаробой!'],
      en: ['Tamaroba', 'The day of Queen Tamar, who ruled in Georgia’s golden age. Everyone called Tamar gets greetings too.', 'Happy Tamaroba!'],
      ka: ['თამარობა', 'თამარ მეფის ხსენების დღე. ულოცავენ ყველა თამარს.', 'გილოცავთ თამარობას!'] },
    { on: [5, 26], ru: ['День независимости', 'В этот день в 1918 году Грузия объявила себя независимой республикой.', 'Да здравствует Грузия!'],
      en: ['Independence Day', 'On this day in 1918 Georgia declared itself an independent republic.', 'Long live Georgia!'],
      ka: ['დამოუკიდებლობის დღე', '1918 წლის ამ დღეს საქართველომ დამოუკიდებლობა გამოაცხადა.', 'გაუმარჯოს საქართველოს!'] },
    { on: [8, 28], ru: ['Мариамоба', 'Успение Богородицы, один из главных церковных праздников. Выходной.', 'С Мариамобой!'],
      en: ['Mariamoba', 'The Dormition of the Mother of God, one of the main church holidays. A day off.', 'Happy Mariamoba!'],
      ka: ['მარიამობა', 'ღვთისმშობლის მიძინება, ერთ-ერთი მთავარი საეკლესიო დღესასწაული. დასვენების დღეა.', 'გილოცავთ მარიამობას!'] },
    { on: [10, 14], ru: ['Светицховлоба', 'Праздник собора Светицховели. В этот день едут в Мцхету, древнюю столицу.', 'С праздником Мцхеты!'],
      en: ['Svetitskhovloba', 'The feast of Svetitskhoveli Cathedral. People go to Mtskheta, the ancient capital.', 'Happy Svetitskhovloba!'],
      ka: ['სვეტიცხოვლობა', 'სვეტიცხოვლის ტაძრის დღესასწაული. ამ დღეს მცხეთაში მიდიან.', 'გილოცავთ მცხეთობას!'] },
    { on: [11, 23], ru: ['Гиоргоба', 'День святого Георгия, покровителя Грузии. Отмечают дважды в год, ещё 6 мая, но выходной только в ноябре.', 'С Гиоргобой!'],
      en: ['Giorgoba', 'The day of Saint George, the patron of Georgia. It comes twice a year, also on 6 May, but only this one is a day off.', 'Happy Giorgoba!'],
      ka: ['გიორგობა', 'წმინდა გიორგი საქართველოს მფარველად მიიჩნევა. მის ხსენებას 6 მაისსაც აღნიშნავენ, მაგრამ დასვენების დღე მხოლოდ 23 ნოემბერია.', 'გილოცავთ გიორგობას!'] },
    { on: [12, 17], ru: ['Барбароба', 'День святой Варвары. Пекут лобиани, пирог с фасолью, и загадывают: каким будет первый гость, таким будет и год.', 'Вкусного лобиани!'],
      en: ['Barbaroba', 'Saint Barbara’s Day. People bake lobiani, a bean pie, and watch who comes first: like guest, like year.', 'Enjoy your lobiani!'],
      ka: ['ბარბარობა', 'წმინდა ბარბარეს დღე. ლობიანს აცხობენ და პირველ სტუმარს ელიან: როგორი სტუმარიც მოვა, ისეთი წელი იქნება.', 'გილოცავთ ბარბარობას!'] },
  ];
  var DAY = 864e5;
  // the Orthodox Easter by the Gregorian calendar (Meeus; the 13 days hold until 2099), as UTC midnight
  function easter(y) {
    var d = (19 * (y % 19) + 15) % 30, e = (2 * (y % 4) + 4 * (y % 7) - d + 34) % 7, n = d + e + 114;
    return Date.UTC(y, Math.floor(n / 31) - 1, n % 31 + 1) + 13 * DAY;
  }
  // the next n holidays, today's included; the day is taken by Tbilisi, UTC+4 all year round
  function next(now, n) {
    var today = Math.floor((now + 4 * 36e5) / DAY) * DAY, y = new Date(today).getUTCFullYear(), all = [];
    [y, y + 1].forEach(function (yy) {
      LIST.forEach(function (h) { all.push({ at: typeof h.on === 'number' ? easter(yy) + h.on * DAY : Date.UTC(yy, h.on[0] - 1, h.on[1]), h: h }); });
    });
    return all.filter(function (x) { return x.at >= today; }).sort(function (a, b) { return a.at - b.at; }).slice(0, n)
      .map(function (x) { var d = new Date(x.at); return { today: x.at === today, month: d.getUTCMonth(), day: d.getUTCDate(), h: x.h }; });
  }
  return { LIST: LIST, easter: easter, next: next };
});
