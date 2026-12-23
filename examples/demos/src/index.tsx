import { registerRoot } from "remotion";
import { BeachComposition } from "./Beach";
import { EarthComposition } from "./Earth";

registerRoot(() => (
  <>
    <EarthComposition />
    <BeachComposition />
  </>
));
