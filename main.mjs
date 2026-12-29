import { at, END, time, TICKS_PER_POINT } from './tape.mjs'
import { begin, advance, transition, presets } from './session.mjs'
import { price, mountChart } from './chart.mjs'
import { icon } from './icons.mjs'

const $ = id => document.getElementById(id)
const node = (tag, text, className = '') => {
  const el = document.createElement(tag)
  if (text !== undefined) el.textContent = text
  el.className = className
  return el
}
const button = (text, handler) => {
  const el = node('button', text)
  el.type = 'button'
  el.onclick = handler
  return el
}
const pressed = (el, active) => el.setAttribute('aria-pressed', String(active))
const dollars = amount => '$' + amount.toLocaleString('en-US')
const pnl = amount => (amount > 0 ? '+' : amount < 0 ? '−' : '') + dollars(Math.abs(amount)) + '.00'
const tone = n => n > 0 ? 'pos' : n < 0 ? 'neg' : ''
const direction = n => n > 0 ? 'Long' : 'Short'
const sideLabel = side => side === 'buy' ? 'Buy' : 'Sell'
const stamp = e => time(e.minute)
const eventText = e => e.message + (e.ticks || e.limitTicks ? ' at ' + price(e.ticks ?? e.limitTicks) : '')

const sessions = presets.map(begin)
let current = 0
let session = sessions[current]
let timer = null
const plot = mountChart($('chart'), $('summary'))
document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon) })

// The browser is the only mutable boundary. Domain events get their timestamp
// from the replay clock, never from the wall clock or animation speed.
function commit(next) {
  const previous = session.desk.events[0]?.id
  session = next
  const event = session.desk.events[0]
  if (event && event.id !== previous) {
    const rejected = event.kind === 'reject'
    $('feedback').className = rejected || event.kind === 'risk' ? 'neg' : ''
    $('feedback').textContent = (rejected ? 'Rejected · ' : '') + eventText(event)
    if (event.kind === 'working') session.tab = 'orders'
    if (rejected || event.kind === 'risk') session.tab = 'log'
    if (event.kind === 'fill') session.tab = 'positions'
    if (event.kind === 'risk') stop()
  }
  render()
}

function stop() {
  clearInterval(timer)
  timer = null
}

function tick() {
  const next = advance(session)
  if (next.minute === END) stop()
  commit(next)
}

function start() {
  stop()
  timer = setInterval(tick, 1000 / Number(session.speed))
}
$('play').onclick = () => {
  if (timer) stop()
  else start()
  render()
}
$('step').onclick = () => { stop(); tick() }
$('speed').onchange = e => {
  session.speed = e.target.value
  if (timer) start()
}
$('reset').onclick = () => {
  session = begin(session.preset)
  restore()
}
$('minute').onclick = () => { session.interval = 1; render() }
$('five').onclick = () => { session.interval = 5; render() }
$('vwap').onclick = () => { session.vwap = !session.vwap; render() }
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { stop(); render() }
})

function selectMode(mode) {
  session.mode = mode
  if (mode === 'limit' && !session.price) {
    session.price = (session.desk.mark / TICKS_PER_POINT).toFixed(2)
  }
  $('limit-price').value = session.price
  $('price-field').hidden = mode !== 'limit'
  for (const key of ['market', 'limit']) pressed($(key), mode === key)
}

function setQuantity(value) {
  session.quantity = value
  if ($('quantity').value !== value) $('quantity').value = value
  for (const size of $('sizes').children) pressed(size, size.textContent === value)
}

function order(side) {
  const quantity = Number(session.quantity)
  const limitTicks = session.mode === 'limit' ? Number(session.price) * TICKS_PER_POINT : null
  commit(transition(session, { type: 'order', side, quantity, limitTicks }))
}

$('market').onclick = () => selectMode('market')
$('limit').onclick = () => selectMode('limit')
$('quantity').oninput = e => setQuantity(e.target.value)
$('minus').onclick = () => setQuantity(String(Math.max(1, Math.floor(Number(session.quantity)) - 1)))
$('plus').onclick = () => setQuantity(String(Math.min(999, Math.max(1, Math.floor(Number(session.quantity)) + 1))))
$('limit-price').oninput = e => { session.price = e.target.value }
$('buy').onclick = () => order('buy')
$('sell').onclick = () => order('sell')
$('flatten').onclick = () => commit(transition(session, { type: 'flatten' }))

const tabs = ['positions', 'orders', 'fills', 'log']
for (const key of tabs) $(key + '-tab').onclick = () => { session.tab = key; ledger() }

function table(headings, rows, empty) {
  if (!rows.length) return $('ledger').replaceChildren(node('p', empty))
  const table = node('table')
  const header = table.createTHead().insertRow()
  for (const label of headings) header.append(node('th', label))
  const body = table.createTBody()
  for (const row of rows) {
    const tr = body.insertRow()
    for (const value of row) tr.insertCell().append(value)
  }
  $('ledger').replaceChildren(table)
}

