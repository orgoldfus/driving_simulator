import * as T from 'three'
import { pieces, type Mascot } from '../content/graffiti'
import { flat, place, randomStream, texture } from './geometry'

const palettes = [
  ['#ff7051','#ffdf49','#381634'], ['#56dac1','#ff89ac','#192449'],
  ['#ffbe29','#57c8ff','#142843'], ['#d0a0ff','#c2ef48','#281647'],
  ['#fe6387','#ffb450','#42173b'], ['#92d443','#75e5f9','#183938'],
  ['#ffa3cd','#67bdff','#322053'], ['#33cacb','#ffca43','#123442'],
]
const cream = '#fff4d8'
type Brush = CanvasRenderingContext2D

function character(c: Brush, name: Mascot, style: number, [a,b,ink]: string[]) {
  c.lineJoin = c.lineCap = 'round'
  function shape(path: Path2D, color: string, weight: number) {
    if (color) { c.fillStyle = color; c.fill(path) }
    if (weight) { c.lineWidth = weight; c.strokeStyle = ink; c.stroke(path) }
  }
  function draw(d: string, color = '', weight = 7) { shape(new Path2D(d),color,weight) }
  function dot(x: number, y: number, r: number, color = ink, weight = 0, ry = r) {
    const p = new Path2D()
    p.ellipse(x,y,r,ry,0,0,Math.PI*2)
    shape(p,color,weight)
  }
  function face(x=0,y=0,s=1) {
    c.save()
    c.translate(x,y)
    c.scale(s,s)
    if (style === 2) {
      draw('M-45 -12 H45 L37 9 Q20 23 7 8 L0 -4 L-7 8 Q-20 23 -37 9Z',ink,4)
      draw('M-29 -6 l-5 8 M23 -6 l-6 10',cream,3)
    } else {
      for (const side of [-1,1]) {
        if (style === 1 && side===1) { draw('M12 4 L30 -4', '',6); continue }
        dot(side*19,0,14,cream,5,17)
        dot(side*19+(style===3?-5:5),style===0?4:-2,6)
        dot(side*19+(style===3?-7:3),style===0?2:-4,2,cream)
      }
    }
    draw(['M-11 24 Q0 19 11 24','M-14 19 Q0 40 16 16','M-12 22 Q1 29 16 17','M-9 21 Q0 39 9 21Z'][style],style===3?ink:'',5)
    c.restore()
  }
  switch (name) {
    case 'cat':
      draw('M-70 17 L-64 -75 L-21 -42 Q1 -50 23 -41 L69 -77 L70 18 Q56 79 -10 70 Q-69 61 -70 17Z',a)
      draw('M-51 -51 l19 15 -20 11Z M52 -52 l-18 16 20 9Z',b,0)
      draw('M-42 19 l-45 -10 M-42 28 l-41 8 M42 19 l45 -10 M42 28 l41 8')
      face(0,3,1.16)
      break
    case 'snail':
      dot(-23,6,53,a,8)
      draw('M-63 17 C-91 -45 17 -51 7 12 C4 54 -54 43 -45 6 Q-35 -14 -19 4','',8)
      draw('M-86 57 Q-6 60 23 26 L27 -14 Q51 -49 77 -12 L73 46 Q71 73 43 72 H-60Z',b)
      draw('M36 -10 L26 -58 M61 -11 L76 -60')
      dot(26,-59,11,cream,6); dot(76,-60,11,cream,6)
      face(50,2,.67)
      break
    case 'pita':
      draw('M-70 -33 Q-13 -75 72 -31 L49 32 H-54Z','#77c83e')
      for (const x of [-44,-2,42]) dot(x,-30+Math.abs(x)*.31,29,'#b46b2e',6)
      draw('M-77 -21 Q-3 10 77 -21 Q74 72 0 75 Q-72 67 -77 -21Z','#ffd582')
      draw('M-58 -38 Q-44 -57 -25 -36 T14 -39 T55 -28',cream,10)
      face(0,17,.94)
      break
    case 'pigeon':
      draw('M-30 47 l-5 29 h18 M6 45 v31 h16')
      draw('M-81 -8 L-43 4 Q-25 8 -24 -41 Q-15 -94 40 -73 Q72 -61 52 -17 Q90 51 9 59 Q-57 62 -81 -8Z','#aebbd0')
      draw('M-53 8 Q-6 -7 11 20 Q-36 51 -53 8Z',a,5)
      draw('M46 -37 l37 15 -37 6Z','#ffb530',5)
      face(12,-43,.71)
      break
    case 'coffee':
      draw('M-27 -40 C-48 -62 -14 -61 -31 -80 M15 -41 C-3 -61 33 -64 18 -81')
      dot(47,8,34,a,7); dot(51,8,18,cream,6)
      draw('M-69 -35 H48 Q51 67 4 69 H-27 Q-69 65 -69 -35Z',a)
      dot(-10,-34,59,'#63362f',6,12)
      face(-9,6)
      break
    case 'fish':
      draw('M-43 0 L-86 -49 V50Z M-32 -25 L5 -75 L31 -31',b)
      dot(9,1,65,a,7,50); face(22,-7)
      dot(68,-57,10,cream,4); dot(47,-78,6,cream,3)
      break
    case 'cone':
      draw('M-80 50 H80 V71 H-80Z M-58 49 L-12 -76 H12 L58 49Z','#ff7232')
      draw('M-32 -23 H32 L43 9 H-43Z',cream,0); face(0,-1,.84)
      break
    case 'ghost':
      draw('M-66 67 Q-70 14 -55 -36 C-31 -99 60 -72 58 -11 Q57 40 81 56 L42 45 L29 70 L-5 51 L-34 74 L-43 49Z',cream)
      face(3,-6,1.22)
      break
    case 'avocado':
      draw('M-36 -54 Q-2 -107 36 -52 C47 -22 104 72 0 79 Q-98 74 -36 -54Z','#bede4a',10)
      dot(0,39,28,'#a55832',6); face(0,-25,.85)
      break
    case 'cactus':
      draw('M-27 72 V27 Q-81 25 -81 -30 Q-70 -55 -54 -32 V-9 L-27 -5 V-53 Q0 -94 30 -53 V9 H53 V-21 Q73 -46 80 -17 Q85 43 30 39 V72Z','#8ccd59')
      draw('M-24 -45 l-17 -13 M7 -63 l5 -18 M28 -42 l14 -12 M-23 41 l-14 9 M22 50 l10 9','',5)
      face(0,-20,.75)
      break
    case 'clock':
      draw('M-42 43 l-19 30 M42 43 l19 30 M-35 -35 L-56 -58 M35 -35 L56 -58')
      for (const s of [-1,1]) dot(48*s,-55,27,a,6,19)
      dot(0,4,62,cream,8); draw('M0 -44 V-25 L23 -37')
      face(0,6)
      break
    case 'robot':
      draw('M0 -36 V-67'); dot(0,-70,12,b,6)
      draw('M-79 -13 H79 V24 H-79Z',b)
      draw('M-62 -42 H62 V57 H-62Z',a)
      face(0,-4,1.17); draw('M-27 41 h54','',4)
      break
    case 'lemon':
      draw('M-75 19 Q-78 -55 30 -49 L65 -60 L77 -34 L65 -10 Q47 58 -39 52 L-68 67 L-83 41Z','#ffe138')
      draw('M17 -48 Q-7 -39 -35 -76 Q2 -84 17 -48Z','#76c356',5)
      face(-3,-3)
      break
    case 'egg':
      draw('M-62 51 C-86 12 -23 -76 1 -76 C35 -76 81 17 56 49 Q0 102 -62 51Z',cream)
      dot(0,16,41,'#ffb92e',5); face(0,9,.95)
      break
    case 'moon':
      draw('M15 -76 C-90 -68 -90 69 15 72 Q63 69 78 33 C13 60 -15 -34 15 -76Z',b)
      face(-31,4,.73); draw('M52 -73 v39 M32 -53 h40','',6)
      break
    case 'toast':
      draw('M-57 -13 C-119 -73 25 -96 70 -46 Q86 -26 58 -9 V68 H-57Z','#ba6738')
      draw('M-44 -22 C-85 -59 54 -74 50 -29 L41 -19 V51 H-44Z','#ffd589',0)
      face(0,-4)
      break
    case 'bee':
      dot(-23,-40,32,cream,6,38); dot(19,-39,29,cream,6,34)
      draw('M-87 16 L-61 3 V30Z',ink); dot(0,13,67,'#ffd435',8,46)
      draw('M-38 -21 Q-49 14 -36 46 M-12 -27 Q-26 5 -10 53','',11)
      face(29,7,.84)
      break
    case 'frog':
      dot(0,12,70,'#89d657',7,49)
      for (const s of [-1,1]) dot(32*s,-30,31,'#89d657',7)
      face(0,-25,1.52); draw('M-41 29 Q0 50 44 27','',5)
      break
    case 'mushroom':
      draw('M-27 -17 L-42 48 Q0 85 42 48 L27 -17Z',cream)
      draw('M-77 -5 C-62 -94 55 -103 77 -5Z','#ff6753')
      for (const x of [-46,0,46]) dot(x,x===0?-48:-26,12,cream)
      face(0,20,.76)
      break
    case 'pizza':
      draw('M-70 -45 L63 -61 L10 77Z','#ffd457')
      draw('M-74 -48 Q-38 -84 63 -67 L69 -45 Q-22 -60 -65 -24Z','#d48037')
      dot(-30,-24,12,'#db4e33'); dot(24,-28,13,'#db4e33')
      face(3,-4,.8)
      break
    case 'sun':
      for (let i=0;i<12;i++) { c.rotate(Math.PI/6); draw('M0 -62 V-79','',8) }
      dot(0,0,51,'#ffbf24',7); face(0,-7)
      break
    case 'cloud':
      draw('M-55 24 C-112 6 -77 -52 -44 -38 C-26 -90 43 -82 46 -34 C93 -41 96 25 54 24Z',cream)
      for (const x of [-43,0,43]) draw('M'+x+' 42 l-12 27','',8)
      face(0,-24,.93)
      break
    case 'pot':
      draw('M0 -12 Q-65 -8 -70 -56 Q-9 -57 0 -12 M0 -12 Q5 -82 62 -73 Q59 -12 0 -12Z','#83d54c')
      draw('M-61 -11 H61 L41 70 H-40Z',a)
      face(0,17,.9)
      break
    case 'ice':
      draw('M-45 4 H45 L0 80Z','#ebaa53')
      dot(0,-20,51,a,7)
      draw('M-48 2 Q-25 27 -12 9 Q13 33 28 6 Q50 19 48 -5',a)
      face(0,-31,.9)
      break
    case 'wheel':
      dot(0,0,76,ink); dot(0,0,53,b); face(0,-6)
      for (let i=0;i<14;i++){ c.rotate(Math.PI/7); c.strokeStyle=cream;c.lineWidth=4;c.stroke(new Path2D('M0 -70 l9 10')) }
      break
    case 'pickle':
      draw('M-39 -47 C-74 -96 31 -101 40 26 C50 94 -27 89 -25 44Z','#94c53b')
      dot(-9,-49,6,'#548a28'); dot(15,39,7,'#548a28'); face(0,-6,.77)
      break
    case 'alien':
      draw('M-63 -39 Q-17 -100 52 -53 Q92 -18 5 66 Q-80 -3 -63 -39Z','#99ed81')
      for (const s of [-1,1]) {
        c.save(); c.translate(26*s,-12); c.rotate(.86*s)
        dot(0,0,13,ink,0,27); dot(1,-10,5,cream); c.restore()
      }
      draw('M-9 25 Q0 31 12 21','',4)
      break
    case 'crown':
      draw('M-56 54 L-78 -56 L-33 -26 L0 -74 L32 -26 L78 -56 L56 54Z','#ffcb2d')
      draw('M-53 40 H53','',6); face(0,-4,.98)
      break
    case 'heart':
      draw('M0 74 C-164 -37 -33 -98 0 -42 C33 -102 164 -37 0 74Z','#ff557a')
      face(0,-8)
      break
    case 'bus':
      for (const s of [-1,1]) dot(s*42,56,17)
      draw('M-67 49 V-42 Q-66 -65 -40 -65 H40 Q67 -65 67 -42 V49Z',b)
      draw('M-52 -39 H52 V17 H-52Z',cream,5)
      face(0,-18,.97)
      for (const s of [-1,1]) dot(43*s,33,8,cream,4)
      break
    case 'spray':
      draw('M-13 -41 V-70 H13 V-41 M-44 -20 Q0 -76 44 -20Z',cream)
      draw('M-44 -20 H44 V70 H-44Z',a)
      for (const y of [-80,-64,-48]) draw('M26 -64 L71 '+y,'',4)
      face(0,11,.94)
      break
    case 'penguin':
      dot(0,4,56,ink,0,74); dot(0,27,39,cream,0,40)
      for (const s of [-1,1]) {
        dot(18*s,-22,13,cream); dot(17*s,-23,6)
        dot(29*s,68,24,'#ffb92e',5,9)
      }
      draw('M-14 -8 H14 L0 9Z','#ffb92e',3)
      draw('M-19 15 L19 36 V15 L-19 36Z',a,4)
      break
  }
}

