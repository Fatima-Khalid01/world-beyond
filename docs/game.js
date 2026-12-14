// Small first-person renderer in plain WebGL: no libraries, no asset files.
const $ = id => document.getElementById(id);
const canvas = $("view");
const gl = canvas.getContext("webgl");
if (!gl) { $("startMsg").textContent = "This browser does not support WebGL."; }

function shader(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
const prog = gl.createProgram();
gl.attachShader(prog, shader(gl.VERTEX_SHADER, `
 attribute vec3 p, n; uniform vec3 pos, size, cam; uniform float yaw, pitch, aspect;
 varying vec3 vn; varying float dist;
 void main(){
  vec3 w = p*size + pos - cam;
  float c = cos(yaw), s = sin(yaw);
  vec3 v = vec3(c*w.x + s*w.z, w.y, -s*w.x + c*w.z);
  float cp = cos(pitch), sp = sin(pitch);
  v = vec3(v.x, cp*v.y + sp*v.z, -sp*v.y + cp*v.z);
  dist = length(v); vn = n;
  float f = 1.4, near = 0.1, far = 200.0;
  gl_Position = vec4(v.x*f/aspect, v.y*f, (-v.z*(far+near) - 2.0*far*near)/(far-near), -v.z);
 }`));
gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, `
 precision mediump float; uniform vec3 color; uniform float glow;
 varying vec3 vn; varying float dist;
 void main(){
  float light = 0.35 + 0.65*max(dot(vn, normalize(vec3(0.4,0.9,0.3))), 0.0);
  vec3 c = color * mix(light, 1.15, glow);
  float fog = clamp((dist - 12.0)/70.0, 0.0, 0.92);
  gl_FragColor = vec4(mix(c, vec3(0.03,0.04,0.10), fog), 1.0);
 }`));
gl.linkProgram(prog); gl.useProgram(prog);

// Unit cube: 6 faces, 2 triangles each, position + normal.
const verts = [];
for (let axis = 0; axis < 3; axis++) for (const sign of [-1, 1]) {
  for (const [u, v] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]) {
    const p = [0,0,0], n = [0,0,0];
    p[axis] = sign*0.5; p[(axis+1)%3] = u*0.5; p[(axis+2)%3] = v*0.5; n[axis] = sign;
    verts.push(...p, ...n);
  }
}
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
["p","n"].forEach((name, i) => {
  const loc = gl.getAttribLocation(prog, name);
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 24, i*12);
});
const U = {};
for (const k of ["pos","size","cam","yaw","pitch","aspect","color","glow"]) U[k] = gl.getUniformLocation(prog, k);
gl.enable(gl.DEPTH_TEST);

function box(pos, size, color, glow = 0) {
  gl.uniform3fv(U.pos, pos); gl.uniform3fv(U.size, size);
  gl.uniform3fv(U.color, color); gl.uniform1f(U.glow, glow);
  gl.drawArrays(gl.TRIANGLES, 0, 36);
}

// The world: one long path with a gate for each chamber.
const GAP = 16;
const gateZ = i => -GAP*(i+1);
const state = { address: "", solved: 0, open: false, playing: false, save: false };
const cam = { x: 0, z: 0, yaw: 0, pitch: 0 };
const keys = {};

function draw(t) {
  canvas.width = canvas.clientWidth; canvas.height = canvas.clientHeight;
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0.03, 0.04, 0.10, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniform3f(U.cam, cam.x, 1.7, cam.z);
  gl.uniform1f(U.yaw, cam.yaw); gl.uniform1f(U.pitch, cam.pitch);
  gl.uniform1f(U.aspect, canvas.width/canvas.height);

  box([0,-6,-70], [240,0.5,240], [0.03,0.12,0.25]);              // sea
  CHAMBERS.forEach((ch, i) => {
    const z = gateZ(i), open = i < state.solved, c = ch.color;
    box([0,-0.5,z+GAP/2], [12,1,GAP-0.2], [0.18+c[0]*0.12, 0.18+c[1]*0.12, 0.22+c[2]*0.12]);
    for (const x of [-5,5]) {
      box([x,3,z], [1.4,6,1.4], [0.45,0.42,0.55]);                 // pillar
      box([x,6.6+Math.sin(t/600+i)*0.2,z], [0.8,0.8,0.8], c, 1);   // crystal
    }
    box([0,6,z], [11,0.8,1], [0.45,0.42,0.55]);                    // lintel
    if (!open) for (let x = -3.6; x <= 3.6; x += 1.2)
      box([x,2.8,z], [0.18,5.6,0.18], c, 1);                       // light barrier
    for (let k = 0; k < 4; k++) {                                  // floating rocks
      const side = k%2 ? 1 : -1, r = 0.8 + (i*7+k*3)%3*0.5;
      box([side*(10+k*3), 1+k+Math.sin(t/900+i+k)*0.6, z+k*4], [r*2,r,r*2], [0.25,0.22,0.35]);
    }
  });
  const end = gateZ(CHAMBERS.length-1) - 10;                       // final monument
  box([0,-0.5,end], [16,1,18], [0.35,0.35,0.5]);
  for (let k = 0; k < 6; k++)
    box([0,2+k*1.3,end-3], [3-k*0.4,0.7,3-k*0.4], CHAMBERS[(k+2)%8].color, 1);
}

