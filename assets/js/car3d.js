// The cover car: one photo turned into geometry.
// A depth map gives every photo pixel its distance, so the picture becomes a surface that can be turned.
// Parts hidden in the photo (behind the cables, the wheels) come from a second, filled-in layer.
const M = {"x0": 490, "y0": 40, "w": 1420, "h": 1512, "step": 4, "gw": 356, "gh": 379, "f": 1650, "cx": 1106, "cy": 829.5, "t": 0.64342, "up": [-0.0033, -0.90543, -0.42447], "fwd": [-0.81077, 0.25089, -0.52887], "right": [-0.58535, -0.34241, 0.73493], "origin": [-0.18601, 0.23512, 0.77995], "shadow": [-0.4, 0.4, -0.7, 0.3], "mat": [-0.31, 0.31, -0.92, 0.14]};

const VS_CAR = `#version 300 es
in vec3 a; uniform vec4 uOrg, uIn; uniform vec3 uUp, uFwd, uRt, uO; uniform float uMir, uDrive; uniform mat4 uV; uniform vec4 uP, uS;
out vec2 vT; out float vH;
void main(){
  float z = 1. / a.z; vec2 px = a.xy;
  vec3 p = vec3((px - uIn.xy) / uIn.z * z, z) - uO;
  vec3 w = vec3(dot(p,uRt), dot(p,uFwd) + uDrive, dot(p,uUp)); vH = w.z; w.z *= uMir;
  vec3 c = (uV * vec4(w,1.)).xyz; vT = (px - uOrg.xy) / uOrg.zw;
  vec2 s = uP.z * (uIn.z * c.xy / c.z + uIn.xy - uP.xy) + uS.xy;
  gl_Position = vec4((s.x/uS.z*2.-1.)*c.z, (1.-s.y/uS.w*2.)*c.z, (c.z-.8)*1.0, c.z);
}`;
const FS_CAR = `#version 300 es
precision highp float; in vec2 vT; in float vH; uniform sampler2D uT; uniform float uMir; out vec4 o;
void main(){ vec4 c = texture(uT, vT); if (c.a < .04) discard;
  float k = uMir < 0. ? .34 * (1. - smoothstep(0., .16, vH)) : 1.;
  o = vec4(c.rgb * c.a, c.a) * k; }`;
const VS_PLANE = `#version 300 es
in vec3 a; in vec3 t; uniform mat4 uV; uniform vec4 uP, uS, uIn; uniform float uDrive; out vec3 vT; out vec3 vW;
void main(){ vec3 c = (uV * vec4(a.x, a.y + uDrive, a.z, 1.)).xyz; vT = t; vW = a;
  vec2 s = uP.z * (uIn.z * c.xy / c.z + uIn.xy - uP.xy) + uS.xy;
  gl_Position = vec4((s.x/uS.z*2.-1.)*c.z, (1.-s.y/uS.w*2.)*c.z, (c.z-.8)*1.0, c.z); }`;
const FS_PLANE = `#version 300 es
precision highp float; in vec3 vT; in vec3 vW; uniform sampler2D uT; uniform int uK; out vec4 o;
void main(){
  if (uK == 0) { vec3 c = texture(uT, vT.xy).rgb; o = vec4(c, 1.); }                    // mat
  else if (uK == 1) { float s = texture(uT, vT.xy).r; o = vec4(0., 0., .01, s); }      // car shadow
  else if (uK == 2) { o = vec4(mix(vec3(.02,.03,.06), vec3(.10,.11,.14), vT.x), 1.); } // mat edge
  else { vec2 q = abs(vT.xy * 2. - 1.); float d = length(max(q - .62, 0.)) / .38; float s = 1. - smoothstep(0., 1., d); s *= .34; o = vec4(vec3(.05, .07, .09) * s, s); } // shadow on the page
}`;

