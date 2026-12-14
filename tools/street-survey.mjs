import { readFileSync, writeFileSync } from 'node:fs'
const { roads } = JSON.parse(readFileSync('src/content/tel-aviv.json'))
const streets = new Map()
for (const [index, { name, p }] of roads.entries()) {
  const key = name || 'Unnamed ' + index
  const street = streets.get(key) ?? { name: key, length: 0, longest: 0 }
  streets.set(key, street)
  for (let i = 1; i < p.length; i++) {
    const [x, z] = p[i - 1],
      [a, b] = p[i]
    const len = Math.hypot(a - x, b - z)
    const inside = Math.abs(z + b) < 2280 && x + a > -1600 && x + a < 2200
    if (inside) street.length += len
    const score = inside ? len : len / 10000
    if (score <= street.longest) continue
    street.longest = score
    const lat = (32.0795 - (z + b) / 221780).toFixed(6)
    const lon = (34.774 + (x + a) / 188840).toFixed(6)
    const heading = Math.round(360 + (Math.atan2(a - x, z - b) * 180) / Math.PI) % 360
    street.url =
      'https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=' +
      lat +
      ',' +
      lon +
      '&heading=' +
      heading +
      '&pitch=0'
  }
}
const rows = [...streets.values()].sort((a, b) => b.length - a.length)
const notes = JSON.parse(readFileSync('src/content/street-details.json'))
const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const items = rows.map(({ name, url }) => {
  const sample = notes[name] || '~No review'
  const fallback = sample.startsWith('~')
  const [label, ...details] = sample.split(' ')
  const address = /^\d+$/.test(label) ? 'No. ' + label : label
  return (
    '<tr><td><a dir="auto" href="' +
    escape(url) +
    '">' +
    escape(name) +
    '</a></td><td>' +
    (fallback ? '<span>Unverified · ' + escape(sample.slice(1)) + '</span>' : escape(address)) +
    '</td><td>' +
    (fallback ? 'Estimated from road class and mapped features' : details.join(' · ')) +
    '</td></tr>'
  )
})
writeFileSync(
  'docs/street-survey.html',
  `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tel Aviv street survey</title>
<style>
body{font:16px/1.5 system-ui;color:#203334;margin:4vw auto;max-width:860px;padding:0 15px}
a{color:#12625e}span{color:#995329}td,th{padding:10px 6px;border-bottom:1px solid #ddd;text-align:left}
table{width:100%;border-collapse:collapse}th{position:sticky;top:0;background:#eef3f1}
</style>
<h1>Tel Aviv street survey</h1>
<p>Each link opens a Google Maps panorama near one sampled location. Addresses reflect the view at review time. Google may now show a different date or location. The simulator uses these details as cues along the street. Individual placements are estimated.</p>
<p>Unverified locations opened on a different street or lacked a clear street label. Unnamed numbers refer to road indices in the imported map. Two spellings of King George share a location. The promenade view supplies coastal details for Herbert Samuel.</p>
<table><thead><tr><th>Street View</th><th>Sample</th><th>Model cues</th></tr></thead><tbody>
${items.join('\n')}
</tbody></table></html>\n`,
)
