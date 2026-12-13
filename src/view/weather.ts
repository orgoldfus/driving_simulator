import * as T from 'three'
import {randomStream} from './geometry'

const noise = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) {
  vec2 cell = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(cell), hash(cell + vec2(1.,0.)), u.x), mix(hash(cell + vec2(0.,1.)), hash(cell + vec2(1.)), u.x), u.y);
}
`

export function createSky() {
  const wet = { value: 0 }
  const dusk = { value: 0 }
  const night = { value: 0 }
  const haze = { value: 0 }
  const sun = { value: new T.Vector3() }
  const sky = new T.Mesh(new T.SphereGeometry(202, 26, 14), new T.ShaderMaterial({
    uniforms: { wet, dusk, night, haze, sun },
    side: T.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vSky;
      void main() { vSky = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform float wet, dusk, night, haze;
      uniform vec3 sun;
      varying vec3 vSky;
      ${noise}
      void main() {
        vec3 d = normalize(vSky);
        float h = max(d.y, 0.);
        vec2 p = d.xz * 3.8 / (h + .43) + vec2(11.2,2.1);
        float cloud = n(p) * .58 + n(p * 2.03) * .25 + n(p * 4.14) * .12 + n(p * 8.62) * .05;
        vec3 blue = mix(vec3(.76,.86,.95), vec3(.065,.32,.72), pow(smoothstep(.0, .65, h), .45));
        vec3 cloudColor = mix(vec3(.58,.64,.69), vec3(.90,.91,.90), smoothstep(.30,.77,cloud));
        vec3 dry = mix(blue, cloudColor, smoothstep(.53,.69,cloud) * .94);
        vec3 storm = mix(vec3(.33,.40,.46), vec3(.76,.79,.81), smoothstep(.12,.9,cloud));
        storm = mix(storm, vec3(.70,.74,.76), .48 * (1. - smoothstep(.0,.24,h)));
        vec3 day = mix(dry, storm, wet);
        day = mix(day, vec3(.69,.68,.57), haze * (.45 + .45 * (1. - h)));
        float west = pow(max(0., dot(d, sun)), 3.);
        vec3 twilight = mix(vec3(.08,.15,.26), vec3(.74,.41,.24), (1. - smoothstep(0.,.58,h)) * .65);
        twilight += vec3(.56,.20,.045) * west * (1. - smoothstep(.10,.55,h));
        twilight *= .62 + .36 * cloud;
        twilight += vec3(.78,.28,.105) * smoothstep(.48,.64,cloud) * (1. - smoothstep(.16,.55,h));
        twilight += vec3(1.,.47,.16) * pow(west, 12.);
        float disk = smoothstep(.9992,.9997,dot(d, sun));
        twilight += vec3(1.1,.53,.12) * disk * (1. - wet);
        vec3 dark = mix(vec3(.022,.033,.058), vec3(.006,.009,.023), h);
        dark *= .72 + .38 * cloud;
        float stars = step(.9986, hash(floor(d.xz * 490. / (h + .4))));
        dark += .12 * stars * smoothstep(.19,.44,h) * (1. - wet);
        gl_FragColor = vec4(mix(mix(day, twilight, dusk), dark, night), 1.);
        #include <colorspace_fragment>
      }
    `,
  }))
  sky.frustumCulled = false
  return { sky, wet, dusk, night, haze, sun }
}

