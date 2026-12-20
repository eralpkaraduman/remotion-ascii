import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
// remotion-ascii. Wrap a scene in <Ascii> to draw it as ASCII:
//   <Ascii><MyScene /></Ascii>
// Studio previews the ASCII live. A CLI render writes the ASCII video, plus one asciicast v2 line per
// frame as artifacts under out/<composition-id>/ascii-cast/, which the remotion-ascii CLI joins into a .cast.
//
// Shape matching: each cell is split into 3x4 regions. The cell's brightness per region is compared with
// each glyph's ink coverage per region, and the nearest glyph wins. Glyph color is the brightness-weighted
// mean color of the cell. Glyphs are drawn in the system monospace font; no font is bundled.
import { useEffect, useRef, useState } from "react";
import { AbsoluteFill, Artifact, getInputProps, HtmlInCanvas, useCurrentFrame, useVideoConfig } from "remotion";
const GX = 3, GY = 4;
const CONTRAST = 2; // >1 pushes cell regions apart, so edges pick sharper glyphs
const FONT = (h) => `bold ${h * 0.85}px monospace`;
// [glyph, ink coverage per region]. Measured once from Menlo at 32x64 px, each region scaled by its max over all
// glyphs. Fixed numbers keep the output the same on every machine.
const ATLAS = [
    [" ", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
    [".", [0, 0, 0, 0, 0, 0, 0.116, 0.583, 0, 0.045, 0.216, 0]],
    [",", [0, 0, 0, 0, 0, 0, 0.001, 0.527, 0, 0.303, 0.802, 0]],
    [":", [0, 0, 0, 0.032, 0.776, 0, 0.023, 0.515, 0, 0.01, 0.216, 0]],
    [";", [0, 0, 0, 0.032, 0.776, 0, 0.001, 0.527, 0, 0.245, 0.746, 0]],
    ["'", [0, 0.714, 0, 0, 0.576, 0, 0, 0, 0, 0, 0, 0]],
    ["`", [0.241, 0.632, 0, 0, 0.068, 0, 0, 0, 0, 0, 0, 0]],
    ["\"", [0.843, 0.4, 0.418, 0.696, 0.331, 0.272, 0, 0, 0, 0, 0, 0]],
    ["-", [0, 0, 0, 0.14, 0.144, 0.12, 0.32, 0.313, 0.353, 0, 0, 0.041]],
    ["_", [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0.734, 1]],
    ["=", [0, 0, 0, 0.504, 0.505, 0.395, 0.458, 0.438, 0.463, 0, 0, 0]],
    ["+", [0, 0, 0, 0.167, 0.665, 0.147, 0.289, 0.71, 0.328, 0, 0, 0]],
    ["*", [0, 0, 0, 0.488, 0.735, 0.395, 0.447, 0.808, 0.454, 0, 0.044, 0]],
    ["/", [0, 0.059, 0.6, 0, 0.683, 0.177, 0.346, 0.453, 0, 0.722, 0, 0]],
    ["\\", [0.608, 0, 0, 0.496, 0.443, 0, 0, 0.63, 0.135, 0, 0.096, 0.65]],
    ["|", [0, 0.597, 0, 0, 0.76, 0, 0, 0.648, 0, 0, 1, 0]],
    ["(", [0, 0.804, 0.011, 0.088, 0.744, 0, 0.049, 0.653, 0, 0, 0.443, 0.01]],
    [")", [0.14, 0.697, 0, 0, 0.82, 0, 0, 0.694, 0, 0.129, 0.355, 0]],
    ["<", [0, 0, 0, 0.315, 0.531, 0.43, 0.454, 0.454, 0.496, 0, 0, 0]],
    [">", [0, 0, 0, 0.547, 0.524, 0.23, 0.489, 0.457, 0.449, 0, 0, 0]],
    ["[", [0, 1, 0.382, 0, 0.797, 0, 0, 0.679, 0, 0, 0.594, 0.337]],
    ["]", [0.327, 0.998, 0, 0, 0.78, 0, 0, 0.665, 0, 0.295, 0.596, 0]],
    ["^", [0.047, 0.72, 0.011, 0.66, 0.403, 0.51, 0, 0, 0, 0, 0, 0]],
    ["~", [0, 0, 0, 0.517, 0.268, 0.101, 0.223, 0.376, 0.575, 0, 0, 0]],
    ["!", [0, 0.502, 0, 0, 0.844, 0, 0, 0.471, 0, 0, 0.19, 0]],
    ["i", [0, 0.6, 0, 0.155, 0.748, 0, 0.12, 0.776, 0.216, 0.176, 0.274, 0.305]],
    ["l", [0.429, 0.769, 0, 0, 0.784, 0, 0, 0.704, 0.22, 0, 0.092, 0.269]],
    ["L", [0.59, 0.015, 0, 1, 0.027, 0, 0.892, 0.262, 0.256, 0.2, 0.274, 0.296]],
    ["T", [1, 0.898, 1, 0, 0.83, 0, 0, 0.708, 0, 0, 0.149, 0]],
    ["7", [0.776, 0.893, 0.691, 0, 0.527, 0.367, 0.06, 0.716, 0, 0.088, 0.098, 0]],
    ["V", [0.639, 0, 0.72, 0.956, 0.215, 0.751, 0.249, 1, 0.148, 0, 0.195, 0]],
    ["Y", [0.67, 0, 0.759, 0.545, 0.894, 0.362, 0, 0.708, 0.018, 0, 0.149, 0]],
    ["#", [0, 0.369, 0.508, 0.565, 1, 0.821, 1, 0.833, 0.412, 0.171, 0.128, 0]],
    ["%", [0.495, 0.186, 0, 0.912, 0.853, 0.385, 0.406, 0.684, 0.945, 0, 0.086, 0.185]],
    ["@", [0.029, 0.42, 0.154, 0.879, 0.712, 1, 0.792, 0.644, 1, 0.644, 0.675, 0.65]],
];
const GLYPHS = ATLAS.map(([g]) => g);
const VECS = new Float64Array(ATLAS.flatMap(([, v]) => v));
export const Ascii = ({ children }) => {
    const frame = useCurrentFrame();
    const { width: W, height: H, fps } = useVideoConfig();
    // The render script passes the preset grid. Without it (Studio), cells are 8x16 px.
    const [cols, rows] = getInputProps().asciiGrid ?? [Math.floor(W / 8), Math.floor(H / 16)];
    const cw = W / cols, ch = H / rows;
    const [line, setLine] = useState(null);
    const committed = useRef(null);
    const frameRef = useRef(frame);
    frameRef.current = frame;
    // Resolve onPaint only after the <Artifact> for this frame is in the tree, so the render captures it.
    useEffect(() => { committed.current?.(); committed.current = null; }, [line]);
    const onPaint = ({ canvas, elementImage }) => {
        const n = frameRef.current;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.reset();
        ctx.drawElementImage(elementImage, 0, 0);
        const px = ctx.getImageData(0, 0, W, H).data;
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, W, H);
        ctx.font = FONT(ch);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        // Plain loops over typed arrays: this runs for every cell of every frame, live in Studio.
        const L = new Float64Array(W * H);
        for (let i = 0, p = 0; i < L.length; i++, p += 4)
            L[i] = (0.2126 * px[p] + 0.7152 * px[p + 1] + 0.0722 * px[p + 2]) / 255;
        const v = new Float64Array(GX * GY);
        let s = n === 0 ? "\x1b[2J\x1b[H" : "\x1b[H";
        for (let r = 0; r < rows; r++) {
            let last = "";
            const y0 = Math.round(r * ch), h = Math.round((r + 1) * ch) - y0;
            for (let c = 0; c < cols; c++) {
                const x0 = Math.round(c * cw), w = Math.round((c + 1) * cw) - x0;
                // Mean brightness per region, and brightness-weighted color, in one pass over the cell.
                v.fill(0);
                let tl = 0, cr = 0, cg = 0, cb = 0;
                for (let y = 0; y < h; y++) {
                    const ry = Math.floor((y * GY) / h) * GX, row = (y0 + y) * W + x0;
                    for (let x = 0; x < w; x++) {
                        const l = L[row + x], p = (row + x) * 4;
                        v[ry + Math.floor((x * GX) / w)] += l;
                        tl += l;
                        cr += px[p] * l;
                        cg += px[p + 1] * l;
                        cb += px[p + 2] * l;
                    }
                }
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
                    for (let k = 0, o = i * GX * GY; k < GX * GY; k++)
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
                const t = tl || 1, rgb = `${Math.round(cr / t)};${Math.round(cg / t)};${Math.round(cb / t)}`;
                if (rgb !== last) {
                    s += `\x1b[38;2;${rgb}m`;
                    last = rgb;
                }
                s += GLYPHS[best];
                ctx.fillStyle = `rgb(${rgb.replaceAll(";", ",")})`;
                ctx.fillText(GLYPHS[best], (c + 0.5) * cw, (r + 0.5) * ch);
            }
            s += "\x1b[0m" + (r < rows - 1 ? "\r\n" : "");
        }
        const header = n === 0 ? JSON.stringify({ version: 2, width: cols, height: rows, env: { TERM: "xterm-256color" } }) + "\n" : "";
        return new Promise((resolve) => {
            committed.current = resolve;
            setLine({ frame: n, text: header + JSON.stringify([+(n / fps).toFixed(6), "o", s]) + "\n" });
        });
    };
    return (_jsxs(AbsoluteFill, { style: { background: "#000" }, children: [_jsx(HtmlInCanvas, { width: W, height: H, onPaint: onPaint, children: children }), line?.frame === frame && _jsx(Artifact, { filename: `ascii-cast/${String(frame).padStart(6, "0")}.txt`, content: line.text })] }));
};
