// How things look: the two rooms (navy gift stage, daylight window stage), the light, and every material.
import {
  Color, Vector2, Vector3, Vector4, Matrix4, Scene, Group, Mesh, PlaneGeometry, BoxGeometry, BufferGeometry, BufferAttribute, Float32BufferAttribute,
  MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShaderMaterial, ShadowMaterial, PMREMGenerator,
  DirectionalLight, AdditiveBlending, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, DoubleSide, BackSide, FrontSide
} from '../../vendor/three.js';

/* ---------- the room: wall and floor share one shader so the seam between them never shows ---------- */
const ROOM = /* glsl */`
  uniform vec2 uRes; uniform vec2 uFocus; uniform float uDay; uniform float uDim; uniform float uRim; uniform float uSun; uniform float uGloom; uniform float uWarm; uniform float uGlow; uniform vec3 uGlowColour;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec3 nightRoom(vec2 p){
    float r = length(p * vec2(1.0, .9));
    vec3 col = mix(vec3(.050,.318,.620), vec3(.012,.205,.430), smoothstep(0.0, .26, r));
    col = mix(col, vec3(0.0,.140,.310), smoothstep(.16, .46, r));
    col = mix(col, vec3(0.0,.070,.170), smoothstep(.36, .92, r));
    float h = (r - .20) / .11, halo = exp(-h * h);      // not pow(): some graphics chips draw a negative number to a power as black
    return col + vec3(.553,.776,.251) * halo * uRim;
  }
  float bandAt(float x, float a, float b, float s){ return smoothstep(a - s, a + s, x) * (1.0 - smoothstep(b - s, b + s, x)); }
  vec3 dayRoom(vec2 p, vec2 uv){
    float r = length((p - vec2(-.10, .16)) * vec2(1.0, .85));
    vec3 col = mix(vec3(.640,.745,.850), vec3(.470,.610,.755), smoothstep(0.0, .62, r));
    col = mix(col, vec3(.300,.445,.615), smoothstep(.40, 1.15, r));
    // sunlight falling across the wall through panes
    vec2 q = mat2(.829, .559, -.559, .829) * (p - vec2(-.05, .12));
    float across = bandAt(q.x, -.40, -.215, .022) + bandAt(q.x, -.185, 0.0, .024) + bandAt(q.x, .16, .30, .030) * .7;
    float along = bandAt(q.y, -.62, -.05, .05) + bandAt(q.y, 0.0, .62, .05);
    col += vec3(.150,.128,.082) * across * along * uSun * (1.0 - .8 * uGloom);
    return col * mix(vec3(1.0), vec3(.40, .50, .66), uGloom) + vec3(.105, .066, .012) * uWarm;      // while something is wrong the day is dull; afterwards it is warm
  }
  vec3 room(vec2 frag){
    float unit = max(uRes.x, uRes.y);
    vec2 p = (frag - uFocus) / unit;
    vec3 night = nightRoom(p);
    vec3 col = night;
    if (uDay > 0.0) {
      vec3 day = dayRoom(p, frag / uRes);
      float edge = uDay * 1.32;
      float d = length(p * vec2(1.0, .92));
      float k = 1.0 - smoothstep(edge - .34, edge, d);
      col = mix(night, day, k);
      float s = (d - edge + .16) / .085;
      col += vec3(.95,.97,.80) * exp(-s * s) * .30 * (1.0 - smoothstep(.55, 1.0, uDay)) * step(.001, uDay);
    }
    col = mix(col, vec3(0.0,.052,.130) + nightRoom(p) * .35, uDim);
    float g = length(p * vec2(1.0, .78));
    float glow = (exp(-g * g / .020) * .85 + exp(-g / .115) * .62) * uGlow;
    vec3 tone = mix(uGlowColour, vec3(.55,.77,1.0), uDim);     // moonlight in the dark: green over navy would turn murky
    vec3 lit = mix(tone, vec3(1.0), smoothstep(.35, 1.25, glow)) * (1.0 - exp(-glow * 1.35));     // whiter toward its heart, never a hard edge
    col = 1.0 - (1.0 - col) * (1.0 - clamp(lit, 0.0, 1.0));
    return col + (hash(frag) - .5) / 255.0;
  }`;

