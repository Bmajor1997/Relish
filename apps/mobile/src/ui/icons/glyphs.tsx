// Relish's own small icon set: drawn on one 24 × 24 grid with one stroke (1.75, round caps and joins) and the same
// plain level of detail, so the water glass, apple, carrot and fork and knife read as one family at 16 to 24 points.
// They're decorative: the tile or row beside them already says what it is.
import Svg, { Path } from "react-native-svg";

export type IconProps = { size: number; color: string };

const STROKE = 1.75;

function Glyph({ size, color, paths }: IconProps & { paths: readonly string[] }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessible={false}>
      {paths.map((d) => (
        <Path key={d} d={d} stroke={color} strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  );
}

// A drinking glass, slightly tapered, with a water line and one highlight: water is logged in glasses.
export const WATER_GLASS_PATHS = ["M5.5 3.5h13l-1.6 15.6a2 2 0 0 1-2 1.9H9.1a2 2 0 0 1-2-1.9z", "M6.4 10h11.2", "M10 13.5v3.5"];
// An apple with a short stem and one leaf.
export const FRUIT_PATHS = [
  "M12 7.6c-1.4-1.1-3.1-1.5-4.7-1.1C4.5 7.2 3 10 3.5 13.4c.6 4.2 3.3 7.6 5.8 7.6 1.1 0 1.7-.6 2.7-.6s1.6.6 2.7.6c2.5 0 5.2-3.4 5.8-7.6.5-3.4-1-6.2-3.8-6.9-1.6-.4-3.3 0-4.7 1.1z",
  "M12 7.6c0-1.8.4-3.2 1.3-4.3",
  "M13.3 5.8c1-2 3-2.9 5.2-2.6-.4 2.2-2.4 3.5-5.2 2.6z",
];
// A carrot pointing down to the left, with three green tops.
export const VEGETABLE_PATHS = [
  "M12.5 6.1 4 20l13.9-8.5A3.8 3.8 0 0 0 12.5 6.1z",
  "M17.9 6.1l2.7-2.7",
  "M16.4 5.4c-.6-1.5-.4-3 .5-4",
  "M18.6 7.6c1.5.6 3 .4 4-.5",
];
// A fork and a knife, for a food typed into the log.
export const FORK_KNIFE_PATHS = ["M6.5 3v5.5a2.5 2.5 0 0 0 5 0V3", "M9 3v18", "M17.5 21V3c-2.1 1.3-3.2 3.7-3.2 6.5V14h3.2"];

export const WaterGlassIcon = (props: IconProps) => <Glyph {...props} paths={WATER_GLASS_PATHS} />;
export const FruitIcon = (props: IconProps) => <Glyph {...props} paths={FRUIT_PATHS} />;
export const VegetableIcon = (props: IconProps) => <Glyph {...props} paths={VEGETABLE_PATHS} />;
export const ForkKnifeIcon = (props: IconProps) => <Glyph {...props} paths={FORK_KNIFE_PATHS} />;
