// Single-instrument simulation. Prices are ticks, money is whole dollars.
// Only avgTicks is fractional. Never use that display value for settlement.
export function createDesk({ maxPosition = 5, lossLimit = 500, tickValue = 5 } = {}) {
  if (![maxPosition, lossLimit, tickValue].every(positiveInteger)) {
    throw new RangeError('Desk limits and tick value must be positive integers')
  }
  return {
    maxPosition, lossLimit, tickValue, mark: null, locked: false,
    position: 0, avgTicks: 0, realized: 0, unrealized: 0, equity: 0,
    lots: [], orders: [], events: [], nextOrderId: 1
  }
}

function positiveInteger(n) {
  return Number.isSafeInteger(n) && n > 0
}

function exact(n) {
  if (!Number.isSafeInteger(n)) throw new RangeError('Simulation exceeded integer precision')
  return n === 0 ? 0 : n // Normalize negative zero on a newly opened short.
}

function record(desk, kind, message, details = {}) {
  const id = (desk.events[0]?.id ?? 0) + 1
  desk.events = [{ id, kind, message, ...details }, ...desk.events.slice(0, 99)]
}

function markToMarket(desk) {
  let costTicks = 0
  for (const lot of desk.lots) {
    costTicks = exact(costTicks + exact(lot.quantity * lot.ticks))
  }
  const size = Math.abs(desk.position)
  desk.avgTicks = size ? costTicks / size : 0
  const difference = exact(size * desk.mark) - costTicks
  desk.unrealized = exact(difference * Math.sign(desk.position) * desk.tickValue)
  desk.equity = exact(desk.realized + desk.unrealized)
}

function contractCount(quantity) {
  return quantity + (quantity === 1 ? ' contract' : ' contracts')
}

// Close the oldest lots first. A reversal opens only the remaining quantity.
function fill(desk, { id, side, quantity }) {
  const direction = side === 'buy' ? 1 : -1
  const ticks = desk.mark
  const lots = desk.lots.slice()
  let remaining = quantity
  if (direction * desk.position < 0) {
    while (remaining && lots.length) {
      const first = lots[0]
      const closed = Math.min(first.quantity, remaining)
      const gain = exact((ticks - first.ticks) * -direction * closed * desk.tickValue)
      desk.realized = exact(desk.realized + gain)
      remaining -= closed
      if (closed === first.quantity) lots.shift()
      else lots[0] = { ticks: first.ticks, quantity: first.quantity - closed }
    }
  }
  if (remaining) lots.push({ ticks, quantity: remaining })
  desk.lots = lots
  desk.position += direction * quantity
  markToMarket(desk)
  const verb = direction === 1 ? 'Bought ' : 'Sold '
  record(desk, 'fill', verb + contractCount(quantity), { orderId: id, side, quantity, ticks })
}

function crossed({ side, limitTicks }, mark) {
  return limitTicks === null || (side === 'buy' ? mark <= limitTicks : mark >= limitTicks)
}

function submit(desk, { side, quantity, limitTicks = null }) {
  if (desk.locked) return record(desk, 'reject', 'Session locked at the loss limit')
  if (desk.mark === null) return record(desk, 'reject', 'Waiting for a price')
  if (side !== 'buy' && side !== 'sell') return record(desk, 'reject', 'Choose buy or sell')
  if (!positiveInteger(quantity)) return record(desk, 'reject', 'Enter a whole number of contracts above zero')
  if (limitTicks !== null && !positiveInteger(limitTicks)) {
    return record(desk, 'reject', 'Limit price must be a positive whole tick')
  }

  // Reserve capacity independently in each direction. Opposite orders
  // might never execute, so they cannot offset the proposed trade.
  const exposure = side === 'buy' ? desk.position : -desk.position
  const reserved = desk.orders.reduce((sum, order) =>
    order.side === side ? sum + order.quantity : sum, 0)
  if (quantity > desk.maxPosition - exposure - reserved) {
    return record(desk, 'reject', 'Position limit of ' + contractCount(desk.maxPosition) +
      (reserved ? ' includes working orders' : ' would be exceeded'))
  }

  const order = { id: desk.nextOrderId++, side, quantity, limitTicks }
  if (crossed(order, desk.mark)) return fill(desk, order)
  desk.orders = [...desk.orders, order]
  const label = side === 'buy' ? 'Buy limit' : 'Sell limit'
  record(desk, 'working', label + ' for ' + contractCount(quantity), {
    orderId: order.id, side, quantity, limitTicks
  })
}

function flatten(desk) {
  for (const order of desk.orders) {
    record(desk, 'cancel', 'Canceled limit order #' + order.id, { orderId: order.id })
  }
  desk.orders = []
  if (desk.position) {
    fill(desk, {
      id: desk.nextOrderId++, side: desk.position > 0 ? 'sell' : 'buy',
      quantity: Math.abs(desk.position)
    })
  }
}

function quote(desk, ticks) {
  if (!positiveInteger(ticks)) throw new RangeError('Invalid quote')
  desk.mark = ticks
  markToMarket(desk)

  // Check the risk boundary before matching any orders at this quote.
  // A gap settles at the observed price, even if it overshoots the cap.
  if (!desk.locked && desk.equity <= -desk.lossLimit) {
    flatten(desk)
    desk.locked = true
    return record(desk, 'risk', 'Loss limit reached. Position closed and session locked.')
  }

  // All fills at one mark preserve equity. Earlier resting orders fill first.
  if (desk.orders.length) {
    desk.orders = desk.orders.filter(order => {
      if (!crossed(order, ticks)) return true
      fill(desk, order)
      return false
    })
  }
}

/** Pure transition. Helpers mutate only this shallow draft and replace
 * changed arrays and records, leaving prior snapshots safe for replay. */
export function reduceDesk(state, action) {
  const desk = { ...state }
  switch (action.type) {
    case 'quote':
      quote(desk, action.ticks)
      break
    case 'order':
      submit(desk, action)
      break
    case 'cancel':
      if (desk.orders.some(order => order.id === action.id)) {
        desk.orders = desk.orders.filter(order => order.id !== action.id)
        record(desk, 'cancel', 'Canceled limit order #' + action.id, { orderId: action.id })
      } else {
        record(desk, 'reject', 'Order is no longer working')
      }
      break
    case 'flatten':
      flatten(desk)
      break
    default:
      throw new TypeError('Unknown desk action')
  }
  return desk
}
