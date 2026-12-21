import { MyComposition } from "./Composition";
import { BeachComposition } from "./Beach";
import { CumaComposition } from "./Cuma";
import { IntroComposition } from "./Intro";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <MyComposition />
      <CumaComposition />
      <IntroComposition />
      <BeachComposition />
    </>
  );
};
