export function makeQuality(software=false) {
  const tiers = [
    { tier: 'full', cap: 1.7, pixels: 2.3e6, shadows: true },
    { tier: 'balanced', cap: 1.25, pixels: 0.85e6, shadows: false },
    { tier: 'fast', cap: 0.85, pixels: 0.27e6, shadows: false },
  ];
  let level = software ? 2 : 0, intervals = [], slowTime = 0, goodTime = 0, paused = false;

  function clearCadence() {
    intervals = []; slowTime = 0; goodTime = 0;
  }
  function sample(seconds, playing) {
    if (!playing) { paused = true; clearCadence(); return; }
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 0.75) return;
    if (paused) { paused = false; clearCadence(); return; } // resume spike is not cadence
    intervals.push(seconds);
    if (intervals.length > 24) intervals.shift();
    const sorted = [...intervals].sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    // Robust median rejects isolated spikes for downgrades; 30 fps is acceptable.
    const target = median >= 1 / 6 - 1e-6 ? 2 : median >= 1 / 15 - 1e-6 ? 1 : 0;
    if (target > level) {
      slowTime += seconds; goodTime = 0;
      // Frame discretization overshoots nominal bounds, so trip slightly early.
      const limit = target === 2 ? 0.9 : 1.3;
      if (slowTime + 1e-9 >= limit) {
        level = target; // jump directly to the sustainable tier within the bound
        clearCadence();
      }
      return;
    }
    slowTime = 0;
    // Upgrade on 3s of actual good intervals, not the lagging 24-frame median.
    if (level > 0 && seconds <= 1 / 30 + 1e-6) {
      goodTime += seconds;
      if (goodTime + 1e-9 >= 3) { level--; goodTime = 0; } // one step per 3s prevents flapping
    } else goodTime = 0;
  }
  function settings(width, height, dpr, playing = true) {
    if (![width, height, dpr].every(x => Number.isFinite(x) && x > 0))
      throw new RangeError('width, height and dpr must be positive finite numbers');
    // Paused views are full-resolution without mutating the live-control tier.
    const spec = tiers[playing ? level : 0];
    const ratio = Math.min(dpr, spec.cap, Math.sqrt(spec.pixels / width / height));
    return { tier: spec.tier, ratio, shadows: spec.shadows };
  }
  function reset() { level = software ? 2 : 0; paused = false; clearCadence(); }
  return { sample, settings, reset };
}

export function selfTest() {
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const run = (q, dt, count, playing = true) => {
    for (let i = 0; i < count; i++) q.sample(dt, playing);
  };
  const checkPixels = (q, playing) => {
    const caps = { full: [1.7, 2.3e6], balanced: [1.25, 0.85e6], fast: [0.85, 0.27e6] };
    for (const [w, h, dpr] of [[3840, 2160, 2], [1920, 1080, 1], [777, 333, 1.5], [1, 1, 3]]) {
      const s = q.settings(w, h, dpr, playing);
      const [cap, pixels] = caps[s.tier];
      assert(s.ratio <= cap && w * h * s.ratio ** 2 <= pixels * (1 + 1e-12), 'pixel/DPR ceiling');
      assert(s.tier !== 'full' ? !s.shadows : s.shadows, 'shadow policy');
    }
  };
  let q = makeQuality();
  assert(q.settings(100, 100, 2).tier === 'full', 'starts full');
  q.sample(0.8, true); q.sample(NaN, true); q.sample(0, true); q.sample(-1, true);
  q.sample(Infinity, true); run(q, 1 / 60, 30);
  assert(q.settings(100, 100, 1).tier === 'full', 'spike and invalid dt skipped');

  // Interleaved 0.8s spikes must be ignored; without the >0.75s skip median/slowTime degrade.
  q = makeQuality();
  for (let i = 0; i < 40; i++) { q.sample(0.8, true); q.sample(1 / 60, true); }
  q.sample(0.7, true); q.sample(0.25, true); run(q, 1 / 60, 5);
  assert(q.settings(100, 100, 1).tier === 'full', 'no downgrade from spikes or skipped >0.75s dt');

  // Resume skip: skipping the edge leaves only 3 tracked 4fps frames (0.75s < 0.9s).
  q.sample(1, false); q.sample(0.25, true); run(q, 0.25, 3);
  assert(q.settings(100, 100, 1).tier === 'full', 'resume spike skipped (fails if resume skip removed)');

  q = makeQuality(); run(q, 0.25, 4); // 4 tracked 4fps frames = 1.0s <= 1.2s bound
  assert(q.settings(100, 100, 1).tier === 'fast', 'sustained 4fps downgrades to fast within 1.2s');
  checkPixels(q, true);

  q = makeQuality(); run(q, 1 / 15, 24);
  assert(q.settings(100, 100, 1).tier === 'balanced', '15fps bounded balanced tier');
  checkPixels(q, true);
  run(q, 1 / 15, 30);
  assert(q.settings(100, 100, 1).tier === 'balanced', '15fps hysteresis avoids fast tier');

  run(q, 1 / 30, 89);
  assert(q.settings(100, 100, 1).tier === 'balanced', 'upgrade requires full 3s');
  q.sample(1 / 30, true);
  assert(q.settings(100, 100, 1).tier === 'full', '30fps upgrades gradually after 3s despite median lag');
  run(q, 1 / 60, 60);
  assert(q.settings(100, 100, 1).tier === 'full', '60fps stable at full');

  q = makeQuality(); run(q, 1 / 15, 24);
  q.sample(10, false);
  assert(q.settings(100, 100, 2, false).tier === 'full', 'paused stills use full');
  assert(q.settings(100, 100, 2, false).ratio === 1.7, 'full DPR cap');
  assert(q.settings(100, 100, 1, true).tier === 'balanced', 'pause preserves live tier');
  q.sample(0.25, true); run(q, 1 / 60, 20); // first resumed frame skipped
  assert(q.settings(100, 100, 1, true).tier === 'balanced', 'resume edge frame skipped');

  q.reset();
  assert(q.settings(100, 100, 1).tier === 'full', 'reset restores full');
  for (const bad of [0, -1, NaN, Infinity]) {
    let threw = 0;
    try { q.settings(bad, 10, 1); } catch { threw = 1; }
    try { q.settings(10, bad, 1); } catch { threw += 2; }
    try { q.settings(10, 10, bad); } catch { threw += 4; }
    assert(threw === 7, 'invalid dimensions/dpr rejected');
  }
  checkPixels(q, true);
  return true;
}
