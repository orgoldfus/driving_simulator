import { BUILDINGS, type BuildingSite } from './buildings'

// The slash is a painted line break. Keep each line short enough to read in motion.
const jokes = {
  snail: ['יצאתי אתמול/עוד רגע שם', 'אני לא איטי/אני בנוף', 'BORN TO BE/MILD', 'TURBO/ON BACKORDER'],
  cat: ['מי פה/הבוס? מיאו', 'הספה שלי/אתה רק משלם', 'I OWN/THE KEYBOARD', 'תשעה חיים/אפס חניות'],
  pita: ['בלי לחץ/אני בפיתה', 'רק שאלה/יש טחינה?', 'FEELING/FALAWFUL', 'נפל לי כדור/שלוש שניות!'],
  pigeon: ['שטפת אוטו?/איזה יופי', 'הפסל הזה/תפוס', 'BREAD/INSPECTOR', 'I BRAKE/FOR CRUMBS'],
  coffee: ['קודם קפה/אחר כך בני אדם', 'ער? בערך', 'DEPRESSO/NO ESPRESSO', 'הפוך חזק/נהג חלש'],
  fish: ['פקק בים?/זה זרם', 'מי שתה לי/את הים?', 'GONE FISHING/FOUND MYSELF', 'I FORGOT/WHERE I SWAM'],
  cone: ['פה עובדים/עליכם', 'פקק זה בעצם/מפגש חברים', 'TRAFFIC JAM/DJ', 'STILL HERE/SINCE 1998'],
  ghost: ['אני שקוף?/ידעתי!', 'מת לחניה', 'BOO!/USE YOUR BLINKER', 'GHOSTED/BY MY GPS'],
  avocado: ['אתמול קשה/היום מאוחר', 'מצמצת?/פספסת את העונה', 'RIPE FOR/12 SECONDS', 'YES, I KNOW/I COST EXTRA'],
  cactus: ['חיבוק?/על אחריותך', 'רגיש מבפנים', 'FREE HUGS/ONE PER PERSON', 'DO NOT PET/EVEN IF CUTE'],
  clock: ['עוד חמש דקות/כבר שעה', 'אני בדרך/למיטה', 'RUNNING LATE/COUNTS AS CARDIO', 'זמן זה כסף/אין לי עודף'],
  robot: ['שגיאה 404/חניה לא נמצאה', 'אני רובוט/איפה הרמזורים?', 'I FAILED/THE CAPTCHA', 'REBOOT ME/ON SUNDAY'],
  lemon: ['החיים נתנו לי/דו״ח', 'חמוץ לי/וטוב לי', 'MY CAR IS/ALSO A LEMON', 'SQUEEZE ME/PAST THIS BUS'],
  egg: ['לא להלחיץ/אני רך', 'עין על הכביש', 'JUST/HATCHED', 'SHELL WE/GO?'],
  moon: ['לא נרדם/יש לי משמרת', 'הלילה אני/מלא מעצמי', 'OUT OF/OFFICE TILL DUSK', 'I WORK/NIGHTS'],
  toast: ['יצאתי מהטוסטר/ישר לפקק', 'מורחים אותי', 'I USED TO/BE SO SOFT', 'BURNT OUT/BY BREAKFAST'],
  bee: ['דבש פה/חוץ מהפקקים', 'באתי לעקוץ/נשארתי לקפה', 'BEEP BEEP/WRONG SPECIES', 'HIVE GOT/PLACES TO BEE'],
  frog: ['קפצתי רגע', 'נשיקה?/אני כבר נסיך', 'TOADALLY/LOST', 'MY OTHER CAR/IS A LILY PAD'],
  mushroom: ['צצתי אחרי/הגשם', 'מי הזמין/תוספת פטריות?', 'I PREFER/THE SHADE', 'FUN GUY/ON BOARD'],
  pizza: ['אני חצוי/בקשר לאננס', 'אמרתי סלייס/לא סלפי', 'IN A RUSH?/TAKE A SLICE', 'DELIVERY/GOT HUNGRY'],
  sun: ['נעים בחוץ/אמר המזגן', 'רק ארבעים/בצל', 'SOLAR POWERED/LUNCH BREAK', 'SPF/ONE MILLION'],
  cloud: ['רחצת את האוטו?/אני בדרך', 'אני לא בוכה/זה טפטוף', 'RAIN CHECK?/APPROVED', 'PASSWORD/IS DRIZZLE'],
  pot: ['שתלו אותי/פה', 'מי הזיז לי/את השמש?', 'ROOTING/FOR YOU', 'CAN’T LEAVE/I’M POTTED'],
  ice: ['נמס לי/מהפקק', 'וניל זה גם/אופי', 'I SCREAM/AT POTHOLES', 'A CONE/WITH A DEGREE'],
  wheel: ['יש לי לחץ/אוויר', 'עוד סיבוב/ואני יורד', 'TIRED/SINCE MILE ONE', 'MY LIFE/IS A ROUNDABOUT'],
  pickle: ['מלפפון חמוץ/מחפש קשר רציני', 'אני בכלל/בחומץ', 'KIND OF/A BIG DILL', 'PICKLED/BY TRAFFIC'],
  alien: ['קחו אותי/לחומוס שלכם', 'חניה בכחול לבן/גם במאדים?', 'YOUR PLANET/NEEDS A ROUNDABOUT', 'EARTH HAS/WEIRD PARKING'],
  crown: ['מלך הכביש/נוסע באוטובוס', 'הכתר לוחץ/בצדדים', 'ROYALTY/ON A BUDGET', 'KING OF/THE WRONG LANE'],
  heart: ['הלב שלי תפוס/כמו החניה', 'אהבה ממבט/במראה', 'CRUSH ON/THE CROSSWALK', 'LOVE AT/FIRST LIGHT'],
  bus: ['חיכית לי?/באו עוד שניים', 'התחנה הבאה/בערך פה', 'I COME/IN THREES', 'WAVE EARLIER/NEXT TIME'],
  spray: ['קיר להשכרה/נוף לכביש', 'הקיר הזה/היה לבן קודם', 'WET PAINT/ASK MY SLEEVE', 'THIS WALL/NEEDED A HOBBY'],
  penguin: ['לבשתי חליפה/אין לי אירוע', 'מי כיבה/את המזגן?', 'FORMAL WEAR/CASUAL WADDLE', 'WILL WORK/FOR AIR CON'],
}

