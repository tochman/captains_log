// The words a spoken date is made of, in Swedish and English (spec 009 R4). Fixed tables: the same text always
// gives the same reading, and nothing is looked up from a provider. Matching is case-insensitive.

/** Month names and their usual abbreviations, both languages, to the month number. */
export const MONTHS: Record<string, number> = {
  january: 1, jan: 1, januari: 1,
  february: 2, feb: 2, februari: 2,
  march: 3, mar: 3, mars: 3,
  april: 4, apr: 4,
  may: 5, maj: 5,
  june: 6, jun: 6, juni: 6,
  july: 7, jul: 7, juli: 7,
  august: 8, aug: 8, augusti: 8,
  september: 9, sep: 9, sept: 9,
  october: 10, oct: 10, oktober: 10, okt: 10,
  november: 11, nov: 11,
  december: 12, dec: 12,
};

/** 0 = Sunday, as `Date#getUTCDay`. Swedish forms with an article ("tisdagen") are matched by the reader, not listed here. */
export const WEEKDAYS: Record<string, number> = {
  sunday: 0, söndag: 0,
  monday: 1, måndag: 1,
  tuesday: 2, tisdag: 2,
  wednesday: 3, onsdag: 3,
  thursday: 4, torsdag: 4,
  friday: 5, fredag: 5,
  saturday: 6, lördag: 6,
};

/** Ordinal words for the days of a month, "first" to "thirty-first", in both languages. */
export const ORDINAL_WORDS: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
  eighteenth: 18, nineteenth: 19, twentieth: 20, 'twenty-first': 21, 'twenty first': 21, 'twenty-second': 22,
  'twenty second': 22, 'twenty-third': 23, 'twenty third': 23, 'twenty-fourth': 24, 'twenty fourth': 24,
  'twenty-fifth': 25, 'twenty fifth': 25, 'twenty-sixth': 26, 'twenty sixth': 26, 'twenty-seventh': 27,
  'twenty seventh': 27, 'twenty-eighth': 28, 'twenty eighth': 28, 'twenty-ninth': 29, 'twenty ninth': 29,
  thirtieth: 30, 'thirty-first': 31, 'thirty first': 31,
  första: 1, andra: 2, tredje: 3, fjärde: 4, femte: 5, sjätte: 6, sjunde: 7, åttonde: 8, nionde: 9, tionde: 10,
  elfte: 11, tolfte: 12, trettonde: 13, fjortonde: 14, femtonde: 15, sextonde: 16, sjuttonde: 17, artonde: 18,
  nittonde: 19, tjugonde: 20, tjugoförsta: 21, tjugoandra: 22, tjugotredje: 23, tjugofjärde: 24, tjugofemte: 25,
  tjugosjätte: 26, tjugosjunde: 27, tjugoåttonde: 28, tjugonionde: 29, trettionde: 30, trettioförsta: 31,
};

/** Small counts for "three days ago" / "för tre dagar sedan". Digits are read as numbers. */
export const COUNT_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  en: 1, ett: 1, två: 2, tre: 3, fyra: 4, fem: 5, sex: 6, sju: 7, åtta: 8, nio: 9, tio: 10,
};

/** An alternation of the keys, longest first so that "sept" is not cut to "sep" and "twenty-first" to "twenty". */
export const alternation = (words: string[]) =>
  words
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[-\s]/g, '[-\\s]').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
