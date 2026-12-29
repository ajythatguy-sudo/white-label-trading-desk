import { createDesk, reduceDesk } from './engine.mjs'
import { at, START, END } from './tape.mjs'

// Each workspace has a separate session and ticket. The simulated tape is read-only.
export const presets = [
  { name: 'Kiteframe', mode: 'dark', color: 0, mark: 0, maxPosition: 5, lossLimit: 500, balance: 50000, seeded: true },
  { name: 'Harborline', mode: 'light', color: 1, mark: 1, maxPosition: 3, lossLimit: 250, balance: 25000 },
  { name: 'Copper Peak', mode: 'dark', color: 2, mark: 2, maxPosition: 8, lossLimit: 1000, balance: 100000 }
]

export function transition(session, action) {
  const before = session.desk
  const desk = reduceDesk(before, action)
  if (before.events !== desk.events) {
    const previous = before.events[0]?.id ?? 0
    desk.events = desk.events.map(event =>
      event.id > previous ? { ...event, minute: session.minute } : event)
  }
  return { ...session, desk }
}

export function begin(preset) {
  let session = {
    preset: { ...preset }, desk: createDesk(preset), minute: START, interval: 1,
    vwap: true, quantity: '1', mode: 'market', price: '', speed: '1', tab: 'positions'
  }
  // Build examples via the actual execution path. No fabricated P&L fields.
  if (preset.seeded) {
    for (const [minute, side] of [[89, 'buy'], [96, 'sell'], [102, 'buy']]) {
      session = transition({ ...session, minute }, { type: 'quote', ticks: at(minute).close })
      session = transition(session, { type: 'order', side, quantity: 1 })
    }
  }
  return transition({ ...session, minute: START }, { type: 'quote', ticks: at(START).close })
}

export function advance(session) {
  if (session.minute >= END) return session
  const minute = session.minute + 1
  return transition({ ...session, minute }, { type: 'quote', ticks: at(minute).close })
}
