import { icon } from './icons'
import { strings, type Locale } from './locale'
import type { Transmission } from '../sim/types'

export function landscapeGate(pause: () => void) {
  const portrait = matchMedia('(orientation: portrait)')
  const gate = document.createElement('dialog')
  gate.className = 'rotate-device'
  gate.setAttribute('aria-labelledby', 'rotate-title')
  gate.oncancel = event => event.preventDefault()
  document.body.append(gate)
  const sync = () => {
    if (!portrait.matches) return gate.close()
    pause()
    const he = document.documentElement.lang === 'he'
    gate.innerHTML = `<svg width="96" height="96" viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <g transform="rotate(-45 48 48)"><rect x="29" y="14" width="38" height="68" rx="7"/><path d="M44 74h8"/></g>
      <path d="M52 9q32 3 35 35m-10-8 10 8 6-11M44 87Q12 84 9 52m10 8L9 52 3 63"/></svg>
      <h1 id="rotate-title">${he ? 'סובבו את המכשיר' : 'Rotate your device'}</h1>
      <p>${he ? 'כדי לנהוג, החזיקו את המכשיר לרוחב.' : 'Hold it sideways to drive in landscape.'}</p>`
    gate.showModal()
  }
  portrait.addEventListener('change', sync)
  sync()
  return portrait
}

export function touchControls(locale: Locale, transmission: Transmission) {
  const t = strings[locale]
  const he = locale === 'he'
  const button = (code: string, label: string, face: string) =>
    `<button type="button" data-code="${code}" aria-label="${label}">${face}</button>`
  const gears = transmission === 'manual'
    ? button('KeyJ', he ? 'הורדת הילוך' : 'Shift down', '−') + button('KeyL', he ? 'העלאת הילוך' : 'Shift up', '+')
    : button('KeyF', t.drive, 'D')
  return `<div class="touch-controls" dir="ltr">
    <div class="steering">
      ${button('KeyZ', t.signalLeft, icon('arrow'))}
      ${button('KeyX', t.signalRight, icon('arrow'))}
      ${button('KeyA', he ? 'היגוי שמאלה' : 'Steer left', icon('chevron'))}
      ${button('KeyD', he ? 'היגוי ימינה' : 'Steer right', icon('chevron'))}
    </div>
    <div class="touch-console">
      <div class="look-buttons">
        ${button('KeyQ', he ? 'מבט שמאלה' : 'Look left', icon('glance'))}
        ${button('KeyC', t.center, icon('center'))}
        ${button('KeyE', he ? 'מבט ימינה' : 'Look right', icon('glance'))}
        ${button('KeyV', t.wipers, icon('wiper'))}
      </div>
      <div class="gears">
        ${button('KeyR', t.reverse, 'R')}${button('KeyN', t.neutral, 'N')}${gears}
      </div>
    </div>
    <div class="pedals">
      ${button('KeyS', t.brake, he ? 'בלם' : 'BRAKE')}
      ${button('KeyW', t.accelerate, he ? 'גז' : 'GAS')}
    </div>
  </div>`
}

export function touchHelp(locale: Locale, transmission: Transmission) {
  const he = locale === 'he'
  const hints = he ? [
    'החזיקו את החצים הגדולים להיגוי. לחצו על החצים הקטנים לאיתות או לביטולו.',
    'החזיקו את דוושת הגז להאצה או את הבלם לבלימה הדרגתית.',
    'גררו את התצוגה כדי להביט סביב. החזיקו סמל עין למבט של 45°, או הקישו פעמיים והחזיקו למבט של 90°. הכוונת מחזירה את המבט קדימה.',
    transmission === 'manual' ? 'התחילו עם + להילוך ראשון. החליפו הילוכים עם + ו־−.' : 'בחרו D לנסיעה קדימה.',
    'בחרו N לסרק או R לנסיעה לאחור לאחר עצירה. לחצו על סמל המגב להפעלה או לכיבוי.',
  ] : [
    'Hold the large arrows to steer. Tap the smaller arrows to signal or cancel.',
    'Hold GAS to accelerate or BRAKE to slow down gradually.',
    'Drag the view to look around. Hold an eye for 45°, or double-tap and hold for 90°. Tap the crosshair to face forward.',
    transmission === 'manual' ? 'Tap + for first gear. Use + and − to shift.' : 'Choose D to drive forward.',
    'Select N for neutral or stop and select R to reverse. Tap the windshield to toggle wipers.',
  ]
  return `<div class="touch-help">${hints.map(hint => `<p>${hint}</p>`).join('')}</div>`
}
