// Fog of war on scenery materials, ported from the Rustaveli kit's logic/three-fog.mjs.
// One texture per level holds the fog state per cell; patched materials read it by world x/z:
// unknown ground goes almost black (anything above the ground is discarded), explored is dimmed and
// desaturated, visible is drawn as is. Actors are hidden at object level, not here.
import * as THREE from 'three';
import type { Fog } from './fog';

export class FogShader {
  private bytes: Uint8Array;
  private tex: THREE.DataTexture;
  private vision: { value: THREE.DataTexture };
  private inspect = { value: 0 };

  constructor(private w: number, private h: number, private fog: Fog) {
    this.bytes = new Uint8Array(w * h);
    this.tex = new THREE.DataTexture(this.bytes, w, h, THREE.RedFormat, THREE.UnsignedByteType);
    this.tex.magFilter = this.tex.minFilter = THREE.NearestFilter;
    this.tex.generateMipmaps = false;
    this.tex.flipY = false;
    this.tex.unpackAlignment = 1;
    this.vision = { value: this.tex };
    this.sync();
  }

  sync() {
    const v = this.fog.values, b = this.bytes;
    for (let i = 0; i < b.length; i++) b[i] = v[i] === 2 ? 255 : v[i] === 1 ? 127 : 0;
    this.tex.needsUpdate = true;
  }

  /** Show everything (debug and the end screen). */
  setInspect(on: boolean) { this.inspect.value = on ? 1 : 0; }

  private depth: THREE.MeshDepthMaterial | null = null;

  /** Shadow pass: what the fog hides above the ground casts no shadow either. */
  depthMaterial() {
    if (this.depth) return this.depth;
    const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    const { w, h } = this;
    m.customProgramCacheKey = () => 'dogs-fog-depth-v1-' + w + 'x' + h;
    m.onBeforeCompile = (s) => {
      s.uniforms.uVision = this.vision;
      s.uniforms.uInspect = this.inspect;
      s.vertexShader = 'varying vec3 vWorldFog;\n' + s.vertexShader.replace('#include <project_vertex>', `
        #include <project_vertex>
        vec4 fogPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          fogPos = instanceMatrix * fogPos;
        #endif
        vWorldFog = (modelMatrix * fogPos).xyz;`);
      s.fragmentShader = 'uniform sampler2D uVision; uniform float uInspect; varying vec3 vWorldFog;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', `
        #include <clipping_planes_fragment>
        vec2 uvFog = clamp(vWorldFog.xz / vec2(${w}.0, ${h}.0), 0.0, 1.0);
        if (max(uInspect, texture2D(uVision, uvFog).r) < 0.25 && vWorldFog.y > 0.029) discard;`);
    };
    this.depth = m;
    return m;
  }

  /** A patched clone of a scenery material. */
  material(source: THREE.Material) {
    const m = source.clone();
    const { w, h } = this;
    m.customProgramCacheKey = () => 'dogs-fog-v1-' + w + 'x' + h;
    m.onBeforeCompile = (s) => {
      s.uniforms.uVision = this.vision;
      s.uniforms.uInspect = this.inspect;
      s.vertexShader = 'varying vec3 vWorldFog;\n' + s.vertexShader.replace('#include <project_vertex>', `
        #include <project_vertex>
        vec4 fogPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          fogPos = instanceMatrix * fogPos;
        #endif
        vWorldFog = (modelMatrix * fogPos).xyz;`);
      s.fragmentShader = 'uniform sampler2D uVision; uniform float uInspect; varying vec3 vWorldFog;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `
        vec2 uvFog = clamp(vWorldFog.xz / vec2(${w}.0, ${h}.0), 0.0, 1.0);
        float lightFog = max(uInspect, texture2D(uVision, uvFog).r);
        if (lightFog < 0.25) {
          float gridFog = step(0.977, max(fract(vWorldFog.x), fract(vWorldFog.z)));
          if (vWorldFog.y > 0.029) discard;
          outgoingLight = vec3(0.008, 0.021, 0.037) + vec3(0.003, 0.006, 0.008) * gridFog;
        } else if (lightFog < 0.75) {
          float lumaFog = dot(outgoingLight, vec3(0.28, 0.57, 0.15));
          outgoingLight = vec3(0.014, 0.032, 0.052) + mix(vec3(lumaFog), outgoingLight, 0.32) * vec3(0.103, 0.16, 0.215);
        }
        #include <opaque_fragment>`);
    };
    return m;
  }
}
