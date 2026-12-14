import { touchControls, touchHelp } from './touch'
import { city, cityMatch, places } from '../content/tel-aviv'
import { DISTRICT_STARTS } from '../content/neighborhood'
import { createMinimap } from './minimap'
import cityPreview from '../../docs/verification/tel-aviv.jpg'
import cockpitPreview from '../../design/drive-preview.jpg'
import { icon, type IconName } from './icons'
import { strings, type Locale, type TextKey } from './locale'
import type { SessionSpec, WorldSnapshot } from '../sim/types'

import { drillNames, type Preferences } from '../app/practice'

const drillIcons = {
  roundabout: 'roundabout', intersection: 'junction', left: 'left', lane: 'lane', crossing: 'crossing',
  parking: 'parking', following: 'distance', traffic: 'road', rain: 'rain', mixed: 'shuffle',
} satisfies Record<Exclude<Preferences['mode'], 'free'>, IconName>

const destinations = {
  harbor: { en: 'Marina', he: 'המרינה' },
  pier: { en: 'South Pier', he: 'המזח הדרומי' },
  vineyard: { en: 'Cypress Drive', he: 'דרך הברושים' },
  kilns: { en: 'Kiln Row', he: 'רחוב הכבשנים' },
  green: { en: 'Circular Park', he: 'הפארק העגול' },
  studios: { en: 'Studio Mews', he: 'סמטת האמנים' },
  orchard: { en: 'Olive Orchard', he: 'מטע הזיתים' },
  campus: { en: 'University Campus', he: 'הקמפוס' },
  skyline: { en: 'Tower Square', he: 'כיכר המגדלים' },
  lagoon: { en: 'Lagoon Park', he: 'הלגונה' },
  village: { en: 'Stone Village', he: 'הכפר' },
  market: { en: 'Market', he: 'השוק' },
  school: { en: 'School', he: 'בית הספר' },
  park: { en: 'Park', he: 'הפארק' },
  home: { en: 'Residential street', he: 'רחוב מגורים' },
  promenade: { en: 'Olive Promenade', he: 'טיילת הזיתים' },
  'old-town': { en: 'Old Quarter', he: 'הרובע הישן' },
  community: { en: 'Community Center', he: 'המרכז הקהילתי' },
} as const

export function destinationName(id: string, locale: Locale) {
  return places[id as keyof typeof places]?.[locale] ?? destinations[id as keyof typeof destinations]?.[locale] ?? id
}

export function destinationOptions(locale: Locale, selected: string | null, city = false) {
  const t = strings[locale]
  return `<option value="">${t.noDestination}</option>${(city ? [places, destinations] : [destinations, places]).map(group => {
    const label = group === places ? (locale === 'he' ? 'תל אביב' : 'Tel Aviv') : (locale === 'he' ? 'רובע הזית' : 'Olive Quarter')
    return `<optgroup label="${label}">${Object.keys(group).map(id =>
      `<option value="${id}" ${id === selected ? 'selected' : ''}>${destinationName(id, locale)}</option>`).join('')}</optgroup>`
  }).join('')}`
}

function keys(values: string[]) {
  return values.map(key => `<kbd>${key}</kbd>`).join('')
}

export function controls(locale: Locale, transmission: SessionSpec['transmission'], expanded = false) {
  const t = strings[locale]
  const bindings: { label: TextKey; keys: string[] }[] = [
    { label: 'steer', keys: ['A', 'D'] },
    { label: 'accelerate', keys: ['W'] },
    { label: 'brake', keys: ['S', '↓'] },
    { label: 'firmBrake', keys: ['Space'] },
    { label: 'look', keys: [t.lookGesture] },
    { label: 'glance', keys: ['Q', 'E'] },
  ]
  if (!expanded) {
    bindings.push({ label: 'turnSignals', keys: ['Z', 'X'] })
    if (transmission === 'manual') bindings.push({ label: 'shift', keys: ['1–5'] })
    bindings.push({ label: 'reverse', keys: ['R'] })
  }
  if (expanded) bindings.push(
    { label: 'glanceWide', keys: ['Q', 'E'] },
    { label: 'center', keys: ['C'] },
    { label: 'signalLeft', keys: ['Z'] },
    { label: 'signalRight', keys: ['X'] },
    { label: 'wipers', keys: ['V'] },
    { label: 'reverse', keys: ['R'] },
    { label: 'neutral', keys: ['N'] },
    transmission === 'manual' ? { label: 'shift', keys: ['1–5', 'J', 'L'] } : { label: 'drive', keys: ['F'] },
    { label: 'pause', keys: ['Esc'] },
  )
  return bindings.map(binding => `<span class="binding"><span class="keys" dir="ltr">${keys(binding.keys)}</span><span>${t[binding.label]}</span></span>`).join('')
}

