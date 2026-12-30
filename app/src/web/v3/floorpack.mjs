// floorpack.mjs
export function unpackFloor(meta, buf) {
  const p = prepareFloor(meta, buf);
  for (const _ of decodeFloorSteps(p)) { /* consume synchronously */ }
  return p.out;
}

export async function unpackFloorSteps(meta, buf, progress) {
  const p = prepareFloor(meta, buf);
  for (const completed of decodeFloorSteps(p)) {
    await progress(completed, p.n);
  }
  return p.out;
}

function prepareFloor(meta, buf) {
  if (!meta || typeof meta !== 'object') throw new Error('invalid meta');
  const { w, h, n } = meta;
  for (const v of [w, h, n]) {
    if (!Number.isInteger(v) || v <= 0 || v > (1 << 20)) {
      throw new Error('unsafe dimensions');
    }
  }
  const cells = w * h;
  const bytes = (31 + 3 * cells) * 4 * n;
  const packedBytes = n * 124 + n * cells * 5;
  if (!Number.isSafeInteger(bytes) || bytes > 48 * 1024 * 1024 ||
      meta.bytes !== bytes) {
    throw new Error('invalid decoded length');
  }
  if (!(buf instanceof ArrayBuffer) || buf.byteLength !== packedBytes) {
    throw new Error('wrong packed length');
  }

  const out = new ArrayBuffer(bytes);
  return {
    out, n, cells,
    outBytes: new Uint8Array(out),
    inp: new Uint8Array(buf),
    view: new DataView(out),
    rowBytes: (31 + 3 * cells) * 4,
    base: n * 124,
    plane: n * cells
  };
}

function* decodeFloorSteps(p) {
  const { inp, outBytes, view, n, cells, rowBytes, base, plane } = p;
  const scLo = base, scHi = base + plane;
  const pcLo = base + 2 * plane, pcHi = base + 3 * plane;
  const tcBase = base + 4 * plane;
  const parts = n >= 8 ? 4 : 1;
  let start = 0;
  for (let k = 1; k <= parts; k++) {
    const end = Math.floor(k * n / parts);
    for (let r = start; r < end; r++) {
      const dstRow = r * rowBytes;
      outBytes.set(inp.subarray(r * 124, (r + 1) * 124), dstRow);
      for (let j = 0; j < cells; j++) {
        const i = r * cells + j;
        const sc = inp[scLo + i] | (inp[scHi + i] << 8);
        let pc = inp[pcLo + i] | (inp[pcHi + i] << 8);
        if (pc & 0x8000) pc -= 65536;
        const o = dstRow + 124 + j * 12;
        view.setFloat32(o, sc / 64, true);
        view.setFloat32(o + 4, pc * Math.abs(pc) / 64, true);
        view.setFloat32(o + 8, inp[tcBase + i] / 255, true);
      }
    }
    yield end;
    start = end;
  }
}
