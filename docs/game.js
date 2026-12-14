// The World Beyond: three.js scene, KayKit models (CC0), progress on a Gno realm.
import * as THREE from "three";
import { GLTFLoader } from "./lib/loaders/GLTFLoader.js";

const $ = id => document.getElementById(id);
const GAP = 26, N = CHAMBERS.length;
const gateZ = i => -GAP*(i+1);
const END = gateZ(N-1) - 30;   // great hall
const state = { address: "", solved: 0, open: false, playing: false, save: false, coins: 0,
  keys: new Set(), seen: new Set(), stay: false, won: false };
const cam = { x: 0, z: 6, yaw: 0, pitch: -0.04 };
const keys = {};

const renderer = new THREE.WebGLRenderer({ canvas: $("view"), antialias: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 600);
camera.rotation.order = "YXZ";
scene.fog = new THREE.Fog(0xd98f9a, 45, 170);
scene.add(new THREE.HemisphereLight(0xb9c4ff, 0x4a5a3a, 1.5));
const sun = new THREE.DirectionalLight(0xffd2a8, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, far: 90 });
scene.add(sun, sun.target);

const rnd = k => { const x = Math.sin(k*91.7)*4375.85; return x - Math.floor(x); };
const color = c => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);
function add(geo, mat, x, y, z, parent = scene) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m;
}
const matte = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, flatShading: true });
const glow = c => new THREE.MeshBasicMaterial({ color: c });

// Sky dome that follows the player.
const sky = add(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: "varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
  fragmentShader: `varying vec3 d; void main(){ float h = max(normalize(d).y, 0.0);
    vec3 c = mix(vec3(0.85,0.56,0.60), vec3(0.45,0.36,0.70), smoothstep(0.0,0.2,h));
    c = mix(c, vec3(0.08,0.12,0.32), smoothstep(0.15,0.7,h)); gl_FragColor = vec4(c,1.0); }`
}), 0, 0, 0);
sky.renderOrder = -1;
const starPos = [];
for (let i = 0; i < 700; i++) {
  const a = rnd(i)*Math.PI*2, h = 0.2 + rnd(i+900)*0.8, r = Math.sqrt(1-h*h);
  starPos.push(Math.cos(a)*r*380, h*380, Math.sin(a)*r*380);
}
const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute("position",
  new THREE.Float32BufferAttribute(starPos, 3)), new THREE.PointsMaterial({ color: 0xffffff, size: 1.4, fog: false, sizeAttenuation: false }));
scene.add(stars);
const moon = add(new THREE.SphereGeometry(16, 24, 12), new THREE.MeshBasicMaterial({ color: 0xfff1d8, fog: false }), 0, 0, 0);

const seaGeo = new THREE.PlaneGeometry(900, 900, 90, 90).rotateX(-Math.PI/2);
const sea = add(seaGeo, new THREE.MeshStandardMaterial({ color: 0x2b5c9c, roughness: 0.35, metalness: 0.25, flatShading: true }), 0, -11, 0);

// ---- models ----
const HEX = ["building_castle_blue","building_castle_red","building_tower_A_blue","building_tower_A_red","building_tower_B_blue",
  "building_windmill_blue","building_well_blue","building_home_A_blue","building_church_blue","tree_single_A","tree_single_B",
  "trees_A_medium","trees_B_small","rock_single_A","rock_single_C","mountain_A_grass_trees","mountain_B_grass_trees","cloud_big"];
const DUN = ["chest","chest_gold","key","torch_lit","banner_blue","banner_red","pillar_decorated","wall","wall_doorway",
  "wall_archedwindow_open","shelf_large","coin","coin_stack_large","barrel_large","crates_stacked","candle_triple","table_long_decorated_A"];
const models = {};
async function loadModels() {
  const loader = new GLTFLoader();
  const all = [...HEX.map(n => [n, n+".gltf"]), ...DUN.map(n => [n, n+".glb"])];
  let done = 0;
  await Promise.all(all.map(async ([name, file]) => {
    const g = (await loader.loadAsync("assets/"+file)).scene;
    g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    models[name] = g;
    $("loading").textContent = `Building the world... ${Math.round(++done/all.length*100)}%`;
  }));
}
// Place a model so that it is `height` units tall and stands on y.
function place(name, x, y, z, height, rot = 0, parent = scene) {
  const g = models[name].clone(true);
  const box = new THREE.Box3().setFromObject(models[name]);
  const s = height / Math.max(0.001, box.max.y - box.min.y);
  g.scale.setScalar(s); g.rotation.y = rot; g.position.set(x, y - box.min.y*s, z);
  parent.add(g); return g;
}
const solids = [];                        // round colliders: [x, z, radius]
const prop = (name, x, z, h, rot, r = 0.8) => { solids.push([x, z, r]); return place(name, x, 0, z, h, rot); };

