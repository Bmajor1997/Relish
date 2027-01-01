// Engraves a recipe's name on the journal photo (assets/own-recipe-cover.jpg): under the chef's hat, tilted like the
// book and centered on the hat, as large as fits. The lines are broken here rather than by the phone, so a long name never
// runs off the leather or under a card's title.

/** The photo's own size, in pixels. Everything below is measured on it. */
export const COVER_PHOTO = { width: 900, height: 1200 };
/** The middle of the hat's lower edge, the book's tilt, and the room the name has below the hat. */
export const ENGRAVING = { hat_x: 418, hat_y: 466, gap: 6, width: 410, height: 215, tilt: -12 };
const LARGEST = 88;
/** Smaller once it takes two lines, so a short name stays on one. */
const LARGEST_WRAPPED = 72;
const SMALLEST = 26;
export const LINE_HEIGHT = 1.2;
/** Shown until the recipe has a name. */
export const UNNAMED = "My Recipe";

/** About how wide a character is in the script font, compared with the font size (a little generous). */
function character_width(character: string): number {
  if (/\p{M}/u.test(character)) return 0;
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Extended_Pictographic}]/u.test(character)) return 1.2;
  if (/[MWmw&@%—]/.test(character)) return 0.78;
  if (/\p{Lu}/u.test(character)) return 0.68;
  if (/[ iljt.,'’:;!|()-]/.test(character)) return 0.3;
  return /[\p{Script=Latin}\d]/u.test(character) ? 0.46 : 0.68;
}

export function text_width(text: string, font_size: number): number {
  return Array.from(text).reduce((total, character) => total + character_width(character), 0) * font_size;
}

/** Breaks the name between words; null when a single word is wider than the leather. */
function break_lines(name: string, font_size: number): string[] | null {
  const lines: string[] = [];
  for (const word of name.split(" ")) {
    if (text_width(word, font_size) > ENGRAVING.width) return null;
    const joined = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && text_width(joined, font_size) <= ENGRAVING.width) lines[lines.length - 1] = joined;
    else lines.push(word);
  }
  return lines;
}

/** The lines to engrave and their size in the photo's pixels. */
export function engraved_name(title: string): { lines: string[]; font_size: number } {
  const name = title.normalize("NFC").trim().replace(/\s+/g, " ") || UNNAMED;
  for (let font_size = LARGEST; font_size >= SMALLEST; font_size -= 2) {
    const lines = break_lines(name, font_size);
    if (lines && lines.length > 1 && font_size > LARGEST_WRAPPED) continue;
    if (lines && lines.length * font_size * LINE_HEIGHT <= ENGRAVING.height) return { lines, font_size };
  }
  // Too long even at the smallest size (one endless word): as much as fits on a line.
  const characters = Array.from(name);
  while (text_width(`${characters.join("")}…`, SMALLEST) > ENGRAVING.width) characters.pop();
  return { lines: [`${characters.join("").trimEnd()}…`], font_size: SMALLEST };
}

/** Where the name goes in a cover this size, following the photo as resizeMode "cover" scales and crops it. */
export function engraving_layout(title: string, width: number, height: number) {
  const { lines, font_size } = engraved_name(title);
  const scale = Math.max(width / COVER_PHOTO.width, height / COVER_PHOTO.height);
  const line_height = font_size * LINE_HEIGHT * scale;
  // Wider than the measured room, so the phone never breaks a line again or clips a swash.
  const box_width = ENGRAVING.width * 1.3 * scale;
  // Straight down from the hat on the tilted book. The phone turns the text about its own middle, so that middle goes
  // on the hat's center line: every line of the name is then centered under the hat.
  const block = lines.length * font_size * LINE_HEIGHT;
  const tilt = (ENGRAVING.tilt * Math.PI) / 180;
  const down = ENGRAVING.gap + block / 2;
  const middle_x = ENGRAVING.hat_x - Math.sin(tilt) * down;
  const middle_y = ENGRAVING.hat_y + Math.cos(tilt) * down;
  return {
    text: lines.join("\n"),
    lines: lines.length,
    font_size: font_size * scale,
    line_height,
    width: box_width,
    left: middle_x * scale - (COVER_PHOTO.width * scale - width) / 2 - box_width / 2,
    top: (middle_y - block / 2) * scale - (COVER_PHOTO.height * scale - height) / 2,
  };
}
