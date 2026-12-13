import type { MeshStandardMaterial } from 'three'

// Batching bakes each street into world space. Sampling there keeps the grain at
// the same physical scale on everything from garden walls to apartment towers.
export function outdoorFinish(surface: MeshStandardMaterial, kind: 'canopy'|'stucco'|'grass'|'wood') {
  surface.customProgramCacheKey = () => kind
  surface.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 streetPosition;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nstreetPosition=position;')
    const finish = {
      canopy: `float leafCluster = swNoise(p*3.1)*.68 + swNoise(p*10.)*.32;
        float edge = abs(dot(normalize(vNormal),normalize(vViewPosition)));
        if (edge < .29 && leafCluster < .35 && detail > .5) discard;
        diffuseColor.rgb *= .51 + .91*leafCluster + detail*(grain-.5)*.63;
        diffuseColor.rgb += vec3(.061,.084,.009)*smoothstep(.66,.92,leafCluster);`,
      stucco: `float grime = swNoise(p*vec2(1.8,.42));
        float base = smoothstep(.15,1.85,streetPosition.y);
        diffuseColor.rgb *= (.82+.18*base)*(.89+.16*grime + detail*(grain-.5)*.16);
        float joint = abs(fract((streetPosition.y-.34)/2.92)-.5);
        diffuseColor.rgb *= 1.-.12*smoothstep(.493,.5,joint);`,
      grass: `diffuseColor.rgb *= .7 + swNoise(p*.42)*.43 + swNoise(p*3.)*.21 + detail*(grain-.5)*.42;`,
      wood: `float board = fract(p.x*5.);
        diffuseColor.rgb *= .82 + .27*swNoise(vec2(floor(p.x*5.),floor(p.y*.35))) + detail*(grain-.5)*.14;
        diffuseColor.rgb *= mix(1.,smoothstep(0.,.04,board)*.46+.54,detail);`,
    }[kind]
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 streetPosition;
      float swHash(vec2 p) {
        vec3 v = fract(p.xyx * vec3(.1031,.103,.0973));
        v += dot(v,v.yzx+33.33);
        return fract((v.x+v.y)*v.z);
      }
      float swNoise(vec2 p) {
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(swHash(i),swHash(i+vec2(1,0)),f.x),
                   mix(swHash(i+vec2(0,1)),swHash(i+vec2(1)),f.x),f.y);
      }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 p=streetPosition.xz+streetPosition.y*vec2(.72,1.17);
        float detail=1.-smoothstep(.025,.17,length(fwidth(p)));
        float grain=swHash(floor(p*41.));
        ${finish}`)
  }
}

// Approximate sky and street reflections in the glass without a cube-map pass
// per vehicle. Modulating the lit result keeps the tint responsive to weather.
export function streetGlass(surface: MeshStandardMaterial) {
  surface.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      float u=atan(ray.x,ray.z)*8.;
      float skyline=.07+.32*fract(sin(floor(u)*19.13)*31.7);
      float skyPart=smoothstep(skyline-.05,skyline+.06,ray.y);
      float fresnel=pow(1.-abs(dot(normalize(vViewPosition),normal)),3.);
      outgoingLight *= .64 + .42*fresnel + skyPart*vec3(.62,.81,.95);
      outgoingLight += skyPart*vec3(.016,.023,.03);
      #include <opaque_fragment>`)
  }
}

// Box UVs survive street batching. Offset the curtains behind the pane so
// their folds move relative to the frame when driving past a building.
export function apartmentGlass(surface: MeshStandardMaterial) {
  surface.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 paneUv;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\npaneUv = uv;')
    shader.fragmentShader = 'varying vec2 paneUv;\n' + shader.fragmentShader
      .replace('#include <opaque_fragment>', `
        vec3 eye = normalize(vViewPosition);
        vec3 ray = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
        vec3 axis = inverseTransformDirection(normal, viewMatrix);
        float facing = clamp(dot(eye, normal), 0., 1.);
        vec2 behind = paneUv + vec2(dot(ray, cross(vec3(0.,1.,0.),axis)), ray.y)
                     * .085 / max(.22, facing);
        float curtain = smoothstep(.24, .31, abs(behind.x - .46));
        float folds = .72 + .24 * sin(behind.x * 56.);
        float frame = min(min(paneUv.x, 1. - paneUv.x), min(paneUv.y, 1. - paneUv.y));
        float edge = smoothstep(.01, .09, frame);
        float block = floor(atan(ray.x, ray.z) * 6.);
        float roof = .08 + .34 * fract(sin(block * 19.13) * 31.7);
        float sky = smoothstep(roof - .025, roof + .025, ray.y);
        vec3 reflection = hemisphereLights[0].skyColor * (.024 + .22 * sky);
        vec3 room = outgoingLight * mix(.56, folds * 1.45, curtain)
                  * (.55 + .45 * smoothstep(.0, .48, 1. - behind.y));
        outgoingLight = mix(room, reflection, .21 + .65 * pow(1. - facing, 3.))
                      * (.48 + .52 * edge);
        #include <opaque_fragment>`)
  }
}
