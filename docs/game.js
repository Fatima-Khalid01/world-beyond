// Small first-person renderer in plain WebGL: no libraries, no asset files.
const $ = id => document.getElementById(id);
const canvas = $("view");
const gl = canvas.getContext("webgl", { antialias: true });
if (!gl) { $("startMsg").textContent = "This browser does not support WebGL."; }

function program(vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, "p"); gl.bindAttribLocation(p, 1, "n");
  gl.linkProgram(p);
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

// Dusk sky with a moon and stars, computed from the view direction.
const sky = program(`
 attribute vec3 p; varying vec2 uv;
 void main(){ uv = p.xy; gl_Position = vec4(p.xy, 0.0, 1.0); }`, `
 precision mediump float; uniform float yaw, pitch, aspect, time; varying vec2 uv;
 float hash(vec2 q){ return fract(sin(dot(q, vec2(12.9898,78.233)))*43758.5453); }
 void main(){
  vec3 v = normalize(vec3(uv.x*aspect/1.4, uv.y/1.4, -1.0));
  float cp = cos(pitch), sp = sin(pitch);
  v = vec3(v.x, cp*v.y - sp*v.z, sp*v.y + cp*v.z);
  float c = cos(yaw), s = sin(yaw);
  v = vec3(c*v.x - s*v.z, v.y, s*v.x + c*v.z);
  float h = max(v.y, 0.0);
  vec3 col = mix(vec3(0.96,0.55,0.48), vec3(0.36,0.22,0.55), smoothstep(0.0,0.18,h));
  col = mix(col, vec3(0.04,0.06,0.20), smoothstep(0.15,0.65,h));
  vec2 cell = floor(vec2(atan(v.x, -v.z)*90.0, v.y*140.0));
  float star = step(0.993, hash(cell)) * smoothstep(0.15,0.4,h);
  col += star * (0.6 + 0.4*sin(time*2.0 + hash(cell)*40.0));
  float m = distance(v, normalize(vec3(-0.35,0.34,-0.87)));
  col += vec3(1.0,0.92,0.8) * (smoothstep(0.052,0.046,m) + 0.25*exp(-m*9.0));
  gl_FragColor = vec4(col, 1.0);
 }`);

const solid = program(`
 attribute vec3 p, n; uniform vec3 pos, size, cam; uniform float yaw, pitch, aspect, spin;
 varying vec3 vn, world; varying float dist;
 void main(){
  float a = cos(spin), b = sin(spin);
  vec3 q = p*size, m = n/size;
  q = vec3(a*q.x + b*q.z, q.y, -b*q.x + a*q.z);
  m = vec3(a*m.x + b*m.z, m.y, -b*m.x + a*m.z);
  world = q + pos; vn = normalize(m);
  vec3 w = world - cam;
  float c = cos(yaw), s = sin(yaw);
  vec3 v = vec3(c*w.x + s*w.z, w.y, -s*w.x + c*w.z);
  float cp = cos(pitch), sp = sin(pitch);
  v = vec3(v.x, cp*v.y + sp*v.z, -sp*v.y + cp*v.z);
  dist = length(v);
  float f = 1.4, near = 0.1, far = 300.0;
  gl_Position = vec4(v.x*f/aspect, v.y*f, (-v.z*(far+near) - 2.0*far*near)/(far-near), -v.z);
 }`, `
 precision mediump float; uniform vec3 color; uniform float glow, alpha, water, time;
 varying vec3 vn, world; varying float dist;
 void main(){
  vec3 nrm = vn;
  if (water > 0.5) nrm = normalize(vec3(
    0.10*sin(world.x*0.7 + time*1.3) + 0.06*sin((world.x+world.z)*1.9 - time*2.0), 1.0,
    0.10*cos(world.z*0.6 + time) ));
  vec3 sun = normalize(vec3(-0.35,0.55,-0.6));
  float d = max(dot(nrm, sun), 0.0), fill = max(dot(nrm, vec3(0.5,0.3,0.8)), 0.0);
  vec3 lit = color * (vec3(0.30,0.28,0.46) + d*vec3(1.0,0.78,0.62) + fill*vec3(0.18,0.22,0.40));
  if (water > 0.5) lit += vec3(0.9,0.6,0.5) * pow(d, 18.0);
  vec3 c = mix(lit, color*1.15 + 0.08, glow);
  float fog = clamp((dist - 25.0)/110.0, 0.0, 0.92) * (1.0 - glow*0.5) * (1.0 - water*0.45);
  gl_FragColor = vec4(mix(c, vec3(0.62,0.38,0.52), fog), alpha);
 }`);

