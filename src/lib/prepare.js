// Stretches contrast so glare and low light hurt less. Returns grayscale RGBA pixels.
export function prepareForOcr({ data, width, height }) {
  const out = new Uint8ClampedArray(data.length);
  let lo = 255;
  let hi = 0;
  const g = new Uint8Array(width * height);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) {
    g[i] = (data[j] * 77 + data[j + 1] * 151 + data[j + 2] * 28) >> 8;
  }
  const hist = new Uint32Array(256);
  g.forEach((v) => { hist[v]++; });
  let acc = 0;
  const cut = g.length * 0.01;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= cut) { lo = v; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= cut) { hi = v; break; } }
  const span = Math.max(40, hi - lo);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) {
    const v = Math.max(0, Math.min(255, ((g[i] - lo) * 255) / span));
    out[j] = out[j + 1] = out[j + 2] = v;
    out[j + 3] = 255;
  }
  return { data: out, width, height };
}

