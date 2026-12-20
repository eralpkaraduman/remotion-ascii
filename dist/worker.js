// Runs convert() off the main thread for the live preview. Renders call convert() directly.
import { convert } from "./convert.js";
self.onmessage = (e) => {
    const { px, W, H, cols, rows } = e.data;
    const { glyph, rgb } = convert(px, W, H, cols, rows);
    self.postMessage({ glyph, rgb }, [glyph.buffer, rgb.buffer]);
};
