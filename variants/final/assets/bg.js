// Living neon mesh-gradient background: a hand-written WebGL fragment shader (domain-warped blobs in violet, pink, lime and tangerine on ink) with a mood per step, a ripple per photo, and a CSS gradient fallback
const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
/* highp where the GPU has it: the sin() hash below returns garbage in half precision, which flattens the liquid on many phones */
const FRAG = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uR;uniform float uT;uniform vec4 uM;uniform float uP;
const vec3 INK=vec3(.059,.043,.141);
const vec3 VIO=vec3(.51,.318,.925);
const vec3 PNK=vec3(1.,.302,.616);
const vec3 LIM=vec3(.776,1.,.239);
const vec3 TAN=vec3(1.,.541,.239);
float h(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);
return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}
float b(vec2 q,vec2 c,float r){vec2 d=q-c;return exp(-dot(d,d)/(r*r));}
void main(){
vec2 uv=gl_FragCoord.xy/uR;float a=uR.x/uR.y;
vec2 q=vec2((uv.x-.5)*a,uv.y-.5);
float t=uT*.11;
vec2 w=vec2(n(q*1.7+vec2(t,-t)),n(q*1.7+vec2(-t,t)+5.2))-.5;
q+=w*.6;
q+=.07*vec2(sin(q.y*3.1+t*2.),cos(q.x*2.7-t*1.7));
float s=max(a,1.)*.5+.5;
float w1=uM.x*b(q,vec2(-.34*s+.16*sin(t*1.3),.24+.12*cos(t*1.1)),.44);
float w2=uM.y*b(q,vec2(.36*s+.13*cos(t*.9),.06+.2*sin(t*1.2)),.38);
float w3=uM.z*b(q,vec2(.14*s*sin(t*.7),-.42+.1*cos(t*1.5)),.27);
float w4=uM.w*b(q,vec2(-.28*s+.2*cos(t*.8),-.2+.15*sin(t)),.3);
float k1=w1*w1*w1,k2=w2*w2*w2,k3=w3*w3*w3,k4=w4*w4*w4;
vec3 hue=(VIO*k1+PNK*k2+LIM*k3+TAN*k4)/(k1+k2+k3+k4+1e-4);
float inten=clamp(max(max(w1,w2),max(w3,w4))*1.45,0.,1.);
vec3 c=mix(INK,hue,inten*inten*(3.-2.*inten));
float r=1.-abs(n(q*3.6+vec2(t*1.4,-t))*2.-1.);
c+=pow(r,10.)*.35*inten*mix(hue,vec3(1.),.4);
float d=length(vec2((uv.x-.5)*a,uv.y-.5));
c+=uP*.5*smoothstep(.09,0.,abs(d-(1.-uP)*1.1))*vec3(.9,1.,.6);
c=mix(c,INK,smoothstep(.5,1.2,length(vec2((uv.x-.5)*1.15,(uv.y-.5)*1.25))*1.2)*.7);
c+=(h(gl_FragCoord.xy+fract(uT))-.5)*(2./255.);
gl_FragColor=vec4(c,1.);
}`;

/* moods per view: strengths of violet, pink, lime, tangerine */
const MOODS = {
  intro: [0.85, 0.8, 0.75, 0.6],
  name: [0.9, 0.6, 0.55, 0.35],
  eligibility: [0.7, 0.8, 0.5, 0.6],
  gender: [0.65, 0.9, 0.6, 0.4],
  eyes: [0.85, 0.45, 0.8, 0.3],
  hair: [0.6, 0.55, 0.55, 0.85],
  contacts: [0.85, 0.75, 0.65, 0.35],
  photos: [0.75, 0.85, 0.8, 0.5],
  sign: [0.9, 0.65, 0.7, 0.3],
  done: [0.95, 0.95, 0.9, 0.8],
};

/* which background runs: the shader, or the CSS gradient on the body (Save-Data, 2g, very little memory, no WebGL); pure so node can test it */
export function chooseBackground({ hasWebGL = true, connection, deviceMemory } = {}) {
  const c = connection || {};
  if (c.saveData) return { mode: 'css', reason: 'save-data' };
  if (c.effectiveType === '2g' || c.effectiveType === 'slow-2g') return { mode: 'css', reason: 'slow-network' };
  if (typeof deviceMemory === 'number' && deviceMemory <= 1) return { mode: 'css', reason: 'low-memory' };
  if (!hasWebGL) return { mode: 'css', reason: 'no-webgl' };
  return { mode: 'webgl', reason: '' };
}

/* a GPU that cannot hold 12 fps is not worth the battery: feed it each frame's seconds, it says true after `frames` slow ones in a row */
export function jankGuard({ limit = 0.08, frames = 20 } = {}) {
  let slow = 0;
  return (dt) => { slow = dt > limit ? slow + 1 : 0; return slow >= frames; };
}

export function startBackground(canvas, { reduced = false, connection = globalThis.navigator?.connection, deviceMemory = globalThis.navigator?.deviceMemory } = {}) {
  const css = (reason) => ({ mode: 'css', reason, setMood() {}, pulse() {}, party() {} });
  const early = chooseBackground({ hasWebGL: true, connection, deviceMemory });
  if (early.mode === 'css') return css(early.reason);
  let gl = null;
  try {
    gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: false })
      || canvas.getContext('experimental-webgl');
  } catch { gl = null; }
  if (!gl) return css('no-webgl');

  /* compile, link and bind; run again after a context restore (iOS and in-app browsers drop the context when the app is backgrounded) */
  let U = null;
  const build = () => {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
    const vs = sh(gl.VERTEX_SHADER, VERT);
    const fs = sh(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return false;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    U = { r: gl.getUniformLocation(prog, 'uR'), t: gl.getUniformLocation(prog, 'uT'), m: gl.getUniformLocation(prog, 'uM'), p: gl.getUniformLocation(prog, 'uP') };
    return true;
  };
  if (!build()) return css('no-shader');

  let lost = false;
  let gaveUp = false;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; canvas.classList.remove('on'); });
  canvas.addEventListener('webglcontextrestored', () => {
    if (!build()) return;
    lost = false;
    if (gaveUp) return;
    resize();
    draw();
    canvas.classList.add('on');
    start();
  });

  const mood = [...MOODS.intro];
  const moodVel = [0, 0, 0, 0];
  let moodTarget = [...MOODS.intro];
  let pulse = 0;
  let time = 20;
  let speed = 1;
  let raf = 0;
  let last = 0;
  let frame = 0;
  const janky = jankGuard();

  /* a blurry gradient needs few pixels: about half the CSS size, never above devicePixelRatio 2 */
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const k = 0.5 * Math.min(dpr, 1.25);
    const w = Math.max(2, Math.round(window.innerWidth * k));
    const h = Math.max(2, Math.round(window.innerHeight * k));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
  };

  const draw = () => {
    if (lost) return;
    gl.uniform2f(U.r, canvas.width, canvas.height);
    gl.uniform1f(U.t, time);
    gl.uniform4f(U.m, mood[0], mood[1], mood[2], mood[3]);
    gl.uniform1f(U.p, pulse);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const loop = (now) => {
    raf = 0;
    if (document.hidden || lost || gaveUp) return;
    const raw = last ? (now - last) / 1000 : 0.016;
    const dt = Math.min(0.05, raw);
    last = now;
    if (!reduced && janky(raw)) { gaveUp = true; canvas.classList.remove('on'); return; }
    time += dt * speed;
    speed += (1 - speed) * Math.min(1, dt * 1.5);
    for (let i = 0; i < 4; i += 1) {
      const a = 30 * (moodTarget[i] - mood[i]) - 7 * moodVel[i];
      moodVel[i] += a * dt;
      mood[i] += moodVel[i] * dt;
    }
    pulse = Math.max(0, pulse - dt * 1.1);
    frame += 1;
    if (frame % 2 === 0 || pulse > 0) draw();
    raf = requestAnimationFrame(loop);
  };

  const start = () => {
    if (reduced) { draw(); return; }
    if (!raf && !document.hidden) { last = 0; raf = requestAnimationFrame(loop); }
  };

  resize();
  draw();
  requestAnimationFrame(() => canvas.classList.add('on'));
  window.addEventListener('resize', () => { resize(); draw(); });
  document.addEventListener('visibilitychange', start);
  start();

  return {
    mode: 'webgl',
    reason: '',
    setMood(name) {
      moodTarget = [...(MOODS[name] || MOODS.intro)];
      if (reduced) { mood.splice(0, 4, ...moodTarget); draw(); }
    },
    pulse() { if (!reduced) { pulse = 1; speed = 3.2; start(); } },
    party() { if (!reduced) { speed = 6; pulse = 1; moodTarget = [...MOODS.done]; start(); } else { this.setMood('done'); } },
  };
}
