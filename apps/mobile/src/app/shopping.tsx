// The shopping list (Premium) as its own screen, for links from a recipe ("Open meal plan") and from Home. The Kitchen tab shows the
// same view (src/planner/ShoppingView.tsx) as one of its sections. Premium is checked however the screen is opened.
import { PremiumGate } from "../paywall/PremiumGate";
import { ShoppingView } from "../planner/ShoppingView";

export default function ShoppingScreen() {
  return (
    <PremiumGate reason="planner" kept="Your shopping list stays on this phone and comes back when Premium is on.">
      <ShoppingView />
    </PremiumGate>
  );
}
