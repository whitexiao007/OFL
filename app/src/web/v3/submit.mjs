// submit.mjs — WebGL2 fence backpressure; at most one fence is retained.
export function makeGate(gl) {
  let pending = null, accepted = 0, skipped = 0, misses = 0;
  const supported = () => !!gl &&
    typeof gl.fenceSync === 'function' && typeof gl.clientWaitSync === 'function' &&
    gl.SYNC_GPU_COMMANDS_COMPLETE != null && gl.TIMEOUT_EXPIRED != null;
  const lost = () => typeof gl?.isContextLost === 'function' && gl.isContextLost();
  const drop = () => {
    const s = pending; pending = null;
    if (s) try { gl.deleteSync(s); } catch { /* context/driver already gone */ }
  };
  const allowMiss = () => { misses++; accepted++; return true; };

  function before(live = true) {
    if (!live) { drop(); accepted++; return true; } // pause/still discards backpressure
    if (!supported()) return (accepted++, true);    // ordinary rendering fallback
    if (lost()) { drop(); return allowMiss(); }
    if (!pending) { accepted++; return true; }
    let r;
    try { r = gl.clientWaitSync(pending, 0, 0); } // zero-timeout poll only
    catch { drop(); return allowMiss(); }
    if (r === gl.TIMEOUT_EXPIRED) { skipped++; return false; }
    if (r === gl.ALREADY_SIGNALED || r === gl.CONDITION_SATISFIED) {
      drop(); accepted++; return true;
    }
    drop(); return allowMiss(); // WAIT_FAILED or unexpected status: fail open
  }

  function after(live = true) {
    if (!live) { drop(); return; }
    drop(); // defensive: never replace/leak an unexpected older fence
    if (!supported() || lost()) return;
    try {
      const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (s) pending = s; else misses++; // store before flush so failure can delete it
      gl.flush(); // async submission flush only; never finish/wait
    } catch { drop(); misses++; }
  }

  function reset() { drop(); accepted = skipped = misses = 0; }
  function stats() { return { accepted, skipped, misses, pending: !!pending }; }
  return { before, after, reset, stats };
}

// Pure mock-GL tests; throws on failure and returns true on success.
export function selfTest() {
  const eq = (a, b, msg) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw Error(msg); };
  const mock = (over = {}) => {
    const m = {
      SYNC_GPU_COMMANDS_COMPLETE: 1, TIMEOUT_EXPIRED: 2, ALREADY_SIGNALED: 3,
      CONDITION_SATISFIED: 4, WAIT_FAILED: 5,
      result: 2, lost: false, next: 0, nullFence: false, throwsWait: false, throwsFlush: false,
      deleted: [], flushes: 0, created: 0, liveSyncs: new Set(),
      fenceSync() { m.created++; if (m.nullFence) return null; const s = { id: ++m.next }; m.liveSyncs.add(s); return s; },
      clientWaitSync() { if (m.throwsWait) throw Error('driver'); return m.result; },
      deleteSync(s) { m.liveSyncs.delete(s); m.deleted.push(s); },
      flush() { m.flushes++; if (m.throwsFlush) throw Error('flush'); },
      isContextLost() { return m.lost; },
      ...over,
    };
    return m;
  };

  // Two blocked frames, retained fence, then signal and deletion.
  let gl = mock(), g = makeGate(gl);
  eq(g.before(), true, 'initial allow'); g.after();
  eq(g.before(), false, 'block 1'); eq(g.before(), false, 'block 2');
  eq(g.stats(), { accepted: 1, skipped: 2, misses: 0, pending: true }, 'blocked stats');
  gl.result = gl.ALREADY_SIGNALED;
  eq(g.before(), true, 'signal allows'); eq(gl.liveSyncs.size, 0, 'old fence deleted'); g.after();

  // WAIT_FAILED and thrown poll fail open and discard the fence.
  gl.result = gl.WAIT_FAILED;
  eq(g.before(), true, 'WAIT_FAILED opens'); eq(g.stats().pending, false, 'WAIT_FAILED drops');
  eq(g.stats().misses, 1, 'WAIT_FAILED miss');
  gl.result = gl.TIMEOUT_EXPIRED; g.after(); gl.throwsWait = true;
  eq(g.before(), true, 'throw opens'); eq(g.stats().pending, false, 'throw drops'); gl.throwsWait = false;

  // A throwing flush still deletes the already-created fence and fails open.
  gl = mock({ throwsFlush: true }); g = makeGate(gl);
  g.after();
  eq(gl.liveSyncs.size, 0, 'flush throw deletes fence');
  eq(g.stats(), { accepted: 0, skipped: 0, misses: 1, pending: false }, 'flush throw stats');
  eq(g.before(), true, 'flush throw next frame allows');

  // Null fence does not block or remain pending.
  gl = mock({ nullFence: true }); g = makeGate(gl);
  eq(g.before(), true, 'null initial'); g.after();
  eq(g.stats(), { accepted: 1, skipped: 0, misses: 1, pending: false }, 'null fence stats');
  eq(g.before(), true, 'null next frame');

  // Pause discards pending work; after(false) creates nothing; reset clears all.
  gl = mock(); g = makeGate(gl); g.before(); g.after();
  eq(g.before(false), true, 'pause allows'); eq(g.stats().pending, false, 'pause drops');
  g.after(false); eq(gl.created, 1, 'after(false) no fence');
  g.before(); g.after(); g.reset();
  eq(g.stats(), { accepted: 0, skipped: 0, misses: 0, pending: false }, 'reset counters');
  eq(gl.liveSyncs.size, 0, 'reset deletes fence');

  // Context loss fails open; unsupported GL degrades without blocking.
  gl = mock(); g = makeGate(gl); g.before(); g.after(); gl.lost = true;
  eq(g.before(), true, 'lost opens'); eq(g.stats().pending, false, 'lost drops');
  eq(g.stats().misses, 1, 'lost miss');
  const bare = { flush() {} }; g = makeGate(bare);
  eq(g.before(), true, 'unsupported allow'); g.after(); eq(g.before(), true, 'still ordinary');
  return true;
}
