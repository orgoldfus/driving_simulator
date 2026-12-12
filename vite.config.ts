import { defineConfig } from 'vite';

export default defineConfig({
  // Discover the on-demand driving dependencies before the first Start click.
  optimizeDeps: {
    include: [
      'jolt-physics/wasm',
      'three',
      'three/addons/geometries/RoundedBoxGeometry.js',
      'three/addons/utils/BufferGeometryUtils.js',
    ],
  },
});
