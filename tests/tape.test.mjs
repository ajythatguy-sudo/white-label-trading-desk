import { test } from 'node:test'
import assert from 'node:assert/strict'
import { at, candles, WARMUP, END } from '../tape.mjs'

test('a complete five-minute bar preserves OHLC, volume and closing VWAP', () => {
  const bars = [100, 101, 102, 103, 104].map(at)
  assert.deepEqual(candles(104, 5, 1), [{
    minute: 100, open: bars[0].open, close: bars[4].close,
    high: Math.max(...bars.map(b => b.high)),
    low: Math.min(...bars.map(b => b.low)),
    size: bars.reduce((sum, b) => sum + b.size, 0),
    vwap: bars[4].vwap
  }])
})

test('the live five-minute bar only includes minutes already replayed', () => {
  const a = at(105)
  const b = at(106)
  assert.deepEqual(candles(105, 5, 1), [a])
  assert.deepEqual(candles(106, 5, 2), [candles(104, 5, 1)[0], {
    minute: 105, open: a.open, close: b.close,
    high: Math.max(a.high, b.high), low: Math.min(a.low, b.low),
    size: a.size + b.size, vwap: b.vwap
  }])
})

test('each replay step opens at the preceding close and tracks the same mark across intervals', () => {
  for (let minute = -WARMUP + 1; minute <= END; minute++) {
    const bar = at(minute)
    assert.equal(bar.open, at(minute - 1).close)
    assert.ok(bar.low <= Math.min(bar.open, bar.close))
    assert.ok(bar.high >= Math.max(bar.open, bar.close))
    assert.equal(candles(minute, 5, 1)[0].close, bar.close)
  }
})