export type Mascot = keyof typeof jokes
export const pieces = (Object.keys(jokes) as Mascot[]).flatMap(mascot =>
  jokes[mascot].map((text, style) => ({ mascot, text, style })))

function wallFaces(site: BuildingSite) {
  if (site.id === 'olive-school' || site.id.startsWith('office-')) return []
  const v = Math.abs(Math.round(site.x*19 + site.z*37))
  const studio = /frontage-(kiln|pottery|studio|gallery)/.test(site.id)
  const faces = []
  if (!site.shop && ((studio && v%4 !== 2) || v%9 === 0 || site.id === 'featured-building-2')) faces.push(0)
  if (studio ? site.shop && v%3 === 1 : v%7 === 0) faces.push(1)
  return faces
}

// Deal each joke once per cycle, preferring characters furthest from their last appearances.
function assignWalls() {
  const walls = new Map<string, number>()
  const seen = new Map<Mascot, BuildingSite[]>()
  const available = new Set<number>()
  for (const site of BUILDINGS) {
    for (const face of wallFaces(site)) {
      if (!available.size) pieces.forEach((_, i) => available.add(i))
      let best = -1
      let score = -Infinity
      for (const i of available) {
        const others = seen.get(pieces[i].mascot) ?? []
        const distance = Math.min(1000, ...others.map(s => Math.hypot(s.x-site.x,s.z-site.z)))
        const tie = Math.sin(site.x*3 + site.z*7 + i*61.47)
        if (distance + tie > score) {
          score = distance + tie
          best = i
        }
      }
      available.delete(best)
      const mascot = pieces[best].mascot
      seen.set(mascot, [...seen.get(mascot) ?? [],site])
      walls.set(site.id + '/' + face,best)
    }
  }
  return walls
}
export const graffitiWalls = assignWalls()
