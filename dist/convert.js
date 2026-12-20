// Pixels -> ASCII, by shape matching. Pure, so it runs and is tested outside the browser.
// Each cell is split into 3x4 regions. The cell's brightness per region is compared with each glyph's ink coverage
// per region, and the nearest glyph wins. Glyph color is the brightness-weighted mean color of the cell.
const GX = 3, GY = 4;
const CONTRAST = 2; // >1 pushes cell regions apart, so edges pick sharper glyphs
// [glyph, ink coverage per region]. Measured once from DejaVu Sans Mono 2.37 (free license, https://dejavu-fonts.github.io)
// as 53px/64px HTML text in 32x64 px cells (rendered by Remotion's Chrome), each region scaled by its max over all glyphs. Fixed numbers keep the output the same on every machine.
const ATLAS = [
    [" ", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
    [".", [0, 0, 0, 0, 0, 0, 0, 0.371, 0, 0, 0.187, 0]],
    [",", [0, 0, 0, 0, 0, 0, 0, 0.364, 0, 0.061, 0.711, 0]],
    [":", [0, 0, 0, 0, 0.544, 0, 0, 0.371, 0, 0, 0.187, 0]],
    [";", [0, 0, 0, 0, 0.544, 0, 0, 0.364, 0, 0.061, 0.711, 0]],
    ["'", [0, 0.478, 0, 0, 0.455, 0, 0, 0, 0, 0, 0, 0]],
    ["`", [0.241, 0.673, 0, 0, 0.066, 0, 0, 0, 0, 0, 0, 0]],
    ["\"", [0.275, 0.574, 0.185, 0.288, 0.546, 0.154, 0, 0, 0, 0, 0, 0]],
    ["-", [0, 0, 0, 0, 0, 0, 0.103, 0.422, 0.055, 0, 0, 0.031]],
    ["_", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0.772, 0.41, 0.859]],
    ["=", [0, 0, 0, 0.512, 0.495, 0.401, 0.445, 0.426, 0.451, 0.018, 0, 0]],
    ["+", [0, 0, 0, 0.154, 0.658, 0.12, 0.322, 0.756, 0.327, 0, 0, 0]],
    ["*", [0.071, 0.378, 0.08, 0.563, 1, 0.412, 0, 0.084, 0, 0, 0, 0]],
    ["/", [0, 0.063, 0.601, 0, 0.66, 0.177, 0.346, 0.453, 0, 1, 0, 0]],
    ["\\", [0.608, 0, 0, 0.497, 0.428, 0, 0, 0.63, 0.135, 0, 0.096, 1]],
    ["|", [0, 0.635, 0, 0, 0.733, 0, 0, 0.647, 0, 0, 1, 0]],
    ["(", [0, 0.578, 0.054, 0.005, 0.782, 0, 0.012, 0.689, 0, 0, 0.592, 0.07]],
    [")", [0.138, 0.5, 0, 0, 0.786, 0, 0, 0.699, 0, 0.171, 0.535, 0]],
    ["<", [0, 0, 0, 0.315, 0.513, 0.43, 0.453, 0.453, 0.496, 0, 0, 0]],
    [">", [0, 0, 0, 0.547, 0.507, 0.23, 0.488, 0.457, 0.45, 0, 0, 0]],
    ["[", [0, 1, 0.13, 0, 0.745, 0, 0, 0.657, 0, 0, 0.899, 0.175]],
    ["]", [0.212, 0.916, 0, 0, 0.747, 0, 0, 0.659, 0, 0.261, 0.837, 0]],
    ["^", [0.05, 0.794, 0.013, 0.544, 0.284, 0.42, 0, 0, 0, 0, 0, 0]],
    ["~", [0, 0, 0, 0.195, 0.133, 0.08, 0.29, 0.328, 0.378, 0, 0, 0]],
    ["!", [0, 0.521, 0, 0, 0.8, 0, 0, 0.465, 0, 0, 0.149, 0]],
    ["i", [0, 0.621, 0, 0.239, 0.653, 0, 0.158, 0.758, 0.179, 0.323, 0.274, 0.388]],
    ["l", [0.609, 0.691, 0, 0, 0.765, 0, 0, 0.752, 0.156, 0, 0.144, 0.293]],
    ["L", [0.59, 0.016, 0, 1, 0.026, 0, 0.89, 0.262, 0.257, 0.277, 0.274, 0.456]],
    ["T", [1, 0.956, 1, 0, 0.802, 0, 0, 0.708, 0, 0, 0.149, 0]],
    ["7", [0.776, 0.951, 0.692, 0, 0.509, 0.367, 0.06, 0.716, 0, 0.122, 0.098, 0]],
    ["V", [0.639, 0, 0.72, 0.956, 0.207, 0.751, 0.248, 1, 0.148, 0, 0.195, 0]],
    ["Y", [0.67, 0, 0.759, 0.545, 0.863, 0.362, 0, 0.708, 0.018, 0, 0.149, 0]],
    ["#", [0, 0.403, 0.521, 0.566, 0.967, 0.837, 1, 0.832, 0.413, 0.237, 0.128, 0]],
    ["%", [0.495, 0.198, 0, 0.887, 0.793, 0.31, 0.319, 0.668, 0.946, 0, 0.087, 0.284]],
    ["@", [0.029, 0.447, 0.154, 0.879, 0.688, 1, 0.79, 0.644, 1, 0.89, 0.665, 0.686]],
];
export const GLYPHS = ATLAS.map(([g]) => g);
const VECS = new Float64Array(ATLAS.flatMap(([, v]) => v));
/** RGBA pixels of a W x H image -> cols x rows glyph grid. */
export const convert = (px, W, H, cols, rows) => {
    const cw = W / cols, ch = H / rows;
    const glyph = new Uint8Array(cols * rows);
    const rgb = new Uint8Array(cols * rows * 3);
    const v = new Float64Array(GX * GY);
    let s = "";
    for (let r = 0; r < rows; r++) {
        let last = -1;
        const y0 = Math.round(r * ch), h = Math.round((r + 1) * ch) - y0;
        for (let c = 0; c < cols; c++) {
            const x0 = Math.round(c * cw), w = Math.round((c + 1) * cw) - x0;
            // Mean brightness per region, and brightness-weighted color, in one pass over the cell.
            v.fill(0);
            let tl = 0, cr = 0, cg = 0, cb = 0;
            // x falls in region column floor(x * GX / w), so column k starts at ceil(k * w / GX).
            const b1 = Math.ceil(w / GX), b2 = Math.ceil((2 * w) / GX);
            for (let y = 0; y < h; y++) {
                const ry = Math.floor((y * GY) / h) * GX, row = (y0 + y) * W + x0;
                let a0 = 0, a1 = 0, a2 = 0;
                for (let x = 0; x < w; x++) {
                    const p = (row + x) * 4, l = (0.2126 * px[p] + 0.7152 * px[p + 1] + 0.0722 * px[p + 2]) / 255;
                    if (x < b1)
                        a0 += l;
                    else if (x < b2)
                        a1 += l;
                    else
                        a2 += l;
                    tl += l;
                    cr += px[p] * l;
                    cg += px[p + 1] * l;
                    cb += px[p + 2] * l;
                }
                v[ry] += a0;
                v[ry + 1] += a1;
                v[ry + 2] += a2;
            }
            if (tl === 0) {
                s += " ";
                continue;
            } // black cell: the space glyph always wins
            let m = 0;
            for (let k = 0; k < v.length; k++) {
                v[k] /= (w * h) / (GX * GY);
                if (v[k] > m)
                    m = v[k];
            }
            if (m > 0)
                for (let k = 0; k < v.length; k++)
                    v[k] = Math.pow(v[k] / m, CONTRAST) * m;
            let best = 0, bd = Infinity;
            for (let i = 0; i < GLYPHS.length; i++) {
                let d = 0;
                for (let k = 0, o = i * GX * GY; k < GX * GY && d < bd; k++)
                    d += (VECS[o + k] - v[k]) ** 2;
                if (d < bd) {
                    bd = d;
                    best = i;
                }
            }
            if (best === 0) {
                s += " ";
                continue;
            }
            const t = tl || 1, R = Math.round(cr / t), G = Math.round(cg / t), B = Math.round(cb / t), key = (R << 16) | (G << 8) | B;
            if (key !== last) {
                s += `\x1b[38;2;${R};${G};${B}m`;
                last = key;
            }
            s += GLYPHS[best];
            glyph[r * cols + c] = best;
            const o = (r * cols + c) * 3;
            rgb[o] = R;
            rgb[o + 1] = G;
            rgb[o + 2] = B;
        }
        s += "\x1b[0m" + (r < rows - 1 ? "\r\n" : "");
    }
    return { glyph, rgb, ansi: s };
};
