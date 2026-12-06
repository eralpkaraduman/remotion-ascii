import { MyComposition } from "./Composition";
import { CumaComposition } from "./Cuma";
import { AsciiCompositions } from "./ascii/AsciiCompositions";
import { CumaAsciiComposition } from "./ascii/AsciiLive";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <MyComposition />
      <CumaComposition />
      <AsciiCompositions />
      <CumaAsciiComposition />
    </>
  );
};
