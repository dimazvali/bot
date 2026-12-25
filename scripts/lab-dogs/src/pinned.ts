// Marks of my own pinned to a board, above what players left there: a line and a link. Keyed by the board
// id (cornerId); a pinned board counts one mark more in the bubble over its tree, so it shows from afar.
import { LANG, type Lang } from './i18n';

interface Pin { href: string; text: Record<Lang, string>; link: Record<Lang, string> }

const PINS: Record<string, Pin> = {
  // Sololaki, the tree by the west wall
  's-3-10': {
    href: 'https://photo.dimazvali.com/en/shoot/stray-dogs-march',
    text: {
      ru: 'Пахнет фотографом: «Я снимал марш за бездомных собак. Загляни, может, найдёшь своих».',
      en: 'Smells of a photographer: “I shot the march for stray dogs. Have a look, you may spot your friends.”',
      ka: 'ფოტოგრაფის სუნი დგას: «მაწანწალა ძაღლებისთვის მარში გადავიღე. შეხედე, იქნებ შენიანები იპოვო».',
    },
    link: { ru: 'Фотографии марша', en: 'Photos of the march', ka: 'მარშის ფოტოები' },
  },
  // Sololaki, the tree by the east houses
  's-21-16': {
    href: 'https://dimazvali.com/lab/snow/?lang=en&style=paws',
    text: {
      ru: 'Кто-то вырезал снежинку из отпечатков лап и оставил её тут с новогодним пожеланием.',
      en: 'Someone cut a snowflake out of paw prints and left it here with a New Year wish.',
      ka: 'ვიღაცამ თათების ნაკვალევისგან ფიფქი ამოჭრა და აქ საახალწლო მილოცვით დატოვა.',
    },
    link: { ru: 'Открыть снежинку', en: 'Open the snowflake', ka: 'ფიფქის გახსნა' },
  },
};

/** The pinned mark of a board in the page's language, if it has one. */
export function pinned(id: string): { text: string; href: string; link: string } | null {
  const p = PINS[id];
  return p ? { text: p.text[LANG], href: p.href, link: p.link[LANG] } : null;
}
