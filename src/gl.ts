// Preview on the GPU: the scene stays in GPU memory from capture to screen. Three passes:
// 1. regions: mean brightness and brightness-weighted color of each of the 3x4 regions per cell
// 2. match: per cell, the nearest glyph (same math as convert()) and the cell color
// 3. draw: each pixel samples its cell's glyph from a glyph texture drawn once with fillText
// Preview only. Renders use convert() on the CPU, so the .cast never depends on the GPU.
import { ATLAS } from "./atlas.ts";

const GX = 3, GY = 4, N = ATLAS.length;

const VS = `#version 300 es
void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0; gl_Position = vec4(p, 0, 1); }`;

// Source rows are top-first; FBO rows are written top-first too (row = gl_FragCoord.y).
const REGIONS = `#version 300 es
precision highp float;
uniform sampler2D src; uniform vec2 cell; // cell size in source px
out vec4 o;
void main() {
  ivec2 r = ivec2(gl_FragCoord.xy); // region index
  int cx = r.x / ${GX}, cy = r.y / ${GY}, rx = r.x - cx * ${GX}, ry = r.y - cy * ${GY};
  // Same bounds as convert(): cell edges rounded, region k starts at ceil(k * size / count).
  int cx0 = int(round(float(cx) * cell.x)), cw = int(round(float(cx + 1) * cell.x)) - cx0;
  int cy0 = int(round(float(cy) * cell.y)), ch = int(round(float(cy + 1) * cell.y)) - cy0;
  int x0 = cx0 + (rx * cw + ${GX - 1}) / ${GX}, x1 = cx0 + ((rx + 1) * cw + ${GX - 1}) / ${GX};
  int y0 = cy0 + (ry * ch + ${GY - 1}) / ${GY}, y1 = cy0 + ((ry + 1) * ch + ${GY - 1}) / ${GY};
  vec4 s = vec4(0);
  for (int y = y0; y < y1; y++) for (int x = x0; x < x1; x++) {
    vec3 c = texelFetch(src, ivec2(x, y), 0).rgb;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    s += vec4(c * l, l);
  }
  float n = float(cw * ch) / ${GX * GY}.0; // convert() divides by the mean region size
  o = s / n;
}`;

const MATCH = `#version 300 es
precision highp float;
uniform sampler2D reg; uniform vec4 vecs[${N * 3}];
out vec4 o;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  float v[12]; float m = 0.0, tl = 0.0; vec3 col = vec3(0);
  for (int k = 0; k < 12; k++) {
    vec4 t = texelFetch(reg, ivec2(c.x * ${GX} + k % ${GX}, c.y * ${GY} + k / ${GX}), 0);
    v[k] = t.a; m = max(m, t.a); tl += t.a; col += t.rgb;
  }
  if (tl == 0.0) { o = vec4(0); return; }
  for (int k = 0; k < 12; k++) { float r = v[k] / m; v[k] = r * r * m; }
  float bd = 1e9; int bi = 0;
  for (int g = 0; g < ${N}; g++) {
    vec4 a = vecs[g * 3], b = vecs[g * 3 + 1], e = vecs[g * 3 + 2];
    vec4 d0 = vec4(v[0], v[1], v[2], v[3]) - a, d1 = vec4(v[4], v[5], v[6], v[7]) - b, d2 = vec4(v[8], v[9], v[10], v[11]) - e;
    float d = dot(d0, d0) + dot(d1, d1) + dot(d2, d2);
    if (d < bd) { bd = d; bi = g; }
  }
  o = vec4(col / tl, float(bi) / 255.0);
}`;

const DRAW = `#version 300 es
precision highp float;
uniform sampler2D cells, glyphs; uniform vec2 cell, size; uniform float n;
out vec4 o;
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y); // top-left origin
  vec2 ci = floor(p / cell);
  vec4 c = texelFetch(cells, ivec2(ci), 0);
  float g = floor(c.a * 255.0 + 0.5);
  vec2 uv = (vec2(g, 0.0) + (p - ci * cell) / cell) / vec2(n, 1.0);
  o = vec4(c.rgb * texture(glyphs, uv).a, 1.0);
}`;

export type AsciiGl = ReturnType<typeof createAsciiGl>;

export const createAsciiGl = (gl: WebGL2RenderingContext, W: number, H: number, cols: number, rows: number, sw = W, sh = H) => {
  const float = !!gl.getExtension("EXT_color_buffer_float");
  const program = (fs: string) => {
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
    return p;
  };
  const texture = (w: number, h: number, hdr: boolean) => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, hdr && float ? gl.RGBA16F : gl.RGBA8, w, h);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, fb, w, h };
  };

  const pRegions = program(REGIONS), pMatch = program(MATCH), pDraw = program(DRAW);
  const regions = texture(cols * GX, rows * GY, true), cells = texture(cols, rows, false);
  const src = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, src);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, sw, sh);

  // Glyph texture: one cell per glyph, white on transparent, same font as the CPU path.
  const cw = W / cols, ch = H / rows;
  const atlas = new OffscreenCanvas(Math.ceil(cw) * N, Math.ceil(ch));
  const a = atlas.getContext("2d")!;
  a.font = `bold ${ch * 0.85}px monospace`; a.textAlign = "center"; a.textBaseline = "middle"; a.fillStyle = "#fff";
  ATLAS.forEach(([g], i) => a.fillText(g, (i + 0.5) * Math.ceil(cw), Math.ceil(ch) / 2));
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  const glyphs = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, glyphs);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);

  gl.useProgram(pMatch);
  gl.uniform4fv(gl.getUniformLocation(pMatch, "vecs"), new Float32Array(ATLAS.flatMap(([, v]) => v)));
  gl.useProgram(pRegions);
  gl.uniform2f(gl.getUniformLocation(pRegions, "cell"), sw / cols, sh / rows);
  gl.useProgram(pDraw);
  gl.uniform2f(gl.getUniformLocation(pDraw, "cell"), cw, ch);
  gl.uniform2f(gl.getUniformLocation(pDraw, "size"), W, H);
  gl.uniform1f(gl.getUniformLocation(pDraw, "n"), N);
  gl.uniform1i(gl.getUniformLocation(pDraw, "cells"), 0);
  gl.uniform1i(gl.getUniformLocation(pDraw, "glyphs"), 1);

  const pass = (p: WebGLProgram, fb: WebGLFramebuffer | null, w: number, h: number, ...tex: WebGLTexture[]) => {
    gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, w, h);
    tex.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  /** Draw the ASCII frame. upload() fills the bound TEXTURE_2D with the scene. */
  const draw = (upload: () => void) => {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    upload();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    pass(pRegions, regions.fb, regions.w, regions.h, src);
    pass(pMatch, cells.fb, cols, rows, regions.t);
    pass(pDraw, null, W, H, cells.t, glyphs);
  };
  /** Glyph index per cell of the last frame, row-major. For tests. */
  const cellGlyphs = () => {
    const out = new Uint8Array(cols * rows * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, cells.fb);
    gl.readPixels(0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return out.filter((_, i) => i % 4 === 3);
  };
  return Object.assign(draw, { cellGlyphs });
};