export function paintPiece(c: Brush, i: number) {
  const { mascot, text, style } = pieces[i]
  const colors = palettes[(i*5+Math.floor(i/4)*2)%palettes.length]
  const [a,b,ink] = colors
  const random = randomStream(12479+i*893)
  const rtl = /[א-ת]/.test(text)
  const left = rtl !== (style%2===0)
  const cx = left ? 494 : 274
  const mx = left ? 124 : 644
  const lines = text.split('/')
  c.lineJoin = c.lineCap = 'round'
  const spot = (x:number,y:number,r:number,color:string) => {
    c.fillStyle=color
    c.beginPath()
    c.arc(x,y,r,0,Math.PI*2)
    c.fill()
  }
  // Aerosol halo and pooled paint outside the lettering.
  for (let n=0;n<360;n++) {
    const x = 34+random()*700
    const y = 36+random()*188
    spot(x,y,random()**6*14+.9,n%3?a:b)
    if (n%23===0) {
      const end = 225+random()*25
      c.fillRect(x,177,3,end-177)
      spot(x+1.5,end,3.3,n%3?a:b)
    }
  }
  c.save()
  c.translate(cx,129)
  c.rotate([-.042,.032,-.065,.016][style])
  c.transform(1,0,style===2?-.18:-.06,1,0,0)
  if (style===0) {
    // A hand-inked speech balloon points back at the speaker.
    c.save()
    if (left) c.scale(-1,1)
    const bubble = new Path2D('M-236 -35 Q-241 -98 -155 -99 Q8 -110 177 -93 Q233 -90 230 -26 L259 6 L228 1 Q242 94 169 96 Q6 109 -163 94 Q-240 91 -236 31Z')
    c.fillStyle = b
    c.translate(1,10)
    c.fill(bubble)
    c.translate(-1,-10)
    c.fillStyle = cream
    c.fill(bubble)
    c.strokeStyle = ink
    c.lineWidth = 9
    c.stroke(bubble)
    c.restore()
  } else if (style===3) {
    for(let j=0;j<7;j++) {
      c.strokeStyle=j===0?b:ink
      c.lineWidth=34
      c.beginPath()
      c.moveTo(-211-random()*18,-76+j*25)
      c.lineTo(211+random()*18,-86+j*25)
      c.stroke()
    }
  }
  c.textAlign='center'
  c.direction=rtl?'rtl':'ltr'
  c.textBaseline='middle'
  const size=lines.length===1?144:104
  c.font='900 '+size+'px '+(rtl?'Arial, sans-serif':style===1?'Impact, Arial Black, sans-serif':'Arial Black, Arial, sans-serif')
  lines.forEach((line,j)=>{
    c.save()
    c.translate(0,lines.length===1?0:(j-.5)*93)
    const metrics=c.measureText(line)
    const width=Math.max(metrics.width,metrics.actualBoundingBoxLeft+metrics.actualBoundingBoxRight)
    c.scale(Math.min(1.48,(style===0?390:410)/width),style===0?.91:1)
    const y=(metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent)/2
    const fill=c.createLinearGradient(0,y-size*.42,0,y+size*.35)
    const base=style===3?(j?cream:a):j?b:a
    fill.addColorStop(0,cream)
    fill.addColorStop(.31,base)
    fill.addColorStop(1,base)
    if (style===1 || style===2) {
      c.lineWidth=24
      c.strokeStyle=cream
      c.strokeText(line,0,y)
      c.strokeText(line,4,y+8)
    }
    c.lineWidth=style===0?3:style===3?6:15
    c.strokeStyle=ink
    if (style!==0) c.strokeText(line,4,y+7)
    c.strokeText(line,0,y)
    c.fillStyle=style===0?ink:fill
    c.fillText(line,0,y)
    c.restore()
  })
  c.restore()
  c.save()
  c.translate(mx,131)
  c.rotate((random()-.5)*.28)
  for(let j=0;j<9;j++) {
    const angle=j*Math.PI*2/9
    if (style===2) {
      c.fillStyle = j%2?a:b
      c.rotate(Math.PI*2/9)
      c.fill(new Path2D('M-32 -50 L0 -111 L32 -50 L0 0Z'))
    } else if (style!==0) {
      spot(61*Math.cos(angle),62*Math.sin(angle),37+random()*15,j%2?a:b)
    }
  }
  c.scale(1.16,1.16)
  character(c,mascot,style,colors)
  c.restore()
  // Small chips let the underlying façade show through.
  c.globalCompositeOperation='destination-out'
  for(let n=0;n<475;n++) spot(random()*768,random()*264,random()*1.55,ink)
  c.globalCompositeOperation='source-over'
}

// One shared sheet lets the street renderer batch every mural in a tile together.
const columns = 8
const rows = Math.ceil(pieces.length/columns)
const atlas = texture(columns*512,rows*176,c => {
  pieces.forEach((_,i)=>{
    c.save()
    c.translate(i%columns*512,Math.floor(i/columns)*176)
    c.scale(2/3,2/3)
    c.beginPath()
    c.rect(4,4,760,256)
    c.clip()
    paintPiece(c,i)
    c.restore()
  })
})
atlas.anisotropy = 8
const paint = new T.MeshStandardMaterial({map: atlas,alphaTest:.38,roughness:1})

export function graffiti(group: T.Group, index: number, width: number, z: number) {
  const plane = flat.clone()
  const uv = plane.getAttribute('uv')
  for(let i=0;i<uv.count;i++) {
    uv.setXY(i,(index%columns+uv.getX(i))/columns,
      1-(Math.floor(index/columns)+1-uv.getY(i))/rows)
  }
  const span = Math.min(width-.42,7.36)
  place(group,plane,paint,0,1.55,z+.045,span,span*176/512,1)
}
