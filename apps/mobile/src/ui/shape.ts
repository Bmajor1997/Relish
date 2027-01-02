// How round things are. The shape says what a control is, so it means the same on every screen that uses it:
// - action: the filled or outlined button a screen is about ("Start cooking", "Next", "Finish").
// - control: a small tool with an icon and a word ("Listen", "Ingredients", "Save").
// Pills stay for choices: filter chips, the segmented tabs and the Snap button.
export const shape = { action: 14, control: 12 } as const;
