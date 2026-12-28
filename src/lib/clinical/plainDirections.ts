/**
 * Medicine directions in plain words, for the patient and for the label.
 *
 * Doctors write free text: "BD", "1-0-1", "TDS PC". Patients cannot read that. This turns the
 * notations with exactly one meaning into words. A field is translated only when all of it is
 * understood; anything else is shown as the doctor wrote it. Nothing is guessed: "OD" is "once a
 * day" when it stands alone, but "1 drop OD" (right eye?), "EOD" and "biweekly" stay as written.
 */
export interface DirectionParts {
  dosage?: string | null;
  frequency?: string | null;
  duration?: string | null;
  instructions?: string | null;
}

type Field = keyof DirectionParts;
type Kind = 'dose' | 'bare' | 'route' | 'often' | 'slots' | 'when' | 'need' | 'food' | 'duration';
interface Phrase {
  kind: Kind;
  text: string;
  slots?: string[];
}

/** The order in which a person needs to hear it. */
const ORDER: Kind[] = [
  'bare',
  'dose',
  'route',
  'often',
  'slots',
  'when',
  'need',
  'food',
  'duration',
];

/** One slot of "1-0-1". */
const PLAIN_NUMBER = String.raw`(?:\d+\s*½|½|\d+\/\d+|\d*\.\d+|\d+)`;
/** Also "60,000" and "1,00,000". Read as "60" and "000" they would change the dose. */
const NUMBER = String.raw`(?:\d{1,3}(?:,\d{2,3})*,\d{3}|${PLAIN_NUMBER})`;
const RANGE = String.raw`(${NUMBER})(?:\s*(?:-|–|to)\s*(${NUMBER}))?`;
/** The match must end where a word or number ends. */
const END = String.raw`(?![a-z0-9½/]|[.,]\d)`;

const COUNT_WORDS: Record<string, string> = {
  once: 'once',
  twice: 'twice',
  thrice: 'three times',
  '1': 'once',
  '2': 'twice',
  '3': 'three times',
  '4': 'four times',
  one: 'once',
  two: 'twice',
  three: 'three times',
  four: 'four times',
  five: '5 times',
  six: '6 times',
};

/** Units that are counted one by one, with the words doctors shorten them to. */
const COUNTED: [RegExp, string, string][] = [
  [/^(?:tablets?|tabs?)$/, 'tablet', 'tablets'],
  [/^(?:capsules?|caps?)$/, 'capsule', 'capsules'],
  [/^(?:sachets?)$/, 'sachet', 'sachets'],
  [/^(?:drops?)$/, 'drop', 'drops'],
  [/^(?:puffs?)$/, 'puff', 'puffs'],
  [/^(?:sprays?)$/, 'spray', 'sprays'],
  [/^(?:suppository|suppositories)$/, 'suppository', 'suppositories'],
  [/^(?:teaspoons?|teaspoonfuls?|tsp)$/, 'teaspoon', 'teaspoons'],
  [/^(?:tablespoons?|tablespoonfuls?|tbsp)$/, 'tablespoon', 'tablespoons'],
];
const COUNTED_WORD =
  'tablets?|tabs?|capsules?|caps?|sachets?|drops?|puffs?|sprays?|suppository|suppositories|' +
  'teaspoonfuls?|teaspoons?|tsp|tablespoonfuls?|tablespoons?|tbsp';

/** ".5" and "1.0" are misread as 5 and 10, so they become "0.5" and "1". The amount is unchanged. */
const tidyNumber = (value: string) => {
  const text = value.replace(/\s+/g, '');
  return /^\d*\.\d+$/.test(text) ? String(Number(text)) : text;
};
/** "1-2" is a range. "1-0" is not one, so nothing is made of it. */
const isRange = (from: string, to: string | undefined) =>
  !to || Number(tidyNumber(from)) < Number(tidyNumber(to));
const isHalf = (value: string) => ['½', '1/2', '0.5'].includes(tidyNumber(value));

function amount(from: string, to: string | undefined, unit: string): string {
  const counted = COUNTED.find(([pattern]) => pattern.test(unit));
  if (!to && counted && isHalf(from)) return `half a ${counted[1]}`;
  const number = to ? `${tidyNumber(from)} to ${tidyNumber(to)}` : tidyNumber(from);
  if (/^u/.test(unit)) return `${number} ${number === '1' ? 'unit' : 'units'}`;
  if (!counted) return `${number} ${unit === 'iu' ? 'IU' : unit}`;
  return `${number} ${number === '1' ? counted[1] : counted[2]}`;
}

