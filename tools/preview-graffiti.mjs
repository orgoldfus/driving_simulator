import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

const out = process.env.CAPTURE_DIR ?? 'docs/verification'
const server = await createServer({server:{host:'127.0.0.1',port:0}, logLevel:'error'})
let browser
try {
  await mkdir(out,{recursive:true})
  await server.listen()
  browser = await chromium.launch({channel:'chrome'})
  const page = await browser.newPage({viewport:{width:1536,height:1056}})
  await page.goto(server.resolvedUrls.local[0])
  const sheet = await page.evaluate(async () => {
    const {paintPiece} = await import('/src/view/graffiti.ts')
    const {pieces,graffitiWalls} = await import('/src/content/graffiti.ts')
    const canvas = document.createElement('canvas')
    canvas.width = 1536
    canvas.height = 1056
    const c = canvas.getContext('2d')
    document.body.replaceChildren(canvas)
    const draw = indices => {
      c.fillStyle='#d7c8ad'
      c.fillRect(0,0,canvas.width,canvas.height)
      indices.forEach((id,i)=>{
        c.save()
        c.translate(i%4*384, Math.floor(i/4)*132)
        c.scale(.5,.5)
        paintPiece(c,id)
        c.restore()
      })
    }
    window.drawGraffiti = draw
    return {length:pieces.length, shown:[...graffitiWalls.values()]}
  })
  if (process.env.ALL) {
    for(let n=0;n<sheet.length;n+=32) {
      await page.evaluate(start=>window.drawGraffiti(Array.from({length:32},(_,i)=>i+start)),n)
      await page.screenshot({path:join(out,'sheet-'+n+'.png')})
    }
  }
  // One painted example per character in the overview.
  const chosen = [0,3,1,0,3,2,0,1,2,1,2,0,0,3,1,3,2,1,3,0,0,3,2,2,3,2,3,0,1,2,2,0]
  const ids = chosen.map((style,i) => {
    const id = i*4+style
    return sheet.shown.includes(id) ? id : sheet.shown.find(n => Math.floor(n/4)===i)
  })
  await page.evaluate(ids=>window.drawGraffiti(ids),ids)
  await page.screenshot({path:join(out,'graffiti.png')})
} finally {
  await browser?.close()
  await server.close()
}
