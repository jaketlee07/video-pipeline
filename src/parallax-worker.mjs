// Draws frames of a 3D photo for src/parallax.mjs, one frame per message. The
// photo and its depth come in shared memory, so every worker reads the same copy.
import { parentPort, workerData } from "node:worker_threads";

const { width: FW, height: FH } = workerData.frame;
const { W, H, oversize: K } = workerData;
const color = new Uint8Array(workerData.color);
const depth = new Float32Array(workerData.depth);

parentPort.on("message", ({ index, move }) => {
  const out = new Uint8Array(FW * FH * 3);
  draw(out, move);
  parentPort.postMessage({ index, buf: out.buffer }, [out.buffer]);
});

// A surface at depth d (0 farthest, 1 nearest) at point q of the photo (frame
// pixels from its centre) lands at s(d) * q + h(d), where s = sA + sB*d and
// h = hA + hB*d. Each output pixel steps d from near to far and stops at the
// first d whose photo point has a surface at least that near, so near things
// cover what's behind them.
function draw(out, { sA, sB, hAx, hBx, hAy, hBy, step }) {
  const cx = W / 2 - 0.5, cy = H / 2 - 0.5;
  for (let oy = 0; oy < FH; oy++) {
    const Y = oy + 0.5 - FH / 2;
    for (let ox = 0; ox < FW; ox++) {
      const X = ox + 0.5 - FW / 2;
      const s1 = sA + sB;
      const x1 = ((X - hAx - hBx) / s1) * K + cx, y1 = ((Y - hAy - hBy) / s1) * K + cy;
      const x0 = ((X - hAx) / sA) * K + cx, y0 = ((Y - hAy) / sA) * K + cy;
      // About one depth sample per pixel of the photo the line of sight crosses.
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
      let dPrev = 1, fPrev = depthAt(x1, y1) - 1, hit = 1;
      if (fPrev < 0) {
        hit = 0;
        for (let i = 1; i <= n; i++) {
          const d = 1 - i / n;
          const s = sA + sB * d;
          const f = depthAt(((X - hAx - hBx * d) / s) * K + cx, ((Y - hAy - hBy * d) / s) * K + cy) - d;
          if (f >= 0) {
            // Narrow down where the line of sight meets the surface between the two steps.
            let a = dPrev, fa = fPrev, b = d, fb = f;
            for (let k = 0; k < 3; k++) {
              const m = a + ((b - a) * fa) / (fa - fb);
              const sm = sA + sB * m;
              const fm = depthAt(((X - hAx - hBx * m) / sm) * K + cx, ((Y - hAy - hBy * m) / sm) * K + cy) - m;
              if (fm >= 0) { b = m; fb = fm; } else { a = m; fa = fm; }
              if (Math.abs(fm) < 1e-4) break;
            }
            hit = fa === fb ? b : a + ((b - a) * fa) / (fa - fb);
            break;
          }
          dPrev = d;
          fPrev = f;
        }
      }
      const s = sA + sB * hit;
      colorAt(out, (oy * FW + ox) * 3, ((X - hAx - hBx * hit) / s) * K + cx, ((Y - hAy - hBy * hit) / s) * K + cy);
    }
  }
}

function depthAt(x, y) {
  x = x < 0 ? 0 : x > W - 1 ? W - 1 : x;
  y = y < 0 ? 0 : y > H - 1 ? H - 1 : y;
  const x0 = x | 0, y0 = y | 0;
  const x1 = x0 < W - 1 ? x0 + 1 : x0, y1 = y0 < H - 1 ? y0 + 1 : y0;
  const fx = x - x0, fy = y - y0;
  const a = depth[y0 * W + x0] + (depth[y0 * W + x1] - depth[y0 * W + x0]) * fx;
  const b = depth[y1 * W + x0] + (depth[y1 * W + x1] - depth[y1 * W + x0]) * fx;
  return a + (b - a) * fy;
}

function colorAt(out, o, x, y) {
  x = x < 0 ? 0 : x > W - 1 ? W - 1 : x;
  y = y < 0 ? 0 : y > H - 1 ? H - 1 : y;
  const x0 = x | 0, y0 = y | 0;
  const x1 = x0 < W - 1 ? x0 + 1 : x0, y1 = y0 < H - 1 ? y0 + 1 : y0;
  const fx = x - x0, fy = y - y0;
  const i00 = (y0 * W + x0) * 3, i10 = (y0 * W + x1) * 3, i01 = (y1 * W + x0) * 3, i11 = (y1 * W + x1) * 3;
  for (let c = 0; c < 3; c++) {
    const a = color[i00 + c] + (color[i10 + c] - color[i00 + c]) * fx;
    const b = color[i01 + c] + (color[i11 + c] - color[i01 + c]) * fx;
    out[o + c] = a + (b - a) * fy + 0.5;
  }
}
