/**
 * A label as drawn: a narrow card or large text may need two lines, and Android otherwise splits a hyphenated word
 * wherever it runs out of room ("Vegetable-forw" / "ard"). A zero-width space after each hyphen lets it break there.
 */
export const breakable = (label: string) => label.replace(/-/g, "-​");
