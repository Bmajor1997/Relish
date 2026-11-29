// The meal planner (Premium) as its own screen, for links from a recipe ("Open meal plan") and from Home. The Kitchen tab shows the
// same view (src/planner/PlanView.tsx) as one of its sections. Premium is checked however the screen is opened.
import { PremiumGate } from "../paywall/PremiumGate";
import { PlanView } from "../planner/PlanView";

export default function PlanScreen() {
  return (
    <PremiumGate reason="planner" kept="Your meal plan stays on this phone and comes back when Premium is on.">
      <PlanView />
    </PremiumGate>
  );
}