function brand(text: string) {
  return `<span class="brand"><span class="brand-mark">${icon('road')}</span><span>${text}</span></span>`
}

export function roadPreview(locale: Locale, telAviv: boolean) {
  const t = strings[locale]
  const caption = telAviv ? locale === 'he' ? 'כיכר דיזנגוף · תל אביב' : 'Dizengoff Square · Tel Aviv' : t.streets
  return `<img src="${telAviv ? cityPreview : cockpitPreview}" alt="${telAviv ? caption : t.previewDescription}" fetchpriority="high">
    <figcaption>${icon('location')}${caption}</figcaption>`
}

export function launcher(locale: Locale, settings: Preferences, touch = false) {
  const t = strings[locale]
  const he = locale === 'he'
  const select = (field: 'density' | 'timing' | 'count', options: Record<string, string>) =>
    `<select id="${field}" name="${field}">${Object.entries(options).map(([key, label]) =>
      `<option value="${key}" ${key === String(settings[field]) ? 'selected' : ''}>${label}</option>`).join('')}</select>`
  const choices = Object.keys(drillIcons) as (keyof typeof drillIcons)[]
  return `
    <div class="launcher">
      <div class="launch-shell">
        <header class="site-header">
          ${brand(t.brand)}
          <div class="header-actions">
            <button class="text-button" type="button" data-action="history">${icon('clock')}${he ? 'התקדמות' : 'Progress'}</button>
            <button type="button" class="control-link" data-action="controls" title="${t.controls}" aria-label="${t.controls}">${icon(touch ? 'help' : 'keyboard')}<span>${t.controls}</span></button>
            <button class="locale-button" type="button" data-action="locale" aria-label="${t.localeAction}">
              <span class="${locale === 'en' ? 'language-active' : ''}" lang="en">EN</span><span class="locale-divider"></span><span class="${locale === 'he' ? 'language-active' : ''}" lang="he">עברית</span>
            </button>
          </div>
        </header>
        <main class="launch-main">
          <section class="choices">
            <h1>${t.title}</h1>
            <fieldset class="scenario-picker">
              <legend class="sr-only">${t.practice}</legend>
              <label class="scenario-row regular">
                <input type="radio" name="scenario" value="free" ${settings.mode === 'free' ? 'checked' : ''}>
                <span class="scenario-icon">${icon('compass')}</span>
                <span class="scenario-text"><strong>${t.freeTitle}</strong><small>${t.freeDesc}</small></span>
                <span class="radio-marker">${icon('check')}</span>
              </label>
              <strong class="practice-caption">${he ? 'תרגול רציף' : 'Continuous practice'}</strong>
              ${choices.map(key => `
                <label class="scenario-row">
                  <input type="radio" name="scenario" value="${key}" ${settings.mode === key ? 'checked' : ''}>
                  <span class="scenario-icon">${icon(drillIcons[key])}</span>
                  <span class="scenario-text"><strong>${key === 'mixed' ? he ? 'תרגול משולב' : 'Mixed practice' : drillNames[key][locale]}</strong></span>
                  <span class="radio-marker">${icon('check')}</span>
                </label>`).join('')}
            </fieldset>
          </section>
          <div class="start-console">
            <figure class="road-preview">${roadPreview(locale, settings.mode === 'free' && settings.start === 'tel-aviv')}</figure>
            <div class="destination-field" ${settings.mode !== 'free' ? 'hidden' : ''}>
              <label for="startPoint">${locale === 'he' ? 'נקודת מוצא' : 'Start from'}</label>
              <select name="startPoint" id="startPoint">
                <option value="tel-aviv" ${settings.start === 'tel-aviv' ? 'selected' : ''}>${he ? 'תל אביב · דיזנגוף' : 'Tel Aviv · Dizengoff'}</option>
                <option value="" ${!settings.start ? 'selected' : ''}>${locale === 'he' ? 'בחירה אקראית' : 'Random start'}</option>
                ${Object.keys(DISTRICT_STARTS).map(id => `<option value="${id}" ${settings.start === id ? 'selected' : ''}>${destinationName(id,locale)}</option>`).join('')}
              </select>
              <label for="destination">${t.destination} <small>${t.optional}</small></label>
              <select id="destination" name="destination">${destinationOptions(locale, settings.destination ?? null, settings.start === 'tel-aviv')}</select>
            </div>
            <div class="destination-field practice-settings" ${settings.mode === 'free' ? 'hidden' : ''}>
              <label for="density">${he ? 'עומס תנועה' : 'Traffic'}</label>
              ${select('density', he ? {light:'קל', medium:'בינוני', busy:'כבד'} : {light:'Light', medium:'Medium', busy:'Busy'})}
              <label for="count">${he ? 'חזרות' : 'Attempts'}</label>
              ${select('count', { 5:'5', 10:'10', 20:'20', 0:he ? 'ללא הגבלה' : 'Unlimited' })}
            </div>
            <div class="destination-field feedback-field">
              <label for="timing">${he ? 'משוב' : 'Feedback'}</label>
              ${select('timing', he ? {now:'מיידי', after:'בסוף כל תרגיל', end:'בסוף האימון'} :
                {now:'Immediate', after:'After each exercise', end:'End of session'})}
            </div>
            <fieldset class="transmission-picker">
              <legend>${t.transmission}</legend>
              <div class="segmented">
                <label><input type="radio" name="transmission" value="automatic" ${settings.transmission === 'automatic' ? 'checked' : ''}><span>${t.automatic}</span></label>
                <label><input type="radio" name="transmission" value="manual" ${settings.transmission === 'manual' ? 'checked' : ''}><span>${t.manual}</span></label>
              </div>
            </fieldset>
            <button class="primary-button start-button" type="button" data-action="start">${t.start}${icon('arrow', 'directional')}</button>
          </div>
          <div class="quick-keys">${controls(locale, settings.transmission)}</div>
        </main>
      </div>
    </div>`
}