export async function createCar(canvas, { onReady } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) throw new Error('WebGL2 is not available');
  const base = new URL('../img/', import.meta.url);
  const picture = async (n) => { const i = new Image(); i.src = new URL(n, base); await i.decode(); return i; };
  const [front, back, mat, shade, bin] = await Promise.all([
    picture('car-front.webp'), picture('car-back.webp'), picture('track-mat.webp'), picture('car-shadow.webp'),
    fetch(new URL('car-depth.bin', base)).then((r) => { if (!r.ok) throw new Error('depth ' + r.status); return r.arrayBuffer(); }),
  ]);
  const raw = new Uint16Array(bin);

  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h));
      gl.attachShader(p, h);
    }
    gl.bindAttribLocation(p, 0, 'a'); gl.bindAttribLocation(p, 1, 't'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  const carP = program(VS_CAR, FS_CAR), planeP = program(VS_PLANE, FS_PLANE);

  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const texture = (img) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  };
  const T = { front: texture(front), back: texture(back), mat: texture(mat), shade: texture(shade) };

  // Grid -> triangles. Where depth jumps, the cell stays whole at the nearer depth, so edges keep the photo's outline.
  const mesh = (off, W, H, step, jump) => {
    const v = new Float32Array(W * H * 3), idx = []; const extra = [];
    const D = (i) => { const q = raw[off + i]; return q ? (q - 1) / 65533 + M.t : 0; };
    for (let j = 0, i = 0; j < H; j++) for (let k = 0; k < W; k++, i++) { v[i * 3] = M.x0 + k * step; v[i * 3 + 1] = M.y0 + j * step; v[i * 3 + 2] = D(i) || 1; }
    let n = W * H;
    for (let j = 0; j < H - 1; j++) for (let k = 0; k < W - 1; k++) {
      const a = j * W + k, q = [a, a + 1, a + W, a + W + 1], d = q.map(D);
      if (!d[0] || !d[1] || !d[2] || !d[3]) continue;
      const hi = Math.max(...d);
      if (hi - Math.min(...d) > jump) { for (const c of q) extra.push(v[c * 3], v[c * 3 + 1], hi); idx.push(n, n + 1, n + 2, n + 2, n + 1, n + 3); n += 4; }
      else idx.push(a, a + 1, a + W, a + W, a + 1, a + W + 1);
    }
    const all = new Float32Array(v.length + extra.length); all.set(v); all.set(extra, v.length);
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, all, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
    return { vao, n: idx.length };
  };
  const W2 = Math.ceil(M.gw / 2), H2 = Math.ceil(M.gh / 2);
  const carFront = mesh(0, M.gw, M.gh, M.step, .03), carBack = mesh(M.gw * M.gh, W2, H2, M.step * 2, 9);

  const strip = (pts) => {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts.flat()), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    return { vao, n: pts.length };
  };
  const quad = ([x0, x1, y0, y1], z) => strip([[x0, y1, z, 0, 0, 0], [x1, y1, z, 1, 0, 0], [x0, y0, z, 0, 1, 0], [x1, y0, z, 1, 1, 0]]);
  const [mx0, mx1, my0, my1] = M.mat, th = .045;
  const matTop = quad(M.mat, 0), shadow = quad(M.shadow, .001), below = quad([mx0 - .22, mx1 + .22, my0 - .22, my1 + .22], -.24);
  const edge = strip([[mx0, my1], [mx1, my1], [mx1, my0], [mx0, my0], [mx0, my1]].flatMap(([x, y]) => [[x, y, 0, 1, 0, 0], [x, y, -th, 0, 0, 0]]));

  // Camera of the photo, in track coordinates: x right of the car, y ahead of it, z up.
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const B = [M.right, M.fwd, M.up];
  const pivot = [0, -.16, .16];
  const view = ({ yaw = 0, pitch = 0, dist = 0 }) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    // camera = R0 * Rz(yaw) * (w - pivot) + R0*pivot + O, then tilt about the pivot
    const col = (w) => { const r = [c * w[0] - s * w[1], s * w[0] + c * w[1], w[2]]; return [0, 1, 2].map((i) => B[0][i] * r[0] + B[1][i] * r[1] + B[2][i] * r[2]); };
    const at = [0, 1, 2].map((i) => B[0][i] * pivot[0] + B[1][i] * pivot[1] + B[2][i] * pivot[2] + M.origin[i]);
    const cp = Math.cos(pitch), sp = Math.sin(pitch), tilt = (v) => [v[0], cp * v[1] - sp * v[2], sp * v[1] + cp * v[2]];
    const X = tilt(col([1, 0, 0])), Y = tilt(col([0, 1, 0])), Z = tilt(col([0, 0, 1])), P = tilt(col(pivot));
    return new Float32Array([...X, 0, ...Y, 0, ...Z, 0, at[0] - P[0], at[1] - P[1], at[2] - P[2] + dist, 1]);
  };

  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthFunc(gl.LEQUAL);
  let lost = false; canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; canvas.dispatchEvent(new Event('carlost')); });

  /** Draw. frame: {x, y, scale} places photo point (1180, 860) on the canvas in CSS pixels. */
  const draw = ({ yaw = 0, pitch = 0, dist = 0, drive = 0, x, y, scale }) => {
    if (lost) return;
    const r = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const V = view({ yaw, pitch, dist });
    const zoom = scale * (1 + dist / .87);
    const setup = (P) => {
      gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.uV, false, V);
      gl.uniform4f(P.u.uP, 1180, 860, zoom, 0); gl.uniform4f(P.u.uS, x, y, w, h); gl.uniform4f(P.u.uIn, M.cx, M.cy, M.f, 0);
    };
    const plane = (g, k, tex, d = 0) => { gl.uniform1i(planeP.u.uK, k); gl.uniform1f(planeP.u.uDrive, d); if (tex) gl.bindTexture(gl.TEXTURE_2D, tex); gl.bindVertexArray(g.vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, g.n); };
    const car = (g, tex, mir) => { gl.uniform1f(carP.u.uMir, mir); gl.bindTexture(gl.TEXTURE_2D, tex); gl.bindVertexArray(g.vao); gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0); };
    const carSetup = () => {
      setup(carP); gl.uniform4f(carP.u.uOrg, M.x0, M.y0, M.w, M.h); gl.uniform3fv(carP.u.uUp, M.up); gl.uniform3fv(carP.u.uFwd, M.fwd);
      gl.uniform3fv(carP.u.uRt, M.right); gl.uniform3fv(carP.u.uO, M.origin); gl.uniform1f(carP.u.uDrive, drive);
    };
    gl.disable(gl.DEPTH_TEST); setup(planeP); plane(below, 3);
    gl.enable(gl.DEPTH_TEST); plane(edge, 2); plane(matTop, 0, T.mat);
    gl.depthMask(false); plane(shadow, 1, T.shade, drive); gl.depthMask(true);
    carSetup(); car(carBack, T.back, 1); car(carFront, T.front, 1);
  };
  onReady?.();
  return { draw };
}
