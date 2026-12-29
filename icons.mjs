// Only these static shapes can appear in the SVG markup.
const shapes = {
  down: '<path d="m6 9 6 6 6-6"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  chart: '<path d="M3 4v16h18M6 15l5-6 4 3 6-7"/>',
  palette: `<path d="M12 2.5a9.5 9.5 0 1 0 0 19c2 0 2.8-1.5 2-3.1-1-2 .2-3.9 2.4-3.9h1.4c2.5 0 3.7-1.8 3.7-4.1 0-4.6-4.6-7.9-9.5-7.9Z"/>
    <path stroke-width="2.8" d="M6.7 12.8h.01M9 8h.01M14.2 7.1h.01M17.5 10.5h.01"/>`,
  code: '<path d="m6.5 7.5-4.5 4.5 4.5 4.5m11-9 4.5 4.5-4.5 4.5M14 4l-4 16"/>',
  bars: `<path d="M5 7v3m0 7v4M12 2v3m0 8v4m7-12v3m0 7v4"/>
    <rect x="3" y="10" width="4" height="7" rx=".7"/>
    <rect x="10" y="5" width="4" height="8" rx=".7" fill="currentColor"/>
    <rect x="17" y="8" width="4" height="7" rx=".7"/>`,
  wave: '<path d="M2 14c3 0 4-7 7-7s3 10 6 10 4-7 7-7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  reset: '<path d="M3.5 4.5v5h5M3.5 9.5a8.7 8.7 0 1 1 .7 7"/>',
  play: '<path fill="currentColor" d="M6.5 4.5 19 12 6.5 19.5Z"/>',
  pause: '<path fill="currentColor" d="M6 5h3.5v14H6zM14.5 5H18v14h-3.5z"/>',
  step: '<path d="M5 5.5 15 12 5 18.5ZM19 5v14"/>',
  upRight: '<path d="M5.5 18.5 18.5 5.5m-11 0h11v11"/>',
  downRight: '<path d="m5.5 5.5 13 13m-11 0h11v-11"/>',
  close: '<path d="M5.5 5.5 18.5 18.5m0-13-13 13"/>',
  check: '<path d="m4 12 5 5 11-11"/>',
  shield: '<path d="M12 2.5 20 6v5c0 5.1-3.4 8-8 10.5C7.4 19 4 16.1 4 11V6Z"/><path d="m8.5 11.5 2.5 2.6 4.7-5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.4 9.5a2.6 2.6 0 1 1 4.2 2.1c-1 .8-1.6 1-1.6 2.1M12 17h.01"/>'
}

export function icon(name) {
  if (typeof name !== 'string' || !Object.hasOwn(shapes, name)) {
    throw new RangeError('Unknown desk icon')
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"
    stroke-linejoin="round" aria-hidden="true">${shapes[name]}</svg>`
}
