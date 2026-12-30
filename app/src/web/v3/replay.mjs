const EVENT_KEYS = { release: 'lift', turn: 'inversion', land: 'contact' }

export function makeReplay(host, put, element) {
  let meta = { first: 0, last: 0, truckX: null }
  let loads = true
  const fixed = (value, places) => {
    const text = value.toFixed(places)
    return text.startsWith('-') && Number(text) === 0 ? text.slice(1) : text
  }
  const conditions = ['Launch · external air', 'Free air · external supply', 'Landing · external air']
  return {
    set(nextMeta) {
      meta = { ...nextMeta }
      loads = true
      host.clear()
    },
    sync() {
      element('motion-force').setAttribute('aria-pressed', String(loads))
      put('headline', 'Flight')
      put('source', 'OpenFOAM replay')
      put('fieldMethod', 'External air supply is assumed. The wireframe shows the display body. The longitudinal section and instantaneous 3D streamlines rotate with the car. Air velocity is relative to vehicle translation, with no rotational subtraction. The nearest field within each stage is held. Dark gaps mark the body or missing samples. Streamline colors use the same speed scale as the section. Wider strokes identify the start of jet paths. Open Slice to choose center, left or right jets, show forces or change speed. Red starts at 140 m/s in Flow and 320 m/s in Jet. Positive offset is left. Drag to orbit and scroll or pinch to zoom. The recorded motion joins separate road and free-air calculations at matching vehicle states. The flow restarts at each change of mesh. Poses interpolate between 2 ms samples. Forces hold the last sample. Pilot from here transfers the closest pose, rates, velocities and outlet speeds to the live reduced model.')
      put('rateTitle', 'Speed')
      put('rateUnit', 'm/s')
      put('turnTitle', 'Roll')
      put('turnUnit', '°')
    },
    ui(s) {
      if (![0, 1, 2].includes(s.domain)) throw new Error('Unknown domain')
      put('seconds', fixed(s.t, 2))
      put('rise', fixed(s.p[2] - 0.55, 2))
      put('turn', fixed(Math.round(s.roll), 0))
      put('speed', fixed(Math.hypot(...s.v), 1))
      put('fz', fixed(s.airWorld[2] / 1000, 1))
      put('condition', conditions[s.domain])
      put('legend', loads ? 'Mint air · Amber weight · Orange tires' : 'Drag to orbit · Pinch or scroll to zoom')
      host.draw(s, loads)
    },
    change(key) {
      if (key === 'force') {
        loads = !loads
        return null
      }
      if (!Object.hasOwn(EVENT_KEYS, key)) throw new Error('Unknown replay key')
      const value = meta[EVENT_KEYS[key]]
      if (value === null) return null
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('Nonfinite event')
      return Math.min(meta.last, Math.max(meta.first, value))
    },
    status() {
      return { loads }
    }
  }
}

export function selfTest() {
  const labels = new Map()
  const attrs = new Map()
  const draws = []
  let clears = 0
  const host = { clear() { clears++ }, draw(...args) { draws.push(args) } }
  const replay = makeReplay(host, (id, text) => labels.set(id, text), (id) => ({
    setAttribute(name, value) { attrs.set(`${id}:${name}`, value) }
  }))
  const ok = (condition) => { if (!condition) throw new Error('selfTest failed') }
  const throws = (fn) => { try { fn() } catch { return true } return false }
  const meta = { first: 2, last: 5, inversion: -1, contact: 9, lift: null, truckX: 4, n: 3 }
  replay.set(meta)
  meta.truckX = null
  ok(replay.change('release') === null && replay.change('land') === 5)
  ok(clears === 1 && replay.status().loads && replay.change('turn') === 2)
  replay.change('force')
  replay.ui({ t: 0, p: [0, 0, 0.55], roll: 0, v: [3, 4, 0], airWorld: [0, 0, 0], domain: 1 })
  replay.sync()
  ok(attrs.get('motion-force:aria-pressed') === 'false' && draws.length === 1)
  ok(!replay.status().loads && !draws[0][1] && draws[0].length===2)
  replay.change('force')
  replay.ui({ t: -0.0001, p: [0, 0, 0.549], roll: -0.2, v: [0.3, 0.4, 0], airWorld: [0, 0, -4], domain: 0 })
  ok(replay.status().loads && draws[1][1] && labels.get('seconds') === '0.00')
  ok(labels.get('rise') === '0.00' && labels.get('turn') === '0' && labels.get('fz') === '0.0')
  ok(labels.get('legend') === 'Mint air · Amber weight · Orange tires')
  replay.sync()
  ok(attrs.get('motion-force:aria-pressed') === 'true' && labels.get('turnUnit') === '°')
  replay.set({ first: 0, last: 1, inversion: 0.5, contact: 0.5, lift: Infinity, truckX: null })
  ok(replay.status().loads)
  ok(throws(() => replay.change('release')) && throws(() => replay.change('bad')))
  ok(throws(() => replay.ui({ t: 0, p: [0, 0, 0], roll: 0, v: [0], airWorld: [0, 0, 0], domain: 7 })))
  return true
}