// Meshes are built from flat triangles; the normal comes from each face.
function mesh(tris) {
  const data = [];
  for (const [a, b, c] of tris) {
    const u = b.map((x, i) => x - a[i]), v = c.map((x, i) => x - a[i]);
    let n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
    const mid = a.map((x, i) => x + b[i] + c[i]);
    if (n[0]*mid[0] + n[1]*mid[1] + n[2]*mid[2] < 0) n = n.map(x => -x);
    const l = Math.hypot(...n) || 1;
    for (const q of [a, b, c]) data.push(...q, ...n.map(x => x/l));
  }
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  return { buf, count: data.length/6 };
}
const ring = (k, n, y, r = 0.5) => [Math.cos(k/n*2*Math.PI)*r, y, Math.sin(k/n*2*Math.PI)*r];
function cube() {
  const t = [];
  for (let axis = 0; axis < 3; axis++) for (const sign of [-0.5, 0.5]) {
    const at = (u, v) => { const p = [0,0,0]; p[axis] = sign; p[(axis+1)%3] = u; p[(axis+2)%3] = v; return p; };
    t.push([at(-.5,-.5), at(.5,-.5), at(.5,.5)], [at(-.5,-.5), at(.5,.5), at(-.5,.5)]);
  }
  return t;
}
function round(n, topR, botR) {
  const t = [];
  for (let k = 0; k < n; k++) {
    const a = ring(k,n,.5,topR), b = ring(k+1,n,.5,topR), c = ring(k,n,-.5,botR), d = ring(k+1,n,-.5,botR);
    if (topR) t.push([a,c,b], [a,b,[0,.5,0]]);
    if (botR) t.push([b,c,d], [c,d,[0,-.5,0]]);
  }
  return t;
}
const gem = [];
for (let k = 0; k < 4; k++) gem.push([ring(k,4,0), ring(k+1,4,0), [0,.5,0]], [ring(k,4,0), ring(k+1,4,0), [0,-.5,0]]);
const M = { box: mesh(cube()), cyl: mesh(round(12,.5,.5)), cone: mesh(round(10,0,.5)),
  under: mesh(round(11,.5,0)), gem: mesh(gem) };
const quad = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, quad);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,0, 3,-1,0, -1,3,0]), gl.STATIC_DRAW);

let bound;
function draw1(shape, pos, size, color, glow = 0, spin = 0, alpha = 1, water = 0) {
  const m = M[shape], u = solid.u;
  if (bound !== m) {
    gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    bound = m;
  }
  gl.uniform3fv(u.pos, pos); gl.uniform3fv(u.size, size); gl.uniform3fv(u.color, color);
  gl.uniform1f(u.glow, glow); gl.uniform1f(u.spin, spin); gl.uniform1f(u.alpha, alpha); gl.uniform1f(u.water, water);
  gl.drawArrays(gl.TRIANGLES, 0, m.count);
}

// The world: eight floating islands joined by one path.
const GAP = 16;
const gateZ = i => -GAP*(i+1);
const state = { address: "", solved: 0, open: false, playing: false, save: false };
const cam = { x: 0, z: 6, yaw: 0, pitch: 0.04 };
const keys = {};
const STONE = [0.62,0.56,0.66], DARK = [0.30,0.24,0.38], WOOD = [0.36,0.22,0.18];
const rnd = k => { const x = Math.sin(k*91.7)*4375.85; return x - Math.floor(x); };

function island(x, y, z, r, depth, top) {
  draw1("cyl", [x,y-0.3,z], [r*2,0.6,r*2], top);
  draw1("under", [x,y-0.6-depth/2,z], [r*1.9,depth,r*1.9], DARK);
}
function tower(x, z, h, c, roof) {
  draw1("cyl", [x,h/2,z], [2.2,h,2.2], STONE);
  draw1("cone", [x,h+1.3,z], [3,2.6,3], roof);
  for (let y = 2; y < h-0.5; y += 2) draw1("box", [x,y,z+1.1], [0.35,0.7,0.1], c, 1);
}

