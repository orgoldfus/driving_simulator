import * as T from 'three'

// Only the driver's exterior view needs the full lighting resolve. Mirrors,
// wet-road captures and instruments keep their own independent exposures.
export function createLighting(renderer: T.WebGLRenderer, camera: T.PerspectiveCamera, sun: T.DirectionalLight) {
  if (!renderer.extensions.has('EXT_color_buffer_float') || matchMedia('(pointer: coarse)').matches) return
  const target = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType, samples: Math.min(4, renderer.capabilities.maxSamples),
    depthTexture: new T.DepthTexture(1, 1),
  })
  const size = new T.Vector2()
  const uniforms = {
    frameColor: { value: target.texture },
    frameDepth: { value: target.depthTexture },
    invProjection: { value: camera.projectionMatrixInverse },
    viewToShadow: { value: new T.Matrix4() },
    sunDepth: { value: null as T.DepthTexture | null },
    sunDirection: { value: new T.Vector3() },
    scatter: { value: new T.Color() },
  }
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D frameColor, frameDepth;
      uniform highp sampler2DShadow sunDepth;
      uniform mat4 invProjection, viewToShadow;
      uniform vec3 sunDirection, scatter;

      vec3 viewPoint(vec2 uv) {
        vec4 p = invProjection * vec4(uv * 2. - 1., texture2D(frameDepth, uv).r * 2. - 1., 1.);
        return p.xyz / p.w;
      }

      void main() {
        vec3 color = texture2D(frameColor, vUv).rgb;
        vec3 p = viewPoint(vUv);
        vec3 normal = normalize(cross(dFdx(p), dFdy(p)));
        float jitter = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584))));
        // Gather nearby surfaces in view space. Reject silhouettes separated
        // in depth and samples below the receiving surface's tangent plane.
        if (-p.z < 65.) {
          float angle = jitter * 6.283185;
          vec2 dir = vec2(cos(angle), sin(angle));
          vec2 radius = .95 * vec2(invProjection[1][1] / invProjection[0][0], 1.) / -p.z;
          float blocked = 0.;
          vec3 bounce = vec3(0.);
          for (int i = 0; i < 12; ++i) {
            float t = (float(i) + .8) / 12.;
            vec2 uv = vUv + dir * radius * t * t;
            dir = mat2(-.7374, .6755, -.6755, -.7374) * dir;
            vec3 delta = viewPoint(uv) - p;
            float dist = length(delta);
            float weight = max(0., (dot(normal, delta) - .012) / max(.01, dist) - .07)
                         * (1. - smoothstep(.25, 2.2, dist));
            blocked += weight;
            bounce += weight * min(texture2D(frameColor, uv).rgb, vec3(1.));
          }
          float fade = 1. - smoothstep(32., 65., -p.z);
          color *= 1. + fade * (bounce * .13 - min(.68, blocked * .21));
        }

        // Integrate only sunlit air along the visible ray, using the same
        // cached directional shadow map as the street and dashboard.
        vec3 ray = normalize(p);
        float path = min(length(p), 45.);
        vec3 start = viewToShadow[3].xyz;
        vec3 stepRay = mat3(viewToShadow) * ray * (path / 10.);
        float light = 0.;
        for (int i = 0; i < 10; ++i)
          light += texture(sunDepth, start + stepRay * (float(i) + jitter));
        float phase = pow(max(0., dot(ray, sunDirection)), 8.);
        color += scatter * (.08 + phase) * light * path * .00028;

        // Soft shoulder retains detail in sunlit plaster and vehicle paint.
        color = max(vec3(0.), color * 1.12 - min(color * .13, .006));
        vec3 excess = max(color - .60, 0.);
        color = min(color, .60) + .40 * excess / (.40 + excess);
        gl_FragColor = vec4(color, 1.);
        #include <colorspace_fragment>
      }`,
  }))
  quad.frustumCulled = false
  return {
    exterior: target.texture,
    begin() {
      renderer.getDrawingBufferSize(size)
      target.setSize(size.x, size.y)
      renderer.setRenderTarget(target)
    },
    resolve(dusk: number, haze: number) {
      uniforms.sunDepth.value = sun.shadow.map!.depthTexture
      uniforms.viewToShadow.value.multiplyMatrices(sun.shadow.matrix, camera.matrixWorld)
      uniforms.sunDirection.value.subVectors(sun.position, sun.target.position).transformDirection(camera.matrixWorldInverse)
      uniforms.scatter.value.copy(sun.color).multiplyScalar(sun.intensity * (.28 + dusk + haze * .5))
      renderer.setRenderTarget(null)
      renderer.render(quad, camera)
    },
    dispose() {
      target.dispose()
      quad.geometry.dispose()
      quad.material.dispose()
    },
  }
}