function island(x, y, z, r, depth, top) {
  const t = add(new THREE.CylinderGeometry(r, r*0.96, 0.8, 14), matte(top), x, y-0.4, z); t.receiveShadow = true;
  add(new THREE.ConeGeometry(r*0.96, depth, 11), matte(0x55406a), x, y-0.8-depth/2, z).rotation.x = Math.PI;
}
function beam(x, z, c, h = 9) {           // soft pillar of light marking a key or chest
  return add(new THREE.CylinderGeometry(0.35, 0.55, h, 12, 1, true), new THREE.MeshBasicMaterial(
    { color: c, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide }), x, h/2, z);
}

const gates = [], keyItems = [], coins = [], spin = [], flames = [];
const GROUND = [0x4f8f6a, 0x5ea35c, 0x8a8f74, 0x3f7d5c, 0x9a8570, 0x6d78a8, 0x8a6f96, 0x7b7fa8];

function buildIsland(i) {
  const z = gateZ(i), mid = z + GAP/2, c = color(CHAMBERS[i].color);
  island(0, 0, mid, 12.6, 13, GROUND[i]);
  for (let k = 0; k < 13; k++) {                                   // stone path
    const t = add(new THREE.BoxGeometry(3.6, 0.12, 1.6), matte(k%2 ? 0xb9aeb8 : 0xa79cae), 0, 0.03, z + 1 + k*2);
    t.receiveShadow = true;
  }
  for (const x of [-4.4, 4.4]) {                                   // gate towers and barrier
    prop(i%2 ? "building_tower_A_red" : "building_tower_A_blue", x*1.12, z, 8, 0, 1.6);
    place("torch_lit", x*0.62, 1.2, z+0.9, 1.3);
    flames.push(add(new THREE.SphereGeometry(0.14, 8, 6), glow(0xffb45a), x*0.62, 2.6, z+0.9));
  }
  const barrier = new THREE.Group(); scene.add(barrier);
  add(new THREE.PlaneGeometry(6.4, 5.6), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.28,
    side: THREE.DoubleSide, depthWrite: false }), 0, 2.8, z, barrier);
  for (let x = -2.8; x <= 2.8; x += 0.8) add(new THREE.BoxGeometry(0.07, 5.6, 0.07), glow(c), x, 2.8, z, barrier);
  gates.push(barrier);
  for (const s of [-1, 1]) for (let x = 6.6; x <= 11; x += 2.2)    // tree line closing the sides of the gate
    place("trees_A_medium", s*x, 0, z, 3.4, x*3);

  const side = i%2 ? 1 : -1;                                       // the hidden key
  const kx = side*8.2, kz = z + 8 + rnd(i+3)*8;
  const key = place("key", kx, 1.2, kz, 1.3); key.rotation.z = 0.3;
  const light = beam(kx, kz, 0xffd76a);
  keyItems.push({ x: kx, z: kz, key, light });
  for (let k = 0; k < 5; k++) {                                    // coins
    const x = Math.sin(k*1.7+i)*3.2, cz = z + 4 + k*4.2;
    const m = new THREE.Group(); m.position.set(x, 0.9, cz); scene.add(m);
    const face = place("coin", 0, 0, 0, 0.1, 0, m); face.rotation.x = Math.PI/2; face.position.set(0, 0, 0); spin.push(m); coins.push({ x, z: cz, m });
  }
  // theme of each island
  const T = (name, x, dz, h, rot = 0, r = 1) => prop(name, x, z+dz, h, rot, r);
  if (i === 0) { T("building_home_A_blue",-9,19,4,0.8,1.8); T("building_well_blue",9,16,2.6,0,1.3); T("building_windmill_blue",9.3,6,6.5,-0.9,1.6); }
  if (i === 1) for (let k = 0; k < 12; k++) T(k%3 ? "tree_single_A" : "tree_single_B", (k%2?1:-1)*(6+rnd(k)*4.4), 3+k*1.8, 3+rnd(k+7)*2, k, 0.6);
  if (i === 2) for (let k = 0; k < 4; k++) for (const s of [-1,1]) { T("pillar_decorated", s*5.6, 5+k*5, 4.2, 0, 0.9); if (k%2) place("banner_red", s*5.6, 1.6, z+5.9+k*5, 2.2); }
  if (i === 3) { for (let k = 0; k < 4; k++) for (const s of [-1,1]) T("wall", s*5.8, 4+k*5.6, 2.2, Math.PI/2*((k%2)?1:0), 1.1);
                 T("rock_single_A",-10,12,2,1,1.2); T("rock_single_C",10,18,2.4,2,1.2); }
  if (i === 4) { T("building_church_blue",-9,14,6,0.9,2); T("building_church_blue",9,8,6,-0.9,2);
                 for (let k = 0; k < 4; k++) T("pillar_decorated", (k%2?1:-1)*6, 17+(k>1?4:0), 4, 0, 0.9); }
  if (i === 5) for (let k = 0; k < 5; k++) for (const s of [-1,1]) { T("shelf_large", s*9.4, 4+k*4, 2.4, -s*Math.PI/2, 1.2); if (k%2===0) T("candle_triple", s*5.4, 6+k*4, 1, 0, 0.4); }
  if (i === 6) { T("building_castle_red",-9.2,13,6,0.7,2.2); T("building_tower_A_blue",9.4,7,6,0,1.4); T("building_home_A_blue",9,19,3.6,-0.8,1.6);
                 T("barrel_large",5.8,15,1.2,0,0.7); T("crates_stacked",-5.8,20,1.6,0.4,0.9); }
  if (i === 7) for (let k = 0; k < 8; k++) { const s = k%2?1:-1, m = add(new THREE.OctahedronGeometry(0.9), glow(c), s*(8+rnd(k)*3), 2+rnd(k+2)*3, z+3+k*2.6); m.scale.y = 1.8; spin.push(m); }
  for (let k = 0; k < 8; k++) place(k%2 ? "rock_single_A" : "trees_B_small", (k%2?1:-1)*(10.4+rnd(i*9+k)), 0, z+2+k*3, k%2 ? 1 : 2.4, k);
}