const PERIODS: [RegExp, string][] = [
  [/^h/, 'hour'],
  [/^min/, 'minute'],
  [/^d/, 'day'],
  [/^w/, 'week'],
  [/^m/, 'month'],
  [/^y/, 'year'],
];
const PERIOD_WORD = 'days?|weeks?|wks?|months?|mths?|years?';

function span(from: string, to: string | undefined, unit: string): string {
  const name = PERIODS.find(([pattern]) => pattern.test(unit))?.[1] ?? unit;
  const number = to ? `${tidyNumber(from)} to ${tidyNumber(to)}` : tidyNumber(from);
  return `${number} ${name}${number === '1' ? '' : 's'}`;
}

type Rule = [pattern: string, make: (m: RegExpMatchArray) => Phrase | null];
const say = (kind: Kind, text: string) => (): Phrase => ({ kind, text });

const RULES: Rule[] = [
  // How often
  ['(?:od|qd|once daily|once a day|once per day|once every day)', say('often', 'once a day')],
  ['(?:bd|bid|bds)', say('often', 'twice a day')],
  ['(?:tds|tid)', say('often', 'three times a day')],
  ['(?:qid|qds)', say('often', 'four times a day')],
  [
    String.raw`(once|twice|thrice|(\d+|one|two|three|four|five|six)\s*(?:x|times?))\s*(?:\/|an?|per|every|each)?\s*(daily|day|weekly|week|monthly|month)`,
    (m) => {
      const period = m[3].startsWith('d') ? 'day' : m[3].startsWith('w') ? 'week' : 'month';
      const count = m[2] ?? m[1];
      return { kind: 'often', text: `${COUNT_WORDS[count] ?? `${count} times`} a ${period}` };
    },
  ],
  [
    String.raw`once\s*(?:in|every)\s*(\d+)\s*(${PERIOD_WORD})`,
    (m) => ({ kind: 'often', text: `once every ${span(m[1], undefined, m[2])}` }),
  ],
  [
    String.raw`(?:every|q)\s*${RANGE}\s*(?:h|hrs?|hours?|hourly|hrly)`,
    (m) => ({
      kind: 'often',
      text: m[1] === '1' && !m[2] ? 'every hour' : `every ${span(m[1], m[2], 'h')}`,
    }),
  ],
  [
    String.raw`${RANGE}\s*(?:hourly|hrly)`,
    (m) => ({
      kind: 'often',
      text: m[1] === '1' && !m[2] ? 'every hour' : `every ${span(m[1], m[2], 'h')}`,
    }),
  ],
  [
    String.raw`every\s*(\d+)\s*(${PERIOD_WORD})`,
    (m) => ({
      kind: 'often',
      text:
        m[1] === '1'
          ? `every ${span('1', undefined, m[2]).slice(2)}`
          : `every ${span(m[1], undefined, m[2])}`,
    }),
  ],
  [
    '(?:qod|(?:on )?alternate days?|every alternate day|every other day)',
    say('often', 'every other day'),
  ],
  ['(?:daily|every day)', say('often', 'every day')],
  ['(?:weekly|every week)', say('often', 'once a week')],
  ['(?:monthly|every month)', say('often', 'once a month')],
  ['stat', say('when', 'one dose straight away')],
  ['(?:single dose|one dose)', say('when', 'one dose only')],

  // Morning-afternoon-night, as written on most Indian prescriptions
  [
    String.raw`(${PLAIN_NUMBER})\s*[-–+]\s*(${PLAIN_NUMBER})\s*[-–+]\s*(${PLAIN_NUMBER})(?:\s*[-–+]\s*(${PLAIN_NUMBER}))?(?!\s*[-–+])`,
    (m) => ({ kind: 'slots', text: m[0].trim(), slots: m.slice(1, 5).filter(Boolean) }),
  ],

  // Time of day
  ['(?:hs|qhs|(?:at )?bed ?time|before bed|before sleep)', say('when', 'at bedtime')],
  ['(?:(?:in the |every )?mornings?|mane)', say('when', 'in the morning')],
  ['(?:in the |every )?afternoons?', say('when', 'in the afternoon')],
  ['(?:in the |every )?evenings?', say('when', 'in the evening')],
  ['(?:(?:at |every )?nights?|nocte)', say('when', 'at night')],

  // Only when needed
  [
    '(?:sos|prn|(?:only )?(?:as|when|if) (?:needed|required|necessary))' +
      '(?: (?:for )?(pain|fever|headache|cough|nausea|vomiting|itching|acidity|sleep))?',
    (m) => ({ kind: 'need', text: `only when needed${m[1] ? ` for ${m[1]}` : ''}` }),
  ],

  // Food
  [
    String.raw`(?:(\d+)\s*(min(?:ute)?s?|h(?:ou)?rs?)\s*)?(before|after|with)\s*(?:each |every )?(food|meals?|eating|breakfast|lunch|dinner|milk|water)`,
    (m) => ({
      kind: 'food',
      text: `${m[1] ? `${span(m[1], undefined, m[2])} ` : ''}${m[3]} ${
        /^(?:meals?|eating)$/.test(m[4]) ? 'food' : m[4]
      }`,
    }),
  ],
  ['ac', say('food', 'before food')],
  ['pc', say('food', 'after food')],
  ['(?:on )?(?:an )?empty stomach', say('food', 'on an empty stomach')],

  // Way in
  ['(?:po|orally|oral|by mouth)', say('route', 'by mouth')],
  ['(?:sl|sublingual(?:ly)?|under the tongue)', say('route', 'under the tongue')],

  // How long. Outside the duration field it needs "for" or "x": "3 days" alone could mean "every".
  [
    String.raw`(?:for|x|×|\*)\s*${RANGE}\s*(d|${PERIOD_WORD})`,
    (m) =>
      isRange(m[1], m[2]) ? { kind: 'duration', text: `for ${span(m[1], m[2], m[3])}` } : null,
  ],

  // How much
  [
    String.raw`${RANGE}\s*(${COUNTED_WORD}|mg|g|mcg|ml|units?|u|iu)`,
    (m) => (isRange(m[1], m[2]) ? { kind: 'dose', text: amount(m[1], m[2], m[3]) } : null),
  ],
  [
    String.raw`half\s*(?:an? )?(${COUNTED_WORD})`,
    (m) => ({ kind: 'dose', text: amount('½', undefined, m[1]) }),
  ],
  [
    RANGE,
    (m) =>
      isRange(m[1], m[2])
        ? { kind: 'bare', text: m.slice(1).filter(Boolean).map(tidyNumber).join(' to ') }
        : null,
  ],
];
const COMPILED = RULES.map(
  ([pattern, make]) => [new RegExp(`^(?:${pattern})${END}`), make] as const
);
const DURATION_ONLY = new RegExp(
  String.raw`^(?:for|x|×)?\s*${RANGE}\s*-?\s*(d|${PERIOD_WORD})(?:\s*only)?$`
);

