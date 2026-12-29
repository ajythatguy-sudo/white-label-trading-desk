import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDesk, reduceDesk } from '../engine.mjs'

const quote = ticks => ({ type: 'quote', ticks })
const buy = (quantity, limitTicks) => ({ type: 'order', side: 'buy', quantity, limitTicks })
const sell = (quantity, limitTicks) => ({ type: 'order', side: 'sell', quantity, limitTicks })
const cancel = id => ({ type: 'cancel', id })
const flatten = { type: 'flatten' }
const replay = (initial, ...actions) => actions.reduce(reduceDesk, initial)
const start = options => reduceDesk(createDesk(options), quote(100))

test('malformed commands cannot place orders or corrupt money values', () => {
  for (const bad of [0, -1, 1.5, NaN, Infinity, '2', Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => createDesk({ tickValue: bad }), RangeError)
    assert.throws(() => reduceDesk(start(), quote(bad)), RangeError)
    for (const action of [buy(bad), sell(1, bad)]) {
      const desk = reduceDesk(start(), action)
      assert.equal(desk.events[0].kind, 'reject')
      assert.equal(desk.position, 0)
      assert.equal(desk.orders.length, 0)
    }
  }
  assert.equal(reduceDesk(createDesk(), buy(1)).events[0].kind, 'reject')
  assert.equal(reduceDesk(start(), { ...buy(1), side: 'unknown' }).events[0].kind, 'reject')
  assert.throws(() => reduceDesk(start(), { type: 'unknown' }), TypeError)
  assert.throws(() => replay(start(), buy(5), quote(Number.MAX_SAFE_INTEGER)), RangeError)
})

test('FIFO partial closes, reversal and short covering settle in whole dollars', () => {
  assert.equal(reduceDesk(start(), sell(1)).unrealized, 0)
  const long = replay(start(), buy(2), quote(103), buy(1), quote(102), sell(1))
  assert.equal(long.position, 2)
  assert.equal(long.avgTicks, 101.5)
  assert.equal(long.realized, 10)
  assert.equal(long.unrealized, 5)
  const short = replay(long, sell(4), quote(97))
  assert.equal(short.position, -2)
  assert.equal(short.avgTicks, 102)
  assert.equal(short.realized, 15)
  assert.equal(short.unrealized, 50)
  const covered = reduceDesk(short, buy(1))
  assert.equal(covered.realized, 40)
  assert.equal(covered.equity, 65)
  const flat = reduceDesk(covered, flatten)
  assert.equal(flat.avgTicks, 0)
  assert.equal(flat.realized, 65)
  assert.equal(flat.unrealized, 0)
})

test('limits fill at the observed quote with price improvement in either direction', () => {
  const resting = replay(start(), buy(2, 98), sell(1, 110))
  assert.equal(resting.orders.length, 2)
  const long = reduceDesk(resting, quote(95))
  assert.equal(long.events[0].orderId, resting.orders[0].id)
  assert.equal(long.events[0].ticks, 95)
  assert.equal(long.orders.length, 1)
  const trimmed = reduceDesk(long, quote(115))
  assert.equal(trimmed.events[0].ticks, 115)
  assert.equal(trimmed.realized, 100)
  assert.equal(trimmed.orders.length, 0)
  assert.equal(reduceDesk(trimmed, sell(1, 110)).events[0].ticks, 115)
})

test('position limits reserve independent exposure for each side', () => {
  const desk = replay(start({ maxPosition: 3 }), buy(1), sell(4, 110), buy(2, 90))
  assert.equal(desk.orders.length, 2)
  assert.equal(reduceDesk(desk, buy(1)).events[0].kind, 'reject')
  assert.equal(reduceDesk(desk, sell(1)).events[0].kind, 'reject')
  const freed = replay(desk, cancel(desk.orders[1].id), buy(2))
  assert.equal(freed.position, 3)
  assert.equal(reduceDesk(freed, quote(90)).position, 3)
  assert.equal(reduceDesk(freed, quote(110)).position, -1)
})

test('same-quote fills respect submission order and flatten clears all remaining risk', () => {
  const desk = replay(start(), buy(1, 98), buy(1, 98), sell(1, 110), quote(98))
  assert.deepEqual(desk.events.slice(0, 2).map(e => e.orderId), [2, 1])
  const flat = replay(desk, flatten, quote(115))
  assert.equal(flat.orders.length, 0)
  assert.equal(flat.position, 0)
  assert.deepEqual(reduceDesk(flat, flatten), flat)
  assert.equal(reduceDesk(flat, cancel(3)).events[0].kind, 'reject')
})

test('the exact loss boundary locks the desk before a resting order can fill', () => {
  const desk = replay(start({ lossLimit: 20 }), buy(2), buy(1, 98), quote(98))
  assert.deepEqual(desk.events.slice(0, 3).map(e => e.kind), ['risk', 'fill', 'cancel'])
  assert.equal(desk.position, 0)
  assert.equal(desk.realized, -20)
  assert.equal(desk.orders.length, 0)
  assert.equal(desk.locked, true)
  const blocked = replay(desk, quote(105), buy(1))
  assert.equal(blocked.equity, -20)
  assert.equal(blocked.events[0].kind, 'reject')
  assert.equal(blocked.locked, true)
})

test('a gap settles at its actual price, including previously realized losses', () => {
  const desk = replay(start({ lossLimit: 25 }), sell(2), quote(102), buy(1), quote(104))
  assert.equal(desk.locked, true)
  assert.equal(desk.realized, -30)
  assert.equal(desk.events[1].ticks, 104)
})

test('identical event streams replay deterministically from independent snapshots', () => {
  const snapshot = replay(start(), buy(2), sell(1, 110))
  const copy = structuredClone(snapshot)
  const actions = [sell(1), quote(115), flatten]
  assert.deepEqual(replay(snapshot, ...actions), replay(copy, ...actions))
  assert.deepEqual(snapshot, copy)
  assert.equal(start().events.length, 0)
})

test('equity changes only with the price, never from internal transfers', () => {
  let desk = start({ lossLimit: 100000 })
  for (let i = 0; i < 250; i++) {
    const ticks = 100 + ((i * 17) % 31)
    const action = i % 2 ? buy(1 + i % 3, ticks - (i % 4)) : sell(1 + i % 3)
    const expected = desk.equity + (ticks - desk.mark) * desk.position * desk.tickValue
    desk = replay(desk, quote(ticks), action)
    assert.equal(desk.equity, expected)
    assert.ok(Math.abs(desk.position) <= desk.maxPosition)
    assert.equal(desk.locked, false)
  }
  assert.equal(desk.events.length, 100)
  assert.equal(desk.events[0].id, desk.events.at(-1).id + 99)
})