function buildHall() {                     // the great hall behind the last gate
  island(0, 0, END+8, 24, 20, 0x8a7ea6);
  const W = 4, sizeBox = new THREE.Box3().setFromObject(models.wall);
  const wh = W * (sizeBox.max.y - sizeBox.min.y) / (sizeBox.max.x - sizeBox.min.x);
  const wallAt = (name, x, z, rot) => place(name, x, 0, z, wh, rot);
  for (let k = -2; k <= 2; k++) {
    wallAt(k ? "wall_archedwindow_open" : "wall", k*W, END-8, 0);
    if (k) wallAt(Math.abs(k) === 1 ? "wall_archedwindow_open" : "wall", k*W, END+14, 0);
  }
  for (let k = 0; k < 5; k++) for (const s of [-1,1]) wallAt(k%2 ? "wall_archedwindow_open" : "wall", s*10, END-6+k*W+0.5, Math.PI/2);
  for (let x = -10; x <= 10; x += 2.5) solids.push([x, END-8, 1.6]);
  for (let k = 0; k <= 9; k++) for (const s of [-1,1]) solids.push([s*10, END-8+k*2.4, 1.3]);
  for (let k = 0; k < 4; k++) for (const s of [-1,1]) {
    prop("pillar_decorated", s*5.5, END-3+k*4.6, wh, 0, 1);
    place("torch_lit", s*8.8, 1.4, END-3+k*4.6, 1.3);
    flames.push(add(new THREE.SphereGeometry(0.14, 8, 6), glow(0xffb45a), s*8.8, 2.8, END-3+k*4.6));
    if (k < 3) place(k%2 ? "banner_blue" : "banner_red", s*9.5, 1.8, END-.5+k*4.6, 2.4, -s*Math.PI/2);
  }
  for (const s of [-1,1]) { prop("table_long_decorated_A", s*7.6, END+4, 1.2, Math.PI/2, 1.8); prop("coin_stack_large", s*2.8, END-6, 1, s, 0.8); }
  prop("chest_gold", 0, END-5.5, 2.2, 0, 1.4);
  beam(0, END-5.5, 0x9fe8ff, 14);
  place("building_castle_blue", 0, -2, END-26, 24);
  for (const s of [-1,1]) place("building_tower_B_blue", s*17, -1, END-12, 17);
}

