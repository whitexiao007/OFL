export function ledgerLookup(series, entries) {
  if (!Array.isArray(series) || series.length < 2 || !Array.isArray(entries)) {
    throw new Error('invalid ledger input');
  }
  const DT = 0.0005, s = series.slice();
  for (let i = 0; i < s.length; i++) {
    if (typeof s[i] !== 'number' || !isFinite(s[i]) || s[i] < 0) {
      throw new Error('invalid series value');
    }
    if (i === 0 && s[i] !== 0) throw new Error('series must start at zero');
    if (i > 0 && s[i] < s[i - 1]) throw new Error('series must be monotonic');
  }
  const maxT = (s.length - 1) * DT, map = Object.create(null);
  for (let k = 0; k < entries.length; k++) {
    const e = entries[k];
    if (!e || typeof e.name !== 'string' || e.name.length === 0 ||
        Object.prototype.hasOwnProperty.call(map, e.name) ||
        typeof e.hash !== 'string' || !/^[0-9a-f]{64}$/.test(e.hash)) {
      throw new Error('invalid or duplicate entry');
    }
    const a = e.start, b = e.end;
    if (typeof a !== 'number' || typeof b !== 'number' || !isFinite(a) || !isFinite(b) ||
        a < 0 || a >= b || b > maxT + 1e-8 ||
        Math.abs(a - Math.round(a / DT) * DT) > 1e-8 ||
        Math.abs(b - Math.round(b / DT) * DT) > 1e-8) {
      throw new Error('invalid entry range');
    }
    const sa = Math.round(a / DT) * DT, sb = Math.round(b / DT) * DT;
    if (sa < 0 || sb > maxT || sa >= sb) throw new Error('collapsed entry range');
    map[e.name] = { hash: e.hash, a: sa, b: sb };
  }
  return function (name, hash, t) {
    const r = typeof name === 'string' ? map[name] : null;
    if (!r || r.hash !== hash || typeof t !== 'number' || !isFinite(t)) return null;
    if (t < r.a) {
      if (r.a - t > 1e-7) return null;
      t = r.a;
    } else if (t > r.b) {
      if (t - r.b > 1e-7) return null;
      t = r.b;
    }
    if (t === r.a) return s[Math.round(r.a / DT)];
    if (t === r.b) return s[Math.round(r.b / DT)];
    const u = t / DT, i = Math.min(Math.floor(u), s.length - 2);
    return s[i] + (s[i + 1] - s[i]) * (u - i);
  };
}

export function ledgerSelfTest() {
  const a = function (c) { if (!c) throw new Error('self-test failed'); };
  const bad = function (f) { try { f(); } catch (e) { return true; } return false; };
  const h = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const good = function () { return [0, 1, 2, 4, 8, 16, 32]; };
  const raw = good();
  const meta = [{ name: 'a', hash: h, start: 0, end: 0.003 },
                { name: 'b', hash: h, start: 0.001, end: 0.003 },
                { name: '__proto__', hash: h, start: 0, end: 0.001 },
                { name: 'c', hash: h, start: 0, end: 0.003 + 6e-9 }];
  const f = ledgerLookup(raw, meta);
  a(Math.abs(f('a', h, 0.00025) - 0.5) < 1e-12);
  a(f('a', h, 0) === 0 && f('a', h, 0.003) === 32 && f('b', h, 0.001) === 2);
  a(f('__proto__', h, 0.0005) === 1 && f('c', h, 0.003 + 3e-9) === 32);
  a(Math.abs(f('a', h, 0.0015 + 1e-10) - 4) < 1e-6);
  a(f('a', h, 0.003 + 5e-8) === 32 && f('a', h, -5e-8) === 0);
  a(f('a', 'x', 0.001) === null && f('c', h, 0.001) !== null && f('z', h, 0.001) === null);
  a(f('a', h, NaN) === null && f('a', h, Infinity) === null);
  a(f('a', h, -0.000001) === null && f('a', h, 0.004) === null);
  raw[1] = 999; meta[0].start = 0.002; meta[0].hash = 'bad';
  a(Math.abs(f('a', h, 0.00025) - 0.5) < 1e-12);
  a(bad(function () { ledgerLookup(good(), [{ name: 'x', hash: h, start: 0, end: 0.001 },
                                           { name: 'x', hash: h, start: 0, end: 0.001 }]); }));
  a(bad(function () { ledgerLookup(good(), [{ name: 'x', hash: h, start: 0.002, end: 0.001 }]); }));
  a(bad(function () { ledgerLookup(good(), [{ name: 'x', hash: h, start: -0.001, end: 0.001 }]); }));
  a(bad(function () { ledgerLookup(good(), [{ name: 'x', hash: h, start: 0, end: 0.0035 }]); }));
  a(bad(function () { ledgerLookup(good(), [{ name: 'x', hash: h, start: 0, end: 0.003 + 2e-8 }]); }));
  a(bad(function () { ledgerLookup(good(), [{ name: 'x', hash: h, start: 0.0005, end: 0.0005 + 1e-9 }]); }));
  a(bad(function () { ledgerLookup(good(), [{ name: 'x', hash: h, start: 0.00001, end: 0.001 }]); }));
  a(bad(function () { ledgerLookup(good(), [{ name: 'x', hash: h, start: NaN, end: 0.001 }]); }));
  a(bad(function () { ledgerLookup([0, -1], []); }));
  a(bad(function () { ledgerLookup([0, 2, 1], []); }));
  a(bad(function () { ledgerLookup([0, Infinity], []); }));
  return true;
}
