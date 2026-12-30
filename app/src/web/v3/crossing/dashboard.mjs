export function paintDashboard(ctx, samples, kg) {
  if (!Array.isArray(samples) || samples.length !== 320 ||
      typeof kg !== 'number' || !Number.isFinite(kg) || kg < 0) {
    throw new RangeError('Invalid dashboard measurements')
  }
  for (let i = 0; i < 320; i++) {
    if (typeof samples[i] !== 'number' || !Number.isFinite(samples[i])) {
      throw new RangeError('Invalid dashboard measurements')
    }
  }
  const L = 34, R = 478, T = 94, B = 208
  let mag = 1
  for (let i = 0; i < 320; i++) mag = Math.max(mag, Math.abs(samples[i]))
  const scaled = samples.map(v => v / mag)
  let low = Math.min(0, ...scaled), high = Math.max(0, ...scaled)
  const peak = Math.max(...samples)
  const rawSpan = high - low || 1
  low -= rawSpan * 0.1
  high += rawSpan * 0.14
  const span = high - low
  const X = i => L + (R - L) * (i + 1) / 320
  const Y = v => B - (B - T) * (v / mag - low) / span

  ctx.clearRect(0, 0, 512, 256)
  const bg = ctx.createLinearGradient(0, 0, 512, 256)
  bg.addColorStop(0, '#07111f')
  bg.addColorStop(1, '#102943')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 512, 256)
  ctx.strokeStyle = '#28506a'
  ctx.lineWidth = 2
  ctx.strokeRect(10, 10, 492, 236)
  ctx.fillStyle = '#ff7a1a'
  ctx.fillRect(24, 20, 44, 4)

  ctx.fillStyle = '#a9f2ff'
  ctx.textAlign = 'left'
  ctx.font = 'bold 17px monospace'
  ctx.fillText('PEAK RISE', 24, 50)
  ctx.font = 'bold 28px monospace'
  ctx.fillText(`${peak.toFixed(2)} m`, 24, 82)

  ctx.textAlign = 'right'
  ctx.font = 'bold 17px monospace'
  ctx.fillText('AIR USED', 488, 50)
  ctx.font = 'bold 27px monospace'
  ctx.fillText(`${kg.toFixed(1)} kg`, 488, 82)
  ctx.textAlign = 'left'

  ctx.lineWidth = 1
  ctx.strokeStyle = '#1d3d56'
  for (let k = 0; k <= 4; k++) {
    const y = T + (B - T) * k / 4
    ctx.beginPath()
    ctx.moveTo(L, y)
    ctx.lineTo(R, y)
    ctx.stroke()
  }
  const zeroY = Y(0)
  ctx.save()
  ctx.setLineDash([6, 5])
  ctx.strokeStyle = '#6f9bb3'
  ctx.beginPath()
  ctx.moveTo(L, zeroY)
  ctx.lineTo(R, zeroY)
  ctx.stroke()
  ctx.restore()

  ctx.beginPath()
  ctx.moveTo(X(0), B)
  samples.forEach((v, i) => ctx.lineTo(X(i), Y(v)))
  ctx.lineTo(X(319), B)
  ctx.closePath()
  const fill = ctx.createLinearGradient(0, T, 0, B)
  fill.addColorStop(0, 'rgba(105,235,255,0.32)')
  fill.addColorStop(1, 'rgba(105,235,255,0.02)')
  ctx.fillStyle = fill
  ctx.fill()

  ctx.beginPath()
  samples.forEach((v, i) => {
    if (i === 0) ctx.moveTo(X(i), Y(v))
    else ctx.lineTo(X(i), Y(v))
  })
  ctx.strokeStyle = '#b8f7ff'
  ctx.lineWidth = 3
  ctx.lineJoin = 'round'
  ctx.stroke()

  const pi = samples.indexOf(peak)
  ctx.fillStyle = '#ff7a1a'
  ctx.beginPath()
  ctx.arc(X(pi), Y(peak), 5, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#6f9bb3'
  ctx.font = '17px monospace'
  ctx.fillText('0 s', L, 238)
  ctx.textAlign = 'right'
  ctx.fillText('6.4 s', R, 238)
  ctx.textAlign = 'left'
}

export function selftest() {
  const makeMock = () => {
    const m = { texts: [], strokes: [], current: [], draws: 0,
      lineTo(x, y) { this.current.push([x, y]) },
      moveTo(x, y) { this.current.push([x, y]) } }
    for (const name of ['clearRect', 'fillRect', 'strokeRect', 'closePath', 'fill', 'setLineDash', 'save', 'restore', 'arc']) {
      m[name] = () => { m.draws++ }
    }
    m.beginPath = () => { m.current = [] }
    m.stroke = () => { m.strokes.push(m.current.slice()); m.draws++ }
    m.fillText = text => { m.texts.push(String(text)) }
    m.createLinearGradient = () => ({ addColorStop() {} })
    return m
  }
  const ok = cond => { if (!cond) throw new Error('Dashboard selftest failed') }
  const series = Array.from({ length: 320 }, (_, i) => i === 40 ? -7 : i === 200 ? 8 : Math.sin(i / 9))
  const m = makeMock()
  paintDashboard(m, series, 202.4)
  ok(m.texts.includes('8.00 m') && m.texts.includes('202.4 kg'))
  const trace = m.strokes.find(p => p.length === 320)
  ok(trace && Math.abs(trace[0][0] - (34 + 444 / 320)) < 1e-9 && trace[319][0] === 478)
  ok(trace.every(p => p.every(Number.isFinite)))
  paintDashboard(makeMock(), new Array(320).fill(0), 0)
  paintDashboard(makeMock(), new Array(320).fill(-3), 0)
  const hole = series.slice()
  delete hole[27]
  const missing = makeMock()
  const bad = [() => paintDashboard(missing, hole, 1), () => paintDashboard(makeMock(), [], 1),
    () => paintDashboard(makeMock(), series, NaN), () => paintDashboard(makeMock(), series, -1),
    () => paintDashboard(makeMock(), [...series.slice(0, 319), Infinity], 1)]
  bad.forEach(fn => {
    let thrown = false
    try { fn() } catch (e) { thrown = e instanceof RangeError }
    ok(thrown)
  })
  ok(missing.draws === 0)
  paintDashboard(makeMock(), [Number.MAX_VALUE, -Number.MAX_VALUE, ...new Array(318).fill(0)], 0)
  return true
}

// Assumes 20 ms right-endpoint samples at 0.02 through 6.40 s on a 512x256 Canvas 2D.
