// What the chat does to a message before passing it on (docs/PLAN.md, decision
// 77): contact details are hidden, so strangers can't move a chat somewhere
// OurDIU can't see, and the worst messages aren't sent at all. Plain rules, no AI.

export const HIDDEN = "•••";

/** Words that stop a message: sexual or severe abuse, in English and Banglish. */
const BLOCKED_WORDS = [
  "khanki",
  "khankir",
  "magi",
  "maagi",
  "chudi",
  "chudbo",
  "choda",
  "chudir",
  "bessha",
  "rape",
  "nude",
  "nudes",
  "boobs",
  "dick",
  "pussy",
  "cock",
  "sex",
  "sexy",
  "horny",
  "porn",
  "চুদ",
  "খানকি",
  "মাগি",
];
const blocked = new RegExp(
  `(^|[^\\p{L}])(${BLOCKED_WORDS.join("|")})(?=$|[^\\p{L}])`,
  "iu",
);

const rules: RegExp[] = [
  // Emails.
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,
  // Links, with or without a scheme.
  /\b(?:https?:\/\/|www\.)\S+/gi,
  /\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|me|io|bd|xyz|info|co|app|link|gg|ly|ink|page|site|online|to)\b(?:\/\S*)?/gi,
  phone(),
];

/**
 * Bangladeshi mobile numbers (01X…, with or without +88), in English or Bangla
 * digits, however spaced. Only those: student IDs, dates and codes stay readable.
 */
function phone() {
  const gap = "[\\s\\-().]*";
  const digit = "[\\d০-৯]";
  return new RegExp(
    `(?<!${digit})(?:\\+?${gap}[8৮]${gap}[8৮]${gap})?[0০]?${gap}[1১]${gap}[3-9৩-৯](?:${gap}${digit}){8}(?!${digit})`,
    "g",
  );
}

/** "@rahim", and "fb: rahim.ahmed" or "insta rahim_99" (a name that looks like one). */
const handle = /(^|\s)@[\w.]{2,}/g;
const appName =
  /\b(whats\s?app|wa|telegram|tg|imo|insta(?:gram)?|ig|fb|facebook|messenger|snap(?:chat)?|discord|tiktok)\b(\s*(?:id|name)?\s*)([:=]\s*[\w.]{2,}|[\w]*[._\d][\w.]*)/gi;

export type FilteredMessage =
  { ok: true; text: string; hidden: boolean } | { ok: false };

export function filterChatText(raw: string): FilteredMessage {
  if (blocked.test(raw)) return { ok: false };
  let text = raw;
  for (const rule of rules) text = text.replace(rule, HIDDEN);
  text = text.replace(handle, `$1${HIDDEN}`);
  text = text.replace(
    appName,
    (_, app: string, gap: string) => `${app}${gap || " "}${HIDDEN}`,
  );
  return { ok: true, text, hidden: text !== raw };
}
