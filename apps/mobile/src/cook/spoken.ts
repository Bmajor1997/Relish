// A step as it should sound: recipe shorthand written out, since a phone may read "tbsp" letter by letter.
const WORDS: [RegExp, string][] = [
  [/(\d)\s*°\s*F\b/g, "$1 degrees Fahrenheit"],
  [/(\d)\s*°\s*C\b/g, "$1 degrees Celsius"],
  [/\b(\d{2,3}) F\b/g, "$1 degrees Fahrenheit"],
  [/\b(\d{2,3}) C\b/g, "$1 degrees Celsius"],
  [/\bfl oz\b/gi, "fluid ounces"],
  [/\btbsp\b/gi, "tablespoons"],
  [/\btsp\b/gi, "teaspoons"],
  [/\boz\b/gi, "ounces"],
  [/\blbs?\b/gi, "pounds"],
  [/\bmins?\b/gi, "minutes"],
  [/\bhrs?\b/gi, "hours"],
  [/(\d)\s*ml\b/gi, "$1 milliliters"],
  [/(\d)\s*g\b/g, "$1 grams"],
];
const FRACTIONS: Record<string, string> = {
  "1/2": "half",
  "1/3": "a third",
  "2/3": "two thirds",
  "1/4": "a quarter",
  "3/4": "three quarters",
  "1/8": "an eighth",
};
const SIGNS: Record<string, string> = { "½": "1/2", "⅓": "1/3", "⅔": "2/3", "¼": "1/4", "¾": "3/4", "⅛": "1/8" };

export function spoken_text(text: string): string {
  let out = text
    .replace(/(\d)?\s*([½⅓⅔¼¾⅛])/g, (_, whole: string | undefined, sign: string) => `${whole ? `${whole} ` : " "}${SIGNS[sign]}`)
    .replace(/⁄/g, "/")
    // "1 1/2 cups" is "1 and a half cups"; "1/2 cup" is "half cup".
    .replace(/(?:\b(\d+)[\s-]+)?(?<![\d/])(\d\/\d)(?![\d/])/g, (all, whole: string | undefined, part: string) => {
      const said = FRACTIONS[part];
      if (!said) return all;
      return whole ? `${whole} and ${said === "half" ? "a half" : said}` : said;
    })
    .replace(/(\d)\s*[–-]\s*(?=\d)/g, "$1 to ");
  for (const [short, said] of WORDS) out = out.replace(short, said);
  // "1 tablespoons" is "1 tablespoon".
  return out
    .replace(
      /(?<![\d/.])\b(1|half|a third|two thirds|a quarter|three quarters|an eighth) (tablespoon|teaspoon|ounce|pound|minute|hour)s\b/g,
      (all, n: string, unit: string, at: number, whole: string) => (/\d and (?:a )?$/.test(whole.slice(0, at)) ? all : `${n} ${unit}`),
    )
    .replace(/\s{2,}/g, " ")
    .trim();
}
