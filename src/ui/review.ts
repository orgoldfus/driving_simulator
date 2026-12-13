import { clean, needsRepeat, drillNames, exerciseTrends, trends, type readHistory, type Report } from '../app/practice'
import { coaching, labels, skillLabels, type Kind } from '../sim/assessment'
import { DrillRun } from '../sim/drills'
import { strings, type Locale } from './locale'

function clock(ticks: number) {
  const seconds = Math.floor(ticks / 60)
  return `<time dir="ltr">${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}</time>`
}

function button(action: string, title: string, primary = false) {
  return `<button type="button" class="${primary ? 'primary' : 'secondary'}-button" data-action="${action}">${title}</button>`
}

export function historyPanel(locale: Locale, entries: ReturnType<typeof readHistory>, saved: boolean) {
  const he = locale === 'he'
  const score = (values: boolean[]) => {
    const count = values.filter(Boolean).length
    return values.length ? `<bdi dir="ltr">${Math.round(count / values.length * 100)}% <small>(${count}/${values.length})</small></bdi>` : '—'
  }
  const rows = trends(entries).map(({ skill, previous, recent }) =>
    `<tr><td>${skillLabels[skill][locale]}</td><td>${score(previous)}</td><td>${score(recent)}</td></tr>`).join('')
  const exercises = exerciseTrends(entries).map(({ drill, previous, recent }) =>
    `<tr><td>${drillNames[drill][locale]}</td><td>${score(previous)}</td><td>${score(recent)}</td></tr>`).join('')
  const table = (title: string, body: string) => `<table><thead><tr><th>${title}</th><th>${he ? '20 קודמות' : 'Previous 20'}</th><th>${he ? '20 אחרונות' : 'Latest 20'}</th></tr></thead><tbody>${body}</tbody></table>`
  const date = new Intl.DateTimeFormat(he ? 'he-IL' : 'en-GB', { day:'numeric', month:'short', hour:'numeric', minute:'2-digit' })
  return `<div class="review-heading"><h2>${he ? 'התקדמות' : 'Progress'}</h2>${button('close-history', he ? 'חזרה' : 'Back')}</div>
    <p>${saved ? he ? 'נשמר בדפדפן זה בלבד.' : 'Saved in this browser only.' :
      he ? 'השמירה אינה זמינה. הנתונים זמניים.' : 'Storage unavailable. Progress lasts until you leave this page.'}</p>
    ${exercises ? `<p>${he ? 'תרגילים שהושלמו ללא טעויות שזוהו.' : 'Attempts completed without detected mistakes.'}</p>
      ${table(he ? 'תרגיל' : 'Exercise', exercises)}` : ''}
    ${rows ? `<p>${he ? 'אחוז ההזדמנויות ללא טעויות שזוהו לפי מיומנות.' :
      'Share of opportunities with no detected mistakes for each skill.'}</p>
      ${table(he ? 'מיומנות' : 'Skill', rows)}` :
    `<p>${he ? 'לאחר התרגול יופיע כאן פירוט לפי מיומנות.' : 'Skill results appear here as you practice.'}</p>`}
    ${entries.length ? `<h3>${he ? 'ניסיונות אחרונים' : 'Recent attempts'}</h3>` : ''}
    ${entries.slice(-20).reverse().map(e => `<div class="review-line recent"><time>${date.format(e.time)}</time><span>${e.mode === 'free' ? strings[locale].freeTitle : drillNames[e.mode][locale]}</span>
      ${clock(e.ticks)}<small class="${e.clean ? 'success' : e.issues ? 'issue' : ''}">${e.clean ? he ? 'ללא טעויות שזוהו' : 'No mistakes detected' : e.issues ? e.issues + (he ? ' הערות' : ' flagged') : he ? 'לא הושלם' : 'Incomplete'}</small></div>`).join('')}`
}

export function verdict(report: Report, locale: Locale) {
  const he = locale === 'he'
  if (report.outcome === 'missed') {
    const drill = report.recording.spec.drill
    if (drill === 'lane') return he ? 'המעבר לנתיב המבוקש לא הושלם' : 'Lane change incomplete'
    if (drill === 'following') return he ? 'המעקב אחרי הרכב לא הושלם' : 'Did not follow the lead car for the full route'
    if (drill === 'parking') return he ? 'יציאה מאזור החניה' : 'Left the parking area'
    if (drill === 'roundabout') return he ? 'היציאה בנתיב המבוקש לא הושלמה' : 'Did not finish in the requested exit lane'
    return he ? 'הנסיעה בנתיב המבוקש לא הושלמה' : 'Did not finish in the requested lane'
  }
  if (report.outcome === 'unfinished') return he ? 'לא הושלם' : 'Incomplete'
  if (report.outcome === 'crashed') return he ? 'התנגשות' : 'Collision'
  if (report.findings.length) return report.findings.length + (he ? ' הערות' : ' flagged')
  return he ? 'ללא טעויות שזוהו' : 'No mistakes detected'
}

