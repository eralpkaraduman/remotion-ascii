import { registerRoot } from "remotion";
import { BeachComposition } from "./Beach";
import { CursedDeployComposition } from "./CursedDeploy";
import { EarthComposition } from "./Earth";
import { MidnightLaunchComposition } from "./MidnightLaunch";
import { MirrorBallComposition } from "./MirrorBall";
import { StaleProbeComposition } from "./StaleProbe";

registerRoot(() => (
  <>
    <EarthComposition />
    <BeachComposition />
    <MirrorBallComposition />
    <CursedDeployComposition />
    <MidnightLaunchComposition />
    <StaleProbeComposition />
  </>
));