// Decoration beside each gate, one theme per chamber.
function theme(i, z, c, t) {
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    const x = s*(6.8 + rnd(i*7+k+s)*1.6), dz = z + 3 + k*4, r = rnd(i*13+k*3+s);
    if (i === 0) { draw1("gem", [x,0.5,dz], [1.6+r,1.2,1.6], STONE); draw1("cone", [x,1.7,dz-1.4], [1.4,2.4,1.4], [0.2,0.55,0.45]); }
    else if (i === 1) { draw1("cyl", [x,1,dz], [0.35,2,0.35], WOOD);
      draw1("gem", [x,3,dz], [2.2,2.8,2.2], c, 0.45, t/3000+k);
      draw1("gem", [s*6, 0.35, dz+1.6], [0.5,0.7,0.5], [1,0.5,0.8], 1, t/900); }
    else if (i === 2) { draw1("cyl", [x,2,dz], [0.9,4,0.9], STONE); draw1("box", [x,4.2,dz], [1.5,0.4,1.5], STONE);
      draw1("gem", [x,5,dz], [0.7,1.1,0.7], c, 1, t/700); }
    else if (i === 3) { draw1("box", [s*7,0.9,dz], [1,1.8,3.2], [0.16,0.40,0.28]); draw1("box", [s*8.8,0.9,dz+2], [3,1.8,1], [0.14,0.36,0.26]); }
    else if (i === 4) { draw1("cyl", [s*7,2.5,dz], [1.1,5,1.1], [0.75,0.55,0.45]); draw1("box", [s*7,5.2,dz], [1.7,0.4,1.7], STONE);
      draw1("cone", [s*7,6.1+Math.sin(t/300+k)*0.15,dz], [0.6,1.2,0.6], c, 1); }
    else if (i === 5) { draw1("box", [s*7.4,2,dz], [1,4,3], WOOD);
      for (let b = 0; b < 12; b++) draw1("box", [s*6.85, 0.7+Math.floor(b/4)*1.2, dz-1+(b%4)*0.66], [0.15,0.8,0.4], [rnd(b+k),0.35,0.9-rnd(b)*0.5], 0.3);
      draw1("box", [s*5.6, 3.6+Math.sin(t/700+k*2+s)*0.5, dz], [0.8,0.15,0.55], [1,0.9,0.7], 0.7, t/1200+k); }
    else if (i === 6) tower(s*8, dz, 4+r*4, c, [0.75,0.25,0.45]);
    else { const y = 1+r*3+Math.sin(t/900+k+s)*0.6; island(x+s*2, y, dz, 1.3, 2, STONE);
      draw1("gem", [x+s*2,y+1.4,dz], [0.8,1.6,0.8], c, 1, t/600); }
  }
}

function scene(t) {
  draw1("box", [0,-14,cam.z-60], [600,0.2,600], [0.10,0.20,0.42], 0, 0, 1, 1);   // sea
  for (let k = 0; k < 14; k++) {                                                  // distant islands
    const x = (k%2 ? 1 : -1)*(30+rnd(k)*45), z = -k*13, y = rnd(k+9)*14-5;
    island(x, y, z, 3+rnd(k+3)*5, 7+rnd(k+5)*8, [0.25,0.42,0.40]);
    draw1("cone", [x,y+2,z], [2.5,4,2.5], [0.18,0.35,0.38]);
    if (k%4 === 0) draw1("box", [x,y-10,z+4], [1.2,20,0.2], [0.65,0.85,1], 0.8);
  }
  const walls = [];
  island(0, 0, 2, 9, 9, [0.24,0.46,0.38]);
  CHAMBERS.forEach((ch, i) => {
    const z = gateZ(i), open = i < state.solved, c = ch.color;
    if (Math.abs(z + 8 - cam.z) > 110) return;
    const ground = [0.20+c[0]*0.16, 0.26+c[1]*0.18, 0.26+c[2]*0.16];
    island(0, -0.02*(i%2), z+6, 10, 10, ground);
    for (let k = 0; k < 7; k++)                                                   // path
      draw1("box", [0,0.03,z+GAP-1.2-k*2.25], [4.2,0.1,2], k%2 ? [0.70,0.62,0.68] : [0.62,0.55,0.66]);
    for (const x of [-2.6,2.6]) for (const dz of [5,11]) {                        // lamps
      draw1("cyl", [x*1.5,0.8,z+dz], [0.18,1.6,0.18], DARK);
      draw1("gem", [x*1.5,1.9,z+dz], [0.45,0.65,0.45], c, 1, t/800);
    }
    for (const x of [-4.6,4.6]) {                                                 // gate
      draw1("box", [x,0.3,z], [2,0.6,2], DARK);
      draw1("cyl", [x,3.1,z], [1.3,6,1.3], STONE);
      draw1("cone", [x,7.5,z], [1.9,2.2,1.9], DARK);
      draw1("gem", [x,9.4+Math.sin(t/600+i)*0.25,z], [0.8,1.3,0.8], c, 1, t/600);
    }
    for (let k = 0; k <= 8; k++) {                                                // arch
      const a = Math.PI*k/8;
      draw1("box", [-Math.cos(a)*4.6, 5.6+Math.sin(a)*2, z], [1.5,0.8,0.9], STONE);
    }
    draw1("gem", [0,8.6,z], [1,1.4,1], c, 1, t/500);
    if (!open) walls.push([z, c]);
    theme(i, z, c, t);
    for (let k = 0; k < 8; k++)                                                   // fireflies
      draw1("gem", [rnd(i*31+k)*14-7+Math.sin(t/900+k), 1+rnd(k+i)*4+Math.sin(t/600+k*2)*0.5, z+rnd(i+k*7)*14],
        [0.1,0.14,0.1], [1,0.92,0.6], 1);
  });
  const end = gateZ(CHAMBERS.length-1) - 16;                                      // palace
  island(0, 0, end+6, 14, 14, [0.45,0.40,0.52]);
  draw1("box", [0,4,end-3], [12,8,4], STONE);
  draw1("cone", [0,10.5,end-3], [9,5,6], [0.45,0.30,0.70]);
  draw1("box", [0,2,end-0.9], [2.6,4,0.2], [1,0.82,0.45], 1);
  for (let x = -4; x <= 4; x += 2) draw1("box", [x,6,end-0.9], [0.6,1.1,0.15], [1,0.85,0.5], 1);
  for (const s of [-1,1]) { tower(s*7.5, end-2, 11, [1,0.85,0.5], [0.45,0.30,0.70]); tower(s*10, end+4, 7, [0.5,0.9,1], [0.75,0.3,0.5]); }
  draw1("gem", [0,16+Math.sin(t/800)*0.5,end-3], [2.4,4,2.4], [0.7,0.95,1], 1, t/900);

  gl.enable(gl.BLEND); gl.depthMask(false);                                       // light barriers, far first
  for (let k = walls.length-1; k >= 0; k--) {
    const [z, c] = walls[k];
    draw1("box", [0,2.9,z], [7.9,5.8,0.05], c, 1, 0, 0.22 + 0.05*Math.sin(t/300));
    for (let x = -3; x <= 3; x += 1.5) draw1("box", [x,2.9,z+0.06], [0.08,5.8,0.02], c, 1, 0, 0.7);
  }
  gl.disable(gl.BLEND); gl.depthMask(true);
}

