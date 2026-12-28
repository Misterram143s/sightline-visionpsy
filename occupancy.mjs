// Finds which grid cells contain something, using only pixels: downscale the screenshot to 80x50
// greyscale (one block per 16x16 screen pixels) and keep cells whose blocks vary.
import { execFileSync } from 'node:child_process';
const W = 80, H = 50, CW = 160, CH = 160;
export function occupiedCells(pngPath, { threshold = 10 } = {}) {
  const buf = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', pngPath, '-vf', `scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 24 });
  const cells = [];
  for (let col = 0; col < 8; col++) for (let row = 0; row < 5; row++) {
    let n = 0, sum = 0, sum2 = 0;
    for (let y = row * 10; y < row * 10 + 10; y++) for (let x = col * 10; x < col * 10 + 10; x++) {
      const v = buf[y * W + x]; n++; sum += v; sum2 += v * v;
    }
    const mean = sum / n;
    const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
    if (std > threshold) cells.push(String.fromCharCode(65 + col) + (row + 1));
  }
  return cells;
}
