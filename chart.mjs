import { candles, time, TICKS_PER_POINT } from './tape.mjs'

const format = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const price = ticks => format.format(ticks / TICKS_PER_POINT)

export function mountChart(canvas, summary) {
  const ctx = canvas.getContext('2d')
  let view, cursor = null, step, length, left, pointerY
  const token = name => getComputedStyle(canvas).getPropertyValue('--' + name).trim()

  function draw() {
    if (!view) return
    const { minute, interval, vwap, desk } = view
    const { width, height } = canvas.getBoundingClientRect()
    if (width < 100 || height < 100) return
    const scale = Math.min(3, window.devicePixelRatio || 1)
    if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.clearRect(0, 0, width, height)
    const compact = width < 590
    const axis = width - (compact ? 67 : 78)
    left = compact ? 9 : 17
    const bars = candles(minute, interval, Math.min(120, Math.floor((axis - left) / (compact ? 7 : 9))))
    length = bars.length
    step = (axis - left) / (length + 1.5)
    const x = i => left + (i + 0.5) * step
    const body = Math.round(step * 0.68)
    const bottom = height - 29
    const range = bottom * 0.78
    const values = bars.flatMap(b => vwap ? [b.high, b.low, b.vwap] : [b.high, b.low])
    const floor = Math.min(...values)
    const ceiling = Math.max(...values)
    const span = Math.max(20, ceiling - floor)
    const y = ticks => 16 + (ceiling - ticks) / span * (range - 22)
    const grid = token('grid'), muted = token('muted'), up = token('up'), down = token('down')
    const accent = token('accent'), fill = token('on-fill'), ink = token('ink'), bg = token('panel')
    const font = (compact ? '10' : '11') + 'px ui-monospace, Menlo, monospace'
    ctx.font = font
    ctx.textBaseline = 'middle'

    function line(x1, y1, x2, y2, color, dash = []) {
      ctx.beginPath()
      ctx.setLineDash(dash)
      ctx.strokeStyle = color
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.stroke()
      ctx.setLineDash([])
    }

    function label(text, px, py, background, color, size) {
      ctx.fillStyle = background
      ctx.beginPath()
      ctx.roundRect(px, py - 10, size, 20, 3)
      ctx.fill()
      ctx.textAlign = 'center'
      ctx.fillStyle = color
      ctx.fillText(text, px + size / 2, py + 0.5)
    }

    // Pick whole-tick grid spacings that remain legible as the price span changes.
    const stride = [4, 8, 20, 40, 80, 100, 200, 400, 800].find(s => s >= span * 33 / range) ?? 1000
    for (let p = Math.floor(floor / stride) * stride; p < ceiling + stride; p += stride) {
      const py = Math.round(y(p)) + 0.5
      if (py < 8 || py > range + 4) continue
      line(left, py, axis, py, grid)
      if (Math.abs(py - y(desk.mark)) < 18) continue
      ctx.textAlign = 'center'
      ctx.fillStyle = muted
      ctx.fillText(price(p), (axis + width) / 2, py)
    }
    const spacing = [5, 10, 15, 30, 60, 120].find(n => n * step / interval > 72)
    bars.forEach((bar, i) => {
      if (bar.minute % spacing || x(i) < 24) return
      const px = Math.round(x(i)) + 0.5
      line(px, 0, px, bottom, grid)
      ctx.textAlign = 'center'
      ctx.fillStyle = muted
      ctx.fillText(time(bar.minute), px, bottom + 14)
    })
    if (vwap) {
      ctx.strokeStyle = accent
      ctx.lineWidth = 1.6
      ctx.beginPath()
      bars.forEach((b, i) => ctx.lineTo(x(i), y(b.vwap)))
      ctx.stroke()
      ctx.lineWidth = 1
    }

    const peak = Math.max(...bars.map(b => b.size))
    bars.forEach((bar, i) => {
      const color = bar.close >= bar.open ? up : down
      const px = Math.round(x(i)) + 0.5
      line(px, y(bar.high), px, y(bar.low), color)
      ctx.fillStyle = color
      ctx.fillRect(px - body / 2, y(Math.max(bar.open, bar.close)), body, Math.max(1.5, Math.abs(y(bar.open) - y(bar.close))))
      ctx.globalAlpha = 0.42
      ctx.fillRect(px - body / 2, bottom, body, -bar.size / peak * bottom * 0.17)
      ctx.globalAlpha = 1
    })

    const last = bars.at(-1)
    const color = last.close >= last.open ? up : down
    line(left, y(last.close), axis, y(last.close), color, [3, 4])
    label(price(last.close), axis, y(last.close), color, fill, width - axis - 3)
    if (desk.position && y(desk.avgTicks) > 10 && y(desk.avgTicks) < range) {
      const py = y(desk.avgTicks)
      line(left, py, axis, py, accent, [5, 5])
      label('AVG ' + price(desk.avgTicks), left, py, token('hover'), accent, compact ? 86 : 97)
    }

    const selected = cursor !== null ? Math.max(0, Math.min(length - 1, cursor)) : null
    const bar = selected === null ? last : bars[selected]
    if (selected !== null) {
      const px = x(selected)
      const py = pointerY ?? y(bar.close)
      line(px, 0, px, bottom, muted, [3, 3])
      label(time(bar.minute), Math.max(0, px - 25), bottom + 13, ink, bg, 50)
      if (py >= 10 && py <= range) {
        line(left, py, axis, py, muted, [3, 3])
        const ticks = Math.round(ceiling - (py - 16) * span / (range - 22))
        label(price(ticks), axis, py, ink, bg, width - axis - 3)
      }
    }
    const pairs = [['O', bar.open], ['H', bar.high], ['L', bar.low], ['C', bar.close]]
    if (!compact) pairs.push(['Vol', bar.size])
    summary.replaceChildren(...pairs.map(([key, value]) => {
      const span = document.createElement('span')
      const b = document.createElement('b')
      b.textContent = key === 'Vol' ? value : price(value)
      span.append(key, b)
      return span
    }))
  }

  canvas.onpointermove = event => {
    cursor = Math.floor((event.offsetX - left) / step)
    pointerY = event.offsetY
    draw()
  }
  canvas.onpointerleave = canvas.onblur = () => { cursor = null; draw() }
  canvas.onkeydown = event => {
    if (event.key === 'Escape') return canvas.onblur()
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    pointerY = null
    const next = (cursor ?? length - 1) + (event.key === 'ArrowLeft' ? -1 : 1)
    cursor = Math.max(0, Math.min(length - 1, next))
    draw()
  }
  new ResizeObserver(draw).observe(canvas)
  return next => { view = next; draw() }
}