export function driveInterface(locale: Locale, spec: SessionSpec, muted: boolean, touch = false) {
  const t = strings[locale]
  const title = spec.drill ? drillNames[spec.drill][locale] : t.freeTitle
  return `
    <main class="drive-screen">
      <div class="view-host" tabindex="-1"></div>
      <header class="drive-toolbar">
        <div class="drive-identity"><span class="brand-mark">${icon('road')}</span><strong>${title}</strong><span class="drive-weather"></span></div>
        <div class="drive-actions">
          ${!spec.drill ? `<label class="drive-destination"><span class="sr-only">${t.destination}</span>${icon('location')}<select name="destination">${destinationOptions(locale, spec.destination ?? null, spec.start === 'tel-aviv')}</select></label>` : ''}
          <button class="finish-button" data-action="finish">${locale === 'he' ? 'סיום' : 'Finish'}</button>
          <button class="icon-button sound-button" type="button" data-action="sound" aria-label="${muted ? t.soundOff : t.soundOn}" title="${muted ? t.soundOff : t.soundOn}">${icon(muted ? 'mute' : 'audio')}</button>
          <button class="icon-button" type="button" data-action="controls" aria-label="${t.controls}" title="${t.controls}">${icon(touch ? 'help' : 'keyboard')}</button>
          <button class="icon-button pause-button" type="button" data-action="pause" aria-label="${t.pause}" title="${t.pause}">${icon('pause')}</button>
        </div>
      </header>
      <aside class="drill-prompt" hidden></aside>
      <aside class="navigation" hidden><span class="maneuver-icon"></span><span><strong></strong><small></small></span></aside>
      <div class="drive-toast" role="status" hidden></div>
      ${spec.mode === 'free' ? '<a class="osm-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>' : ''}
      <canvas class="minimap" width="480" height="480" role="img" aria-label="${locale === 'he' ? 'מפת כבישים, מיקום וכיוון הנסיעה' : 'Road map, position and heading'}"></canvas>
      <div class="drive-instruments">
        <div class="turn-signals" data-direction="off" data-lit="false" dir="ltr">
          <span class="turn-signal-left">${icon('arrow')}</span>
          <span class="turn-signal-right">${icon('arrow')}</span>
          <span class="sr-only turn-signal-status" role="status"></span>
        </div>
        <div class="speed-indicator"><strong class="speed-value">0</strong><span>${t.kmh}</span></div>
        <span class="gear-indicator" dir="ltr"></span>
        <span class="first-gear binding" hidden><kbd>1</kbd>${t.firstGear}</span>
        <span class="wiper-indicator" aria-label="${t.wipers}" title="${t.wipers}" hidden>${icon('rain')}</span>
        <div class="posted-limit"><span>${t.speedLimit}</span><strong class="limit-indicator" dir="ltr"></strong></div>
      </div>
      ${touch ? touchControls(locale, spec.transmission) : ''}
    </main>`
}

