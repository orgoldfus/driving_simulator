import { BOARDWALK_TABLES } from '../content/neighborhood'
import * as T from 'three'
import { outdoorFinish } from './surfaces'
import { box, cylinder, flat, material, place } from './geometry'

const chalk = material('#f4edd9')
const vermilion = material('#c74530')
const steel = material('#384855')
const deck = material('#b8916d')
outdoorFinish(deck,'wood')
const rope = material('#918670')
const glazing = material('#24465b', .21)
const beacon = new T.MeshBasicMaterial({ color: '#fff4b6' })
const colors = [vermilion, material('#287c86'), material('#24467a'), material('#efa942')]
const canvas = [chalk, ...colors].map(surface => {
  const sail = surface.clone()
  sail.side = T.DoubleSide
  return sail
})
const clock = { value: 0 }
const sea = material('#287e8b', .29)
sea.onBeforeCompile = shader => {
  shader.uniforms.tideTime = clock
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 basin;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nbasin=position.xz;')
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 basin; uniform float tideTime;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec2 p=basin;
      float a=sin(p.x*2.7+p.y*5.1+tideTime)+sin(p.x*1.3-p.y*8.1+tideTime*.75);
      float b=sin(p.y*17.+a*2.+tideTime*1.2);
      diffuseColor.rgb *= .91+.15*a+.11*b;
      diffuseColor.rgb += vec3(.37,.42,.42)*smoothstep(2.45,3.,a+b);
    `)
}
export function updateMarina(seconds: number) {
  clock.value = seconds
  beacon.color.setScalar(Math.sin(seconds*2) > .79 ? 3 : .61)
}

function spar(group: T.Group, from: T.Vector3, to: T.Vector3, radius: number) {
  const d = to.clone().sub(from)
  const p = from.clone().lerp(to,.5)
  const line = place(group, cylinder, rope, p.x,p.y,p.z, radius,d.length(),radius)
  line.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize())
}

function yacht(group: T.Group, x: number, z: number, i: number) {
  const boat = new T.Group()
  group.add(boat)
  boat.position.set(x,0,z)
  boat.rotation.y = Math.sin(i*3.4)*.23
  boat.scale.setScalar(.77+(i%4)*.09)
  const paint = colors[i%colors.length]
  const hull = new T.CylinderGeometry(1,.7,1,16)
  place(boat,hull,chalk,0,.62,0,1.66,1.14,5.2)
  place(boat,hull,paint,0,.92,0,1.64,.23,5.1)
  place(boat,box,chalk,0,1.49,.24,2.25,.77,3.86)
  place(boat,box,glazing,0,1.64,.24,2.3,.25,3.89)
  place(boat,box,deck,0,1.97,.24,2.34,.14,4.01)
  place(boat,cylinder,steel,0,7,-.3,.069,11.8,.069)
  place(boat,box,steel,0,2.7,1.7,.1,.12,4)
  for (const end of [-1,1]) spar(boat,new T.Vector3(0,12.8,-.3),new T.Vector3(0,1.1,end*4.75),.019)
  if (i%3 === 1) return
  // Stitched panels taper toward the masthead and belly away from the boom.
  for (let j=0;j<6;j++) {
    const panel = new T.PlaneGeometry(1,1,6,2)
    const pos = panel.getAttribute('position')
    for (let k=0;k<pos.count;k++) {
      const s = pos.getX(k)+.5
      const t = (j+pos.getY(k)+.5)/6
      pos.setXYZ(k, Math.sin(s*Math.PI)*.52*(1-t),2.84+9.4*t,-.23+s*3.75*(1-t))
    }
    panel.computeVertexNormals()
    place(boat,panel,canvas[j === 1 || j === 4 ? i%4+1 : 0],0,0,0,1,1,1)
  }
}

export function marina(group: T.Group) {
  place(group,flat,sea,288,.062,214.5,99,101,1,0,-Math.PI/2)
  for (const side of [-1,1]) {
    for (const horizontal of [true,false]) {
      const edge = new T.Group()
      group.add(edge)
      edge.position.set(288+(horizontal?0:49.5*side),0,214.5+(horizontal?50.5*side:0))
      edge.rotation.y = horizontal ? (side===1?0:Math.PI) : side*Math.PI/2
      const length = horizontal ? 99 : 101
      place(edge,box,deck,0,.067,3.55,length+7,.12,7.1)
      place(edge,box,chalk,0,.19,0,length,.38,.44)
      for (let u=-length/2;u<=length/2;u+=3) {
        place(edge,cylinder,steel,u,.69,0,.049,1,.049)
        if (Math.abs(u)%15 < 3) {
          place(edge,cylinder,steel,u,1.26,0,.12,.19,.12)
          place(edge,cylinder,beacon,u,1.43,0,.095,.17,.095)
        }
      }
      for (const y of [.6,1.11]) place(edge,box,steel,0,y,0,length,.052,.052)
    }
  }
  for (const x of [250,273,296,319]) {
    place(group,box,deck,x,.24,192,2.2,.35,56)
    for (let z=166;z<221;z+=6) for (const side of [-1,1]) place(group,cylinder,steel,x+side,.57,z,.12,1.05,.12)
    for (let i=0;i<4;i++) yacht(group,x+(i%2?4:-4),174+Math.floor(i/2)*22,i+x)
  }
  for (let i=0;i<6;i++) yacht(group,253+i*13,247+(i%2)*6,i+3)
  // Beach umbrellas, slatted seats and picnic tables on the boardwalk.
  for (const x of BOARDWALK_TABLES) {
    const z = 160.8
    place(group,cylinder,steel,x,1.5,z,.047,3,.047)
    for (let i=0;i<12;i++) {
      const wedge = new T.CylinderGeometry(.11,1.88,.64,2,1,true,i*Math.PI/6,Math.PI/6)
      place(group,wedge,i%2 ? canvas[0] : canvas[1+x%3],x,2.69,z,1,1,1)
    }
    place(group,cylinder,deck,x,.91,z,.76,.087,.76)
    for (const side of [-1,1]) {
      place(group,box,steel,x+side*1.14,.38,z,.28,.56,.28)
      for (let j=-1;j<=1;j++) place(group,box,chalk,x+side*1.14+j*.16,.66,z,.14,.07,1.56)
    }
  }
  const tower = new T.Group()
  tower.position.set(331,0,170)
  group.add(tower)
  place(tower,cylinder,steel,0,.47,0,5,.94,5)
  for (let i=0;i<5;i++) {
    const r = 2.86-i*.26
    place(tower,new T.CylinderGeometry(r-.26,r,3.1,24),i%2 ? vermilion : chalk,0,2.49+3.1*i,0,1,1,1)
    place(tower,box,glazing,-r+.11,2.48+3.1*i,0,.16,1.18,.56)
  }
  place(tower,cylinder,steel,0,16.5,0,2.62,.38,2.62)
  place(tower,cylinder,beacon,0,17.85,0,1.37,2.38,1.37)
  for (let i=0;i<12;i++) {
    const a=i*Math.PI/6
    place(tower,cylinder,steel,Math.cos(a)*1.4,17.85,Math.sin(a)*1.4,.073,2.5,.073)
  }
  place(tower,new T.ConeGeometry(2.22,1.96,24),vermilion,0,20,0,1,1,1)
  place(tower,cylinder,steel,0,21,0,.08,2.4,.08)
}