export function makeRoom() {
  const uniforms = {
    uRes: { value: new Vector2(1, 1) }, uFocus: { value: new Vector2(.5, .5) },
    uDay: { value: 0 }, uDim: { value: 0 }, uRim: { value: .16 }, uSun: { value: 1 }, uGloom: { value: 0 }, uWarm: { value: 0 },
    uGlow: { value: 0 }, uGlowColour: { value: new Color('#dcf59a') }
  };
  const tri = new BufferGeometry();
  tri.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const wall = new Mesh(tri, new ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: ROOM + 'void main(){ gl_FragColor = vec4(room(gl_FragCoord.xy), 1.0); }'
  }));
  wall.frustumCulled = false; wall.renderOrder = -100;

  // the floor repeats the wall's colour, adds a pool of light and a contact shadow worked out from the object's footprint
  const floorU = {
    ...uniforms,
    uFoot: { value: new Vector4(.4, .4, 0, 0) },      // half width, half depth, centre x, centre z
    uTurn: { value: new Vector2(1, 0) },              // cos, sin of the object's turn
    uShade: { value: 1 }, uLift: { value: 0 },        // darkness, and how far off the floor it is
    uFoot2: { value: new Vector4(.05, .05, 0, 0) }, uShade2: { value: 0 },
    uPool: { value: 1 }, uCut: { value: 0 }           // uCut: shadow only, for making cut-out pictures
  };
  const floor = new Mesh(new PlaneGeometry(14, 14).rotateX(-Math.PI / 2), new ShaderMaterial({
    uniforms: floorU, toneMapped: false,
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: ROOM + /* glsl */`
      varying vec2 vP;
      uniform vec4 uFoot; uniform vec2 uTurn; uniform float uShade; uniform float uLift; uniform vec4 uFoot2; uniform float uShade2; uniform float uPool; uniform float uCut;
      float under(vec2 p, vec4 f, vec2 turn, float lift){
        vec2 q = p - f.zw; q = vec2(turn.x * q.x - turn.y * q.y, turn.y * q.x + turn.x * q.y);
        vec2 e = abs(q) - f.xy; float d = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0);
        float spread = 1.0 + lift * 9.0;
        float tight = exp(-max(d, 0.0) / (.016 * spread)) * .52 / (1.0 + lift * 14.0);
        float mid = exp(-max(d, 0.0) / (.070 * spread)) * .30 / (1.0 + lift * 4.0);
        float wide = exp(-max(d, 0.0) / .26) * .20;
        return clamp(tight + mid + wide, 0.0, .92);
      }
      void main(){
        vec3 col = room(gl_FragCoord.xy);
        float r = length(vP * vec2(1.0, 1.15));
        float day = clamp(uDay * 1.4, 0.0, 1.0) * (1.0 - uDim);
        vec3 pool = mix(vec3(.030,.120,.215), vec3(.120,.105,.080), day);
        col += pool * exp(-r * r / .95) * uPool;
        float s = under(vP, uFoot, uTurn, uLift) * uShade;
        s = max(s, under(vP, uFoot2, vec2(1.0, 0.0), 0.0) * uShade2);
        vec3 deep = mix(vec3(0.0,.018,.060), vec3(.130,.200,.300), day);
        col = mix(col, deep, s);
        gl_FragColor = uCut > .5 ? vec4(deep * s, s) : vec4(col, 1.0);
      }`
  }));
  floor.renderOrder = -90;
  // the key light's own soft shadow, on the better quality levels
  const cast = new Mesh(new PlaneGeometry(8, 8).rotateX(-Math.PI / 2), new ShadowMaterial({ color: new Color(0x06182f), opacity: .24, depthWrite: false }));
  // sharp at the foot of the window and softer the farther it falls, as shade does indoors
  cast.material.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('1.0 - getShadowMask()', 'softShade()').replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <shadowmask_pars_fragment>', `#include <shadowmask_pars_fragment>
      float softShade(){
        #if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 0
          vec3 at = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w; if (any(lessThan(at, vec3(0.0))) || any(greaterThan(at, vec3(1.0)))) return 0.0;
          float far = max(0.0, -vW.z - .03) * 1.6 + .05, wide = .0028 + far * .012, phi = interleavedGradientNoise(gl_FragCoord.xy) * PI2, lit = 0.0;      // far: how far this spot is from the edge that shades it
          at.z += directionalLightShadows[0].shadowBias;
          for (int i = 0; i < 14; i++) lit += texture(directionalShadowMap[0], vec3(at.xy + vogelDiskSample(i, 14, phi) * wide * vec2(1.0, .91), at.z));
          return (1.0 - lit / 14.0) * (1.12 - .50 * smoothstep(.1, 2.0, far));
        #else
          return 1.0 - getShadowMask();
        #endif
      }`);
  };
  cast.position.y = .0015; cast.receiveShadow = true; cast.renderOrder = -80;
  return { wall, floor, cast, u: floorU };
}

/* ---------- studio light, built from glowing panels so nothing extra is downloaded ---------- */
function panel(scene, w, h, colour, power, x, y, z) {
  const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(power), side: DoubleSide, toneMapped: false }));
  m.position.set(x, y, z); m.lookAt(0, 0, 0); scene.add(m); return m;
}
function shell(scene, top, side, bottom) {
  const g = new BoxGeometry(20, 20, 20);
  const mats = [side, side, top, bottom, side, side].map(c => new MeshBasicMaterial({ color: c, side: BackSide, toneMapped: false }));
  scene.add(new Mesh(g, mats));
}
export function giftStudio() {
  const s = new Scene();
  shell(s, new Color(.060, .100, .180), new Color(.030, .060, .125), new Color(.014, .030, .066));
  panel(s, 6.5, 4.6, '#fff9ee', 7.0, -5.2, 6.2, 5.6);      // big soft key, upper left
  panel(s, 5.5, 3.4, '#eef4ff', 1.9, 3.8, 1.8, 8.0);       // broad low fill in front, so the tag reads white
  panel(s, 1.3, 7.0, '#e6eeff', 9.0, 7.6, 2.2, 1.6);       // tall strip on the right edge
  panel(s, 9.0, 1.0, '#ffffff', 4.0, 0, 8.4, -2.0);        // hair light
  panel(s, 2.6, 5.5, '#c9defa', 2.4, -7.0, 1.2, -5.0);     // cool rims from behind: green here would turn blue paper teal
  panel(s, 2.6, 5.5, '#c9defa', 2.0, 7.0, .8, -6.0);
  panel(s, 3.2, 1.6, '#ffffff', 2.6, .6, -1.6, 8.6);       // low panel in front, so the upright ribbon has something to catch
  return s;
}
export function daylightStudio() {
  const s = new Scene();
  // darker toward the camera than overhead, so white parts are drawn by their edges and never go flat
  shell(s, new Color(.78, .84, .92), new Color(.36, .43, .53), new Color(.30, .31, .33));
  // a tall paned window to the upper left: this is what the glass and vinyl reflect
  for (const [x, y] of [[-1.15, 1.35], [1.15, 1.35], [-1.15, -1.35], [1.15, -1.35]]) {
    const g = new Group(); const m = new Mesh(new PlaneGeometry(2.05, 2.45), new MeshBasicMaterial({ color: new Color(1, .985, .95).multiplyScalar(8.5), side: DoubleSide, toneMapped: false }));
    m.position.set(x, y, 0); g.add(m); g.position.set(-7.4, 4.2, 3.4); g.lookAt(0, 0, 0); s.add(g);
  }
  panel(s, 1.6, 7.0, '#e4f0ff', 3.2, 8.2, 2.4, -.5);       // cool strip from the right edge
  panel(s, 8.0, 3.0, '#eaf3ff', 1.6, 0, 6.0, -7.4);        // sky behind
  panel(s, 6.5, 2.6, '#223a5c', .55, 1.0, -.4, 8.8);       // a dark card in front
  panel(s, 1.6, 6.0, '#1d3350', .5, 5.6, 1.0, 6.6);
  return s;
}
// the hush before the unlock: a dark room, light only from behind and above, so every edge is drawn in light
export function nightStudio() {
  const s = new Scene();
  shell(s, new Color(.030, .075, .170), new Color(.012, .045, .110), new Color(.006, .020, .050));
  panel(s, 3.4, 9.0, '#e4f4ff', 7, -8.2, 2.2, -2.0);
  for (let i = 0; i < 6; i++) panel(s, 2.4, 1.5, '#ffffff', 7 * (i + 1) / 6, 8.2, -2.2 + i * 1.5, -1.6);      // fades downward, so the side of the frame is never one flat grey
  panel(s, 8.0, 1.6, '#eef8ff', 8, 0, 8.6, -1.0);
  panel(s, 2.6, 6.0, '#7fb2ff', .50, -7.5, 1.0, 6.0);
  panel(s, 9.0, 5.0, '#12406f', .8, 0, 1.0, 9.0);
  return s;
}
export function bakeStudio(renderer, scene, sigma = .03) {
  const pm = new PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, sigma, .1, 60);
  pm.dispose();
  return rt;
}
const COOL = new Color(1, 1, 1), SUN = new Color(1, .945, .865);      // by day the sun is warm and the shade beside it cool; the gift box keeps its white light
export const sunlight = (key, day) => key.color.lerpColors(COOL, SUN, day);
// the light in the room follows the trouble (trouble.js): gloom from 0 to 1, and warm once it is put right
const DULL = new Color(.80, .90, 1);
export function mood(scene, key, room, trouble) {
  const gloom = room.u.uGloom.value = trouble ? trouble.gloom : 0; room.u.uWarm.value = trouble ? trouble.warm : 0; if (!gloom) return;
  scene.environmentIntensity *= 1 - .26 * gloom; key.intensity *= 1 - .50 * gloom; key.color.lerp(DULL, gloom * .8);
}
export function makeKey() {
  const key = new DirectionalLight(0xffffff, 1);
  key.position.set(-2.1, 3.6, 3.0);
  key.shadow.camera.left = -1.5; key.shadow.camera.right = 1.5; key.shadow.camera.top = 2.1; key.shadow.camera.bottom = -1.2;
  key.shadow.camera.near = .5; key.shadow.camera.far = 9;
  key.shadow.bias = -.0004; key.shadow.radius = 1.8;     // wider than this and the few samples show as a weave
  return key;
}

/* ---------- materials, matched to the models by name ---------- */
const c = hex => new Color(hex);

// marks how far across a sheet each point is, -1 to 1 both ways
export function markOutline(geometry) {
  geometry.computeBoundingBox(); const { min, max } = geometry.boundingBox, p = geometry.attributes.position, at = [];
  for (let i = 0; i < p.count; i++) at.push((p.getX(i) * 2 - min.x - max.x) / (max.x - min.x), (p.getY(i) * 2 - min.y - max.y) / (max.y - min.y));
  geometry.setAttribute('outline', new Float32BufferAttribute(at, 2));
}
// glass: clear when faced, reflective at a glancing angle, green at the cut edge
// What the panes mirror: from the room a tall window with four lights, from the yard the yard itself. It is looked up by the
// direction of the mirrored view, so it slides over the glass as somebody walks by. Each pane is bowed a little, as sealed glass is,
// and the two panes of a sash mirror it a little apart
const MIRROR = /* glsl */`
  uniform sampler2D uYard; uniform float uMirror; uniform float uGlint; uniform float uGlintPower;
  float lights(vec2 p){ vec2 q = abs(p), e = smoothstep(vec2(.165, .36), vec2(.100, .16), q); return e.x * e.y * smoothstep(.004, .030, q.x) * smoothstep(.004, .034, q.y); }
  vec3 mirrored(vec3 way, vec2 at, float side){
    vec2 a = vec2(atan(way.x, way.z), asin(clamp(way.y, -1.0, 1.0)));
    // out of focus, or the house across the yard would seem to stand in the room
    if (side < 0.0) { vec3 yard = texture2D(uYard, clamp(vec2(.40, .78) + a * vec2(.95, .8) + at * vec2(.12, .09), .01, .99), 4.2).rgb; return yard * smoothstep(.35, .95, dot(yard, vec3(.3, .6, .1))) * .30; }
    return vec3(.94, .97, 1.0) * (lights(a + vec2(.56, -.02) + at * vec2(.09, .16)) * .17 + .025 + .02 * at.y);
  }`;
export const mirror = { uYard: { value: null }, uMirror: { value: 0 }, uGlint: { value: -9 }, uGlintPower: { value: 0 } };
export const gleam = k => { mirror.uGlint.value = -.32 + k * 1.45; mirror.uGlintPower.value = k > 0 && k < 1 ? Math.sin(Math.PI * k) : 0; };      // a light that passes over the glass once, k from 0 to 1
function glass({ tint = '#cfe0e6', haze = .05, edge = '#7fb8a4', shine = .8 } = {}) {
  const m = new MeshStandardMaterial({ color: 0x000000, roughness: .02, metalness: 0, envMapIntensity: 1.15, transparent: true, depthWrite: false, side: FrontSide });
  m.blending = CustomBlending; m.blendSrc = OneFactor; m.blendDst = OneMinusSrcAlphaFactor;
  m.userData.u = { uTint: { value: c(tint) }, uEdge: { value: c(edge) }, uHaze: { value: haze }, uShine: { value: shine }, uShow: { value: 1 }, ...mirror };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, m.userData.u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 outline; varying vec3 vObjN; varying vec2 vOut;').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvObjN = objectNormal; vOut = outline;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObjN; varying vec2 vOut; uniform vec3 uTint; uniform vec3 uEdge; uniform float uHaze; uniform float uShine; uniform float uShow;' + MIRROR)
      .replace('#include <opaque_fragment>', 'gl_FragColor = vec4(totalSpecular, 1.0);')
      .replace('#include <colorspace_fragment>', `#include <colorspace_fragment>
        float facing = abs(dot(normalize(vViewPosition), normal));
        float fres = .04 + .96 * pow(max(0.0, 1.0 - facing), 5.0);
        vec2 away = (1.0 - abs(vOut)) / max(fwidth(vOut), 1e-5);     // pixels in from the outline: a fine line all the way round, so a clear sheet can be seen
        float rim = max(1.0 - smoothstep(.55, .9, abs(normalize(vObjN).z)), (1.0 - smoothstep(.8, 2.2, min(away.x, away.y))) * .5);
        vec3 shine = max(gl_FragColor.rgb - .10, 0.0) * uShine;
        if (uGlintPower > .003) { vec3 spot = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz; float gl = spot.x * .8 + spot.y * .6 - uGlint; shine += vec3(1.0, .99, .94) * uGlintPower * (exp(-gl * gl / .0045) * .30 + exp(-gl * gl / .04) * .12) * (1.0 - rim); }
        if (uMirror > .003 && rim < .9) {
          vec3 way = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix); shine += mirrored(way, vOut, vObjN.z) * uMirror * (1.0 + fres * 3.0) * (1.0 - rim);
        }
        float haze = mix(uHaze + fres * .22, .80, rim);
        float cover = 1.0 - (1.0 - haze) * (1.0 - max(max(shine.r, shine.g), shine.b) * .92);
        gl_FragColor = vec4((mix(uTint, uEdge, rim) * haze + shine * (1.0 - haze)) * uShow, clamp(cover * uShow, 0.0, 1.0));`);
  };
  return m;
}
function coating() {
  const m = glass({ tint: '#c9e88f', haze: .16, edge: '#8dc640', shine: 1 });
  m.roughness = .16; m.envMapIntensity = 1.5;
  return m;
}
// a soft light close by: faces nearer the upper left are brighter than faces at the lower right, so large flat sides never look like paint
const NEAR = 'float nearK = smoothstep(-.75, .95, dot(vW - uNearAt, vec3(-.46, .84, .29))); ';
function near(m, low, high, x = 0, y = .35) {
  const u = { uNearAt: { value: new Vector3(x, y, 0) }, uNear: { value: new Vector2(low, high) } }; m.userData.near = u.uNear.value;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform vec3 uNearAt; uniform vec2 uNear;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + NEAR + 'diffuseColor.rgb *= mix(uNear.x, uNear.y, nearK);');
  };
  return m;
}
// satin: cloth glow, a woven streak, and a glint that can be sent across it
function satin(maps) {
  const m = new MeshPhysicalMaterial({ color: c('#8dc640'), roughness: .38, metalness: 0, sheen: .26, sheenColor: c('#dcf7a4'), sheenRoughness: .40, anisotropy: .35, envMapIntensity: 1.0, side: FrontSide, ...maps });
  m.userData.u = { uGlint: { value: -2 }, uGlintPower: { value: 1 }, uNearAt: { value: new Vector3(0, .35, 0) }, uNear: { value: new Vector2(.74, 1.06) } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, m.userData.u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform float uGlint; uniform float uGlintPower; uniform vec3 uNearAt; uniform vec2 uNear;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + NEAR + 'diffuseColor.rgb *= mix(uNear.x, uNear.y, nearK);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat gl = dot(vW, normalize(vec3(.72, .55, .42))) - uGlint; totalEmissiveRadiance += vec3(.82, .95, .55) * uGlintPower * (exp(-gl * gl / .0016) * .85 + exp(-gl * gl / .012) * .22);');
  };
  return m;
}
// the grid can be wiped away and drawn back by a band of light
function gridBars(ao) {
  const m = new MeshStandardMaterial({ color: c('#f3f2ee'), roughness: .42, ...ao });
  m.userData.u = { uWipe: { value: 2 }, uWipeGlow: { value: 0 } };
  m.transparent = false;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, m.userData.u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO; uniform float uWipe; uniform float uWipeGlow;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfloat wipeD = vO.x * .8 + vO.y * .6 - uWipe; if (wipeD > 0.0) discard;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(.62, .90, .28) * uWipeGlow * exp(-wipeD * wipeD / .0024) * 1.8;');
  };
  return m;
}

// The outside of the window can be painted: a band of light carries the new color across it. The inside stays white.
export function markRest(mesh, split) {      // where each point is while nothing has moved, and how far in the outside goes
  mesh.updateWorldMatrix(true, false); const p = mesh.geometry.attributes.position, v = new Vector3(), at = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld); at.set([v.x, v.y, v.z, split], i * 4); }
  mesh.geometry.setAttribute('rest', new BufferAttribute(at, 4));
}
export const coat = () => ({ uPaint: { value: c('#f2f1ed') }, uPaintWas: { value: c('#f2f1ed') }, uSweep: { value: 9 }, uSweepGlow: { value: 0 } });
function paintable(m, u) {
  const own = { value: m.color.clone() }, before = m.onBeforeCompile; m.customProgramCacheKey = () => 'painted ' + before.toString();
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r); Object.assign(sh.uniforms, u, { uOwn: own });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 rest; varying vec4 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vRest; uniform vec3 uPaint; uniform vec3 uPaintWas; uniform vec3 uOwn; uniform float uSweep; uniform float uSweepGlow; float sweepD = 9.0; float outsideK = 0.0; float darkK = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        outsideK = 1.0 - smoothstep(-.0006, .0006, vRest.z - vRest.w); sweepD = vRest.y * .6 - vRest.x * .8 - uSweep;
        vec3 lightK = diffuseColor.rgb / uOwn; float coated = 1.0 - smoothstep(-.006, .006, sweepD);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(uPaintWas, uPaint, coated) * lightK, outsideK);
        darkK = outsideK * (1.0 - smoothstep(.10, .30, dot(mix(uPaintWas, uPaint, coated), vec3(.3, .6, .1))));`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\n// a dark color shows its own tone where the frame turns: without it bronze, brown and black look alike\ntotalEmissiveRadiance += (uPaint * 2.2 + .012) * darkK * smoothstep(.10, .55, length(fwidth(normal)));\ntotalEmissiveRadiance += vec3(.95, 1.0, .86) * uSweepGlow * outsideK * (exp(-sweepD * sweepD / .0016) * .9 + exp(-sweepD * sweepD / .016) * .16);');
  };
  return m;
}

