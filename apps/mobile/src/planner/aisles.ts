/** Display-only classification. Specific prepared products precede their source ingredients. */
export const AISLES = [
  "Produce",
  "Meat & seafood",
  "Dairy & eggs",
  "Bakery",
  "Pantry staples",
  "Spices & seasonings",
  "Frozen",
  "Drinks & bar",
  "Other",
] as const;
export type Aisle = (typeof AISLES)[number];
const RULES: [Aisle, RegExp][] = [
  ["Frozen", /\b(frozen|ice cream)\b/],
  ["Spices & seasonings", /\b(?:garlic|onion|ginger|chili|curry) powder\b/i],
  [
    "Pantry staples",
    /\b(broth|stock|bouillon|canned|tinned|sauce|paste|flour|rice|pasta|noodles|lentils|beans|chickpeas|oats|quinoa|couscous|oil|vinegar|sugar|honey|syrup|peanut butter|tahini|chocolate|nuts|almonds|walnuts|breadcrumbs)\b/i,
  ],
  [
    "Drinks & bar",
    /\b(gin|vodka|rum|tequila|whisk(?:e)?y|bourbon|brandy|cognac|wine|beer|vermouth|liqueur|bitters|soda|tonic|juice|coffee|tea|seltzer|champagne|prosecco)\b/i,
  ],
  [
    "Meat & seafood",
    /\b(chicken|beef|pork|lamb|turkey|duck|bacon|sausage|ham|steak|salmon|tuna|cod|fish|shrimp|prawns|mussels|crab|scallops|oysters|meat)\b/i,
  ],
  ["Dairy & eggs", /\b(milk|cream|butter|cheese|cheddar|parmesan|mozzarella|feta|yogurt|yoghurt|eggs?)\b/i],
  ["Bakery", /\b(bread|rolls?|buns?|baguette|pita|naan|tortillas?|bagels?|pastry|croissant)\b/i],
  [
    "Spices & seasonings",
    /\b(salt|pepper|paprika|cumin|cinnamon|turmeric|oregano|thyme|rosemary|chili powder|curry powder|nutmeg|cloves|seasoning|dried herbs)\b/i,
  ],
  [
    "Produce",
    /\b(limes?|lemons?|oranges?|apples?|bananas?|berries|strawberries|blueberries|tomato(?:es)?|potato(?:es)?|onions?|garlic|ginger|carrots?|celery|lettuce|spinach|kale|broccoli|cauliflower|cabbage|cucumbers?|peppers?|zucchini|courgette|squash|avocados?|mushrooms?|aubergine|eggplant|asparagus|leeks?|parsley|cilantro|coriander|basil|mint|dill|scallions?|spring onions?|fruit|vegetables?)\b/i,
  ],
];
export function aisle_for(name: string): Aisle {
  return RULES.find(([, pattern]) => pattern.test(name.toLowerCase()))?.[0] ?? "Other";
}
export function group_by_aisle<T extends { name: string }>(items: T[]): { aisle: Aisle; items: T[] }[] {
  return AISLES.map((aisle) => ({ aisle, items: items.filter((item) => aisle_for(item.name) === aisle) })).filter(
    (group) => group.items.length,
  );
}
