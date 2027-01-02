/** A card title's usual size, and the smallest it is drawn at, counted with the phone's own text size. */
const USUAL = 16;
const SMALLEST = 12;
/** The widest a letter of the serif font is on average, in one word of any length (Chrysanthemum). */
const LETTER = 0.64;

/**
 * The size that keeps a title's longest word on one line of a card `room` wide. Android breaks a word that doesn't fit
 * wherever it runs out of room ("Kaiserschmar" / "rn"). Every title whose words fit keeps the usual size, and grows with
 * the phone's text size as before.
 */
export function title_size(title: string, room: number, font_scale: number): number {
  const longest = Math.max(1, ...title.split(/\s+/).map((word) => [...word].length));
  const fits = room / (longest * LETTER) / font_scale;
  return Math.min(USUAL, Math.max(fits, SMALLEST / font_scale));
}