export function createHud(root: HTMLElement, locale: Locale, spec: SessionSpec) {
  const t = strings[locale]
  const find = (selector: string) => root.querySelector<HTMLElement>(selector)!
  const drawMap = createMinimap(root.querySelector<HTMLCanvasElement>('.minimap')!, spec.mode === 'free')
  const speed = find('.speed-value')
  const gear = find('.gear-indicator')
  const gearButtons = root.querySelectorAll<HTMLElement>('.gears button')
  const firstGear = find('.first-gear')
  const limit = find('.limit-indicator')
  const signals = find('.turn-signals')
  const signalStatus = find('.turn-signal-status')
  const weather = find('.drive-weather')
  const wiper = find('.wiper-indicator')
  const navigation = find('.navigation')
  const maneuver = find('.maneuver-icon')
  const instruction = find('.navigation strong')
  const distance = find('.navigation small')
  const street = find('.drive-identity strong')
  const toast = find('.drive-toast')
  const put = (element: HTMLElement, value: string) => {
    if (element.textContent !== value) element.textContent = value
  }
  let lastManeuver = ''
  let lastWeather = ''
  let toastUntil = 0
  return {
    update(snapshot: WorldSnapshot) {
      drawMap(snapshot)
      const player = snapshot.player
      if (snapshot.telAviv) {
        const road = city.roads[Number(cityMatch(player).road.id.slice(3))]
        const name = locale === 'he' ? road.name : road.en || road.name
        put(street, [locale === 'he' ? 'תל אביב' : 'Tel Aviv', name].filter(Boolean).join(' · '))
      } else if (spec.mode === 'free') {
        put(street, locale === 'he' ? 'רובע הזית' : 'Olive Quarter')
      }
      put(speed, String(Math.round(player.speed * 3.6)))
      const selectedGear = player.gear < 0 ? 'R' : player.gear === 0 ? 'N' : spec.transmission === 'automatic' ? 'D' : String(player.gear)
      if (gear.textContent !== selectedGear) {
        put(gear, selectedGear)
        for (const button of gearButtons) button.setAttribute('aria-pressed', String(button.textContent === selectedGear))
      }
      firstGear.hidden = spec.transmission !== 'manual' || player.gear !== 0
      put(limit, String(snapshot.limit))
      const direction = snapshot.turnSignal?.direction ?? 'off'
      if (signals.dataset.direction !== direction) {
        signals.dataset.direction = direction
        put(signalStatus, direction === 'left' ? t.signalLeftOn : direction === 'right' ? t.signalRightOn : t.signalsOff)
      }
      const lit = String(snapshot.turnSignal?.lit ?? false)
      if (signals.dataset.lit !== lit) signals.dataset.lit = lit
      wiper.hidden = !player.wiper
      const phase = snapshot.conditions.phase
      if (lastWeather !== phase) {
        lastWeather = phase
        weather.innerHTML = phase === 'rain' ? `${icon('rain')}${t.rain}` : phase === 'clear' ? t.dry : t[phase]
      }
      if (toastUntil && snapshot.tick >= toastUntil) {
        toast.hidden = true
        toastUntil = 0
      }
      const nav = snapshot.navigation
      navigation.hidden = !nav
      if (nav) {
        const key = nav.maneuver
        if (lastManeuver !== key) {
          lastManeuver = key
          const symbol = key === 'arrive' ? 'location' : key === 'roundaboutExit' ? 'roundabout' : key
          maneuver.innerHTML = icon(symbol)
        }
        const label = key === 'arrive' ? t.arrived : key === 'roundaboutExit' && nav.exit ? `${t.roundaboutExit} ${nav.exit}` : t[key]
        put(instruction, label)
        put(distance, key === 'arrive' ? destinationName(nav.destination, locale) : `${Math.round(nav.distance)} ${t.metres} · ${destinationName(nav.destination, locale)}`)
      }
    },
    clear() { toast.hidden = true; toastUntil = 0; lastManeuver = "" },
    notify(message: string, tick: number, warning: boolean, details: string[] = []) {
      toast.innerHTML = `${icon(warning ? 'warning' : 'location')}<div><strong>${message}</strong>${details.map(detail => `<span>${detail}</span>`).join('')}</div>`
      toast.hidden = false
      toast.dataset.warning = String(warning)
      toastUntil = tick + 175
    },
  }
}

