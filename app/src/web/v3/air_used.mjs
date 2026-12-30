// Passive mass ledger. Neither forecasts nor graphics callbacks spend air.
import {kgAtHalfMs, launchSources} from '@local/web/v3/launch_supply.mjs'
import {flightKg} from '@local/web/v3/flight_supply.mjs'

export function replayKg(name, hash, t) {
  const verified = flightKg(name, hash, t)
  if (verified !== null) return verified
  if (!Object.hasOwn(launchSources, name) || launchSources[name] !== hash ||
      !Number.isFinite(t) || t < -1e-7 || t > 0.4000001) return null
  const k = Math.min(800, Math.max(0, 2000*t))
  const i = Math.min(799, Math.floor(k))
  return kgAtHalfMs[i] + (k-i)*(kgAtHalfMs[i+1]-kgAtHalfMs[i])
}

export function airMeter() {
  let kg = 0
  return {
    reset(snapshot=null) {
      kg = snapshot ? replayKg(snapshot.name, snapshot.hash, snapshot.frame.t) : 0
    },
    advance(step, dt) {
      const rate = step.air.kgS
      if (!Number.isFinite(rate) || rate < 0 || !Number.isFinite(dt) || dt <= 0) {
        throw Error('Invalid live air flow')
      }
      if (kg !== null) kg += rate*dt
    },
    get kg() { return kg }
  }
}

export function airText(kg) {
  return kg === null ? '—' : kg.toFixed(kg < 999.95 ? 1 : 0)
}