const normalise = (text: string) =>
  text
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b(?:[a-z]\.){2,}/g, (letters) => letters.replace(/\./g, ''))
    .replace(/\s+/g, ' ')
    .replace(
      new RegExp(String.raw`\b(one|two|three|four) (?=(?:${COUNTED_WORD})\b)`, 'g'),
      (_, word: string) => `${['one', 'two', 'three', 'four'].indexOf(word) + 1} `
    )
    .trim();

/**
 * One field gives one amount, one schedule and one length. "1 tab BD, 2 tab HS" or "BD/TDS" give
 * two, and one sentence made of both would be wrong, so such a field is not translated.
 */
function isOneDirection(phrases: Phrase[], field: Field): boolean {
  const different = (...kinds: Kind[]) =>
    new Set(phrases.filter(({ kind }) => kinds.includes(kind)).map(({ text }) => text)).size;
  // A lone number is an amount only in the dosage field, or in front of how often to take it.
  const lone = different('bare');
  if (lone && field !== 'dosage' && !different('often', 'slots', 'when')) return false;
  return (
    different('bare', 'dose') < 2 &&
    different('often') < 2 &&
    different('slots') < 2 &&
    different('duration') < 2
  );
}

/** Every phrase in the text, in order, or null when any part of it is not understood. */
function translate(text: string, field: Field): Phrase[] | null {
  let rest = normalise(text);
  if (field === 'duration') {
    const whole = rest.replace(/\.$/, '').match(DURATION_ONLY);
    if (whole && isRange(whole[1], whole[2])) {
      return [{ kind: 'duration', text: `for ${span(whole[1], whole[2], whole[3])}` }];
    }
  }
  rest = rest.replace(/^(?:to be taken|take)\b/, '');
  const phrases: Phrase[] = [];
  for (;;) {
    // A point or comma in front of a figure belongs to the figure: ".5 mg" is not "5 mg".
    rest = rest.replace(/^(?:[\s;&()]|[,./](?!\d)|and\b)+/, '');
    if (!rest) break;
    // As an instruction, "OD" can mean the right eye.
    if (field === 'instructions' && /^od\b/.test(rest)) return null;
    let phrase: Phrase | null = null;
    for (const [pattern, make] of COMPILED) {
      const match = rest.match(pattern);
      if (!match) continue;
      phrase = make(match);
      rest = rest.slice(match[0].length);
      break;
    }
    if (!phrase) return null;
    phrases.push(phrase);
  }
  return phrases.length && isOneDirection(phrases, field) ? phrases : null;
}