function buildWorld() {
  island(0, 0, 6, 9, 10, 0x4f8f6a);
  for (const s of [-1,1]) { prop("tree_single_A", s*6, 3, 4, s, 0.6); prop("tree_single_B", s*6.5, 9, 3.4, s, 0.6); }
  for (let i = 0; i < N; i++) buildIsland(i);
  buildHall();
  for (let k = 0; k < 20; k++) {                                   // far islands, mountains and clouds
    const x = (k%2?1:-1)*(34+rnd(k)*50), z = 10 - k*14, y = -4 + rnd(k+9)*10;
    island(x, y, z, 6+rnd(k+3)*6, 8+rnd(k+5)*8, 0x4a7a68);
    place(k%2 ? "mountain_A_grass_trees" : "mountain_B_grass_trees", x, y, z, 7+rnd(k+1)*8, k);
    place("cloud_big", -x*0.8, 16+rnd(k+2)*14, z-8, 3+rnd(k+4)*2, k);
  }
}

// ---- sound (made in code) ----
let audio;
function beep(notes, type = "sine") {
  if (!audio) return;
  notes.forEach((f, i) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i*0.09;
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t+0.3);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t+0.3);
  });
}

// ---- play ----
let bannerTimer;
function banner(title, text) {
  $("banner").innerHTML = ""; const b = document.createElement("b"); b.textContent = title;
  const s = document.createElement("span"); s.textContent = text; $("banner").append(b, s);
  $("banner").classList.add("on"); clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => $("banner").classList.remove("on"), 4200);
}
function openGate(i) { beep([392,523,659,784]); banner("Gate opened  +10 gold", i+1 < N ? "Cross to the next island." : "The great hall awaits."); }

function move(dt) {
  if (!state.playing || state.open) return;
  const f = (keys.KeyW||keys.ArrowUp?1:0) - (keys.KeyS||keys.ArrowDown?1:0);
  const r = (keys.KeyD||keys.ArrowRight?1:0) - (keys.KeyA||keys.ArrowLeft?1:0);
  const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw), v = (keys.ShiftLeft ? 12 : 8)*dt/Math.max(1, Math.hypot(f, r));
  let x = cam.x + (s*f + c*r)*v, z = cam.z + (-c*f + s*r)*v;
  for (const [ox, oz, or] of solids) {                             // push out of props
    const dx = x-ox, dz = z-oz, d = Math.hypot(dx, dz);
    if (d < or && d > 0) { x = ox + dx/d*or; z = oz + dz/d*or; }
  }
  const limit = state.solved < N ? gateZ(state.solved)+1.6 : END-7;
  const wide = z < END+14 ? 9.2 : 10.6;
  cam.x = Math.max(-wide, Math.min(wide, x));
  cam.z = Math.max(limit, Math.min(11, z));
  if (state.solved < N && cam.z - gateZ(state.solved) < 2.5) cam.x = Math.max(-3, Math.min(3, cam.x));
}

const near = (x, z, d) => Math.hypot(cam.x-x, cam.z-z) < d;
const nearGate = () => state.solved < N && cam.z - gateZ(state.solved) < 4.2;
const hasKey = () => state.keys.has(state.solved);

function collect() {
  keyItems.forEach((k, i) => {
    if (i === state.solved && !state.keys.has(i) && near(k.x, k.z, 1.8)) {
      state.keys.add(i); beep([660,880,1320]);
      banner("Key found", `Take it to the gate of ${CHAMBERS[i].name} and press E.`);
    }
  });
  coins.forEach(c => {
    if (c.m.visible && near(c.x, c.z, 1.1)) { c.m.visible = false; state.coins++; beep([988,1318], "triangle"); }
  });
  const island = Math.floor(-(cam.z-0)/GAP);
  if (island >= 0 && island < N && !state.seen.has(island)) {
    state.seen.add(island);
    banner(`Chapter ${island+1}: ${CHAMBERS[island].name}`, "Find the golden light. It hides the key to this gate.");
  }
  if (!state.won && state.solved === N && near(0, END-5.5, 3)) {
    state.won = true; state.coins += 100; beep([523,659,784,1047,1319]);
    $("score").textContent = state.coins; $("win").hidden = false; state.open = true;
  }
}

