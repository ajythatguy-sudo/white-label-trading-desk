// A fictional quarter-point index. Anchors are offsets in ticks from 21,300.
// Minute zero is 09:00 on a session clock with no dependency on the host date.
export const START = 106
export const END = 385
export const WARMUP = 240
export const TICKS_PER_POINT = 4

const anchors = [
  [-240, -116], [-190, 24], [-130, -92], [-100, -36], [-64, 67], [-30, -18],
  [0, 0], [6, 86], [9, 29], [13, 65], [20, -44], [24, -9], [27, -79],
  [36, 34], [39, 8], [45, 120], [49, 87], [53, 154], [59, 101],
  [65, 124], [69, 62], [73, 41], [79, 94], [83, 70], [89, 162],
  [93, 231], [96, 202], [99, 254], [102, 207], [106, 261],
  [109, 233], [113, 119], [117, 168], [122, 214], [128, 93], [137, 175],
  [151, 249], [174, 192], [185, 100], [207, 339], [218, 215],
  [230, 343], [251, 391], [279, 294], [300, 361], [316, 248],
  [328, 405], [365, 277], [385, 412]
]

// A fixed seed makes a support report reproducible by replaying the same actions.
function generate() {
  let seed = 91809
  const sample = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const bars = []
  let open = 85090
  let segment = 1
  let flow = 0
  let volume = 0
  for (let minute = -WARMUP; minute <= END; minute++) {
    if (minute > anchors[segment][0]) segment++
    const [a, start] = anchors[segment - 1]
    const [b, end] = anchors[segment]
    const t = (minute - a) / (b - a)
    const jitter = (sample() - 0.5) * 44 * Math.sin(Math.PI * t) ** 0.5
    const close = 85200 + Math.round(start + (end - start) * t + jitter)
    const high = Math.max(open, close) + 1 + Math.floor(sample() * 19)
    const low = Math.min(open, close) - 1 - Math.floor(sample() * 17)
    const size = Math.round(70 + 4 * Math.abs(close - open) + sample() ** 2 * 370)
    flow += size * (high + low + close) / 3
    volume += size
    bars.push(Object.freeze({ minute, open, high, low, close, size, vwap: flow / volume }))
    open = close
  }
  return Object.freeze(bars)
}

const tape = generate()
export const at = minute => tape[minute + WARMUP]

export function time(minute) {
  const n = minute + 9 * 60
  return [Math.floor(n / 60), n % 60].map(v => String(v).padStart(2, '0')).join(':')
}

// Aggregate only visible information. The final bucket can be incomplete.
export function candles(minute, interval, count) {
  const end = Math.floor(minute / interval) * interval
  const start = Math.max(-WARMUP, end - (count - 1) * interval)
  const view = []
  for (let m = start; m <= minute; m++) {
    const bar = at(m)
    if (m % interval === 0 || !view.length) view.push({ ...bar })
    else {
      const last = view.at(-1)
      last.high = Math.max(last.high, bar.high)
      last.low = Math.min(last.low, bar.low)
      last.close = bar.close
      last.size += bar.size
      last.vwap = bar.vwap
    }
  }
  return view
}
