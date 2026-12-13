// Which bottom sheets are open, so only one is ever on screen and none outlives its screen.
//
// On Android each sheet is its own window. One left open behind the app (unmounted while the keyboard was up, overlapped
// by the next sheet in the same instant, or left open on a screen that was navigated away from) can keep focus while
// showing nothing: taps on the page still work, but the keyboard, the back gesture and every later sheet stop
// responding. Every sheet goes through SheetModal, which registers here.

type OpenSheet = { id: number; parent: number | null; close: () => void };

let open: OpenSheet[] = [];
let next_id = 1;

export function new_sheet_id() {
  return next_id++;
}

/** Register a sheet that has just opened. Any other open sheet (except the ones it was opened from) is closed. */
export function claim_sheet(id: number, close: () => void, parent: number | null = null) {
  const keep = ancestors_of(parent);
  const others = open.filter((sheet) => !keep.has(sheet.id));
  open = open.filter((sheet) => keep.has(sheet.id));
  open.push({ id, parent, close });
  for (const sheet of others) sheet.close();
}

export function release_sheet(id: number) {
  open = open.filter((sheet) => sheet.id !== id);
}

/** Close every open sheet: when the screen changes, a sheet left behind would be invisible yet still hold focus. */
export function close_all_sheets() {
  const all = open;
  open = [];
  for (const sheet of all.reverse()) sheet.close();
}

export function open_sheet_count() {
  return open.length;
}

function ancestors_of(id: number | null) {
  const found = new Set<number>();
  let at = id;
  while (at !== null && !found.has(at)) {
    found.add(at);
    at = open.find((sheet) => sheet.id === at)?.parent ?? null;
  }
  return found;
}
