import { BeachComposition } from "./Beach";
import { IntroComposition } from "./Intro";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <IntroComposition />
      <BeachComposition />
    </>
  );
};
