import { registerRoot } from "remotion";
import { BeachComposition } from "./Beach";
import { EarthComposition } from "./Earth";
import { MirrorBallComposition } from "./MirrorBall";
import { StaleProbeComposition } from "./StaleProbe";

registerRoot(() => (
  <>
    <EarthComposition />
    <BeachComposition />
    <MirrorBallComposition />
    <StaleProbeComposition />
  </>
));
