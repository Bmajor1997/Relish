// The pantry (Premium) as its own screen, for links from a recipe ("Open meal plan") and from Home. The Kitchen tab shows the
// same view (src/planner/PantryView.tsx) as one of its sections. Premium is checked however the screen is opened.
import { PremiumGate } from "../paywall/PremiumGate";
import { PantryView } from "../planner/PantryView";

export default function PantryScreen() {
  return (
    <PremiumGate reason="pantry" kept="Your pantry stays on this phone and comes back when Premium is on.">
      <PantryView />
    </PremiumGate>
  );
}