export function asphalt() {
  const reflection = new T.WebGLRenderTarget(576, 324)
  const texture = { value: reflection.texture }
  const project = { value: new T.Matrix4() }
  const wet = { value: 0 }
  const camera = new T.PerspectiveCamera()
  const road = new T.MeshStandardMaterial({ color: '#66696b', roughness: .95 })
  road.onBeforeCompile = shader => {
    shader.uniforms.roadWet = wet
    shader.uniforms.roadReflection = texture
    shader.uniforms.roadProject = project
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoad;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = (modelMatrix * vec4(position,1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRoad;
        uniform float roadWet;
        uniform sampler2D roadReflection;
        uniform mat4 roadProject;
        ${noise}
      `)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float grain = hash(floor(vRoad.xz * 88.0));
        float mottling = n(vRoad.xz * .9) * .76 + n(vRoad.xz * 5.5) * .24;
        diffuseColor.rgb *= mix(.75, 1.21, mottling) * (1.0 + .36 * (grain - .5) * (1. - smoothstep(.03,.16,length(fwidth(vRoad.xz)))));
        diffuseColor.rgb *= mix(1.0,.49,roadWet);
      `)
      .replace('#include <opaque_fragment>', `
        if (roadWet > .02) {
          vec4 projected = roadProject * vec4(vRoad, 1.0);
          // The forward capture cannot reflect the street behind the car.
          vec2 uv = projected.xy / max(projected.w, .001) * .5 + .5;
          vec2 jitter = vec2(n(vRoad.xz * vec2(.9,3.)),n(vRoad.zx * 1.4)) - .5;
          uv += jitter * (.002 + .005 * (1. - mottling));
          float edge = step(.001, projected.w) * smoothstep(0.,.10,uv.x) * smoothstep(0.,.10,uv.y) *
                       smoothstep(0.,.10,1.-uv.x) * smoothstep(0.,.10,1.-uv.y);
          vec3 refl = texture2D(roadReflection,uv).rgb * .40 +
                      texture2D(roadReflection,uv + vec2(.004,.001)).rgb * .30 +
                      texture2D(roadReflection,uv - vec2(.004,.001)).rgb * .30;
          float grazing = 1. - clamp(normalize(cameraPosition - vRoad).y,0.,1.);
          float puddle = smoothstep(.33,.73,mottling);
          vec3 rainReflection = mix(outgoingLight * .86,refl * .82,edge);
          outgoingLight = mix(outgoingLight,rainReflection,roadWet * (.26 + .44 * puddle) * grazing);
        }
        #include <opaque_fragment>
      `)
  }
  const direction = new T.Vector3()
  return {
    road, wet, reflection,
    capture(renderer: T.WebGLRenderer, scene: T.Scene, source: T.PerspectiveCamera, ground: T.Group, details: T.Group, sky: T.Mesh) {
      camera.copy(source)
      camera.layers.disable(RAIN_LAYER)
      camera.position.y = -source.position.y
      source.getWorldDirection(direction)
      direction.y = -direction.y
      camera.up.set(0, -1, 0)
      camera.lookAt(camera.position.clone().add(direction))
      camera.updateMatrixWorld()
      project.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      renderer.setRenderTarget(reflection)
      ground.visible = false
      details.visible = false
      sky.position.copy(camera.position)
      renderer.render(scene, camera)
      ground.visible = true
      details.visible = true
      renderer.setRenderTarget(null)
    },
  }
}

export const RAIN_LAYER = 1

export function createAirborneRain() {
  const random = randomStream(29623)
  const points: number[] = []
  const tails: number[] = []
  for (let i = 0; i < 4400; i++) {
    const x = random() * 36
    const y = random() * 15
    const z = random() * 36
    points.push(x, y, z, x, y, z)
    tails.push(0, .13 + random() * .41)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geometry.setAttribute('tail', new T.Float32BufferAttribute(tails, 1))
  const uniforms = { time: { value: 0 }, intensity: { value: 0 } }
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float tail;
      uniform float time;
      varying float opacity;
      void main() {
        vec3 origin = cameraPosition + vec3(-18., -6.0, -18.);
        vec3 volume = vec3(36., 15., 36.);
        vec3 velocity = vec3(-1.7, -(8.9 + 2.5 * fract(position.x * 1.62)), .62);
        vec3 p = origin + mod(position + velocity * time - origin, volume);
        float d = distance(p, cameraPosition);
        opacity = smoothstep(1.05, 2.9, d) * (1. - smoothstep(12., 18., d));
        gl_Position = projectionMatrix * viewMatrix * vec4(p - normalize(velocity) * tail, 1.0);
      }
    `,
    fragmentShader: `
      uniform float intensity;
      varying float opacity;
      void main() {
        gl_FragColor = vec4(.73, .80, .86, opacity * .36 * intensity);
        #include <colorspace_fragment>
      }
    `,
  })
  const streaks = new T.LineSegments(geometry, material)
  streaks.layers.set(RAIN_LAYER)
  streaks.frustumCulled = false
  return {
    streaks,
    update(seconds: number, rain: number, darkness: number) {
      uniforms.time.value = seconds
      uniforms.intensity.value = rain * (1 - darkness * .51)
      streaks.visible = rain > .01
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}

type Blade = readonly [T.Vector3, T.Vector3]

function segmentDistanceSquared(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax
  const dy = by - ay
  const progress = T.MathUtils.clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1)
  return (x - ax - progress * dx) ** 2 + (y - ay - progress * dy) ** 2
}

function dropSprite(rivulet: boolean, lean: number) {
  const image = document.createElement('canvas')
  image.width = image.height = 48
  const ctx = image.getContext('2d')!
  const glow = ctx.createRadialGradient(24, 25, 1, 24, 25, 23)
  glow.addColorStop(0, '#b5c6d248')
  glow.addColorStop(.32, '#adbfce27')
  glow.addColorStop(1, '#bacdd000')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, 48, 48)
  ctx.save()
  ctx.translate(24, rivulet ? 33 : 25)
  ctx.rotate(rivulet ? -.06 : lean * .62)
  ctx.scale(rivulet ? .48 : 1, rivulet ? 1.55 : 1)
  const refraction = ctx.createLinearGradient(0, -9, 0, 10)
  refraction.addColorStop(0, '#24383eb3')
  refraction.addColorStop(.48, '#637a8769')
  refraction.addColorStop(.77, '#d5e2eb87')
  refraction.addColorStop(1, '#e8f4fcba')
  ctx.fillStyle = refraction
  ctx.beginPath()
  ctx.moveTo(-2 + lean * 6, -9)
  ctx.bezierCurveTo(5 + lean * 3, -12, 9, -3, 7, 4)
  ctx.bezierCurveTo(5, 10, -4, 11, -7, 5)
  ctx.bezierCurveTo(-10, 0, -6 + lean * 4, -6, -2 + lean * 6, -9)
  ctx.fill()
  ctx.lineWidth = 1.3
  ctx.strokeStyle = '#e6effac0'
  ctx.beginPath()
  ctx.ellipse(0, 0, 6.5, 8, 0, .42, 1.84)
  ctx.stroke()
  ctx.restore()
  if (rivulet) {
    const trail = ctx.createLinearGradient(0, 2, 0, 37)
    trail.addColorStop(0, '#e1eefa00')
    trail.addColorStop(.65, '#d8e6f748')
    trail.addColorStop(1, '#1b353c7c')
    ctx.strokeStyle = trail
    ctx.lineWidth = 2.1
    ctx.beginPath()
    ctx.moveTo(22, 1)
    ctx.bezierCurveTo(27 + lean * 8, 15, 21 - lean * 6, 19, 25, 34)
    ctx.stroke()
  }
  return image
}

export function createRain(panes: readonly (readonly T.Vector3[])[]) {
  const random = randomStream(483233)
  const beads = [-.7, .02, .69].map(lean => dropSprite(false, lean))
  const rivulets = [-.6, .48].map(lean => dropSprite(true, lean))
  const film = document.createElement('canvas')
  film.width = 80
  film.height = 40
  const filmContext = film.getContext('2d')!
  const filmImage = filmContext.createImageData(film.width, film.height)
  const dropsOn = panes.map(([ul, ur, lr, ll], pane) => {
    const canvas = document.createElement('canvas')
    canvas.width = pane === 0 ? 768 : 512
    canvas.height = 384
    const context = canvas.getContext('2d')!
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    map.minFilter = T.LinearFilter
    map.generateMipmaps = false
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute([ul, ur, lr, ll].flatMap(p => p.toArray()), 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2))
    geometry.setIndex([0, 1, 2, 0, 2, 3])
    const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({
      map, side: T.DoubleSide, transparent: true, depthWrite: false, toneMapped: false, forceSinglePass: true,
    }))
    mesh.visible = false
    mesh.renderOrder = 1
    const drops = Array.from({ length: pane === 0 ? 620 : 275 }, () => {
      const run = random() < (pane === 0 ? .13 : .08)
      const sprites = run ? rivulets : beads
      return {
        u: random(), v: random(), size: .34 + random() ** (run ? 2 : 3.5) * 1.13,
        aspect: .76 + random() * .36, run, sprite: sprites[Math.floor(random() * sprites.length)],
        trickle: run ? .06 + random() * .14 : random() * .009,
        returnDelay: .2 + random() * .9, clearedAt: -10,
      }
    })
    return { canvas, context, map, mesh, drops }
  })
  const [ul, ur, lr, ll] = panes[0]
  function glassX(u: number, v: number) {
    return T.MathUtils.lerp(T.MathUtils.lerp(ul.x, ur.x, u), T.MathUtils.lerp(ll.x, lr.x, u), v)
  }
  const filmCells = Array.from({ length: film.width * film.height }, (_, i) => {
    const u = (i % film.width + .5) / film.width
    const v = (Math.floor(i / film.width) + .5) / film.height
    const runoff = Math.sin(u * 134 + v * 2) * Math.sin(u * 37 - v * 3)
    const filmAlpha = 61 + 23 * runoff + 12 * random() + v * 13
    filmImage.data.set([154, 177, 193, 0], i * 4)
    return { x: glassX(u, v), y: T.MathUtils.lerp(ul.y, ll.y, v), filmAlpha, clearedAt: -10 }
  })
  let previousTime = -1
  let runoffTime = 0
  let previousBlades: readonly Blade[] = []
  return {
    meshes: dropsOn.map(pane => pane.mesh),
    update(seconds: number, rain: number, speed: number, blades: readonly Blade[]) {
      for (const pane of dropsOn) {
        pane.mesh.visible = rain > .01
        pane.mesh.material.opacity = rain
      }
      if (rain <= .01) {
        previousTime = -1
        previousBlades = []
        return
      }
      if (seconds + .05 < previousTime || previousTime < 0) {
        for (const { drops } of dropsOn) for (const drop of drops) drop.clearedAt = -10
        for (const cell of filmCells) cell.clearedAt = -10
        previousBlades = []
        runoffTime = seconds
        previousTime = seconds - 1 / 30
      }
      if (seconds - previousTime < 1 / 32) return
      runoffTime += (seconds - previousTime) * (1 + speed * .018)
      previousTime = seconds
      const swept = blades.flatMap(([tip, end], i) => {
        const [oldTip, oldEnd] = previousBlades[i] ?? [tip, end]
        const samples = Math.max(1, Math.ceil(Math.hypot(end.x - oldEnd.x, end.y - oldEnd.y) / .035))
        return Array.from({ length: samples + 1 }, (_, sample) => {
          const blend = sample / samples
          return [T.MathUtils.lerp(oldTip.x, tip.x, blend), T.MathUtils.lerp(oldTip.y, tip.y, blend),
            T.MathUtils.lerp(oldEnd.x, end.x, blend), T.MathUtils.lerp(oldEnd.y, end.y, blend)]
        })
      })
      previousBlades = blades
      const sweptAt = (x: number, y: number) => {
        for (const span of swept) {
          if (segmentDistanceSquared(x, y, span[0], span[1], span[2], span[3]) < .00185) return true
        }
        return false
      }
      for (let i = 0; i < filmCells.length; i++) {
        const cell = filmCells[i]
        if (sweptAt(cell.x, cell.y)) cell.clearedAt = seconds
        const moisture = T.MathUtils.clamp((seconds - cell.clearedAt - .14) / 2.35, 0, 1)
        filmImage.data[i * 4 + 3] = 5 + cell.filmAlpha * moisture
      }
      filmContext.putImageData(filmImage, 0, 0)
      for (let pane = 0; pane < dropsOn.length; pane++) {
        const { canvas, context, drops, map } = dropsOn[pane]
        const w = canvas.width
        const h = canvas.height
        context.clearRect(0, 0, w, h)
        if (pane === 0) context.drawImage(film, 0, 0, w, h)
        else {
          context.fillStyle = '#a6b8c42b'
          context.fillRect(0, 0, w, h)
        }
        for (const drop of drops) {
          const v = (drop.v + runoffTime * drop.trickle) % 1
          if (pane === 0 && sweptAt(glassX(drop.u, v), T.MathUtils.lerp(ul.y, ll.y, v))) drop.clearedAt = seconds
          const age = seconds - drop.clearedAt - drop.returnDelay
          if (age <= 0) continue
          const size = (pane === 0 ? 18 : 13) * drop.size
          const wide = size * drop.aspect
          const x = drop.u * w
          const y = v * h
          context.globalAlpha = Math.min(age * 2.4, 1)
          context.drawImage(drop.sprite, x - wide * .5, y - size * (drop.run ? 1.65 : .50), wide, size * (drop.run ? 2.26 : 1))
        }
        context.globalAlpha = 1
        map.needsUpdate = true
      }
    },
  }
}
