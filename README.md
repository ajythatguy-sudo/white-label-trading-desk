# White-label trading desk

[![Kiteframe with a synthetic candlestick chart. Open the simulator.](preview.svg)](https://ajythatguy-sudo.github.io/white-label-trading-desk/)

[**Open the interactive desk**](https://ajythatguy-sudo.github.io/white-label-trading-desk/) · [Order engine](engine.mjs) · [Browser tests](tests/desk.spec.ts) · [CI runs](https://github.com/ajythatguy-sudo/white-label-trading-desk/actions/workflows/test.yml)

I built this simulator to explore a question I run into as both a trader and an engineer. What should a trading platform do when a price jumps straight past a loss limit?

The desk runs entirely in the browser. Three fictional workspaces share one execution engine and a repeatable price tape. Each has its own account, trading rules, brand and replay clock.

## Reproduce a gap in 30 seconds

1. Start on **Kiteframe** at 10:46 with one open contract. Try buying **5** more. The event log shows why the order was rejected.
2. Buy **4** instead. Click the step button to the right of Replay four times.
3. At 10:50 the desk closes all five contracts and locks. Check **Fills** and **Event log**. P&L moved from −$230 to −$1,230 between quotes. The $500 rule triggered the exit, but there was no tradeable price at exactly −$500.
4. Switch to **Harborline** from the top left. It starts flat with a three-contract cap. Customize the logo, name, theme and accent in **Brand studio**, then switch back. Kiteframe is still locked until you reset it.

## How it works

| Module | Responsibility |
| --- | --- |
| [Engine](engine.mjs) | A pure state transition handles quotes, market and limit orders, cancels and flattening. Prices settle in integer ticks. FIFO lots determine realized P&L even when a trade reverses the position. |
| [Session](session.mjs) | Account presets, a logical clock and timestamped events. The opening trades pass through the same engine as user orders. |
| [Tape](tape.mjs) | A seeded synthetic series with one-minute bars and a volume-weighted average price. Five-minute bars include only the data already replayed. |
| [Chart](chart.mjs) | A responsive Canvas candlestick chart with volume, average entry, VWAP and pointer or arrow-key inspection. |
| [Desk](main.mjs) | Ticket controls, replay speeds, theme previews and a rolling 100-event ledger per workspace. |

### Two details worth testing

- **Working orders reserve capacity.** A resting sell might never fill. It cannot offset the exposure of a new buy at admission time. The engine checks long and short exposure separately.
- **A fill at the current mark cannot change equity.** It can move dollars between realized and unrealized P&L. A regression test checks this over a sequence of changing prices and orders.

## Run locally

Use Node 22 or later and Python 3. The app has no runtime packages. Serve the repository root and open [localhost:4173](http://127.0.0.1:4173/).

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Run the engine and tape tests with `npm test`. For browser tests, stop the local server first. Playwright starts its own.

```sh
npm install --ignore-scripts
npx playwright install chromium
npm run browser
```

## Scope

IDX, the accounts and all prices are fictional. One quote arrives at each minute close. Orders execute in full at that quote when eligible. Wicks are chart information only. There is no order book, latency model, commission or live trading connection.

All state lives in memory and resets on reload. Workspace separation demonstrates application behavior in a single browser, with no authentication or production tenant boundary. There are no customer records, private services, analytics or API keys.