// the soft seal: darker and barely lit while it is being shown, so that its round shape can be seen
function bulb() {
  const rest = c('#d9d8d2'), shown = c('#a9b79a'), m = new MeshStandardMaterial({ color: rest.clone(), roughness: .8, emissive: c('#8dc640'), emissiveIntensity: 0 });
  m.userData.show = k => { m.color.lerpColors(rest, shown, k); m.emissiveIntensity = k * .15; };
  return m;
}
export function windowMaterials({ ao, paint = coat() }) {
  const a = ao ? { aoMap: ao, aoMapIntensity: 1.35 } : {};      // a little deeper than it was measured, so that every joint can be read
  return {
    vinyl: paintable(near(new MeshStandardMaterial({ color: c('#f2f1ed'), roughness: .36, envMapIntensity: 1, ...a }), .84, 1.02, 0, .62), paint),
    vinyl_bead: paintable(near(new MeshStandardMaterial({ color: c('#eeede8'), roughness: .32, ...a }), .84, 1.02, 0, .62), paint),
    gasket: new MeshStandardMaterial({ color: c('#5a6064'), roughness: .7, ...a }),
    pile: new MeshStandardMaterial({ color: c('#dcdcd8'), roughness: .95, ...a }),
    metal_track: new MeshStandardMaterial({ color: c('#a5a8a8'), roughness: .5, metalness: .25, ...a }),
    metal_spacer: new MeshStandardMaterial({ color: c('#c9cdce'), roughness: .45, metalness: .35 }),
    hardware: new MeshStandardMaterial({ color: c('#d6d9da'), roughness: .24, ...a }),
    seal: bulb(),
    grid: paintable(gridBars({}), paint),
    glass: glass(),
    lowe: coating()
  };
}
// as daylight goes, the white parts take on the navy of the room, so the change from the day studio to the night one is not seen
export function duskFor(mats) {
  const parts = Object.keys(mats).filter(k => !['glass', 'lowe', 'seal'].includes(k)).map(k => [mats[k].color, mats[k].color.clone()]);
  return k => parts.forEach(([now, own]) => now.setRGB(own.r * Math.pow(.08, k), own.g * Math.pow(.35, k), own.b * Math.pow(.90, k)));
}
export function giftMaterials({ ao, paperNormal, paperRough, satinNormal, tag }) {
  const a = ao ? { aoMap: ao, aoMapIntensity: 1 } : {};
  const n = paperNormal ? { normalMap: paperNormal, normalScale: new Vector2(.40, .40) } : {}, rough = paperRough ? { roughnessMap: paperRough, roughness: 1 } : { roughness: .6 };
  return {
    paper: near(new MeshStandardMaterial({ color: c('#0c56b2'), envMapIntensity: 1.1, ...rough, ...n, ...a }), .56, 1.14),
    paper_in: new MeshStandardMaterial({ color: c('#0b3f86'), roughness: .8, ...n, ...a }),
    board: new MeshStandardMaterial({ color: c('#a3b0be'), roughness: .85, ...a }),
    ribbon: satin({ ...a, ...(satinNormal ? { normalMap: satinNormal, normalScale: new Vector2(.20, .20) } : {}) }),
    tag_card: new MeshStandardMaterial({ color: tag ? 0xffffff : c('#fbfaf6'), map: tag || null, roughness: .5, emissive: 0xffffff, emissiveMap: tag || null, emissiveIntensity: tag ? .16 : 0 }),
    tag_edge: new MeshStandardMaterial({ color: c('#f3f1ea'), roughness: .7 }),
    string: new MeshStandardMaterial({ color: c('#e9e4d4'), roughness: .85 })
  };
}

