import { useApp } from "../AppContext";
import { dish_by_id } from "../recipes/dishById";
import type { SavedRecipe } from "../recipes/types";
import { OwnRecipeCover } from "../saved/OwnRecipeCover";
import { saved_cover } from "../saved/savedCover";
import { RecipeCover } from "../ui/RecipeCover";
import type { Candidate } from "./pantryMatch";

export function RecipePreview({
  candidate,
  saved,
  width,
  height,
}: {
  candidate: Candidate;
  saved: SavedRecipe[];
  width: number;
  height: number;
}) {
  const { api } = useApp();
  const kept = saved.find((s) => s.id === candidate.saved_id);
  const cover = kept ? saved_cover(kept, (path) => api?.image_uri(path) ?? null) : null;
  const dish = candidate.mine ? null : dish_by_id(candidate.bundled_id);
  return (
    <RecipeCover
      // A new photo gets its own try, also after the last one could not be loaded.
      key={cover?.uri ?? "no-photo"}
      id={candidate.saved_id ?? candidate.bundled_id ?? candidate.recipe.title}
      title={candidate.recipe.title}
      kind={candidate.kind}
      uri={cover?.uri}
      source={cover?.source ?? dish?.source}
      width={width}
      height={height}
      fallback={candidate.mine ? <OwnRecipeCover title={candidate.recipe.title} width={width} height={height} /> : undefined}
    />
  );
}
