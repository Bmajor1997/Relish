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
  [
    "Spices & seasonings",
    /\b(peppercorns?|guascas|bay leaves|bay leaf|garam masala|chile powder|cayenne|anise|caraway|mustard seeds?|sesame seeds?|curry leaves|sage|chives|allspice|saffron|cardamom|fenugreek|sumac|zaatar|vanilla|extract)\b/i,
  ],
  [
    "Pantry staples",
    /\b(capers?|cornstarch|corn starch|masa harina|baking powder|baking soda|mustard|mayonnaise|ketchup|mirin|dashi|salsa|gochujang|tofu|peanuts?|raisins?|dried fruit|pickles?|spaghetti|fettuccine|macaroni|semolina|polenta|cornmeal|farro|barley|bulgur|starch|gelatin|cocoa|pistachios?|cashews?|pecans?|hazelnuts?|coconut|dough|yeast|pumpkin seeds|sunflower seeds)\b/i,
  ],
  [
    "Drinks & bar",
    /\b(water|ice|grenadine|rye|cointreau|campari|absinthe|scotch|mezcal|chartreuse|benedictine|bénédictine|falernum|cynar|aperol|amaretto|crème|creme|sake|lillet|sherry|fernet|pisco|orgeat|nectar|triple sec|cola|schnapps|galliano|port|grand marnier|curaçao|curacao|cachaça|cachaca|aquavit|drambuie|sambuca|calvados|armagnac|amaro|suze|pernod|pastis|cocchi|aperitif)\b/i,
  ],
  [
    "Meat & seafood",
    /\b(anchov(?:y|ies)|ribeye|sirloin|prosciutto|pancetta|chorizo|hake|pollock|haddock|halibut|snapper|mahi[- ]?mahi|tilapia|trout|sardines?|mackerel|swordfish|sea bass|branzino|catfish|mussels?|clams?|scallops?|crab(?:meat)?|lobster|squid|calamari|octopus|fish fillets?)\b/i,
  ],
  ["Dairy & eggs", /\b(buttermilk|monterey jack|queso|ricotta|mascarpone|gruyère|gruyere|gouda|paneer|halloumi)\b/i],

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
  [
    "Produce",
    /\b(corn|bean sprouts?|pomegranate|blackberries|arugula|plums?|shallots?|jalapeño|jalapeno|chiles?|chilli|chillies|serrano|habanero|poblano|radishes?|turnips?|parsnips?|beets?|beetroot|peas?|fennel|artichokes?|okra|chard|watercress|endive|radicchio|bok choy|lemongrass|galangal|tamarind|mango(?:es)?|pineapple|peaches?|pears?|grapes?|cherries|grapefruit|tangerines?|clementines?|apricots?|dates?|figs?|cantaloupe|melon|kiwi|passion fruit|raspberries)\b/i,
  ],
];
// Added after the 2026-12-13 emulator test: what most often still landed in "Other".
const MORE_RULES: [Aisle, RegExp][] = [
  [
    "Meat & seafood",
    /\b(oxtail|veal|bratwursts?|kielbasa|salami|pepperoni|chouriço|linguiça|ground chuck|cornish hens?|unagi|eel|crayfish)\b/i,
  ],
  ["Dairy & eggs", /\b(pecorino|crema)\b/i],
  ["Bakery", /\b(pitas?|flatbreads?|english muffins?|brioche|challah|tostadas|injera|paratha|roti|pie crusts?)\b/i],
  [
    "Spices & seasonings",
    /\b(chil(?:i|e|li)(?:es|ies|s)? flakes|marjoram|ras el hanout|five-spice|berbere|gochugaru|togarashi|herbes de provence|za'atar|zaatar|baharat|sambar powder|masala|tajín|tajin|filé|ajwain|carom)\b/i,
  ],
  [
    "Pantry staples",
    /\b(miso|nori|kombu|wakame|bonito|katsuobushi|aonori|olives?|prunes|cranberries|ziti|linguine|penne|rigatoni|orzo|vermicelli|fideo|freekeh|dal|grits|hominy|crackers?|panko|wrappers|tempeh|kimchi|sauerkraut|harissa|doubanjiang|kecap manis|sriracha|hoisin|wasabi|horseradish|preserves|hearts of palm|jackfruit|ackee|matcha|savoiardi|ladyfingers|cookies|aquafaba|rosewater|farofa)\b/i,
  ],
  [
    "Drinks & bar",
    /\b(espresso|lemonade|lager|guinness|kahlúa|kahlua|chambord|southern comfort|single malt|applejack|shochu|jägermeister|rhum|grappa|cordial|dubonnet|pimm's)\b/i,
  ],
  [
    "Produce",
    /\b(eggplants|romaine|salad greens|collard greens|brussels sprouts|daikon|plantains?|papaya|pandan|edamame|portobello|pumpkin|chil(?:i|e|li)(?:es|ies|s)?|strawberry|blackberry|cherry|peach|watermelon|honeydew|passionfruit|ginseng|yuca|moringa)\b/i,
  ],
];

export function aisle_for(name: string): Aisle {
  const lower = name.toLowerCase();
  return (RULES.find(([, pattern]) => pattern.test(lower)) ?? MORE_RULES.find(([, pattern]) => pattern.test(lower)))?.[0] ?? "Other";
}
export function group_by_aisle<T extends { name: string }>(items: T[]): { aisle: Aisle; items: T[] }[] {
  return AISLES.map((aisle) => ({ aisle, items: items.filter((item) => aisle_for(item.name) === aisle) })).filter(
    (group) => group.items.length,
  );
}