/* ---------- light you can see: the seam, the beam, the flash ---------- */
const glowMat = (body, extra = {}) => new ShaderMaterial({
  uniforms: { uPower: { value: 0 }, uColour: { value: c('#e9ffa6') }, ...extra },
  transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, toneMapped: false,
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec2 vUv; uniform float uPower; uniform vec3 uColour; void main(){ ${body} }`
});
// four soft skirts of light around the lid seam
export function makeSeam(w, d, y) {
  const g = new Group();
  const mat = glowMat('float up = abs(vUv.y - .5) * 2.0; float ends = smoothstep(0.0, .12, vUv.x) * smoothstep(0.0, .12, 1.0 - vUv.x); float a = (exp(-up * up * 26.0) * 1.1 + exp(-up * 3.4) * .42 * (1.0 - up)) * ends * uPower; gl_FragColor = vec4(uColour * a, 1.0);');
  for (const [len, x, z, ry] of [[w, 0, d / 2, 0], [w, 0, -d / 2, Math.PI], [d, w / 2, 0, Math.PI / 2], [d, -w / 2, 0, -Math.PI / 2]]) {
    const m = new Mesh(new PlaneGeometry(len * .98, .34), mat); m.position.set(x * 1.012, y, z * 1.012); m.rotation.y = ry; g.add(m);
  }
  mat.uniforms.uColour.value.set('#fbff78');
  g.renderOrder = 20; g.children.forEach(m => (m.renderOrder = 20));
  return { group: g, power: mat.uniforms.uPower };
}
// a line of light where the sash meets the seal
export function makeLine(w) {
  const mat = glowMat('float up = (vUv.y - .5) * 2.0; float ends = smoothstep(0.0, .10, vUv.x) * smoothstep(0.0, .10, 1.0 - vUv.x); float a = (exp(-up * up * 420.0) * .95 + exp(-abs(up) * 7.0) * .30 * (1.0 - abs(up))) * ends * uPower; gl_FragColor = vec4(uColour * a, 1.0);');
  mat.uniforms.uColour.value.set('#b9ee5a');
  const m = new Mesh(new PlaneGeometry(w, .16), mat); m.renderOrder = 21; m.visible = false;
  return { mesh: m, power: mat.uniforms.uPower };
}
export function makeHalo(size = 2.6) {
  const mat = glowMat('float r = length(vUv - .5) * 2.0; float a = pow(max(0.0, 1.0 - r), 2.4) * smoothstep(.34, .54, vUv.y) * uPower; gl_FragColor = vec4(uColour * a, 1.0);');   // gone before it reaches the floor
  const m = new Mesh(new PlaneGeometry(size, size), mat); m.renderOrder = 15;
  return { mesh: m, power: mat.uniforms.uPower, colour: mat.uniforms.uColour };
}
export function makeBeam() {
  const mat = glowMat('float side = abs(vUv.x - .5) * 2.0; float w = mix(.42, 1.0, vUv.y); float a = (1.0 - smoothstep(w * .15, w, side)) * pow(max(0.0, 1.0 - vUv.y), 1.6) * smoothstep(0.0, .05, vUv.y) * uPower; gl_FragColor = vec4(uColour * a, 1.0);');
  const m = new Mesh(new PlaneGeometry(2.0, 2.6).translate(0, 1.3, 0), mat); m.renderOrder = 16;
  return { mesh: m, power: mat.uniforms.uPower };
}
export function makeVeil() {
  const tri = new BufferGeometry();
  tri.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mat = new ShaderMaterial({
    uniforms: { uColour: { value: new Color(1, 1, 1) }, uAlpha: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform vec3 uColour; uniform float uAlpha; void main(){ gl_FragColor = vec4(uColour, uAlpha); }'
  });
  const m = new Mesh(tri, mat); m.frustumCulled = false; m.renderOrder = 100; m.visible = false;
  return { mesh: m, alpha: mat.uniforms.uAlpha, colour: mat.uniforms.uColour };
}
