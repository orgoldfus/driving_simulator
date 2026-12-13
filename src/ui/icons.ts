const paths = {
  check: '<path d="m4 12 5 5L20 6" stroke-width="2.5"/>',
  lane: '<path d="M3 21 6 3m15 18L18 3M12 3v3m0 12v3M8 18v-4l8-5m-4-1 4 1-1 4"/>',
  crossing: '<path d="M2 6h20M2 18h20M4 9v6m4-6v6m4-6v6m4-6v6m4-6v6"/>',
  distance: '<path d="M4 3h16M4 21h16M12 6v12m-3-9 3-3 3 3m-6 6 3 3 3-3"/>',
  shuffle: '<path d="M3 6h4l10 12h4m-3-3 3 3-3 3M3 18h4l3-4m4-5 3-3h4m-3-3 3 3-3 3"/>',
  road: '<path d="m2 21 6-18m14 18L16 3M12 3v3m0 4v3m0 4v4"/>',
  parking: '<path d="M7 20V4h6a4.5 4.5 0 0 1 0 9H7"/>',
  roundabout: '<path d="M9 4a8 8 0 0 1 11 6m-3-2 3 2 2-3M19 15a8 8 0 0 1-11 4m2-3-3 3 2 3M4 15a8 8 0 0 1 3-10m-1 3 1-3-4-1"/>',
  junction: '<path d="M9 3v6H3m12-6v6h6M3 15h6v6m12-6h-6v6"/>',
  rain: '<path d="M6 15a4 4 0 0 1-1-8 6 6 0 0 1 11-1 4.5 4.5 0 1 1 2 9M9 14l-2 5m6-5-2 5m6-3-2 5"/>',
  chevron: '<path d="m9 5 7 7-7 7" stroke-width="3"/>',
  glance: '<path d="M2 12Q12-3 22 12 12 27 2 12Z"/><circle cx="15" cy="12" r="3" fill="currentColor"/>',
  center: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>',
  wiper: '<path d="M2 7Q12 1 22 7l-3 12q-7-3-14 0zM12 17l6-8m-8 4 6-6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 5 2.2Q12 12 12 14m0 3v.1"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  play: '<path d="m8 5 11 7-11 7z"/>',
  pause: '<path d="M9 5v14m6-14v14"/>',
  audio: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3zm13 1 5 5m0-5-5 5"/>',
  keyboard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h1m4 0h1m4 0h1M6 13h1m4 0h1m4 0h1m-8 3h6"/>',
  warning: '<path d="m12 3 10 17H2zM12 9v4m0 3v.2"/>',
  location: '<path d="M19 10c0 5-7 11-7 11s-7-6-7-11a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  reverse: '<path d="M20 18v-5a4 4 0 0 0-4-4H4m5-5L4 9l5 5"/>',
  straight: '<path d="M12 20V4m-5 5 5-5 5 5"/>',
  left: '<path d="M17 21v-6a5 5 0 0 0-5-5H4m5-5-5 5 5 5"/>',
  right: '<path d="M7 21v-6a5 5 0 0 1 5-5h8m-5-5 5 5-5 5"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m16 8-2 6-6 2 2-6z"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
} as const

export type IconName = keyof typeof paths

export function icon(name: IconName, extraClass = '') {
  return `<svg class="icon ${extraClass}" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`
}