let priorTab, priorEvents
function ledger() {
  const { tab, desk } = session
  // Preserve focus and pending clicks when only the mark changes.
  const same = priorTab === tab && priorEvents === desk.events
  if (same) {
    if (tab === 'positions' && desk.position) {
      const cells = $('ledger').querySelectorAll('td')
      cells[4].textContent = price(desk.mark)
      cells[5].firstChild.textContent = pnl(desk.unrealized)
      cells[5].firstChild.className = tone(desk.unrealized)
    }
    return
  }
  priorTab = tab
  priorEvents = desk.events
  for (const key of tabs) pressed($(key + '-tab'), key === tab)
  $('n-pos').textContent = desk.position ? 1 : 0
  $('n-orders').textContent = desk.orders.length
  const side = value => node('span', sideLabel(value), value === 'buy' ? 'pos' : 'neg')
  if (tab === 'positions') {
    const close = button('Close', () => {
      const n = session.desk.position
      commit(transition(session, { type: 'order', side: n > 0 ? 'sell' : 'buy', quantity: Math.abs(n) }))
    })
    return table(['Symbol', 'Side', 'Qty', 'Avg. entry', 'Last price', 'Open P&L', 'Action'],
      desk.position ? [['IDX', node('span', direction(desk.position), tone(desk.position)), Math.abs(desk.position),
        price(desk.avgTicks), price(desk.mark), node('span', pnl(desk.unrealized), tone(desk.unrealized)), close]] : [],
      'No open positions')
  }
  if (tab === 'orders') {
    return table(['Order', 'Side', 'Qty', 'Limit price', 'Status', 'Action'], desk.orders.map(o =>
      ['#' + o.id, side(o.side), o.quantity, price(o.limitTicks), 'Working',
        button('Cancel', () => commit(transition(session, { type: 'cancel', id: o.id }))) ]), 'No working orders')
  }
  if (tab === 'fills') {
    return table(['Time', 'Order', 'Symbol', 'Side', 'Qty', 'Fill price'],
      desk.events.filter(e => e.kind === 'fill').map(e => [stamp(e), '#' + e.orderId, 'IDX', side(e.side), e.quantity, price(e.ticks)]),
      'No fills in recent events')
  }
  table(['Time', 'Event', 'Details'], desk.events.map(e => [stamp(e),
    node('span', e.kind.toUpperCase(), ['risk', 'reject'].includes(e.kind) ? 'neg' : ''), eventText(e)]), 'No events yet')
}

function render() {
  const { desk: d, minute, interval, vwap, preset } = session
  $('balance').textContent = dollars(preset.balance + d.equity) + '.00'
  for (const [key, value] of [['realized', d.realized], ['open', d.unrealized]]) {
    $(key).textContent = pnl(value)
    $(key).className = tone(value)
  }
  $('position').textContent = d.position ? direction(d.position) + ' ' + Math.abs(d.position) : 'Flat'
  $('loss').textContent = (d.locked ? 'Locked' : dollars(Math.max(0, -d.equity))) + ' / ' + dollars(d.lossLimit)
  $('loss').className = d.locked ? 'neg' : ''
  $('loss-meter').style.width = Math.min(100, Math.max(0, -d.equity / d.lossLimit * 100)) + '%'
  $('last').textContent = price(d.mark)
  const delta = d.mark - at(0).close
  $('change').textContent = (delta >= 0 ? '+' : '') + (delta / TICKS_PER_POINT).toFixed(2) +
    ' (' + (delta / at(0).close * 100).toFixed(2) + '%)'
  $('change').className = tone(delta)
  pressed($('minute'), interval === 1)
  pressed($('five'), interval === 5)
  pressed($('vwap'), vwap)
  $('clock').textContent = time(minute)
  $('status').textContent = minute === END ? 'End of tape' : timer ? 'Playing' : 'Paused'
  $('play').innerHTML = timer ? icon('pause') + 'Pause' : icon('play') + 'Replay'
  $('play').disabled = $('step').disabled = minute === END
  $('flatten').disabled = !d.position && !d.orders.length
  $('buy').disabled = $('sell').disabled = d.locked || minute === END
  if (minute === END && !d.locked) $('feedback').textContent = 'Replay complete. Reset to place new orders.'
  ledger()
  plot(session)
}