export type Panel = 'loading' | 'paused' | 'crashed' | 'error' | 'controls'

export function panel(locale: Locale, type: Panel, fromDrive: boolean, transmission: SessionSpec['transmission'], lostFocus = false, touch = false) {
  const t = strings[locale]
  const actions = type === 'paused'
    ? `<button class="primary-button" type="button" data-action="resume">${icon('play')}${t.resume}</button><button class="secondary-button" type="button" data-action="retry">${t.retry}</button><button class="secondary-button" type="button" data-action="new">${t.newDrive}</button>`
    : type === 'crashed' || type === 'error'
      ? `<button class="primary-button" type="button" data-action="retry">${icon('reverse')}${t.retry}</button><button class="secondary-button" type="button" data-action="new">${t.newDrive}</button>`
      : ''
  const title = type === 'paused' ? t.pausedTitle : type === 'crashed' ? t.crashTitle : type === 'error' ? t.errorTitle : type === 'controls' ? t.controls : t.loading
  const description = type === 'paused' ? lostFocus ? t.focusDescription : t.pausedDescription : type === 'crashed' ? t.crashDescription : type === 'error' ? t.errorDescription : ''
  return `<dialog class="session-dialog" data-panel="${type}" aria-labelledby="session-title">
    ${type === 'controls' ? `<button type="button" class="icon-button close-dialog" data-action="close-controls" aria-label="${t.close}">${icon('close')}</button>` : ''}
    <h2 id="session-title">${title}</h2>
    ${description ? `<p>${description}</p>` : ''}
    ${type === 'controls' ? `${touch ? touchHelp(locale, transmission) : `<div class="full-controls">${controls(locale, transmission, true)}</div>`}${fromDrive ? `<div class="dialog-actions"><button class="primary-button" type="button" data-action="resume">${t.resume}</button></div>` : ''}` : ''}
    ${actions ? `<div class="dialog-actions">${actions}</div>` : ''}
  </dialog>`
}