export function summary(locale: Locale, reports: Report[], practice: boolean) {
  const he = locale === 'he'
  const total = reports.reduce((sum, r) => sum + r.ticks, 0)
  const completed = reports.filter(r => r.outcome !== 'unfinished')
  const flagged = reports.filter(needsRepeat)
  const issues = new Map<Kind, number>()
  for (const report of reports) {
    for (const f of report.findings) issues.set(f.kind, (issues.get(f.kind) ?? 0) + 1)
  }
  const byPriority = [...issues].sort(([a], [b]) => Number(coaching(a)) - Number(coaching(b)))
  const line = (index: number, tick: number, title: string) =>
    `<div class="review-line">${clock(tick)}<span>${title}</span>
    <button type="button" class="text-button" data-action="replay" data-index="${index}" data-tick="${tick}">${he ? 'צפייה חוזרת' : 'Replay'}</button></div>`
  const skills = trends(reports).map(({skill}) => {
    const values = reports.flatMap(r => r.results[skill] ?? [])
    return `<tr><td>${skillLabels[skill][locale]}</td><td dir="ltr">${values.filter(Boolean).length} / ${values.length}</td></tr>`
  }).join('')
  return `<div class="review-heading"><h2>${he ? 'סיכום האימון' : 'Session summary'}</h2>${clock(total)}</div>
    <div class="totals">
      ${practice ? `<span><b>${completed.length}</b>${he ? 'ניסיונות' : 'Attempts'}</span><span><b class="success">${completed.filter(clean).length}</b>${he ? 'ללא טעויות שזוהו' : 'No mistakes detected'}</span>` : ''}
      <span><b class="${issues.size ? 'issue' : ''}">${reports.reduce((sum,r) => sum + r.findings.length, 0)}</b>${he ? 'טעויות שזוהו' : 'Detected mistakes'}</span>
      ${practice ? `<span><b>${reports.filter(r => r.outcome === 'missed').length}</b>${he ? 'יעדים שהוחמצו' : 'Missed maneuvers'}</span>` : ''}
    </div>
    ${byPriority.map(([kind, count]) => `<div class="review-line"><b class="issue">×${count}</b><span>${coaching(kind) ? he ? 'תרגול · ' : 'Coaching · ' : ''}${labels[kind][locale]}</span></div>`).join('')}
    <div class="dialog-actions">
      ${practice && flagged.length ? button('mistakes', he ? 'תרגול טעויות' : 'Practice mistakes again', true) : ''}
      ${practice ? button('continue', he ? 'המשך תרגול' : 'Continue practicing', !flagged.length) : ''}
      ${button('new', he ? 'סיום' : 'Finish', !practice)}
      ${button('history', he ? 'התקדמות' : 'Progress')}
    </div>
    ${skills ? `<details><summary>${he ? 'ללא טעויות שזוהו לפי מיומנות' : 'Skill breakdown (no mistakes detected / total)'}</summary><table><tbody>${skills}</tbody></table></details>` : ''}
    <h3>${he ? 'סקירת הנסיעה' : 'Review your drive'}</h3>
    ${reports.map((report, index) => {
      const { recording, findings } = report
      const drill = recording.spec.drill
      const title = drill ? drillNames[drill][locale] : strings[locale].freeTitle
      return `<details ${reports.length === 1 ? 'open' : ''}>
        <summary>${index + 1}. ${title}<span class="${clean(report) ? 'success' : 'issue'}">${verdict(report, locale)}</span></summary>
        ${drill ? `<p>${new DrillRun(recording.spec).prompt[locale]}</p>` : ''}
        ${findings.map(f => line(index, f.tick, labels[f.kind][locale])).join('')}
        ${!findings.length || report.outcome === 'missed' ? line(index, recording.tick, verdict(report, locale)) : ''}
        <button type="button" class="text-button" data-action="repeat" data-index="${index}">${he ? 'ניסיון חוזר מההתחלה' : 'Retry from start'}</button>
      </details>`
    }).join('')}`
}