function draw(t) {
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  const w = Math.round(canvas.clientWidth*dpr), h = Math.round(canvas.clientHeight*dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  gl.viewport(0, 0, w, h);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enableVertexAttribArray(0);

  gl.disable(gl.DEPTH_TEST); gl.disableVertexAttribArray(1);
  gl.useProgram(sky.p);
  gl.uniform1f(sky.u.yaw, cam.yaw); gl.uniform1f(sky.u.pitch, cam.pitch);
  gl.uniform1f(sky.u.aspect, w/h); gl.uniform1f(sky.u.time, t/1000);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  gl.enable(gl.DEPTH_TEST); gl.enableVertexAttribArray(1); bound = null;
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.useProgram(solid.p);
  gl.uniform3f(solid.u.cam, cam.x, 2.1, cam.z);
  gl.uniform1f(solid.u.yaw, cam.yaw); gl.uniform1f(solid.u.pitch, cam.pitch);
  gl.uniform1f(solid.u.aspect, w/h); gl.uniform1f(solid.u.time, t/1000);
  scene(t);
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
  const limit = state.solved < CHAMBERS.length ? gateZ(state.solved)+1.5 : gateZ(CHAMBERS.length-1)-8;
  cam.z = Math.max(limit, Math.min(6, cam.z));
}

const nearGate = () => state.solved < CHAMBERS.length && cam.z - gateZ(state.solved) < 4;

function hud() {
  $("hud").hidden = !state.playing;
  $("count").textContent = `${state.solved}/${CHAMBERS.length}` + (state.save ? "" : " · practice");
  [...$("dots").children].forEach((d, i) => d.style.background =
    i < state.solved ? `rgb(${CHAMBERS[i].color.map(x => x*255)})` : "#ffffff30");
  const won = state.playing && state.solved === CHAMBERS.length && cam.z < gateZ(CHAMBERS.length-1) - 3;
  $("win").hidden = !won || state.stay;
  $("tip").textContent = !state.playing || state.open ? ""
    : state.solved === CHAMBERS.length ? "Walk to the palace."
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

function start() { cam.yaw = 0; state.playing = true; $("start").hidden = true; document.activeElement.blur(); }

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

CHAMBERS.forEach(() => $("dots").appendChild(document.createElement("i")));
$("again").onclick = $("restart").onclick = () => location.reload();
$("look").onclick = () => state.stay = true;

let last = 0;
requestAnimationFrame(function frame(t) {
  move(Math.min(0.05, (t - last)/1000)); last = t;
  if (!state.playing) cam.yaw = Math.sin(t/5000)*0.18;   // slow look around on the title screen
  draw(t); hud();
  requestAnimationFrame(frame);
});