const COUNTED_DOSE = new RegExp(COUNTED.map(([, one]) => one).join('|'));

const joined = (words: string[]) =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

const PARTS_OF_DAY = {
  3: ['in the morning', 'in the afternoon', 'at night'],
  4: ['in the morning', 'in the afternoon', 'in the evening', 'at night'],
} as Record<number, string[]>;

/** "1-0-1" as words. When it does not fit the amount written next to it, the figures stay. */
function sayingSlots(slots: string[], written: string, dose: string | undefined): string {
  const names = PARTS_OF_DAY[slots.length];
  const taken = slots
    .map((slot, index) => ({ amount: tidyNumber(slot), at: names[index] }))
    .filter((slot) => Number(slot.amount) !== 0);
  const asWritten = `${written} (${names.map((name) => name.replace(/^(?:in the|at) /, '')).join(', ')})`;
  const large = taken.some((slot) => Number(slot.amount) > 4);
  if (!taken.length || (large && !/\b(?:units|iu|ml)\b/i.test(dose ?? ''))) return written;
  const once = taken.every((slot) => slot.amount === '1');
  // "5 ml, 1-0-1" is one dose of 5 ml, not 1 ml.
  const isMeasured = /^\d\S* (?:units?|IU|ml)$/.test(dose ?? '');
  const isCounted = COUNTED_DOSE.test(dose ?? '');
  if (isMeasured || isCounted) {
    const oneDose = once && (isMeasured || /^1 \D+$/.test(dose ?? ''));
    return oneDose ? joined(taken.map((slot) => slot.at)) : asWritten;
  }
  return joined(taken.map((slot) => `${isHalf(slot.amount) ? 'half' : slot.amount} ${slot.at}`));
}

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

/** One field: the phrases for the sentence, and the text that must stand on its own. */
function readField(field: Field, text: string): { phrases: Phrase[]; notes: string[] } {
  // "BD for 5 days then OD for 5 days": the steps stay in order, or the text stays as written.
  const steps = text.split(/[,;.]?\s+(?:and\s+)?then\s+/i);
  if (steps.length > 1) {
    const translated = steps.map((step) => translate(step, field));
    const all = translated.every((step) => step !== null);
    return {
      phrases: [],
      notes: [all ? translated.map((step) => compose(step ?? [])).join(', then ') : text],
    };
  }

  const whole = translate(text, field);
  if (whole) return { phrases: whole, notes: [] };

  const asWritten = (piece: string): Phrase => {
    if (field === 'dosage') return { kind: 'dose', text: piece };
    if (field === 'frequency') return { kind: 'when', text: piece };
    const noUnit = /^[\d\s./–-]+$/.test(piece);
    return {
      kind: 'duration',
      text: noUnit ? `for ${piece} (days or weeks not written)` : piece,
    };
  };
  const pieces = text.split(/[,;](?!\d)\s*|\.(?:\s+|$)/).filter(Boolean);
  const translated = pieces.map((piece) => translate(piece, field));
  const understood = translated.flatMap((phrases) => phrases ?? []);
  // Pieces nobody understood, or that disagree, stay together with their own punctuation.
  if (field === 'dosage' || !understood.length || !isOneDirection(understood, field)) {
    return field === 'instructions'
      ? { phrases: [], notes: [text] }
      : { phrases: [asWritten(text)], notes: [] };
  }
  const rest = pieces.filter((_, index) => !translated[index]);
  return field === 'instructions'
    ? { phrases: understood, notes: rest }
    : {
        phrases: pieces.flatMap((piece, index) => translated[index] ?? [asWritten(piece)]),
        notes: [],
      };
}

