import * as T from 'three'
import { box, flat, material, place, texture } from './geometry'

const frame = material('#45484b')
const ads = [
  ['#183952', '#ffa960', 'לילה של ג׳אז', 'JAZZ  /  TOWER SQUARE'],
  ['#006354', '#ffb638', 'סחוט טרי', 'JAFFA  /  CITRUS CLUB'],
  ['#692e4e', '#fb8271', 'קיץ על החוף', 'SUNSET  /  LAGOON PARK'],
].map(([ink, sunset, title, caption], i) => new T.MeshStandardMaterial({
  map: texture(1024, 384, ctx => {
    ctx.fillStyle = ink
    ctx.fillRect(0,0,1024,384)
    ctx.fillStyle = sunset
    ctx.beginPath()
    ctx.arc(812,192,162,0,2*Math.PI)
    ctx.fill()
    ctx.strokeStyle = ink
    ctx.lineWidth = 9
    for (let n = 0; n < 10; n++) {
      ctx.beginPath()
      if (i === 1) {
        const a = n * Math.PI / 5
        ctx.moveTo(812,192)
        ctx.lineTo(812 + 164*Math.cos(a),192 + 164*Math.sin(a))
      } else if (i === 0) ctx.arc(812,192,20+n*14,0,2*Math.PI)
      else {
        ctx.moveTo(640,190+n*16)
        ctx.bezierCurveTo(732,145+n*16,886,246+n*16,1010,190+n*16)
      }
      ctx.stroke()
    }
    ctx.fillStyle = '#fff5da'
    ctx.font = 'bold 115px Arial'
    ctx.fillText(title,55,209,550)
    ctx.font = 'bold 34px Arial'
    ctx.fillText(caption,60,280)
  }),
}))

export function billboard(group: T.Group, variant: number, y: number, z: number) {
  for (const x of [-2.7,2.7]) place(group, box, frame, x,y-1,z,.15,4.3,.18)
  place(group, box, frame, 0,y,z,8.26,3.26,.39)
  place(group, flat, ads[variant%ads.length], 0,y,z+.21,8,3,1)
  place(group, flat, ads[(variant+1)%ads.length], 0,y,z-.21,8,3,1,Math.PI)
}
