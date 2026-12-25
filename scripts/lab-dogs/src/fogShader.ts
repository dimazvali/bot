// Fog of war on scenery materials, ported from the Rustaveli kit's logic/three-fog.mjs.
// The texture is the fog's own byte array (0 unknown, 1 explored, 2 visible per cell); patched
// materials read it by world x/z: unknown ground goes almost black (anything above the ground is
// discarded, in the shadow pass too), explored is dimmed and desaturated, visible is drawn as is.
// Actors are hidden at object level, not here.
// Scenery materials also have see-through holes: whatever stands between the camera and a dog (or the
// cell the player aims at) inside a circle around it is not drawn, so houses never hide the pack.
import * as THREE from 'three';
import type { Fog } from './fog';
import type { Terrain } from './terrain';

export const MAX_HOLES = 6;

// Discard scenery above the ground that lies on the camera's side of a hole, within its radius (w);
// the edge is dithered so the cut looks soft.
const HOLES = `
  #ifndef DOGS_GROUND
  if (fogAbove > 0.08) {
    for (int i = 0; i < ${MAX_HOLES}; i++) {
      if (i >= uHoleCount) break;
      vec3 holeD = vWorldFog - uHoles[i].xyz;
      float holeT = dot(holeD, uViewDir);
      float holeR = length(holeD - holeT * uViewDir) / uHoles[i].w;
      float holeDither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      bool holeIn = holeR < 0.72 || (holeR < 1.0 && holeDither > (holeR - 0.72) / 0.28);
      // in front of the point, or a building's inside face seen through the cut
      if (holeIn && (holeT < -0.35 || !gl_FrontFacing)) discard;
    }
  }
  #endif`;

// The map's own edge (the OSM extract cuts houses off there): the last cells dissolve into the background,
// dithered, so zooming out shows the city fading away instead of a hard cut.
const EDGE_CELLS = 10;
const edge = (w: number, h: number) => `
  float edgeD = min(min(vWorldFog.x, vWorldFog.z), min(${w}.0 - vWorldFog.x, ${h}.0 - vWorldFog.z)) / ${EDGE_CELLS}.0;
  if (edgeD < 1.0) {
    float edgeDither = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy / 2.0), vec2(0.06711056, 0.00583715))));
    if (edgeD <= 0.0 || edgeDither > edgeD * edgeD) discard;
  }`;