function hud() {
  $("hud").hidden = !state.playing;
  $("count").textContent = `${state.solved}/${N}` + (state.save ? "" : " · practice");
  $("coins").textContent = state.coins;
  $("key").textContent = state.solved >= N ? "" : hasKey() ? "Key: found" : "Key: not found";
  [...$("dots").children].forEach((d, i) => d.style.background =
    i < state.solved ? "#"+color(CHAMBERS[i].color).getHexString() : "#ffffff30");
  $("tip").textContent = !state.playing || state.open ? ""
    : state.won ? "You claimed the treasure. Well done!" : state.solved === N ? "Open the golden chest in the great hall."
    : nearGate() ? (hasKey() ? `Press E to open ${CHAMBERS[state.solved].name}` : "Locked. Find the key first: follow the golden light.")
    : hasKey() ? "Walk to the gate." : "Find the key: follow the golden light.";
}

function openBook() {                       // chapters already unlocked
  const list = $("chapters"); list.textContent = "";
  CHAMBERS.forEach((ch, i) => {
    if (i > state.solved) return;
    const h = document.createElement("h3"); h.textContent = `${i+1}. ${ch.name}` + (i < state.solved ? " ✓" : "");
    const p = document.createElement("p"); p.textContent = ch.lesson; list.append(h, p);
  });
  state.open = true; $("book").hidden = false;
}
const closeBook = () => { $("book").hidden = true; state.open = false; };
// Puzzle numbers: must match Params() in the realm.
function params(chamber, address) {
  let h = 0;
  for (let i = 0; i < address.length; i++) h = (h*31 + address.charCodeAt(i)) % 100003;
  h += chamber*17;
  return [2 + h%7, 2 + Math.floor(h/7)%5];
}

// Read-only query against the chain.
async function chainProgress() {
  const expr = `${CONFIG.REALM}.Progress("${state.address}")`;
  const res = await fetch(CONFIG.RPC, { method: "POST", body: JSON.stringify(
    { jsonrpc: "2.0", id: 1, method: "abci_query", params: ["vm/qeval", btoa(expr), "0", false] }) });
  const base = (await res.json()).result.response.ResponseBase;
  if (base.Error) throw new Error("query failed");
  const match = atob(base.Data).match(/\((\d+) int\)/);
  if (!match) throw new Error("unexpected reply");
  return Number(match[1]);
}

function openPuzzle() {
  const i = state.solved, ch = CHAMBERS[i], [a, b] = params(i+1, state.address);
  state.open = true;
  $("title").textContent = `${i+1}. ${ch.name}`;
  $("lesson").textContent = ch.lesson;
  $("code").textContent = ch.code(a, b);
  $("answer").value = ""; $("msg").textContent = ""; $("chain").textContent = "";
  $("puzzle").hidden = false; $("answer").focus();
}
function closePuzzle() { state.open = false; $("puzzle").hidden = true; }
function advance() { state.solved++; state.coins += 10; closePuzzle(); openGate(state.solved-1); }

function button(label, action) {
  const b = document.createElement("button");
  b.textContent = label; b.onclick = action;
  return b;
}


function check() {
  const i = state.solved, ch = CHAMBERS[i], [a, b] = params(i+1, state.address);
  const text = $("answer").value.trim();
  if (!/^-?\d+$/.test(text) || Number(text) !== ch.solve(a, b)) {
    $("msg").textContent = "Not yet. Read the code line by line, or use the hint.";
    return;
  }
  if (!state.save) {
    $("msg").textContent = `Correct! The code prints ${Number(text)}.`;
    $("chain").replaceChildren(button("Open the gate", advance));
    return;
  }
  $("msg").textContent = "Correct! To save it on chain:\n1. Press Sign transaction (opens gno.land).\n2. Run the command shown there, or use Adena.\n3. Come back here and press Verify.";
  const link = document.createElement("a");
  link.className = "btn"; link.target = "_blank"; link.rel = "noopener";
  link.textContent = "Sign transaction";
  link.href = `${CONFIG.WEB}${CONFIG.REALM.replace("gno.land", "")}$help&func=Solve&answer=${Number(text)}&chamber=${i+1}`;
  const verify = button("Verify", async () => {
    try {
      if (await chainProgress() > i) advance();
      else $("msg").textContent = "Not on chain yet. Wait a few seconds and verify again.";
    } catch { $("msg").textContent = "Could not reach the chain. Try again."; }
  });
  const skip = button("Continue without saving", () => { state.save = false; advance(); });
  $("chain").replaceChildren(link, verify, skip);
}


