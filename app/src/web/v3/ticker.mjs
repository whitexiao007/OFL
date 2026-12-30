// Assumptions: pause accounts time only through the last take; its final partial interval is uncharged.
const finite = (n, name, allowZero = true) => {
  if (typeof n !== 'number' || !Number.isFinite(n) || (allowZero ? n < 0 : n <= 0))
    throw new RangeError(name + ' must be finite and ' + (allowZero ? 'nonnegative' : 'positive'));
};

export function ticker({maxBatch = 90, maxDebt = 500, quantum = 1} = {}) {
  finite(maxBatch, 'maxBatch'); finite(maxDebt, 'maxDebt'); finite(quantum, 'quantum', false);
  const cap = Math.floor(maxBatch / quantum);
  if (maxBatch < quantum || maxDebt < quantum || !Number.isSafeInteger(cap))
    throw new RangeError('batch/debt limits must cover quantum and cap must be a safe integer');
  let running = false, last = 0, bank = 0, steps = 0, dropped = 0, elapsed = 0;
  const stamp = n => finite(n, 'timestamp');
  return {
    resume(now) {
      stamp(now);
      if (running) return;
      running = true; last = Math.max(last, now);
    },
    pause() { running = false; },
    reset() { running = false; last = bank = steps = dropped = elapsed = 0; },
    take(now) {
      stamp(now);
      if (!running) return 0;
      if (now > last) { bank += now - last; elapsed += now - last; last = now; }
      if (bank > maxDebt) { dropped += bank - maxDebt; bank = maxDebt; }
      const n = Math.min(cap, Math.floor(bank / quantum + 1e-12));
      bank -= n * quantum;
      if (Math.abs(bank) < 1e-12) bank = 0;
      steps += n;
      return n;
    },
    info() { return {running, steps, debt: bank, dropped, elapsed}; }
  };
}

// One sample at a control edge must close the old button state first.
// Reuse the same timestamp and bounded debt, so any catch-up covers past
// time only. The animation loop continues taking just one batch per callback.
export function atControlEdge(clock,now) {
  let ticks=0, n
  do {
    n=clock.take(now)
    ticks+=n
  } while(n>0 && clock.info().debt>=1-1e-12 && ticks<850)
  if(ticks>850 || (clock.info().running && clock.info().debt>=1))throw Error('unexpected control clock limit')
  return ticks
}

export function selfTest() {
  {
    const c=ticker({maxBatch:125,maxDebt:850})
    c.resume(1000)
    if(c.take(1010.75)!==10||atControlEdge(c,1800.5)!==790||
       atControlEdge(c,2160.5)!==360||c.take(2160.5)!==0||c.info().steps!==1160)
      throw Error('retroactive input')
    if(atControlEdge(c,3160.5)!==850||Math.abs(c.info().dropped-150.5)>1e-7)throw Error('unbounded debt')
    c.pause()
    if(atControlEdge(c,10000)!==0)throw Error('input while paused')
  }
  const ok = (v, m) => { if (!v) throw new Error(m); };
  const near = (a, b, m) => ok(Math.abs(a - b) < 1e-8, m);
  const bad = f => { let threw = false; try { f(); } catch { threw = true; } ok(threw, 'expected throw'); };
  const conserved = (t, q = 1) => { const i = t.info(); near(i.steps * q + i.debt + i.dropped, i.elapsed, 'conservation'); };

  // Interleaved timer/frame, batch cap, repeated timestamp, debt and drop edge case.
  let t = ticker({maxBatch: 10, maxDebt: 30, quantum: 2});
  t.resume(100);
  ok(t.take(125) === 5 && t.take(125) === 5 && t.take(125) === 2 && t.take(125) === 0, 'batching');
  t.resume(999); // already running: idempotent, so 999 is not a fresh anchor
  ok(t.take(999) === 5 && t.info().dropped === 845, 'resume while running');
  t.pause(); t.resume(1000);
  ok(t.take(1000) === 5 && t.info().debt === 10 && t.info().elapsed === 899, 'paused resume anchor');
  conserved(t, 2);
  t = ticker({maxBatch: 5, maxDebt: 10, quantum: 1});
  t.resume(0); ok(t.take(100) === 5, 'drop batch');
  let i = t.info(); ok(i.dropped === 90 && i.debt === 5, 'drop values');
  near(i.steps + i.debt + i.dropped, i.elapsed, 'drop conservation');
  ok(t.take(50) === 5 && t.take(50) === 0, 'backward clamp and debt only');

  // Jitter and consecutive sub-quantum requests.
  t = ticker(); t.resume(0);
  ok(t.take(0.4) === 0 && t.take(0.8) === 0 && t.take(1.2) === 1, 'fractional carry');
  for (let n = 2; n < 40; n++) { t.take(n * 0.37 + ((n % 3) * 0.11)); t.take(n); }
  ok(Number.isInteger(t.info().steps) && t.info().debt >= 0, 'jitter integers');

  // Pause preserves debt, drained by repeated same-timestamp takes within batch cap.
  t = ticker({maxBatch: 3}); t.resume(10); ok(t.take(20) === 3, 'initial batch');
  t.pause(); ok(!t.info().running && t.take(10000) === 0, 'paused take');
  t.resume(1e9);
  ok(t.take(1e9) === 3 && t.take(1e9) === 3 && t.take(1e9) === 1 && t.take(1e9) === 0, 'pause debt');
  ok(t.info().elapsed === 10, 'suspension uncharged');

  // Stalled first frame and long suspend charge only post-resume deltas.
  t = ticker(); t.resume(50); ok(t.take(50) === 0 && t.take(50) === 0 && t.take(65) === 15, 'stalled');
  t.pause(); t.resume(1e12); ok(t.take(1e12 + 7) === 7, 'long suspend');
  // Reset clears everything and leaves paused.
  t.reset(); i = t.info();
  ok(!i.running && i.steps === 0 && i.debt === 0 && i.dropped === 0 && i.elapsed === 0 && t.take(9) === 0, 'reset');
  t.resume(20); ok(t.take(23) === 3, 'restart');

  for (const cfg of [{quantum: 0}, {quantum: -1}, {quantum: NaN}, {maxBatch: -1}, {maxBatch: Infinity},
    {maxDebt: NaN}, {maxBatch: 0.5}, {maxDebt: 0.5}, {maxBatch: 1e20}]) bad(() => ticker(cfg));
  t = ticker(); for (const x of [NaN, Infinity, -1]) { bad(() => t.take(x)); bad(() => t.resume(x)); }
  conserved(t);
  return true;
}
