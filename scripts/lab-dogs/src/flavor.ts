// What the pack finds on Rustaveli: lines for food, kind passers-by and scent news on corners and
// fences, in each language. A pickup keeps a random number; the line is picked from it, so a save
// shows the same text. The lists have the same length in every language.
import { LANG, type Lang } from './i18n';

export const LINES: Record<Lang, { food: string[]; friend: string[]; news: string[] }> = {
  ru: {
    food: [
      'кусок хачапури, упавший с лавочки',
      'сосиску от продавца у перехода',
      'косточку за шаурмичной',
      'полпирожка с картошкой',
      'миску у входа в кафе: кто-то оставил для своих',
      'хинкали без хвостика: хвостик кто-то уже съел',
    ],
    friend: [
      'Бабушка с пакетом почесала за ухом и встала так, чтобы прикрыть от патруля.',
      'Студенты сели на ступеньки и спрятали собаку за рюкзаками.',
      'Продавец чурчхелы громко торгуется с патрульным, пока собака проходит мимо.',
      'Туристы фотографируют собаку и заслоняют её от всего проспекта.',
      'Дворник ставит метлу так, будто собаки тут и не было.',
    ],
    news: [
      'Метка рыжего с Вардисубани: «У Оперы сегодня раздают сосиски. Не проспите».',
      'Новости с забора: голуби у Кашвети объявили забастовку, хлеба нет третий день.',
      'Свежая метка: «Патрульный в синей куртке боится котов. Проверено».',
      'Кто-то из Сабуртало был проездом. Хвастается, что у них лифты, а у нас одни лестницы.',
      '«Кто съел мою чурчхелу у Парламента — я тебя найду». Подпись неразборчива.',
      'Старая метка: в подземном переходе у Свободы тепло и играет гармошка.',
      'Сплетни: такса из Ваке закрутила роман с ротвейлером с Мтацминды. Весь проспект в шоке.',
      'Отметился турист-лабрадор. Пахнет солнцезащитным кремом и растерянностью.',
      '«Фуникулёр — это не еда. Не пробуйте». Метка старая, но верная.',
      'Говорят, у Галереи живёт старый пёс Бадри. Знает все короткие пути и никому не говорит.',
      'На площади Свободы Георгий так и не слез с колонны. Ждём дальше.',
      'Метка с угла: «Дворник с метлой не враг. Враг — пылесос».',
      'След хачапури по-аджарски обрывается прямо здесь. Подозреваемых трое, все с хвостами.',
      'Пахнет кофе и чьей-то обидой: вчера тут делили кость двое из Сололаки.',
    ],
  },
  en: {
    food: [
      'a piece of khachapuri that fell off a bench',
      'a sausage from the vendor by the underpass',
      'a bone behind the shawarma place',
      'half a potato pie',
      'a bowl by a café door, left out for the locals',
      'a khinkali without its knob: someone already ate the knob',
    ],
    friend: [
      'A granny with a shopping bag scratched behind the ear and stood so the patrol can’t see.',
      'Students sat down on the steps and hid the dog behind their backpacks.',
      'The churchkhela seller is haggling loudly with an officer while the dog slips past.',
      'Tourists are taking pictures of the dog and blocking it from the whole avenue.',
      'The street sweeper leans his broom as if there never was a dog here.',
    ],
    news: [
      'A mark from the ginger one from Vardisubani: “They are handing out sausages by the Opera today. Don’t miss it.”',
      'News on the fence: the pigeons at Kashveti are on strike, no bread for three days.',
      'Fresh mark: “The officer in the blue jacket is scared of cats. Checked.”',
      'Someone from Saburtalo passed through. Brags that they have lifts and we only have stairs.',
      '“Whoever ate my churchkhela by Parliament, I will find you.” The signature is illegible.',
      'Old mark: the underpass by Freedom Square is warm and someone plays the accordion.',
      'Gossip: a dachshund from Vake is dating a rottweiler from Mtatsminda. The whole avenue is shocked.',
      'A tourist labrador left a mark. Smells of sunscreen and confusion.',
      '“The funicular is not food. Don’t try.” An old mark, but a true one.',
      'They say old Badri lives by the Gallery. Knows every shortcut and tells nobody.',
      'St George on Freedom Square still hasn’t come down from his column. We keep waiting.',
      'A mark on the corner: “The sweeper with the broom is no enemy. The vacuum cleaner is.”',
      'The trail of an Adjarian khachapuri ends right here. Three suspects, all with tails.',
      'Smells of coffee and a grudge: two from Sololaki split a bone here yesterday.',
    ],
  },
  ka: {
    food: [
      'სკამიდან ჩამოვარდნილი ხაჭაპურის ნაჭერი',
      'სოსისი გადასასვლელთან მოვაჭრისგან',
      'ძვალი შაურმის ჯიხურის უკან',
      'კარტოფილიანი ღვეზელის ნახევარი',
      'კაფის შესასვლელთან ჯამი, ვიღაცამ თავისიანებისთვის დატოვა',
      'კუდის გარეშე ხინკალი: კუდი ვიღაცამ უკვე შეჭამა',
    ],
    friend: [
      'პარკიანმა ბებიამ ყურს უკან მოფხანა და ისე დადგა, რომ პატრულს არ დაენახა.',
      'სტუდენტები კიბეზე ჩამოსხდნენ და ძაღლი ზურგჩანთებს უკან დამალეს.',
      'ჩურჩხელის გამყიდველი პატრულს ხმამაღლა ევაჭრება, ძაღლი კი გვერდით ჩაუვლის.',
      'ტურისტები ძაღლს სურათებს უღებენ და მთელ გამზირს ეფარებიან.',
      'მეეზოვე ცოცხს ისე დგამს, თითქოს აქ ძაღლი არც ყოფილა.',
    ],
    news: [
      'ვარდისუბნელი წითურას ნიშანი: «დღეს ოპერასთან სოსისებს არიგებენ. არ დაგეძინოთ».',
      'ამბები ღობიდან: ქაშვეთთან მტრედებმა გაფიცვა გამოაცხადეს, მესამე დღეა პური არ არის.',
      'ახალი ნიშანი: «ლურჯქურთუკიან პატრულს კატების ეშინია. შემოწმებულია».',
      'საბურთალოდან ვიღაც გამოიარა. ტრაბახობს, რომ მათ ლიფტები აქვთ, ჩვენ კი მხოლოდ კიბეები.',
      '«ვინც პარლამენტთან ჩემი ჩურჩხელა შეჭამა, გიპოვი». ხელმოწერა გაურკვეველია.',
      'ძველი ნიშანი: თავისუფლების მოედნის გადასასვლელში თბილა და გარმონი უკრავს.',
      'ჭორები: ვაკელი ტაქსა მთაწმინდელ როტვეილერს ხვდება. მთელი გამზირი შოკშია.',
      'ტურისტმა ლაბრადორმა ნიშანი დატოვა. მზისგან დამცავი კრემის და დაბნეულობის სუნი აქვს.',
      '«ფუნიკულიორი საჭმელი არ არის. ნუ სცდით». ნიშანი ძველია, მაგრამ მართალი.',
      'ამბობენ, გალერეასთან ბებერი ბადრი ცხოვრობს. ყველა მოკლე გზა იცის და არავის ეუბნება.',
      'თავისუფლების მოედანზე გიორგი სვეტიდან ისევ არ ჩამოსულა. ველოდებით.',
      'ნიშანი კუთხიდან: «ცოცხიანი მეეზოვე მტერი არ არის. მტერი მტვერსასრუტია».',
      'აჭარული ხაჭაპურის კვალი სწორედ აქ წყდება. ეჭვმიტანილი სამია, ყველა კუდიანი.',
      'ყავის და ვიღაცის წყენის სუნი დგას: გუშინ აქ ორმა სოლოლაკელმა ძვალი გაიყო.',
    ],
  },
};

export const FOOD = LINES[LANG].food;
export const FRIEND = LINES[LANG].friend;
export const NEWS = LINES[LANG].news;

export const pick = <T>(list: T[], n: number) => list[n % list.length];
