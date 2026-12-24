// Fog of war on scenery materials, ported from the Rustaveli kit's logic/three-fog.mjs.
// The texture is the fog's own byte array (0 unknown, 1 explored, 2 visible per cell); patched
// materials read it by world x/z: unknown ground goes almost black (anything above the ground is
// discarded, in the shadow pass too), explored is dimmed and desaturated, visible is drawn as is.
// Actors are hidden at object level, not here.
import * as THREE from 'three';
import type { Fog } from './fog';

const VERTEX = `
  #include <project_vertex>
  vec4 fogPos = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    fogPos = instanceMatrix * fogPos;
  #endif
  vWorldFog = (modelMatrix * fogPos).xyz;`;

export class FogShader {
  private tex: THREE.DataTexture;
  private vision: { value: THREE.DataTexture };
  private depth: THREE.MeshDepthMaterial | null = null;

  constructor(private w: number, private h: number, fog: Fog) {
    this.tex = new THREE.DataTexture(fog.values, w, h, THREE.RedFormat, THREE.UnsignedByteType);
    this.tex.magFilter = this.tex.minFilter = THREE.NearestFilter;
    this.tex.generateMipmaps = false;
    this.tex.flipY = false;
    this.tex.unpackAlignment = 1;
    this.tex.needsUpdate = true;
    this.vision = { value: this.tex };
  }

  /** The fog changed: upload its bytes again. */
  sync() { this.tex.needsUpdate = true; }

  /** Patch a material: the world position goes to the fragment shader, which reads the fog state
   *  (`fogState`: 0, 1 or 2) and runs `body` just before `anchor`. */
  private patch<M extends THREE.Material>(m: M, key: string, anchor: string, body: string) {
    const { w, h } = this;
    m.customProgramCacheKey = () => key + w + 'x' + h;
    m.onBeforeCompile = (s) => {
      s.uniforms.uVision = this.vision;
      s.vertexShader = 'varying vec3 vWorldFog;\n' + s.vertexShader.replace('#include <project_vertex>', VERTEX);
      s.fragmentShader = 'uniform sampler2D uVision; varying vec3 vWorldFog;\n' + s.fragmentShader.replace(anchor, `
        float fogState = texture2D(uVision, clamp(vWorldFog.xz / vec2(${w}.0, ${h}.0), 0.0, 1.0)).r * 255.0;
        ${body}
        ${anchor}`);
    };
    return m;
  }

  /** Shadow pass: what the fog hides above the ground casts no shadow either. */
  depthMaterial() {
    this.depth ??= this.patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), 'dogs-fog-depth-v2-',
      '#include <clipping_planes_fragment>', 'if (fogState < 0.5 && vWorldFog.y > 0.029) discard;');
    return this.depth;
  }

  /** A patched clone of a scenery material. Drawn double-sided: where the fog cuts a building open,
   *  its inside faces show through the cut and are painted the fog colour, so the building reads as
   *  a solid block going into the fog instead of an empty shell. */
  material(source: THREE.Material) {
    const m = source.clone();
    m.side = THREE.DoubleSide;
    return this.patch(m, 'dogs-fog-v3-', '#include <opaque_fragment>', `
      if (fogState < 0.5) {
        float gridFog = step(0.977, max(fract(vWorldFog.x), fract(vWorldFog.z)));
        if (vWorldFog.y > 0.029) discard;
        outgoingLight = vec3(0.008, 0.021, 0.037) + vec3(0.003, 0.006, 0.008) * gridFog;
      } else if (!gl_FrontFacing) {
        outgoingLight = vec3(0.02, 0.045, 0.065);
      } else if (fogState < 1.5) {
        float lumaFog = dot(outgoingLight, vec3(0.28, 0.57, 0.15));
        outgoingLight = vec3(0.014, 0.032, 0.052) + mix(vec3(lumaFog), outgoingLight, 0.32) * vec3(0.103, 0.16, 0.215);
      }`);
  }
}