// Ground height under a fragment, bilinear between the corner heights (texelFetch: no float filtering needed).
const RELIEF = (w: number, h: number) => `uniform sampler2D uHeights;
float fogGround(vec2 p) {
  vec2 q = clamp(p, vec2(0.0), vec2(${w - 1}.0 - 0.001, ${h - 1}.0 - 0.001));
  ivec2 i = ivec2(floor(q));
  vec2 f = q - vec2(i);
  float a = texelFetch(uHeights, i, 0).r, b = texelFetch(uHeights, i + ivec2(1, 0), 0).r;
  float c = texelFetch(uHeights, i + ivec2(0, 1), 0).r, d = texelFetch(uHeights, i + ivec2(1, 1), 0).r;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
`;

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
  private holes = { value: Array.from({ length: MAX_HOLES }, () => new THREE.Vector4()) };
  private holeCount = { value: 0 };
  private viewDir = { value: new THREE.Vector3(0, -1, 0) };

  /** Relief: corner heights as a float texture, so heights above the ground are measured from it. */
  private heights: { value: THREE.DataTexture } | null = null;

  constructor(private w: number, private h: number, fog: Fog, terrain?: Terrain) {
    if (terrain?.data) {
      const t = new THREE.DataTexture(terrain.data, terrain.w, terrain.h, THREE.RedFormat, THREE.FloatType);
      t.magFilter = t.minFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      t.flipY = false;
      t.needsUpdate = true;
      this.heights = { value: t };
    }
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

  /** Where the holes are this frame: points (x, y, z) with a radius (w), and the camera's forward axis. */
  setHoles(points: THREE.Vector4[], forward: THREE.Vector3) {
    const n = Math.min(points.length, MAX_HOLES);
    for (let i = 0; i < n; i++) this.holes.value[i].copy(points[i]);
    this.holeCount.value = n;
    this.viewDir.value.copy(forward);
  }

  /** Patch a material: the world position goes to the fragment shader, which reads the fog state
   *  (`fogState`: 0, 1 or 2) and runs `body` just before `anchor`. */
  private patch<M extends THREE.Material>(m: M, key: string, anchor: string, body: string) {
    const { w, h } = this;
    const relief = this.heights;
    m.customProgramCacheKey = () => key + w + 'x' + h + (relief ? 'r' : '');
    m.onBeforeCompile = (s) => {
      s.uniforms.uVision = this.vision;
      if (relief) s.uniforms.uHeights = relief;
      s.uniforms.uHoles = this.holes;
      s.uniforms.uHoleCount = this.holeCount;
      s.uniforms.uViewDir = this.viewDir;
      s.vertexShader = 'varying vec3 vWorldFog;\n' + s.vertexShader.replace('#include <project_vertex>', VERTEX);
      s.fragmentShader = `uniform sampler2D uVision; uniform vec4 uHoles[${MAX_HOLES}]; uniform int uHoleCount; uniform vec3 uViewDir; varying vec3 vWorldFog;\n`
        + (relief ? RELIEF(w + 1, h + 1) : 'float fogGround(vec2 p) { return 0.0; }\n') + s.fragmentShader.replace(anchor, `
        float fogState = texture2D(uVision, clamp(vWorldFog.xz / vec2(${w}.0, ${h}.0), 0.0, 1.0)).r * 255.0;
        float fogAbove = vWorldFog.y - fogGround(vWorldFog.xz);
        ${edge(w, h)}
        ${body}
        ${anchor}`);
    };
    return m;
  }

  /** Shadow pass: what the fog hides above the ground casts no shadow either. */
  depthMaterial() {
    this.depth ??= this.patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), 'dogs-fog-depth-v3-',
      '#include <clipping_planes_fragment>', 'if (fogState < 0.5 && fogAbove > 0.029) discard;');
    return this.depth;
  }

  /** A clone with the see-through holes only, no fog: tree crowns, which the fog hides per instance. */
  holesMaterial(source: THREE.Material) {
    return this.patch(source.clone(), 'dogs-holes-v2-', '#include <opaque_fragment>', HOLES);
  }

  /** A patched clone of a scenery material. Drawn double-sided: where the fog cuts a building open,
   *  its inside faces show through the cut and are painted the fog colour, so the building reads as
   *  a solid block going into the fog instead of an empty shell. */
  material(source: THREE.Material, ground = false) {
    const m = source.clone();
    m.side = THREE.DoubleSide;
    // the relief's own ground tiles: never cut by holes or by the fog, only darkened
    if (ground) m.defines = { ...m.defines, DOGS_GROUND: '' };
    return this.patch(m, ground ? 'dogs-ground-v1-' : 'dogs-fog-v5-', '#include <opaque_fragment>', HOLES + `
      if (fogState < 0.5) {
        float gridFog = step(0.977, max(fract(vWorldFog.x), fract(vWorldFog.z)));
        #ifndef DOGS_GROUND
        if (fogAbove > 0.029) discard;
        #endif
        outgoingLight = vec3(0.008, 0.021, 0.037) + vec3(0.003, 0.006, 0.008) * gridFog;
      } else if (!gl_FrontFacing) {
        outgoingLight = vec3(0.02, 0.045, 0.065);
      } else if (fogState < 1.5) {
        float lumaFog = dot(outgoingLight, vec3(0.28, 0.57, 0.15));
        outgoingLight = vec3(0.014, 0.032, 0.052) + mix(vec3(lumaFog), outgoingLight, 0.32) * vec3(0.103, 0.16, 0.215);
      }`);
  }
}