function start() {
  cam.yaw = 0; state.playing = true; $("start").hidden = true; document.activeElement.blur();
  audio = new (window.AudioContext || window.webkitAudioContext)();
  for (let i = 0; i < state.solved; i++) { state.keys.add(i); state.seen.add(i); }
  if (state.solved > 0) cam.z = gateZ(state.solved-1) - 3;
}
$("enter").onclick = async () => {
  const value = $("addr").value.trim();
  if (!/^g1[02-9ac-hj-np-z]{38}$/.test(value)) { $("startMsg").textContent = "Enter a g1 address (40 characters)."; return; }
  state.address = value; state.save = Boolean(CONFIG.REALM);
  if (state.save) {
    try { state.solved = await chainProgress(); }
    catch { $("startMsg").textContent = "Could not reach the chain. Try again."; return; }
  }
  start();
};
$("guest").onclick = () => {
  state.address = "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5"; // sample numbers only
  state.save = false; state.solved = 0; start();
};
$("check").onclick = check;
$("close").onclick = closePuzzle;
$("hintBtn").onclick = () => $("msg").textContent = CHAMBERS[state.solved].hint;
$("bookBtn").onclick = openBook; $("bookClose").onclick = closeBook;
$("again").onclick = $("restart").onclick = () => location.reload();
$("look").onclick = () => { $("win").hidden = true; state.open = false; };

addEventListener("keydown", e => {
  if (e.code === "Escape") { if (!$("puzzle").hidden) closePuzzle(); if (!$("book").hidden) closeBook(); return; }
  if (state.open) { if (e.code === "Enter" && !$("puzzle").hidden) check(); return; }
  keys[e.code] = true;
  if (!state.playing) return;
  if (e.code === "KeyB") openBook();
  if (e.code === "KeyE" && nearGate() && hasKey()) { e.preventDefault(); openPuzzle(); }
});
addEventListener("keyup", e => keys[e.code] = false);
addEventListener("blur", () => { for (const k in keys) keys[k] = false; });
let drag = null;
const view = $("view");
view.addEventListener("pointerdown", e => { drag = [e.clientX, e.clientY]; view.setPointerCapture(e.pointerId); });
view.addEventListener("pointerup", () => drag = null);
view.addEventListener("pointermove", e => {
  if (!drag) return;
  cam.yaw += (e.clientX - drag[0])*0.004;
  cam.pitch = Math.max(-0.9, Math.min(0.9, cam.pitch - (e.clientY - drag[1])*0.004));
  drag = [e.clientX, e.clientY];
});

CHAMBERS.forEach(() => $("dots").appendChild(document.createElement("i")));

let last = 0;
function frame(t) {
  const dt = Math.min(0.05, (t-last)/1000); last = t;
  move(dt);
  if (state.playing) collect(); else cam.yaw = Math.sin(t/5000)*0.2;
  const w = innerWidth, h = innerHeight, size = renderer.getSize(new THREE.Vector2());
  if (size.x !== w || size.y !== h) {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25)); renderer.setSize(w, h, false);
    camera.aspect = w/h; camera.updateProjectionMatrix();
  }
  camera.position.set(cam.x, 2.3, cam.z);
  camera.rotation.set(cam.pitch, -cam.yaw, 0);
  sky.position.copy(camera.position); stars.position.set(cam.x, 0, cam.z);
  moon.position.set(cam.x-110, 110, cam.z-300);
  sun.position.set(cam.x-18, 30, cam.z+6); sun.target.position.set(cam.x, 0, cam.z-10);
  gates.forEach((g, i) => g.position.y = Math.max(-7, i < state.solved ? g.position.y - dt*4 : 0));
  keyItems.forEach((k, i) => {
    k.key.visible = k.light.visible = i === state.solved && !state.keys.has(i);
    k.key.rotation.y = t/500;
  });
  spin.forEach(m => m.rotation.y = t/600);
  flames.forEach((f, i) => f.scale.setScalar(1 + 0.25*Math.sin(t/90 + i*3)));
  const p = seaGeo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, Math.sin(p.getX(i)*0.11 + t/900)*0.5 + Math.cos(p.getZ(i)*0.09 + t/1100)*0.5);
  p.needsUpdate = true;
  hud();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

try {
  await loadModels();
  buildWorld();
  $("loading").textContent = ""; $("guest").disabled = $("enter").disabled = false;
  requestAnimationFrame(frame);
} catch (err) {
  $("loading").textContent = "Could not load the world. Refresh the page.";
  console.error(err);
}
window.game = { state, cam, params, keyItems, END, gateZ };   // used by tests
