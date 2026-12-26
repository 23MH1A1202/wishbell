// Material-style shape morphing: every shape is a radius function sampled at the same angles.
const N = 96, TAU = Math.PI * 2;
const polygon = (sides, round) => a => {
  const s = TAU / sides, t = ((a % s) + s) % s - s / 2;
  return (1 - round) * Math.cos(s / 2) / Math.cos(t) + round * (1 + Math.cos(s / 2)) / 2;
};
const scallop = (bumps, depth) => a => 1 - depth + depth * Math.cos(bumps * a);
const SHAPES = [scallop(9, .07), polygon(5, .35), scallop(4, .14), polygon(6, .3), scallop(12, .05), polygon(4, .4)];

function path(i, t, rot) {
  const a = SHAPES[i % SHAPES.length], b = SHAPES[(i + 1) % SHAPES.length];
  let d = '';
  for (let k = 0; k < N; k++) {
    const ang = (k / N) * TAU, r = 48 * (a(ang) * (1 - t) + b(ang) * t);
    d += `${k ? 'L' : 'M'}${(50 + r * Math.cos(ang + rot)).toFixed(2)} ${(50 + r * Math.sin(ang + rot)).toFixed(2)}`;
  }
  return d + 'Z';
}

const still = matchMedia('(prefers-reduced-motion: reduce)');
function frame(now) {
  const step = now / 1400, i = Math.floor(step), f = step - i;
  const t = f * f * (3 - 2 * f);
  const d = still.matches ? path(0, 0, 0) : path(i, t, now / 2600);
  document.querySelectorAll('.morph').forEach(el => el.setAttribute('d', d));
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
export const shape = (inner = '') => `<span class="shape"><svg viewBox="0 0 100 100" aria-hidden="true"><path class="morph" d="${path(0, 0, 0)}"/></svg><b>${inner}</b></span>`;
