// Apply screened predictions only on the next simulated decision boundary.
const IDS = new Set(['original', 'mild', 'track', 'strong']), EPS = 1e-9, OWN = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const bt = k => +(0.4 + 0.4 * k).toFixed(6);
export function makeDirector(control, send) {
  if (!control || typeof send !== 'function' || !control.models || typeof control.path?.error !== 'function' ||
      [...IDS].some(id => typeof control.models[id]?.advance !== 'function')) throw new TypeError('Unsupported API');
  const M = control.models;
  let enabled = false, policy = 'track', manual = false, requested = 0, applied = 0, missed = 0, latest = null, error = null;
  let seq = 0, lastT = null, nextIndex = 0, pending = null, incoming = null, respondedCycle = -1, rested = false;
  const expected = new Set();
  const invalidate = () => { incoming = null; expected.clear(); if (pending) pending.dead = true; };
  const skipPast = t => { while (nextIndex < 16 && bt(nextIndex) < t - EPS) nextIndex++; };
  const hasManual = keys => Object.values(keys).some(v => v === true || (typeof v === 'number' && v !== 0));
  const choose = () => manual || !enabled || rested || lastT === null || lastT < 0.4 - EPS ? 'original' : policy;
  function request(car, t, k) {
    if (pending) return;
    const token = { seq: ++seq, at: t, index: k, applyAt: bt(k + 1), dead: false };
    try { send({ type: 'forecast', seq: token.seq, at: t, body: car, last: policy }); pending = token; expected.add(k); requested++; } catch {}
  }
  function advance(car, h, keys = {}) {
    const t = car.s?.t;
    if (typeof t !== 'number' || !Number.isFinite(t) || t < 0 || t > 6.5) throw new TypeError('Invalid simulation time');
    if (lastT !== null && t < lastT - EPS) throw new Error('Simulation time reversed without reset');
    lastT = Math.max(lastT ?? t, t);
    if (car.rested) rested = true;
    manual = hasManual(keys);
    if (manual || rested) { invalidate(); policy = 'track'; latest = null; }
    if (!enabled || manual || rested) skipPast(t);
    else {
      while (nextIndex < 10 && bt(nextIndex) <= t + EPS) {
        const k = nextIndex++;
        const d = incoming && incoming.index === k - 1 ? incoming.d : null;
        incoming = null;
        if (d && d.choice.pass) { policy = d.choice.id; applied++; } else policy = 'track';
        if (expected.delete(k - 1) && respondedCycle !== k - 1) missed++;
        if (pending) pending.dead = true;
        if (t < 3.85 && t < bt(k+1) - EPS) request(car, t, k);
      }
    }
    if (enabled) {
      const dp = control.path.error(car.s, car.roll).dp;
      error = Math.hypot(dp[0], dp[1], dp[2]);
    } else error = null;
    return M[choose()].advance(car, h, keys);
  }
  function valid(d, at) {
    if (!d || d.type !== 'preview' || d.at !== at || !Number.isFinite(d.at) || !d.choice || !d.decision ||
        !IDS.has(d.choice.id) || typeof d.choice.pass !== 'boolean' || d.decision.id !== d.choice.id) return false;
    const c = d.decision.contact, z = d.decision.vz;
    if ((c === null) !== (z === null) || (c !== null && (!Number.isFinite(c) || !Number.isFinite(z) || c < at))) return false;
    if (!Number.isFinite(d.ms) || d.ms < 0 || !Array.isArray(d.line) || d.line.length < 2 || d.line.length > 190) return false;
    let prev = -Infinity;
    for (let i = 0; i < d.line.length; i++) {
      if (!OWN(d.line, i)) return false;
      const p = d.line[i];
      if (!Array.isArray(p) || p.length !== 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) ||
          p[0] <= prev || p[0] < at - 1e-8 || p[0] > 6.4) return false;
      prev = p[0];
    }
    return true;
  }
  function receive(d) {
    const tok = pending;
    if (!tok || !d || d.seq !== tok.seq || d.at !== tok.at) return false;
    if (tok.dead || (lastT !== null && lastT >= tok.applyAt - EPS)) { pending = null; return false; }
    if (!valid(d, tok.at)) return false;
    pending = null; incoming = { index: tok.index, d }; respondedCycle = tok.index; latest = d;
    return true;
  }
  function reset() {
    invalidate(); policy = 'track'; manual = false; requested = applied = missed = 0; latest = error = null;
    lastT = null; nextIndex = 0; respondedCycle = -1; rested = false;
  }
  function enable(value) {
    const next = Boolean(value);
    if (next !== enabled) {
      enabled = next; manual = false; policy = 'track'; latest = null; invalidate();
      if (enabled && lastT !== null) skipPast(lastT);
    }
  }
  const state = () => ({ enabled, policy, manual, requested, applied, missed, latest, error });
  return { advance, reset, receive, state, enable };
}
export function selfTest() {
  const assert = c => { if (!c) throw new Error('selfTest failed'); }, out = {}, calls = [];
  const models = Object.fromEntries(['original', 'mild', 'track', 'strong'].map(id => [id, {
    advance(car, h, keys) { calls.push([id, keys]); return out[id] || (out[id] = { id }); }
  }]));
  const sent = [], director = makeDirector({ models, path: { error: () => ({ dp: [3, 4, 0] }) } }, m => sent.push(m));
  const car = t => ({ s: { t, p: [0, 0, 0] }, roll: 0, rested: false }), keys = { thrust: 0 };
  const reply = (s, at, id = 'strong', pass = true) => ({ type: 'preview', seq: s, at, choice: { id, pass },
    decision: { id, contact: at + 1, vz: -1 }, ms: 1, line: [[at, 0], [at + 0.4, 1]] });
  assert(director.state().enabled === false && director.advance(car(0.3), 0.01, keys) === out.original);
  director.enable(true);
  assert(director.advance(car(0.39), 0.01, keys) === out.original && sent.length === 0);
  assert(director.advance(car(0.4), 0.01, keys) === out.track && sent.length === 1 && calls.at(-1)[1] === keys);
  assert(director.receive(reply(1, 0.4)) === true && director.advance(car(0.5), 0.01) === out.track);
  assert(director.advance(car(0.8), 0.01) === out.strong && sent.length === 2 && director.state().applied === 1);
  assert(director.state().error === 5 && director.receive(reply(2, 0.8, 'strong', false)) === true);
  assert(director.advance(car(1.2), 0.01) === out.track && director.state().missed === 0 && director.state().latest.choice.pass === false);
  assert(director.receive(reply(sent.at(-1).seq, 1.2)));
  assert(director.advance(car(1.3), 0.01, { roll: -0.2 }) === out.original && director.state().manual && director.state().policy === 'track');
  assert(director.state().latest === null);
  assert(director.advance(car(1.6), 0.01) === out.track);
  const before = sent.length, seqBefore = sent.at(-1).seq;
  director.advance(car(2.0), 0.01);
  assert(sent.length === before && director.state().policy === 'track' && director.receive(reply(seqBefore, 1.6)) === false);
  director.advance(car(2.4), 0.01);
  const bad = reply(sent.at(-1).seq, 2.4, 'mild'); bad.line = [[2.4, 0], [2.4, 1]];
  assert(director.receive(bad) === false && director.receive(reply(bad.seq, 2.4, 'mild')) === true);
  director.advance(car(2.8), 0.01);
  assert(director.state().policy === 'mild');
  const tok = sent.at(-1), sparse = reply(tok.seq, tok.at, 'strong');
  sparse.line = [[tok.at, 0], [tok.at + 0.4, 1]]; delete sparse.line[1];
  assert(director.receive(sparse) === false && director.receive(reply(tok.seq, tok.at, 'strong')) === true);
  const old = sent.at(-1);
  director.enable(false);
  assert(director.advance(car(2.9), 0.01, keys) === out.original && director.state().error === null);
  director.enable(true);
  assert(director.state().policy === 'track' && director.state().latest === null && director.receive(reply(old.seq, 2.8)) === false);
  const maxSeq = sent.at(-1).seq;
  director.reset();
  assert(director.state().enabled && director.state().requested === 0 && director.state().latest === null && director.state().missed === 0);
  director.advance(car(0.4), 0.01);
  assert(sent.at(-1).seq > maxSeq);
  let threw = false; try { director.advance(car(0.1), 0.01); } catch { threw = true; }
  assert(threw);
  threw = false; try { director.advance(car(6.6), 0.01); } catch { threw = true; }
  assert(threw);
  threw = false; try { makeDirector({}, send => send); } catch { threw = true; }
  assert(threw);
  const sent2 = [], d2 = makeDirector({ models, path: { error: () => ({ dp: [0, 0, 0] }) } }, m => sent2.push(m));
  d2.enable(true); d2.advance(car(0.4), 0.01);
  d2.receive(reply(sent2[0].seq, 0.4));
  for (const t of [0.8, 1.2, 1.6, 2, 2.4, 2.8]) {
    d2.advance(car(t), 0.01); const m = sent2.at(-1);
    assert(m.at === t && d2.receive(reply(m.seq, t, 'track')));
  }
  d2.advance(car(3.2), 0.01);
  let m = sent2.at(-1);
  assert(m.at === 3.2 && d2.receive(reply(m.seq, 3.2, 'mild')));
  assert(d2.advance(car(3.6), 0.01) === out.mild);
  m = sent2.at(-1);
  assert(m.at === 3.6 && d2.receive(reply(m.seq, 3.6, 'strong')));
  const n = sent2.length;
  assert(d2.advance(car(3.9), 0.01) === out.mild && d2.advance(car(4), 0.01) === out.strong && d2.advance(car(4.4), 0.01) === out.strong);
  assert(sent2.length === n && d2.state().policy === 'strong');
  return true;
}