// Presets and the editable preview share the same small, contrast-paired palette.
const colors = [
  ['Violet', '#a998ff', '#7154d9'], ['Ocean', '#79b7ff', '#2366c9'],
  ['Amber', '#ffc07c', '#a65011'], ['Mint', '#52d9c2', '#067866'],
  ['Rose', '#ff98b4', '#b43e65'], ['Indigo', '#99aaff', '#4a55c6']
]
function theme(target, design) {
  const [, bright, strong] = colors[design.color]
  target.dataset.mode = design.mode
  target.style.setProperty('--accent', design.mode === 'light' ? strong : bright)
  target.style.setProperty('--primary', strong)
}
function brand() {
  theme(document.documentElement, session.preset)
  $('brand').textContent = session.preset.name
  $('switcher').querySelector('.logo').replaceWith(logo(session.preset.mark))
  document.title = session.preset.name + ' · Trading desk'
  render()
}
function restore() {
  stop()
  const max = session.desk.maxPosition
  const sizes = [...new Set([1, 2, Math.ceil(max / 2), max])]
  $('sizes').replaceChildren(...sizes.map(n => button(n, () => setQuantity(String(n)))))
  $('max').textContent = 'Max position ' + max
  $('value').textContent = dollars(session.desk.tickValue) + '.00'
  $('feedback').textContent = session.desk.locked ? 'Loss limit reached. Reset to unlock.' : ''
  $('feedback').className = session.desk.locked ? 'neg' : ''
  $('speed').value = session.speed
  setQuantity(session.quantity)
  selectMode(session.mode)
  brand()
}
function showMenu(open) {
  $('workspaces').hidden = !open
  $('switcher').setAttribute('aria-expanded', String(open))
}
$('switcher').onclick = () => {
  stop()
  render()
  sessions[current] = session
  $('workspaces').replaceChildren(...sessions.map(({ preset: p }, i) => {
    const item = button('', () => {
      current = i
      session = sessions[i]
      showMenu(false)
      restore()
      $('switcher').focus()
    })
    item.id = 'workspace-' + i
    const dot = node('b')
    dot.style.background = colors[p.color][1]
    const label = node('span', p.name)
    label.append(node('small', dollars(p.balance) + ' · Max ' + p.maxPosition + ' · ' + dollars(p.lossLimit) + ' loss limit'))
    item.append(dot, label)
    if (current === i) item.insertAdjacentHTML('beforeend', icon('check'))
    return item
  }))
  showMenu($('workspaces').hidden)
}
document.addEventListener('click', event => {
  if (!event.target.closest('.picker')) showMenu(false)
})
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('workspaces').hidden) {
    showMenu(false)
    $('switcher').focus()
  }
})

const marks = [
  ['Kite', document.querySelector('.logo').innerHTML],
  ['Wave', '<path fill="currentColor" d="M1 14Q8 4 16 10T31 6V12Q24 22 16 16T1 20Z"/><path fill="currentColor" opacity=".7" d="M1 23Q8 13 16 19T31 15V21Q24 31 16 25T1 29Z"/>'],
  ['Peak', '<path fill="currentColor" d="M0 28 15 3l15 25h-8l-7-12-7 12z"/><path fill="currentColor" opacity=".6" d="m11 28 4-7 4 7z"/>']
]
function logo(index) {
  const glyph = document.querySelector('.logo').cloneNode(false)
  glyph.innerHTML = marks[index][1]
  return glyph
}
let draft
function preview() {
  draft.name = $('brand-name').value.trim()
  $('save-brand').disabled = !draft.name
  theme($('sample'), draft)
  $('sample').replaceChildren(logo(draft.mark), node('strong', draft.name))
  Array.from($('marks').children).forEach((el, i) => pressed(el, i === draft.mark))
  for (const mode of ['dark', 'light']) pressed($(mode), draft.mode === mode)
  Array.from($('swatches').children).forEach((el, i) => {
    pressed(el, i === draft.color)
    el.innerHTML = i === draft.color ? icon('check') : ''
  })
}
for (const mode of ['dark', 'light']) $(mode).onclick = () => { draft.mode = mode; preview() }
marks.forEach(([name], i) => {
  const item = button('', () => { draft.mark = i; preview() })
  item.setAttribute('aria-label', name)
  item.append(logo(i))
  $('marks').append(item)
})
colors.forEach(([name, , color], i) => {
  const swatch = button('', () => { draft.color = i; preview() })
  swatch.setAttribute('aria-label', name)
  swatch.style.background = color
  $('swatches').append(swatch)
})
$('brand-name').oninput = preview
$('studio').onclick = () => {
  stop()
  render()
  draft = { ...session.preset }
  $('brand-name').value = draft.name
  preview()
  $('editor').showModal()
}
$('design').onsubmit = event => {
  event.preventDefault()
  if (!draft.name) return
  session.preset = draft
  $('editor').close()
  brand()
}
$('help').onclick = () => { stop(); render(); $('guide').showModal() }
document.querySelectorAll('[data-dismiss]').forEach(el => {
  el.onclick = () => el.closest('dialog').close()
})
restore()
