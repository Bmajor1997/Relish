// Small calorie controls shared by the Log: the "N entries missing calories" action, and the Add sheet.
import { LogTextAction } from "./LogControls";

export function MissingCalorieAction({ count, on_press }: { count: number; on_press: () => void }) {
  return <LogTextAction label={`${count} ${count === 1 ? "entry" : "entries"} missing calories`} on_press={on_press} />;
}

export { ManualLogForm } from "./ManualLogForm";
