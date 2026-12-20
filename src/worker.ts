// Runs convert() off the main thread for the live preview. Renders call convert() directly.
import { convert } from "./convert.js";

self.onmessage = (e: MessageEvent<{ px: Uint8ClampedArray; W: number; H: number; cols: number; rows: number }>) => {
  const { px, W, H, cols, rows } = e.data;
  const { glyph, rgb } = convert(px, W, H, cols, rows);
  (self as unknown as Worker).postMessage({ glyph, rgb }, [glyph.buffer, rgb.buffer]);
};