/** True when the two say different things about the amount, the schedule or the length. */
function disagree(known: Phrase[], next: Phrase[]): boolean {
  const texts = (phrases: Phrase[], ...kinds: Kind[]) =>
    phrases.filter(({ kind }) => kinds.includes(kind)).map(({ text }) => text);
  const clash = (a: string[], b: string[]) => a.length > 0 && b.some((text) => !a.includes(text));
  const doses = texts(known, 'dose', 'bare');
  const nextDoses = texts(next, 'dose', 'bare');
  // "500 mg" and "1 tablet" describe the same dose. "1 tablet" and "2 tablets" do not.
  const sameSort = doses.some((a) =>
    nextDoses.some((b) => COUNTED_DOSE.test(a) === COUNTED_DOSE.test(b))
  );
  return (
    (sameSort && clash(doses, nextDoses)) ||
    clash(texts(known, 'often'), texts(next, 'often')) ||
    clash(texts(known, 'slots'), texts(next, 'slots')) ||
    clash(texts(known, 'duration'), texts(next, 'duration'))
  );
}

function read(parts: DirectionParts): { known: Phrase[]; notes: string[] } {
  const known: Phrase[] = [];
  const notes: string[] = [];
  // How often comes first: when another field disagrees with it, the other one stands apart.
  for (const field of ['frequency', 'dosage', 'duration', 'instructions'] as const) {
    const text = parts[field]?.replace(/\s+/g, ' ').trim();
    if (!text || /^[-–—.]+$/.test(text)) continue;
    const { phrases, notes: apart } = readField(field, text);
    if (!disagree(known, phrases)) known.push(...phrases);
    else if (field === 'dosage') known.push({ kind: 'dose', text });
    else notes.push(field === 'duration' ? `Also written: ${compose(phrases)}` : text);
    notes.push(...apart);
  }
  return { known, notes };
}

/**
 * "1 tab", "BD", "5 days", "after food" becomes "1 tablet, twice a day, after food, for 5 days".
 * Text it does not know is kept as written. Returns '' when nothing was written.
 */
export function plainDirections(parts: DirectionParts): string {
  const { known, notes } = read(parts);
  const texts = [...new Set([compose(known), ...notes].filter(Boolean).map(capitalise))];
  return texts.length > 1 ? texts.map(sentence).join(' ') : (texts[0] ?? '');
}

function compose(phrases: Phrase[]): string {
  const dose = phrases.find((phrase) => phrase.kind === 'dose')?.text;
  const words = ORDER.flatMap((kind) =>
    phrases
      .filter((phrase) => phrase.kind === kind)
      .map((phrase) => (phrase.slots ? sayingSlots(phrase.slots, phrase.text, dose) : phrase.text))
  );
  return [...new Set(words)].join(', ');
}

/**
 * How many days the medicine lasts, or null when the text does not say ("ongoing", "10"). The
 * longest reading counts: a medicine must not be called finished while it may still be taken.
 */
export function courseDays(duration: string | null | undefined): number | null {
  const match = normalise(duration ?? '')
    .replace(/\.$/, '')
    .match(DURATION_ONLY);
  if (!match) return null;
  const perUnit = { d: 1, w: 7, m: 31, y: 366 }[match[3][0]];
  const count = Math.ceil(Number(tidyNumber(match[2] ?? match[1])));
  return perUnit && Number.isFinite(count) ? count * perUnit : null;
}

/** What the prescription leaves out that nobody should guess, or null when it is all there. */
export function missingDirections(parts: DirectionParts): string | null {
  const { known } = read(parts);
  const has = (...kinds: Kind[]) => known.some(({ kind }) => kinds.includes(kind));
  // A text with steps ("BD then OD") says it all, but not as one amount and one schedule.
  if (!known.length && Object.values(parts).some((text) => /\bthen\b/i.test(text ?? '')))
    return null;
  const missing = [
    !has('dose', 'bare', 'slots') && 'how much',
    !has('often', 'slots', 'when', 'need') && 'how often',
  ].filter(Boolean);
  return missing.length
    ? `Not written: ${missing.join(' and ')} to take. Ask the pharmacist.`
    : null;
}
