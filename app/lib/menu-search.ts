/**
 * Dish search for the storefront: forgiving of typos, word endings, a wrong keyboard layout
 * and Latin spelling, and ranked so the closest names come first.
 */

export type SearchableProduct = { name: string; description?: string; composition?: string };
export type SearchableCategory<P extends SearchableProduct> = { title: string; products: P[] };

const LATIN_KEYS = "`qwertyuiop[]asdfghjkl;'zxcvbnm,.";
const CYRILLIC_KEYS = "ёйцукенгшщзхъфывапролджэячсмитьбю";
const keyboardMap = new Map([...LATIN_KEYS].map((key, index) => [key, CYRILLIC_KEYS[index]]));

const LATIN_DIGRAPHS: Array<[string, string]> = [
  ["shch", "щ"], ["sch", "щ"], ["sh", "ш"], ["ch", "ч"], ["zh", "ж"], ["kh", "х"], ["ts", "ц"],
  ["yo", "ё"], ["yu", "ю"], ["ya", "я"], ["ph", "ф"], ["th", "т"], ["ck", "к"], ["qu", "кв"],
  ["ee", "и"], ["oo", "у"],
];
const LATIN_LETTERS: Record<string, string> = {
  a: "а", b: "б", c: "к", d: "д", e: "е", f: "ф", g: "г", h: "х", i: "и", j: "дж", k: "к", l: "л", m: "м",
  n: "н", o: "о", p: "п", q: "к", r: "р", s: "с", t: "т", u: "у", v: "в", w: "в", x: "кс", y: "й", z: "з",
};

// Longest first, so "ами" is removed before "и".
const RUSSIAN_ENDINGS = [
  "ами", "ями", "ого", "его", "ому", "ему", "ыми", "ими",
  "ой", "ей", "ем", "ом", "ам", "ям", "ах", "ях", "ов", "ев", "ий", "ый", "ая", "яя", "ое", "ее", "ые", "ие", "ую", "юю",
  "а", "я", "ы", "и", "е", "о", "у", "ю", "ь", "й",
];

export const normalizeSearchText = (value: string) => value
  .toLocaleLowerCase("ru")
  .replace(/ё/g, "е")
  .replace(/[^\p{L}\p{N}]+/gu, " ")
  .trim();

const hasLatin = (value: string) => /[a-z]/i.test(value);

/** "hjkk" typed with the English layout becomes "ролл". */
export const switchKeyboardLayout = (value: string) => (
  [...value.toLowerCase()].map((character) => keyboardMap.get(character) ?? character).join("")
);

/** "philadelphia" → "филаделфиа": close enough for the typo tolerance to finish the match. */
export const transliterateLatin = (value: string) => value.toLowerCase().replace(/[a-z]+/g, (word) => {
  let result = "";
  for (let index = 0; index < word.length;) {
    if (index === 0 && word[0] === "e") {
      result += "э";
      index += 1;
      continue;
    }
    const digraph = LATIN_DIGRAPHS.find(([latin]) => word.startsWith(latin, index));
    if (digraph) {
      result += digraph[1];
      index += digraph[0].length;
      continue;
    }
    result += LATIN_LETTERS[word[index]] ?? word[index];
    index += 1;
  }
  return result;
});

export const stemRussian = (word: string) => {
  if (word.length < 5) return word;
  for (const ending of RUSSIAN_ENDINGS) {
    if (word.endsWith(ending) && word.length - ending.length >= 4) return word.slice(0, -ending.length);
  }
  return word;
};

/** Edit distance with transpositions, stopping early once it exceeds `limit`. */
export const editDistance = (left: string, right: string, limit: number) => {
  if (Math.abs(left.length - right.length) > limit) return limit + 1;
  let beforePrevious: number[] = [];
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    let rowMinimum = row;
    for (let column = 1; column <= right.length; column += 1) {
      const cost = left[row - 1] === right[column - 1] ? 0 : 1;
      let value = Math.min(previous[column] + 1, current[column - 1] + 1, previous[column - 1] + cost);
      if (row > 1 && column > 1 && left[row - 1] === right[column - 2] && left[row - 2] === right[column - 1]) {
        value = Math.min(value, beforePrevious[column - 2] + 1);
      }
      current[column] = value;
      rowMinimum = Math.min(rowMinimum, value);
    }
    if (rowMinimum > limit) return limit + 1;
    beforePrevious = previous;
    previous = current;
  }
  return previous[right.length];
};

const allowedTypos = (token: string) => (token.length >= 8 ? 2 : token.length >= 4 ? 1 : 0);

type IndexedField = { words: string[]; text: string; weight: number };

/** Best score of one query word against one field, or 0. */
const scoreToken = (token: string, field: IndexedField) => {
  const stem = stemRussian(token);
  const typos = allowedTypos(token);
  let best = 0;
  for (const word of field.words) {
    if (word === token) return 6 * field.weight;
    if (word.startsWith(token)) best = Math.max(best, 5 * field.weight);
    else if (stem !== token && word.startsWith(stem)) best = Math.max(best, 4 * field.weight);
    else if (token.length >= 3 && word.includes(token)) best = Math.max(best, 3 * field.weight);
    else if (typos) {
      // Compare with the word and with its beginning, so half-typed words still match.
      const distance = Math.min(
        editDistance(token, word, typos),
        word.length > token.length ? editDistance(token, word.slice(0, token.length), typos) : typos + 1,
      );
      if (distance <= typos) best = Math.max(best, (2 - distance * 0.5) * field.weight);
    }
  }
  return best;
};

const scoreQuery = (query: string, fields: IndexedField[]) => {
  const tokens = query.split(" ").filter(Boolean);
  if (!tokens.length) return 0;
  let total = 0;
  for (const token of tokens) {
    const tokenScore = Math.max(...fields.map((field) => scoreToken(token, field)));
    if (!tokenScore) return 0;
    total += tokenScore;
  }
  const name = fields[0].text;
  if (name.startsWith(query)) total += 12;
  else if (name.includes(query)) total += 8;
  return total;
};

const queryVariants = (query: string) => {
  const variants = [normalizeSearchText(query)];
  if (hasLatin(query)) {
    variants.push(normalizeSearchText(switchKeyboardLayout(query)));
    variants.push(normalizeSearchText(transliterateLatin(query)));
  }
  return [...new Set(variants.filter(Boolean))];
};

const indexField = (value: string | undefined, weight: number): IndexedField => {
  const text = normalizeSearchText(value ?? "");
  return { text, words: text ? text.split(" ") : [], weight };
};

/** Matching dishes, best first; a dish listed in several sections appears once. */
export function searchMenu<P extends SearchableProduct>(categories: SearchableCategory<P>[], query: string): P[] {
  const variants = queryVariants(query);
  if (!variants.length) return [];

  const seen = new Set<string>();
  const scored: Array<{ product: P; score: number; order: number }> = [];
  for (const category of categories) {
    for (const product of category.products) {
      if (seen.has(product.name)) continue;
      seen.add(product.name);
      const fields = [
        indexField(product.name, 1),
        indexField(category.title, 0.6),
        indexField([product.composition, product.description].filter(Boolean).join(" "), 0.4),
      ];
      const score = Math.max(...variants.map((variant) => scoreQuery(variant, fields)));
      if (score > 0) scored.push({ product, score, order: scored.length });
    }
  }

  return scored
    .sort((left, right) => right.score - left.score || left.order - right.order)
    .map(({ product }) => product);
}
