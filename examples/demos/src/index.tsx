import { registerRoot } from "remotion";
import { BeachComposition } from "./Beach";
import { EarthComposition } from "./Earth";
import { StaleProbeComposition } from "./StaleProbe";

registerRoot(() => (
  <>
    <EarthComposition />
    <BeachComposition />
    <StaleProbeComposition />
  </>
));