// Movement. A locked gate blocks the path.
function move(dt) {
  if (!state.playing || state.open) return;
  const f = (keys.KeyW||keys.ArrowUp?1:0) - (keys.KeyS||keys.ArrowDown?1:0);
  const r = (keys.KeyD||keys.ArrowRight?1:0) - (keys.KeyA||keys.ArrowLeft?1:0);
  const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw), v = 7*dt;
  cam.x += (s*f + c*r)*v;
  cam.z += (-c*f + s*r)*v;
  cam.x = Math.max(-5.2, Math.min(5.2, cam.x));
  const limit = state.solved < CHAMBERS.length ? gateZ(state.solved)+1.5 : gateZ(CHAMBERS.length-1)-14;
  cam.z = Math.max(limit, Math.min(6, cam.z));
}

const nearGate = () => state.solved < CHAMBERS.length && cam.z - gateZ(state.solved) < 4;

function hud() {
  $("hud").textContent = `Chambers ${state.solved}/${CHAMBERS.length}` + (state.save ? "" : "  (practice mode: not saved on chain)");
  $("tip").textContent = !state.playing || state.open ? ""
    : state.solved === CHAMBERS.length ? "You have crossed the World Beyond."
    : nearGate() ? `Press E to open ${CHAMBERS[state.solved].name}`
    : "Walk forward to the next gate.";
}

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
function advance() { state.solved++; closePuzzle(); }

function button(label, action) {
  const b = document.createElement("button");
  b.textContent = label; b.onclick = action;
  return b;
}

function start() { state.playing = true; $("start").hidden = true; document.activeElement.blur(); }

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

$("enter").onclick = async () => {
  const value = $("addr").value.trim();
  if (!/^g1[02-9ac-hj-np-z]{38}$/.test(value)) {
    $("startMsg").textContent = "Enter a g1 address (40 characters)."; return;
  }
  state.address = value;
  state.save = Boolean(CONFIG.REALM);
  if (state.save) {
    try { state.solved = await chainProgress(); }
    catch { $("startMsg").textContent = "Could not reach the chain. Try again."; return; }
  }
  if (state.solved > 0) cam.z = gateZ(state.solved-1) - 3;
  start();
};
$("guest").onclick = () => {
  state.address = "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5"; // sample numbers only
  state.save = false; state.solved = 0; start();
};
$("check").onclick = check;
$("close").onclick = closePuzzle;
$("hintBtn").onclick = () => $("msg").textContent = CHAMBERS[state.solved].hint;
addEventListener("keydown", e => {
  if (e.code === "Escape") closePuzzle();
  if (state.open) { if (e.code === "Enter") check(); return; }
  keys[e.code] = true;
  if (e.code === "KeyE" && state.playing && nearGate()) { e.preventDefault(); openPuzzle(); }
});
addEventListener("keyup", e => keys[e.code] = false);
addEventListener("blur", () => { for (const k in keys) keys[k] = false; });
let drag = null;
canvas.addEventListener("pointerdown", e => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener("pointerup", () => drag = null);
canvas.addEventListener("pointermove", e => {
  if (!drag) return;
  cam.yaw += (e.clientX - drag[0])*0.004;
  cam.pitch = Math.max(-1, Math.min(1, cam.pitch - (e.clientY - drag[1])*0.004));
  drag = [e.clientX, e.clientY];
});

let last = 0;
requestAnimationFrame(function frame(t) {
  move(Math.min(0.05, (t - last)/1000)); last = t;
  draw(t); hud();
  requestAnimationFrame(frame);
});
