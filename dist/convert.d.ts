export declare const GLYPHS: string[];
export type Converted = {
    /** Index into GLYPHS per cell, row-major. 0 is a space. */
    glyph: Uint8Array;
    /** r, g, b per cell (3 bytes each); 0 for spaces. */
    rgb: Uint8Array;
    /** Rows joined by "\r\n", with 24-bit color escapes, ready for an asciicast output event. */
    ansi: string;
};
/** RGBA pixels of a W x H image -> cols x rows glyph grid. */
export declare const convert: (px: Uint8ClampedArray | Uint8Array, W: number, H: number, cols: number, rows: number) => Converted;
