import { registerRoot } from "remotion";
import { BeachComposition } from "./Beach";
import { RemotionAsciiComposition } from "./RemotionAscii";
import { CursedDeployComposition } from "./CursedDeploy";
import { EarthComposition } from "./Earth";
import { MidnightLaunchComposition } from "./MidnightLaunch";
import { MirrorBallComposition } from "./MirrorBall";
import { BoxProbeComposition, StaleProbeComposition, SvgProbeComposition } from "./StaleProbe";

registerRoot(() => (
  <>
    <RemotionAsciiComposition />
    <EarthComposition />
    <BeachComposition />
    <MirrorBallComposition />
    <CursedDeployComposition />
    <MidnightLaunchComposition />
    <StaleProbeComposition />
    <BoxProbeComposition />
    <SvgProbeComposition />
  </>
));
