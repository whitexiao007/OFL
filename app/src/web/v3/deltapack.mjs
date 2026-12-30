const LIMIT = 32 * 1024 * 1024;

function layout(meta) {
  if (!meta || typeof meta !== "object") throw new Error("meta");
  const {width: w, height: h, offsets, frames} = meta;
  if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w <= 0 || h <= 0 || (w * h) % 2 === 0) throw new Error("dimensions");
  const s = 3 * w * h + 1;
  if (!Number.isSafeInteger(s) || !Array.isArray(offsets) || offsets.length !== 3 || !offsets.every(x => typeof x === "number" && Number.isFinite(x))) throw new Error("offsets");
  if (!Array.isArray(frames)) throw new Error("frames");
  let pos = 0, nv = 0;
  const spans = frames.map(f => {
    if (!f || f.offset !== pos || !Number.isSafeInteger(f.offset) || !Array.isArray(f.lengths)) throw new Error("offset alignment");
    let count = 0;
    for (const n of f.lengths) {
      if (!Number.isSafeInteger(n) || n < 0) throw new Error("count");
      count += n;
      if (!Number.isSafeInteger(count)) throw new Error("count overflow");
    }
    const start = pos;
    pos += s + 6 * count;
    nv += count;
    if (!Number.isSafeInteger(pos) || !Number.isSafeInteger(nv) || pos > LIMIT) throw new Error("size overflow");
    return [start, count];
  });
  return {s, size: pos, nv, spans};
}

export function restoreSections(meta, bytes) {
  const gen = decodeSteps(meta, bytes);
  let r = gen.next();
  while (!r.done) r = gen.next();
  return r.value;
}

// Single shared generator behind both exports: sync restoreSections drives it
// ignoring yields; async restoreSectionSteps awaits progress at each yield.
// Yields occur only between whole frames of the two existing phases, roughly
// every size/8 output bytes restored (spacing kept >= ~1/8 by catch-up), plus
// exactly one final yield at exactly 100% after all bytes are restored.
// done counts OUTPUT bytes restored so far. Allocates exactly one output
// buffer of `size`; input is read in place, no slicing copies.
function* decodeSteps(meta, bytes) {
  let input;
  if (bytes instanceof ArrayBuffer) input = new Uint8Array(bytes);
  else if (ArrayBuffer.isView(bytes)) input = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  else throw new Error("bytes");
  const {s, size, nv, spans} = layout(meta);
  if (input.byteLength !== size) throw new Error("packed size");
  const out = new ArrayBuffer(size);
  const dst = new Uint8Array(out);
  const view = new DataView(out);
  const fcount = spans.length;
  const total = size;
  const step = total / 8;
  let done = 0, nextAt = step;
  for (let t = 0; t < fcount; t++) {
    const start = spans[t][0];
    for (let j = 0; j < s; j++) dst[start + j] = (input[t * s + j] + (t ? dst[spans[t - 1][0] + j] : 0)) & 255;
    done += s;
    if (done > 0 && done < total && done >= nextAt) {
      do { nextAt += step; } while (done >= nextAt);
      yield {done, total};
    }
  }
  const base = fcount * s;
  let vx = 0, vy = 0, vz = 0, globalV = 0;
  for (let t = 0; t < fcount; t++) {
    const [start, count] = spans[t];
    let p = start + s;
    for (let i = 0; i < count; i++, globalV++) {
      vx = (vx + input[base + globalV] + 256 * input[base + nv + globalV]) & 65535;
      vy = (vy + input[base + 2 * nv + globalV] + 256 * input[base + 3 * nv + globalV]) & 65535;
      vz = (vz + input[base + 4 * nv + globalV] + 256 * input[base + 5 * nv + globalV]) & 65535;
      view.setInt16(p, vx, true); view.setInt16(p + 2, vy, true); view.setInt16(p + 4, vz, true);
      p += 6;
    }
    done += 6 * count;
    if (done > 0 && done < total && done >= nextAt) {
      do { nextAt += step; } while (done >= nextAt);
      yield {done, total};
    }
  }
  if (total > 0) yield {done: total, total};
  return out;
}

export async function restoreSectionSteps(meta, bytes, progress) {
  if (typeof progress !== "function") throw new Error("progress");
  const gen = decodeSteps(meta, bytes);
  let r = gen.next();
  while (!r.done) {
    await progress(r.value.done, r.value.total);
    r = gen.next();
  }
  return r.value;
}
