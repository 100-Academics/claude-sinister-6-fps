(() => {
  "use strict";

  // -------------------------------------------------------------------------
  // Math helpers (column-major 4x4 matrices)
  // -------------------------------------------------------------------------
  const M4 = {
    ident() { const o = new Float32Array(16); o[0]=o[5]=o[10]=o[15]=1; return o; },
    persp(fov, aspect, near, far) {
      const f = 1 / Math.tan(fov * 0.5), nf = 1 / (near - far);
      const o = new Float32Array(16);
      o[0] = f / aspect; o[5] = f; o[10] = (far + near) * nf; o[11] = -1; o[14] = 2 * far * near * nf;
      return o;
    },
    mul(a, b) {
      const o = new Float32Array(16);
      for (let i = 0; i < 4; i++) {
        const b0=b[i*4], b1=b[i*4+1], b2=b[i*4+2], b3=b[i*4+3];
        o[i*4]   = a[0]*b0 + a[4]*b1 + a[8]*b2  + a[12]*b3;
        o[i*4+1] = a[1]*b0 + a[5]*b1 + a[9]*b2  + a[13]*b3;
        o[i*4+2] = a[2]*b0 + a[6]*b1 + a[10]*b2 + a[14]*b3;
        o[i*4+3] = a[3]*b0 + a[7]*b1 + a[11]*b2 + a[15]*b3;
      }
      return o;
    },
    trs(tx, ty, tz, rx, ry, rz, sx=1, sy=sx, sz=sx) {
      const cx=Math.cos(rx), sxr=Math.sin(rx), cy=Math.cos(ry), syr=Math.sin(ry), cz=Math.cos(rz), szr=Math.sin(rz);
      const o = new Float32Array(16);
      o[0]=(cy*cz+syr*sxr*szr)*sx; o[1]=(cx*szr)*sx; o[2]=(-syr*cz+cy*sxr*szr)*sx;
      o[4]=(-cy*szr+syr*sxr*cz)*sy; o[5]=(cx*cz)*sy; o[6]=(syr*szr+cy*sxr*cz)*sy;
      o[8]=(syr*cx)*sz; o[9]=(-sxr)*sz; o[10]=(cy*cx)*sz;
      o[12]=tx; o[13]=ty; o[14]=tz; o[15]=1;
      return o;
    },
    lookAt(eye, target, up=[0,1,0]) {
      let zx=eye[0]-target[0], zy=eye[1]-target[1], zz=eye[2]-target[2];
      let l=Math.hypot(zx,zy,zz)||1; zx/=l; zy/=l; zz/=l;
      let xx=up[1]*zz-up[2]*zy, xy=up[2]*zx-up[0]*zz, xz=up[0]*zy-up[1]*zx;
      l=Math.hypot(xx,xy,xz)||1; xx/=l; xy/=l; xz/=l;
      const yx=zy*xz-zz*xy, yy=zz*xx-zx*xz, yz=zx*xy-zy*xx;
      const o=new Float32Array(16);
      o[0]=xx; o[1]=yx; o[2]=zx; o[4]=xy; o[5]=yy; o[6]=zy; o[8]=xz; o[9]=yz; o[10]=zz;
      o[12]=-(xx*eye[0]+xy*eye[1]+xz*eye[2]); o[13]=-(yx*eye[0]+yy*eye[1]+yz*eye[2]); o[14]=-(zx*eye[0]+zy*eye[1]+zz*eye[2]); o[15]=1;
      return o;
    },
    project(m, x, y, z, w, h) {
      const cx=m[0]*x+m[4]*y+m[8]*z+m[12], cy=m[1]*x+m[5]*y+m[9]*z+m[13], cw=m[3]*x+m[7]*y+m[11]*z+m[15];
      if (cw <= 0.1) return null;
      return [(cx/cw*0.5+0.5)*w, (0.5-cy/cw*0.5)*h, cw];
    },
  };

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const rand = (a, b) => a + Math.random() * (b - a);
  const hex3 = (h) => { const s = h.replace("#", ""); return [parseInt(s.slice(0,2),16)/255, parseInt(s.slice(2,4),16)/255, parseInt(s.slice(4,6),16)/255]; };

  // -------------------------------------------------------------------------
  // Procedural Web Audio Synthesizer
  // -------------------------------------------------------------------------
  const SFX = {
    ctx: null, muted: false, beatTimer: null, step: 0,
    init() {
      if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume().catch(()=>{}); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.startPulse();
    },
    toggleMute() { this.muted = !this.muted; return this.muted; },
    tone(freq, endFreq, dur, type="sawtooth", vol=0.07, delay=0) {
      if (this.muted || !this.ctx) return;
      const t = this.ctx.currentTime + delay;
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(Math.max(30, freq), t);
      if (endFreq !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(t); o.stop(t + dur + 0.02);
    },
    noise(dur, vol=0.08, cutoff=1400) {
      if (this.muted || !this.ctx) return;
      const sr = this.ctx.sampleRate, buf = this.ctx.createBuffer(1, Math.floor(sr*dur), sr);
      const d = buf.getChannelData(0); for (let i=0;i<d.length;i++) d[i]=Math.random()*2-1;
      const s = this.ctx.createBufferSource(); s.buffer = buf;
      const f = this.ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = cutoff;
      const g = this.ctx.createGain(); const t = this.ctx.currentTime;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(this.ctx.destination); s.start(t);
    },
    fire(id) {
      if (id === 0) this.tone(680, 210, 0.09, "square", 0.055);
      else if (id === 1) { this.noise(0.18, 0.14, 900); this.tone(180, 55, 0.17, "sawtooth", 0.11); }
      else if (id === 2) this.tone(1100, 320, 0.07, "sawtooth", 0.055);
      else if (id === 3) this.tone(320, 120, 0.18, "triangle", 0.09);
      else if (id === 4) { this.tone(920, 160, 0.36, "sawtooth", 0.09); this.noise(0.22, 0.10, 2400); }
      else if (id === 5) { this.tone(1600, 95, 0.42, "sawtooth", 0.12); this.noise(0.18, 0.14, 3000); }
    },
    hit() { this.tone(980, 620, 0.045, "triangle", 0.055); },
    boom() { this.noise(0.30, 0.16, 650); this.tone(130, 36, 0.28, "sawtooth", 0.11); },
    pickup() { this.tone(540, 820, 0.09, "sine", 0.07); this.tone(820, 1180, 0.11, "sine", 0.06, 0.06); },
    jump() { this.tone(180, 390, 0.11, "sine", 0.05); },
    hurt() { this.tone(180, 75, 0.16, "sawtooth", 0.09); this.noise(0.10, 0.07, 500); },
    hack() { [440, 660, 880].forEach((f,i)=>this.tone(f,f*1.04,0.12,"square",0.05,i*0.06)); },
    ring() { this.tone(660, 990, 0.12, "triangle", 0.07); this.tone(990, 1320, 0.16, "triangle", 0.06, 0.08); },
    fanfare() { [523, 659, 784, 1046].forEach((f,i)=>this.tone(f,f*1.01,0.24,"triangle",0.08,i*0.10)); },
    startPulse() {
      if (this.beatTimer) return;
      const bass = [55,55,65.4,55,73.4,55,65.4,49];
      this.beatTimer = setInterval(() => {
        if (this.muted || !this.ctx || (game.mode!=="playing" && game.mode!=="sky")) return;
        this.tone(bass[this.step%bass.length]*(game.mode==="sky"?1.25:1.0), 48, 0.14, "triangle", 0.02);
        this.step++;
      }, 240);
    },
  };

  // -------------------------------------------------------------------------
  // Dario Amodei HQ Briefing Slides
  // -------------------------------------------------------------------------
  const BRIEFING_SLIDES = [
    "Agent — glad you made it to C.L.A.U.D.E. Headquarters. I'm Dario Amodei. We have a global crisis: the Mutant Sinister 6 are hijacking data centers, sabotaging token pipelines, and pushing the entire planet toward a permanent Rate Limit.",
    "Each stronghold is now massive and locked down with Blast Doors. Fight deeper through each sector, hack or shoot the glowing security nodes to unlock the Boss Chamber, and eliminate the threat inside. Watch out for airborne AI interceptors in THE SKY between missions!",
    "In Sector 2 — The White House — our intel shows Joe Biden is locked in a golden chandelier cage above the grand hall. Shoot the 3 glowing chain locks to free him before facing Don Trump for a bonus Medkit & Token drop!",
    "I've upgraded your arsenal with a 6th weapon: the [6] Long-Context Sniper (Right-Click or F for 4× scope). Press Shift to Crouch, Ctrl to Sprint, E for Inventory/Hacks, and Q to Drop weapons. Stay sharp — the Sinister 6 are WAY stronger now. Good luck, Agent!",
  ];

  // -------------------------------------------------------------------------
  // 6 Weapons (1–6, incl. NEW Sniper Rifle!)
  // -------------------------------------------------------------------------
  const WEAPON_DEFS = [
    { id: 0, key: "1", name: "Token Blaster",       short: "BLASTER",  cost: 0,  cd: 0.16, dmg: 20,  pellets: 1, spread: 0.011, speed: 72,  color: "#38bdf8", desc: "Unlimited cyan plasma pistol. Never rate-limited." },
    { id: 1, key: "2", name: "Context Cannon",      short: "SHOTGUN",  cost: 8,  cd: 0.58, dmg: 14,  pellets: 8, spread: 0.082, speed: 58,  color: "#34d399", desc: "Wide 8-pellet swarm shredder for close quarters." },
    { id: 2, key: "3", name: "Prompt Rifle",        short: "RIFLE",    cost: 3,  cd: 0.10, dmg: 28,  pellets: 1, spread: 0.008, speed: 92,  color: "#fbbf24", desc: "Rapid-fire gold laser burst rifle." },
    { id: 3, key: "4", name: "Hallucination Orb",   short: "GRENADE",  cost: 18, cd: 0.72, dmg: 135, pellets: 1, spread: 0.01,  speed: 30,  color: "#a855f7", desc: "Bouncing plasma orb with huge AoE detonation.", grenade: true },
    { id: 4, key: "5", name: "Rate-Limit Breaker",  short: "RAILGUN",  cost: 28, cd: 0.85, dmg: 190, pellets: 1, spread: 0.001, speed: 120, color: "#ff66cc", desc: "Piercing mythic railbeam melting boss shields.", rail: true },
    { id: 5, key: "6", name: "Long-Context Sniper", short: "SNIPER",   cost: 16, cd: 0.92, dmg: 290, pellets: 1, spread: 0.0002,speed: 180, color: "#67e8f9", desc: "4× Scope (RMB / F) • Extreme range 290 DMG bolt!", rail: true, sniper: true },
  ];

  // -------------------------------------------------------------------------
  // 6 Massive 3-Zone Levels (halfW=24, z ∈ [-48, +48]!)
  // -------------------------------------------------------------------------
  const LEVELS = [
    {
      id: 0, code: "SECTOR 1", title: "AI Data Center",
      bossKey: "ram_altman", bossName: "RAM ALTMAN", bossSub: "OVERLORD OF DRAM • ENRAGES AT 50% HP",
      bossHp: 1750, bossColor: "#10b981", bossScale: 2.25,
      sky: [0.04, 0.08, 0.12], fog: [0.05, 0.10, 0.14], fogDensity: 0.012,
      ambient: [0.32, 0.44, 0.42],
      halfW: 24, halfL: 46, doorZ: -14,
      floorType: "datacenter", wallColor: "#151f2b", accentColor: "#10b981",
      puzzleVerb: "HACK / SHOOT 3 TOKEN SERVER NODES",
      goonsLabel: "Biped Robots, RAM Drones, Server Bots, Rate Turrets",
      goonTypes: ["biped_bot", "ram_drone", "server_bot", "turret_ram"],
    },
    {
      id: 1, code: "SECTOR 2", title: "The White House",
      bossKey: "don_trump", bossName: "DON TRUMP", bossSub: "GODFATHER BOSS • ENRAGES AT 50% HP",
      bossHp: 2050, bossColor: "#f59e0b", bossScale: 2.15,
      sky: [0.22, 0.17, 0.25], fog: [0.24, 0.20, 0.24], fogDensity: 0.010,
      ambient: [0.48, 0.44, 0.40],
      halfW: 24, halfL: 46, doorZ: -14,
      floorType: "whitehouse", wallColor: "#e2e6eb", accentColor: "#9f1239",
      puzzleVerb: "FREE JOE BIDEN (SHOOT 3 CHANDELIER LOCKS!)",
      sideQuestBiden: true,
      goonsLabel: "FBI Agents, JD Vance, Stormy, + Save Joe Biden!",
      goonTypes: ["fbi_agent", "jd_vance", "stormy_daniels"],
    },
    {
      id: 2, code: "SECTOR 3", title: "Meta Cyber-Dome",
      bossKey: "zuck_cyborg", bossName: "ZUCK-9000", bossSub: "HALF-HUMAN • FULL OVERDRIVE",
      bossHp: 2350, bossColor: "#22d3ee", bossScale: 2.15,
      sky: [0.03, 0.07, 0.18], fog: [0.04, 0.10, 0.22], fogDensity: 0.011,
      ambient: [0.30, 0.42, 0.54],
      halfW: 25, halfL: 48, doorZ: -15,
      floorType: "cyber", wallColor: "#14223a", accentColor: "#22d3ee",
      puzzleVerb: "DESTROY 3 UFO POWER RELAYS",
      goonsLabel: "Cyber Robots, Lizard-Zuck Mutants, UFOs & Aliens",
      goonTypes: ["cyber_robot", "lizard_zuck", "ufo_saucer", "alien_grey"],
    },
    {
      id: 3, code: "SECTOR 4", title: "SpaceX Orbital Bay",
      bossKey: "elon_dogefather", bossName: "DOGEFATHER", bossSub: "TO THE MOON • MORPHS ON DEFEAT",
      bossHp: 2550, bossColor: "#eab944", bossScale: 2.25,
      sky: [0.02, 0.03, 0.09], fog: [0.03, 0.05, 0.12], fogDensity: 0.008,
      ambient: [0.36, 0.38, 0.46],
      halfW: 26, halfL: 50, doorZ: -16,
      floorType: "spacex", wallColor: "#2a3342", accentColor: "#fbbf24",
      puzzleVerb: "ACTIVATE 3 LAUNCHPAD FUEL VALVES",
      goonsLabel: "Starships, Tesla Flying Cars, Babies, Robots, 𝕏 Stars",
      goonTypes: ["tesla_car", "baby_bot", "optimus_bot", "x_star"],
      onDeathSwap: "elon_dead_bird",
    },
    {
      id: 4, code: "SECTOR 5", title: "Amazon Warehouse",
      bossKey: "lex_bezos", bossName: "LEX BEZOS", bossSub: "PRIME SYNDICATE • SAME-DAY DOOM",
      bossHp: 2850, bossColor: "#39ff14", bossScale: 2.20,
      sky: [0.11, 0.13, 0.18], fog: [0.12, 0.14, 0.18], fogDensity: 0.010,
      ambient: [0.44, 0.42, 0.38],
      halfW: 26, halfL: 50, doorZ: -16,
      floorType: "warehouse", wallColor: "#3a414e", accentColor: "#f59e0b",
      puzzleVerb: "HIT 3 PRIME SCANNER TERMINALS",
      goonsLabel: "Prime Delivery Vans, Books, Kryptonite, Bots",
      goonTypes: ["prime_van", "flying_book", "krypto_drone", "amazon_bot"],
    },
    {
      id: 5, code: "SECTOR 6", title: "Nvidia HQ — Taiwan",
      bossKey: "jensen_affairs", bossName: "MR. AFFAIRS", bossSub: "FINAL BOSS • ROSES & SECRET GPUs",
      bossHp: 3250, bossColor: "#f43f5e", bossScale: 2.20,
      sky: [0.18, 0.09, 0.24], fog: [0.16, 0.10, 0.22], fogDensity: 0.009,
      ambient: [0.42, 0.36, 0.44],
      halfW: 25, halfL: 48, doorZ: -15,
      floorType: "taiwan", wallColor: "#1b2230", accentColor: "#76e63c",
      puzzleVerb: "DISABLE 3 RTX-6090 SIGNAL RELAYS",
      goonsLabel: "Glam Admirers, Shadow Spies, RTX-6090 Drones",
      goonTypes: ["glam_woman", "secret_spy", "rtx_drone"],
    },
  ];

  // -------------------------------------------------------------------------
  // WebGL Init & Shaders
  // -------------------------------------------------------------------------
  const canvas = document.getElementById("gameCanvas");
  const gl = canvas.getContext("webgl", { antialias: true, alpha: false });
  if (!gl) { document.getElementById("loadStatus").textContent = "WebGL unavailable!"; return; }

  const VS = `
    attribute vec3 aPos, aNorm, aCol; attribute vec2 aUv;
    uniform mat4 uMVP, uModel;
    varying vec3 vNorm, vWorldPos, vCol; varying vec2 vUv;
    void main() {
      vec4 wp = uModel * vec4(aPos, 1.0);
      vWorldPos = wp.xyz;
      vNorm = mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz) * aNorm;
      vCol = aCol; vUv = aUv;
      gl_Position = uMVP * vec4(aPos, 1.0);
    }
  `;
  const FS = `
    precision mediump float;
    varying vec3 vNorm, vWorldPos, vCol; varying vec2 vUv;
    uniform vec3 uCamPos, uColorMult, uEmissive, uAmbient, uFogCol;
    uniform float uMetallic, uRoughness, uEmissiveStr, uFogDensity, uHitFlash;
    uniform int uUseTex, uOverrideCol;
    uniform sampler2D uTex;
    uniform vec2 uUvScale;
    void main() {
      vec3 N = normalize(vNorm);
      vec3 V = normalize(uCamPos - vWorldPos);
      if (dot(N, V) < 0.0) N = -N;
      vec3 base = uUseTex == 1 ? texture2D(uTex, vUv * uUvScale).rgb : (uOverrideCol == 1 ? uColorMult : vCol);
      vec3 Lk = normalize(vec3(0.48, 0.78, 0.42));
      vec3 Lf = normalize(vec3(-0.62, 0.32, -0.55));
      float dk = max(dot(N, Lk), 0.0), df = max(dot(N, Lf), 0.0);
      float spow = max(6.0, (1.0 - uRoughness) * (1.0 - uRoughness) * 90.0 + 8.0);
      float spec = pow(max(dot(N, normalize(Lk + V)), 0.0), spow) * (0.14 + uMetallic * 0.78);
      float hemi = 0.75 + 0.25 * (N.y * 0.5 + 0.5);
      vec3 col = base * (uAmbient * hemi + dk * 0.88 + df * 0.36) + mix(vec3(1.0), base, uMetallic) * spec;
      if (uEmissiveStr > 0.01) col += uEmissive * uEmissiveStr;
      if (uHitFlash > 0.01) col = mix(col, vec3(1.0, 0.92, 0.85), uHitFlash);
      float dist = length(uCamPos - vWorldPos);
      float fogF = 1.0 - exp(-uFogDensity * dist * 0.9);
      col = mix(col, uFogCol, clamp(fogF, 0.0, 1.0));
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `;
  const compile = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog); gl.useProgram(prog);

  const LOC = {};
  for (const a of ["aPos","aNorm","aCol","aUv"]) LOC[a] = gl.getAttribLocation(prog, a);
  for (const u of ["uMVP","uModel","uCamPos","uMetallic","uRoughness","uUseTex","uTex","uUvScale","uColorMult","uOverrideCol","uEmissive","uEmissiveStr","uAmbient","uFogCol","uFogDensity","uHitFlash"]) {
    LOC[u] = gl.getUniformLocation(prog, u);
  }
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);

  // Primitive cache
  function uploadMesh(p, n, c, uv, i, extra={}) {
    const mk = (t, d) => { const b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, d, gl.STATIC_DRAW); return b; };
    return { pos: mk(gl.ARRAY_BUFFER, new Float32Array(p)), nor: mk(gl.ARRAY_BUFFER, new Float32Array(n)),
             col: mk(gl.ARRAY_BUFFER, new Float32Array(c)), uv: mk(gl.ARRAY_BUFFER, new Float32Array(uv)),
             idx: mk(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(i)), count: i.length, ...extra };
  }
  const PRIM = {
    box: (() => {
      const p=[],n=[],c=[],uv=[],idx=[]; let v=0;
      for (const f of [[[0,0,1],[-.5,-.5,.5],[.5,-.5,.5],[.5,.5,.5],[-.5,.5,.5]],[[0,0,-1],[.5,-.5,-.5],[-.5,-.5,-.5],[-.5,.5,-.5],[.5,.5,-.5]],
                       [[1,0,0],[.5,-.5,.5],[.5,-.5,-.5],[.5,.5,-.5],[.5,.5,.5]],[[-1,0,0],[-.5,-.5,-.5],[-.5,-.5,.5],[-.5,.5,.5],[-.5,.5,-.5]],
                       [[0,1,0],[-.5,.5,.5],[.5,.5,.5],[.5,.5,-.5],[-.5,.5,-.5]],[[0,-1,0],[-.5,-.5,-.5],[.5,-.5,-.5],[.5,-.5,.5],[-.5,-.5,.5]]]) {
        const uvs=[[0,1],[1,1],[1,0],[0,0]];
        for (let k=1;k<=4;k++){ p.push(...f[k]); n.push(...f[0]); c.push(1,1,1); uv.push(...uvs[k-1]); }
        idx.push(v,v+1,v+2,v,v+2,v+3); v+=4;
      }
      return uploadMesh(p,n,c,uv,idx);
    })(),
    sphere: (() => {
      const p=[],n=[],c=[],uv=[],idx=[],lat=10,lon=14;
      for (let j=0;j<=lat;j++){const v=j/lat,ph=Math.PI*(v-0.5),cp=Math.cos(ph),sp=Math.sin(ph);
        for (let i=0;i<=lon;i++){const u=i/lon,th=u*Math.PI*2,x=cp*Math.sin(th),y=sp,z=cp*Math.cos(th);p.push(x*.5,y*.5,z*.5);n.push(x,y,z);c.push(1,1,1);uv.push(u,v);}}
      for (let j=0;j<lat;j++) for (let i=0;i<lon;i++){const a=j*(lon+1)+i;idx.push(a,a+1,a+lon+2,a,a+lon+2,a+lon+1);}
      return uploadMesh(p,n,c,uv,idx);
    })(),
    cyl: (() => {
      const p=[],n=[],c=[],uv=[],idx=[],s=16;
      for (let i=0;i<=s;i++){const u=i/s,a=u*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a);p.push(ca*.5,-.5,sa*.5,ca*.5,.5,sa*.5);n.push(ca,0,sa,ca,0,sa);c.push(1,1,1,1,1,1);uv.push(u,1,u,0);}
      for (let i=0;i<s;i++){const k=i*2;idx.push(k,k+2,k+3,k,k+3,k+1);}
      const tc=p.length/3; p.push(0,.5,0);n.push(0,1,0);c.push(1,1,1);uv.push(.5,.5);
      for (let i=0;i<=s;i++){const a=i/s*Math.PI*2;p.push(Math.cos(a)*.5,.5,Math.sin(a)*.5);n.push(0,1,0);c.push(1,1,1);uv.push(.5,.5);}
      for (let i=0;i<s;i++) idx.push(tc,tc+i+2,tc+i+1);
      const bc=p.length/3; p.push(0,-.5,0);n.push(0,-1,0);c.push(1,1,1);uv.push(.5,.5);
      for (let i=0;i<=s;i++){const a=i/s*Math.PI*2;p.push(Math.cos(a)*.5,-.5,Math.sin(a)*.5);n.push(0,-1,0);c.push(1,1,1);uv.push(.5,.5);}
      for (let i=0;i<s;i++) idx.push(bc,bc+i+1,bc+i+2);
      return uploadMesh(p,n,c,uv,idx);
    })(),
    torus: (() => {
      const p=[],n=[],c=[],uv=[],idx=[],ms=28,ns=10,R=1.0,r=0.09;
      for (let j=0;j<=ms;j++){const u=j/ms,th=u*Math.PI*2,ct=Math.cos(th),st=Math.sin(th);
        for (let i=0;i<=ns;i++){const v=i/ns,ph=v*Math.PI*2,cp=Math.cos(ph),sp=Math.sin(ph),rr=R+r*cp;p.push(rr*ct,rr*st,r*sp);n.push(cp*ct,cp*st,sp);c.push(1,1,1);uv.push(u,v);}}
      for (let j=0;j<ms;j++) for (let i=0;i<ns;i++){const a=j*(ns+1)+i;idx.push(a,a+ns+1,a+ns+2,a,a+ns+2,a+1);}
      return uploadMesh(p,n,c,uv,idx);
    })(),
  };

  // Floor Textures
  function makeFloorTex(type) {
    const c = document.createElement("canvas"); c.width = 256; c.height = 256;
    const g = c.getContext("2d");
    if (type === "datacenter") {
      g.fillStyle = "#0e1722"; g.fillRect(0,0,256,256); g.strokeStyle = "#10b981"; g.lineWidth = 3; g.strokeRect(4,4,248,248);
      g.strokeStyle = "rgba(56,189,248,0.28)"; g.lineWidth = 2;
      for (let i=32;i<256;i+=32){g.beginPath();g.moveTo(i,0);g.lineTo(i,256);g.stroke();g.beginPath();g.moveTo(0,i);g.lineTo(256,i);g.stroke();}
    } else if (type === "whitehouse") {
      g.fillStyle = "#ece7de"; g.fillRect(0,0,256,256); g.fillStyle = "#cfc7b9";
      for (let y=0;y<256;y+=128) for (let x=0;x<256;x+=128) if(((x+y)/128)%2===0) g.fillRect(x,y,128,128);
    } else if (type === "cyber") {
      g.fillStyle = "#0c182c"; g.fillRect(0,0,256,256); g.strokeStyle = "#22d3ee"; g.lineWidth = 4; g.strokeRect(2,2,252,252);
      g.strokeStyle = "rgba(34,211,238,0.25)"; g.beginPath(); g.arc(128,128,84,0,Math.PI*2); g.stroke();
    } else if (type === "spacex") {
      g.fillStyle = "#222934"; g.fillRect(0,0,256,256); g.strokeStyle = "#4d596b"; g.lineWidth = 4; g.strokeRect(2,2,252,252);
      g.strokeStyle = "rgba(251,191,36,0.35)"; g.lineWidth = 3; g.strokeRect(32,32,192,192);
    } else if (type === "warehouse") {
      g.fillStyle = "#464b55"; g.fillRect(0,0,256,256); g.strokeStyle = "#2c3138"; g.lineWidth = 4; g.strokeRect(0,0,256,256);
      g.fillStyle = "#f59e0b"; for (let i=0;i<256;i+=48) g.fillRect(i,4,24,10);
    } else {
      g.fillStyle = "#1c222e"; g.fillRect(0,0,256,256); g.strokeStyle = "#76e63c"; g.lineWidth = 2; g.strokeRect(6,6,244,244);
      g.strokeStyle = "rgba(244,63,94,0.24)"; g.beginPath(); g.moveTo(0,128);g.lineTo(256,128);g.moveTo(128,0);g.lineTo(128,256);g.stroke();
    }
    const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tx;
  }
  const FLOOR_TEX = {};
  for (const k of ["datacenter","whitehouse","cyber","spacex","warehouse","taiwan"]) FLOOR_TEX[k] = makeFloorTex(k);

  // Upload all 8 custom 3D models (bases already stripped from 6 bosses, kept on elon_dead_bird!)
  const MODELS = {};
  function loadModels() {
    const src = window.BOSS_MODELS || {};
    for (const [key, data] of Object.entries(src)) {
      const texs = {};
      for (const [tk, uri] of Object.entries(data.textures || {})) {
        const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([40,50,60,255]));
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        const im = new Image(); im.onload = () => { gl.bindTexture(gl.TEXTURE_2D, tx); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); };
        im.src = uri; texs[tk] = tx;
      }
      const meshes = data.meshes.map(m => uploadMesh(m.p, m.n, m.c, m.uv || new Array(m.p.length/3*2).fill(0), m.i, {
        g: m.g, met: m.m, rough: m.r, em: m.e ? hex3(m.e) : null, texKey: m.t || null,
      }));
      MODELS[key] = { meshes, texs };
    }
    document.getElementById("loadStatus").textContent =
      `✓ ${Object.keys(MODELS).length} custom 3D models ready (Dario + Sinister 6 + Dead Twitter Bird)`;
  }

  let curVP = M4.ident();
  function bindMesh(m) {
    gl.bindBuffer(gl.ARRAY_BUFFER, m.pos); gl.enableVertexAttribArray(LOC.aPos); gl.vertexAttribPointer(LOC.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.nor); gl.enableVertexAttribArray(LOC.aNorm); gl.vertexAttribPointer(LOC.aNorm, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.col); gl.enableVertexAttribArray(LOC.aCol); gl.vertexAttribPointer(LOC.aCol, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.uv);  gl.enableVertexAttribArray(LOC.aUv);  gl.vertexAttribPointer(LOC.aUv, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.idx);
  }
  function drawPrim(mesh, mdl, colHex, opts={}) {
    bindMesh(mesh);
    gl.uniformMatrix4fv(LOC.uModel, false, mdl);
    gl.uniformMatrix4fv(LOC.uMVP, false, M4.mul(curVP, mdl));
    gl.uniform1f(LOC.uMetallic, opts.met ?? 0.15);
    gl.uniform1f(LOC.uRoughness, opts.rough ?? 0.55);
    gl.uniform1f(LOC.uHitFlash, opts.flash ?? 0);
    if (opts.tex) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, opts.tex);
      gl.uniform1i(LOC.uTex, 0); gl.uniform1i(LOC.uUseTex, 1); gl.uniform1i(LOC.uOverrideCol, 0);
      gl.uniform2f(LOC.uUvScale, opts.uvS||1, opts.uvS||1);
    } else {
      const c = typeof colHex === "string" ? hex3(colHex) : colHex;
      gl.uniform1i(LOC.uUseTex, 0); gl.uniform1i(LOC.uOverrideCol, 1);
      gl.uniform3f(LOC.uColorMult, c[0], c[1], c[2]); gl.uniform2f(LOC.uUvScale, 1, 1);
    }
    if (opts.em) {
      const ec = typeof opts.em === "string" ? hex3(opts.em) : opts.em;
      gl.uniform3f(LOC.uEmissive, ec[0], ec[1], ec[2]); gl.uniform1f(LOC.uEmissiveStr, opts.emStr ?? 1.0);
    } else gl.uniform1f(LOC.uEmissiveStr, 0);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }
  function drawCustomModel(key, x, y, z, yaw, scale, flash=0, bob=0, rotZ=0) {
    const bm = MODELS[key]; if (!bm) return;
    const mdl = M4.trs(x, y + bob, z, 0, yaw, rotZ, scale, scale, scale);
    gl.uniformMatrix4fv(LOC.uModel, false, mdl);
    gl.uniformMatrix4fv(LOC.uMVP, false, M4.mul(curVP, mdl));
    gl.uniform1f(LOC.uHitFlash, flash);
    gl.uniform2f(LOC.uUvScale, 1, 1); gl.uniform1i(LOC.uOverrideCol, 0);
    for (const m of bm.meshes) {
      bindMesh(m);
      gl.uniform1f(LOC.uMetallic, m.met); gl.uniform1f(LOC.uRoughness, m.rough);
      if (m.texKey && bm.texs[m.texKey]) {
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, bm.texs[m.texKey]);
        gl.uniform1i(LOC.uTex, 0); gl.uniform1i(LOC.uUseTex, 1);
      } else gl.uniform1i(LOC.uUseTex, 0);
      if (m.em) { gl.uniform3f(LOC.uEmissive, m.em[0], m.em[1], m.em[2]); gl.uniform1f(LOC.uEmissiveStr, 0.72); }
      else gl.uniform1f(LOC.uEmissiveStr, 0);
      gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
    }
  }

  // -------------------------------------------------------------------------
  // Game State
  // -------------------------------------------------------------------------
  const game = {
    mode: "briefing", // briefing | missions | playing | sky | inv | paused | end
    slideIdx: 0, typeChars: 0, typeTimer: 0,
    levelIdx: 0, score: 0, kills: 0,
    completed: new Set(), trophies: new Set(),
    player: {
      x: 0, y: 0, z: 38, vy: 0, yaw: 0, pitch: 0, onGround: true,
      crouching: false, eyeH: 1.72, scoped: false,
      hp: 100, maxHp: 100, tokens: 600, maxTokens: 600,
      medkits: 3, batteries: 2, shields: 2, shieldTimer: 0,
      weapon: 0, owned: [true,true,true,true,true,true],
      fireCd: 0, recoil: 0, muzzle: 0, bobT: 0,
    },
    doorOpen: false,
    objectives: [],  // 3 glowing nodes / switches / chandelier locks!
    biden: null,     // White House Side Quest!
    boss: null,
    deathStatue: null,
    shockwaves: [],  // Boss ground shockwave rings (jump over with SPACE!)
    goons: [], props: [], projectiles: [], particles: [], pickups: [], beams: [], dmgPops: [],
    ambientFlyers: [], // Flying Tesla cars / outdoor Starships / UFO ambiance!
    sky: { t: 0, duration: 11.5, rings: [], ringCount: 0, drones: [], nextLevel: 1, clouds: [], px: 0, py: 0 },
    hitMarkerT: 0, dmgVig: 0, flashT: 0, shakeT: 0, toastT: 0, spawnTimer: 0, time: 0,
    keys: {}, mouseDown: false, draggingLook: false, lastMouse: [0,0], pointerLocked: false,
    fpsAcc: 0, fpsCnt: 0, fpsVal: 60, nearInteract: null,
  };

  function showToast(t, d=2.2) {
    const el = document.getElementById("centerToast");
    el.textContent = t; el.style.opacity = "1"; game.toastT = d;
  }
  function addDmgPop(x, y, z, val, col="#ffe169") {
    game.dmgPops.push({ x, y, z, val: String(val), col, t: 0.78 });
  }
  function spawnBurst(x, y, z, col, count=14, speed=8) {
    for (let i=0;i<count;i++) {
      game.particles.push({ x, y, z, vx: rand(-1,1)*speed, vy: rand(0.2,1.3)*speed, vz: rand(-1,1)*speed, col, sz: rand(0.14,0.34), life: rand(0.32,0.68), maxLife: 0.68 });
    }
  }

  // -------------------------------------------------------------------------
  // Typewriter Briefing Controller
  // -------------------------------------------------------------------------
  function startBriefing() {
    game.mode = "briefing";
    game.slideIdx = 0; game.typeChars = 0;
    document.getElementById("briefingScreen").classList.remove("hidden");
    document.getElementById("missionModal").classList.add("hidden");
    document.getElementById("hud").classList.add("hidden");
    document.getElementById("crosshairWrap").classList.add("hidden");
    document.getElementById("scopeOverlay").classList.add("hidden");
    document.getElementById("skyHud").classList.add("hidden");
    updateBriefingUI();
  }
  function updateBriefingUI() {
    document.getElementById("slideDots").textContent = `${game.slideIdx + 1} / ${BRIEFING_SLIDES.length}`;
    document.getElementById("btnNextSlide").textContent =
      game.slideIdx < BRIEFING_SLIDES.length - 1 ? "Next ▸" : "▶ Start Mission 1";
  }

  // -------------------------------------------------------------------------
  // Massive 3-Zone Level Builder + Puzzles + Joe Biden Side Quest!
  // -------------------------------------------------------------------------
  function buildLevel(idx) {
    const lv = LEVELS[idx];
    game.levelIdx = idx;
    game.props = []; game.goons = []; game.projectiles = []; game.particles = [];
    game.pickups = []; game.beams = []; game.dmgPops = []; game.shockwaves = [];
    game.ambientFlyers = []; game.objectives = []; game.biden = null; game.deathStatue = null;
    game.doorOpen = false; game.spawnTimer = 2.6;

    const p = game.player;
    p.x = 0; p.y = 0; p.z = lv.halfL - 6; p.vy = 0; p.yaw = 0; p.pitch = 0; p.onGround = true;
    p.crouching = false; p.scoped = false; p.hp = Math.max(p.hp, 85); p.tokens = Math.max(p.tokens, 360);

    // Spawn Boss waiting deep in Zone 3 Sanctum!
    game.boss = {
      key: lv.bossKey, name: lv.bossName, sub: lv.bossSub,
      x: 0, y: 0, z: -lv.halfL + 13, yaw: 0,
      hp: lv.bossHp, maxHp: lv.bossHp, scale: lv.bossScale, color: lv.bossColor,
      flash: 0, atkTimer: 2.0, shockTimer: 6.5, strafeDir: 1, enraged: false,
      active: false, onDeathSwap: lv.onDeathSwap || null,
    };

    // Place 3 Interactive Objective Nodes in Zones 1 & 2 (unlocks the Blast Door!)
    if (lv.sideQuestBiden) {
      // WHITE HOUSE: Golden Chandelier Cage holding JOE BIDEN in Zone 2!
      game.biden = { x: 0, y: 7.4, z: 6, saved: false, dropY: 7.4, celebration: 0 };
      const lockPos = [[-2.4, 9.6, 6], [2.4, 9.6, 6], [0, 10.6, 6]];
      for (let i=0;i<3;i++) {
        game.objectives.push({ id: i, x: lockPos[i][0], y: lockPos[i][1], z: lockPos[i][2], r: 1.0, hp: 40, done: false, col: "#fbbf24", kind: "chain_lock" });
      }
      // Also a ground pulley terminal for pressing [E] right below in case player wants!
      game.props.push({ x: 0, y: 0.9, z: 12, w: 1.4, h: 1.8, d: 1.2, col: "#e5b842", met: 0.85, solid: true, kind: "pulley" });
    } else {
      const nodeCoords = [[-13, 24], [13, 10], [0, -4]];
      for (let i=0;i<3;i++) {
        game.objectives.push({ id: i, x: nodeCoords[i][0], y: 1.8, z: nodeCoords[i][1], r: 1.4, hp: 70, done: false, col: lv.accentColor, kind: "node" });
      }
    }

    // Build Rich Multi-Zone Environment Landmarks!
    const W = lv.halfW, L = lv.halfL;
    if (lv.floorType === "datacenter") {
      for (const sx of [-15, -7, 7, 15]) {
        for (const sz of [30, 18, 4, -24, -36]) {
          game.props.push({ x: sx, y: 2.8, z: sz, w: 2.6, h: 5.6, d: 4.2, col: "#141d26", met: 0.6, solid: true });
          game.props.push({ x: sx, y: 4.2, z: sz+2.14, w: 1.9, h: 0.25, d: 0.1, col: "#10b981", em: "#10b981", solid: false });
          game.props.push({ x: sx, y: 2.8, z: sz+2.14, w: 1.9, h: 0.25, d: 0.1, col: "#38bdf8", em: "#38bdf8", solid: false });
        }
      }
      game.props.push({ x: 0, y: 10.5, z: -26, w: 9, h: 0.5, d: 0.5, col: "#10b981", em: "#10b981", solid: false, kind: "torus" });
    } else if (lv.floorType === "whitehouse") {
      game.props.push({ x: 0, y: 0.04, z: 0, w: 6.4, h: 0.08, d: L*1.92, col: "#9f1239", solid: false });
      for (const sx of [-13, -6.5, 6.5, 13]) {
        for (const sz of [32, 18, 4, -24, -36]) {
          game.props.push({ x: sx, y: 4.4, z: sz, w: 1.9, h: 8.8, d: 1.9, col: "#ede9e0", met: 0.08, solid: true, kind: "cyl" });
          game.props.push({ x: sx, y: 8.9, z: sz, w: 2.5, h: 0.5, d: 2.5, col: "#e5b842", met: 0.85, solid: false });
        }
      }
    } else if (lv.floorType === "cyber") {
      for (let i=0;i<10;i++) {
        const sx = (i%2===0?-1:1) * 14, sz = 34 - Math.floor(i/2)*17;
        game.props.push({ x: sx, y: 3.6, z: sz, w: 2.4, h: 7.2, d: 2.4, col: "#142238", met: 0.75, solid: true });
        game.props.push({ x: sx, y: 7.3, z: sz, w: 2.6, h: 0.3, d: 2.6, col: "#22d3ee", em: "#22d3ee", solid: false });
      }
      // Giant floating UFO saucer ambiance!
      for (let i=0;i<3;i++) game.ambientFlyers.push({ kind: "ufo", ang: i*2.1, r: 24, y: 18+i*3, spd: 0.45+i*0.1 });
      game.props.push({ x: 0, y: 11.5, z: -26, w: 9, h: 0.45, d: 0.45, col: "#22d3ee", em: "#22d3ee", solid: false, kind: "torus", spin: true });
    } else if (lv.floorType === "spacex") {
      // MASSIVE SpaceX Starship Hangar + 3 huge chrome Starships OUTSIDE!!
      for (const sx of [-18, 18]) {
        for (const sz of [28, 6, -28]) {
          game.props.push({ x: sx, y: 5.5, z: sz, w: 3.0, h: 11, d: 3.0, col: "#334155", met: 0.75, solid: true });
        }
      }
      // Gold Dogecoin supply crates for tactical cover
      for (const [cx, cz] of [[-8,22],[8,16],[-9,0],[9,-2],[-10,-26],[10,-26]]) {
        game.props.push({ x: cx, y: 1.4, z: cz, w: 2.6, h: 2.8, d: 2.6, col: "#d9a633", met: 0.85, solid: true });
      }
      // Giant parked chrome Starships OUTSIDE the hangar!
      for (const [rx, rz, rs] of [[-34,-28,1.0], [34,-34,1.2], [0,-68,1.45]]) {
        game.props.push({ x: rx, y: 12*rs, z: rz, w: 5.2*rs, h: 24*rs, d: 5.2*rs, col: "#dce4ee", met: 0.94, solid: false, kind: "cyl" });
        game.props.push({ x: rx, y: 25*rs, z: rz, w: 5.0*rs, h: 5.0*rs, d: 5.0*rs, col: "#cbd5e1", met: 0.94, solid: false, kind: "sphere" });
      }
      // Giant Earth & Moon overhead!
      game.props.push({ x: -24, y: 28, z: -72, w: 26, h: 26, d: 26, col: "#2563eb", em: "#38bdf8", emStr: 0.48, solid: false, kind: "sphere" });
      game.props.push({ x: 28, y: 22, z: -68, w: 12, h: 12, d: 12, col: "#cbd5e1", em: "#94a3b8", emStr: 0.25, solid: false, kind: "sphere" });
      // AI-controlled Flying Tesla Cars cruising overhead!!
      for (let i=0;i<4;i++) game.ambientFlyers.push({ kind: "tesla", ang: i*1.57, r: 22, y: 11+i*2.2, spd: 0.65+i*0.08 });
    } else if (lv.floorType === "warehouse") {
      // Mega Amazon Fulfillment Warehouse Box Aisles!
      for (const sx of [-16, -8, 8, 16]) {
        for (const sz of [28, 12, -2, -26, -36]) {
          game.props.push({ x: sx, y: 3.6, z: sz, w: 2.8, h: 7.2, d: 4.8, col: "#8c6239", solid: true });
          game.props.push({ x: sx, y: 4.6, z: sz, w: 3.0, h: 0.25, d: 5.0, col: "#f59e0b", solid: false });
          game.props.push({ x: sx, y: 2.2, z: sz, w: 3.0, h: 0.25, d: 5.0, col: "#39ff14", em: "#39ff14", emStr: 0.45, solid: false });
        }
      }
    } else if (lv.floorType === "taiwan") {
      // Rooftop VIP Deck overlooking Taipei 101 & misty Taiwan mountains!
      for (const [cx, cz] of [[-12,24],[12,18],[-12,2],[12,-2],[-11,-26],[11,-26]]) {
        game.props.push({ x: cx, y: 1.6, z: cz, w: 3.0, h: 3.2, d: 2.4, col: "#242c38", met: 0.65, solid: true });
        game.props.push({ x: cx, y: 3.25, z: cz, w: 2.6, h: 0.18, d: 0.25, col: "#76e63c", em: "#76e63c", solid: false });
      }
      for (let tier=0;tier<7;tier++) {
        game.props.push({ x: -32, y: tier*6+3, z: -72, w: 9-tier*0.5, h: 5.4, d: 9-tier*0.5, col: "#163042", em: "#38bdf8", emStr: 0.34, solid: false });
      }
      game.props.push({ x: -32, y: 46, z: -72, w: 0.7, h: 11, d: 0.7, col: "#76e63c", em: "#76e63c", solid: false });
      for (const [mx, mz, mr, mh] of [[28,-74,30,22],[4,-82,36,18],[-56,-76,32,20]]) {
        game.props.push({ x: mx, y: mh*0.2, z: mz, w: mr, h: mh, d: mr*0.7, col: "#221a30", solid: false, kind: "sphere" });
      }
      game.props.push({ x: 0, y: 10.5, z: -26, w: 8, h: 0.4, d: 0.4, col: "#f43f5e", em: "#f43f5e", solid: false, kind: "torus" });
    }

    // Spawn 5 initial goons across Zones 1 & 2!
    for (let i=0;i<5;i++) spawnGoon(lv, [rand(-14, 14), rand(-4, 24)]);
    // Helpful field pickups
    game.pickups.push({ x: -10, y: 0.8, z: 32, kind: "token", val: 160 });
    game.pickups.push({ x: 10, y: 0.8, z: 32, kind: "medkit", val: 1 });
    game.pickups.push({ x: -10, y: 0.8, z: -20, kind: "medkit", val: 1 });
    game.pickups.push({ x: 10, y: 0.8, z: -20, kind: "token", val: 180 });

    game.mode = "playing";
    hideModals();
    document.getElementById("hud").classList.remove("hidden");
    document.getElementById("crosshairWrap").classList.remove("hidden");
    document.getElementById("bossBarWrap").classList.add("hidden");
    document.getElementById("lvlTitle").textContent = `${lv.code}: ${lv.title}`;
    document.getElementById("bossName").textContent = lv.bossName;
    document.getElementById("bossSub").textContent = lv.bossSub;
    renderWeaponBar();
    showToast(`${lv.code} — ${lv.puzzleVerb}`, 2.6);
  }

  // -------------------------------------------------------------------------
  // Goons
  // -------------------------------------------------------------------------
  const GOON_STATS = {
    biped_bot:      { hp: 95,  spd: 4.2, fly: 0,   col: "#64748b", dmg: 12, r: 0.90 },
    ram_drone:      { hp: 62,  spd: 5.8, fly: 2.8, col: "#10b981", dmg: 10, r: 0.78 },
    server_bot:     { hp: 125, spd: 3.3, fly: 0,   col: "#1e293b", dmg: 14, r: 1.00 },
    turret_ram:     { hp: 95,  spd: 0,   fly: 0,   col: "#38bdf8", dmg: 12, r: 0.90 },
    fbi_agent:      { hp: 95,  spd: 4.4, fly: 0,   col: "#1e293b", dmg: 12, r: 0.85 },
    jd_vance:       { hp: 155, spd: 4.6, fly: 0,   col: "#1d4ed8", dmg: 14, r: 0.95 },
    stormy_daniels: { hp: 85,  spd: 5.0, fly: 0,   col: "#e11d48", dmg: 11, r: 0.82 },
    cyber_robot:    { hp: 110, spd: 4.5, fly: 0,   col: "#cbd5e1", dmg: 13, r: 0.92 },
    lizard_zuck:    { hp: 95,  spd: 6.4, fly: 0,   col: "#22c55e", dmg: 15, r: 0.85 },
    ufo_saucer:     { hp: 135, spd: 4.8, fly: 6.2, col: "#38bdf8", dmg: 14, r: 1.45 },
    alien_grey:     { hp: 78,  spd: 5.2, fly: 0,   col: "#6ee7b7", dmg: 12, r: 0.80 },
    tesla_car:      { hp: 140, spd: 7.4, fly: 4.5, col: "#e2e8f0", dmg: 15, r: 1.55 },
    baby_bot:       { hp: 62,  spd: 5.5, fly: 0,   col: "#93c5fd", dmg: 9,  r: 0.72 },
    optimus_bot:    { hp: 120, spd: 4.6, fly: 0,   col: "#f1f5f9", dmg: 14, r: 0.92 },
    x_star:         { hp: 58,  spd: 8.0, fly: 2.4, col: "#e2e8f0", dmg: 13, r: 0.80 },
    prime_van:      { hp: 165, spd: 6.6, fly: 0,   col: "#0284c7", dmg: 18, r: 1.55 },
    flying_book:    { hp: 58,  spd: 5.8, fly: 2.8, col: "#b45309", dmg: 10, r: 0.78 },
    krypto_drone:   { hp: 82,  spd: 5.2, fly: 2.5, col: "#39ff14", dmg: 13, r: 0.85 },
    amazon_bot:     { hp: 115, spd: 4.5, fly: 0,   col: "#f59e0b", dmg: 13, r: 0.92 },
    glam_woman:     { hp: 88,  spd: 4.9, fly: 0,   col: "#fb7185", dmg: 11, r: 0.82 },
    secret_spy:     { hp: 118, spd: 5.1, fly: 0,   col: "#334155", dmg: 14, r: 0.88 },
    rtx_drone:      { hp: 96,  spd: 5.8, fly: 2.8, col: "#76e63c", dmg: 13, r: 0.95 },
  };

  function spawnGoon(lv, forcePos=null) {
    if (game.goons.length >= 12) return;
    const type = lv.goonTypes[Math.floor(Math.random() * lv.goonTypes.length)];
    const st = GOON_STATS[type];
    let x = forcePos ? forcePos[0] : rand(-lv.halfW*0.72, lv.halfW*0.72);
    let z = forcePos ? forcePos[1] : (game.doorOpen ? rand(-lv.halfL+10, lv.doorZ-4) : rand(lv.doorZ+8, lv.halfL-12));
    if (Math.hypot(x-game.player.x, z-game.player.z) < 8) x = -x;
    game.goons.push({ type, x, y: st.fly, z, hp: st.hp, maxHp: st.hp, spd: st.spd, fly: st.fly, col: st.col, dmg: st.dmg, r: st.r, atkCd: rand(1.1,2.4), flash: 0, phase: rand(0,6.28), variant: Math.floor(Math.random()*3) });
  }

  // -------------------------------------------------------------------------
  // Sky Transit
  // -------------------------------------------------------------------------
  function startSkyTransit(nextLvlIdx) {
    game.mode = "sky"; game.player.scoped = false;
    game.sky = { t: 0, duration: 11.5, nextLevel: nextLvlIdx, rings: [], ringCount: 0, drones: [], clouds: [], px: 0, py: 0 };
    game.projectiles = []; game.particles = [];
    for (let i=0;i<6;i++) game.sky.rings.push({ x: rand(-9,9), y: rand(-4,5), z: -38 - i*32, hit: false });
    for (let i=0;i<9;i++) game.sky.drones.push({ x: rand(-11,11), y: rand(-4,5), z: -28 - i*22, hp: 45, flash: 0, atkCd: rand(1.4,2.6) });
    for (let i=0;i<24;i++) game.sky.clouds.push({ x: rand(-36,36), y: rand(-12,12), z: rand(-10,-140), s: rand(4,9) });
    game.player.x=0; game.player.y=0; game.player.z=0; game.player.yaw=0; game.player.pitch=0;
    hideModals();
    document.getElementById("hud").classList.remove("hidden");
    document.getElementById("crosshairWrap").classList.remove("hidden");
    document.getElementById("bossBarWrap").classList.add("hidden");
    document.getElementById("skyHud").classList.remove("hidden");
    document.getElementById("lvlTitle").textContent = "THE SKY • STEALTH JETPACK";
    showToast("✈ SKY TRANSIT — BLAST AI INTERCEPTORS!", 2.2);
  }

  // -------------------------------------------------------------------------
  // Objectives / Puzzle Door / Biden Side Quest
  // -------------------------------------------------------------------------
  function completeObjective(obj) {
    if (obj.done) return;
    obj.done = true;
    SFX.hack();
    spawnBurst(obj.x, obj.y, obj.z, obj.col, 18, 9);
    const rem = game.objectives.filter(o => !o.done).length;
    if (rem > 0) {
      showToast(`NODE DOWN! ${rem} LEFT TO OPEN BLAST DOOR`, 1.8);
    } else {
      game.doorOpen = true;
      SFX.fanfare();
      if (game.biden) {
        game.biden.saved = true;
        game.trophies.add("JOE BIDEN SAVED");
        game.player.hp = Math.min(game.player.maxHp, game.player.hp + 80);
        game.player.tokens = Math.min(game.player.maxTokens, game.player.tokens + 250);
        game.player.medkits++;
        game.score += 500;
        showToast("★ \"C'MON, MAN! THANKS, JACK!\" (+80 HP, +250 TOKENS) • DOOR OPEN!", 3.6);
      } else {
        showToast("✓ SECURITY BYPASSED — BOSS CHAMBER UNLOCKED!", 2.8);
      }
      document.getElementById("bossBarWrap").classList.remove("hidden");
      if (game.boss) game.boss.active = true;
    }
  }

  // -------------------------------------------------------------------------
  // Firing, Scope, Drop, Damage
  // -------------------------------------------------------------------------
  function getAimDir() {
    const p = game.player, cp = Math.cos(p.pitch);
    return [-Math.sin(p.yaw)*cp, Math.sin(p.pitch), -Math.cos(p.yaw)*cp];
  }
  function toggleScope() {
    if (game.mode !== "playing" && game.mode !== "sky") return;
    if (game.player.weapon !== 5) {
      if (game.player.scoped) game.player.scoped = false;
      else return;
    } else game.player.scoped = !game.player.scoped;
    document.getElementById("scopeOverlay").classList.toggle("hidden", !game.player.scoped);
    document.getElementById("crosshairWrap").classList.toggle("hidden", game.player.scoped);
  }
  function fireWeapon() {
    const p = game.player, w = WEAPON_DEFS[p.weapon];
    if (!p.owned[p.weapon] || p.fireCd > 0) return;
    if (p.tokens < w.cost) {
      if (p.weapon !== 0) { p.weapon = 0; p.scoped = false; document.getElementById("scopeOverlay").classList.add("hidden"); renderWeaponBar(); showToast("⚠ RATE LIMITED! SWITCHED TO BLASTER", 1.3); }
      return;
    }
    p.tokens = Math.max(0, p.tokens - w.cost);
    p.fireCd = w.cd; p.recoil = w.sniper ? 1.4 : 1.0; p.muzzle = 0.08;
    SFX.fire(w.id);

    const eye = [p.x, p.y + (game.mode==="sky" ? 0 : p.eyeH), p.z];
    const dir = getAimDir();

    if (w.rail) {
      const len = 115;
      game.beams.push({ x0: eye[0]+dir[0]*0.6, y0: eye[1]-0.1+dir[1]*0.6, z0: eye[2]+dir[2]*0.6, x1: eye[0]+dir[0]*len, y1: eye[1]+dir[1]*len, z1: eye[2]+dir[2]*len, col: w.color, life: w.sniper?0.26:0.22 });
      const check = (tx, ty, tz, rad, fn) => {
        const vx=tx-eye[0], vy=ty-eye[1], vz=tz-eye[2], pr=vx*dir[0]+vy*dir[1]+vz*dir[2];
        if (pr < 0 || pr > len) return;
        if (Math.hypot(vx-dir[0]*pr, vy-dir[1]*pr, vz-dir[2]*pr) <= rad) fn();
      };
      if (game.mode === "sky") {
        for (const dr of game.sky.drones) check(dr.x, dr.y, dr.z, 2.0, () => damageSkyDrone(dr, w.dmg));
      } else {
        for (const ob of game.objectives) if (!ob.done) check(ob.x, ob.y, ob.z, ob.r+0.7, () => completeObjective(ob));
        for (const g of [...game.goons]) check(g.x, g.y+1.1, g.z, g.r+0.8, () => damageGoon(g, w.dmg));
        if (game.boss && (game.doorOpen || game.boss.active)) check(game.boss.x, game.boss.y+2.5, game.boss.z, 2.6, () => damageBoss(w.dmg));
      }
      return;
    }

    for (let i=0;i<w.pellets;i++) {
      const sp = p.crouching ? w.spread * 0.55 : w.spread;
      const dx=dir[0]+rand(-sp,sp), dy=dir[1]+rand(-sp,sp), dz=dir[2]+rand(-sp,sp);
      const l = Math.hypot(dx,dy,dz)||1;
      game.projectiles.push({ fromPlayer: true, x: eye[0]+dx/l*0.85, y: eye[1]-0.1+dy/l*0.85, z: eye[2]+dz/l*0.85,
                              vx: dx/l*w.speed, vy: dy/l*w.speed+(w.grenade?4.5:0), vz: dz/l*w.speed,
                              dmg: w.dmg, col: w.color, r: w.grenade?0.36:0.18, grenade: !!w.grenade, bounced: false, life: w.grenade?3.0:2.2 });
    }
  }

  function dropActiveWeapon() {
    if (game.mode !== "playing") return;
    const p = game.player;
    if (p.weapon === 0 || !p.owned[p.weapon]) { showToast("CANNOT DROP PRIMARY BLASTER", 1.1); return; }
    const w = WEAPON_DEFS[p.weapon];
    p.owned[p.weapon] = false; p.scoped = false; document.getElementById("scopeOverlay").classList.add("hidden");
    const d = getAimDir();
    game.pickups.push({ x: p.x+d[0]*3.0, y: 0.75, z: p.z+d[2]*3.0, kind: "weapon", weaponId: w.id, col: w.color });
    p.weapon = Math.max(0, p.owned.findIndex(o=>o)); renderWeaponBar();
    showToast(`DROPPED ${w.name.toUpperCase()}`, 1.4);
  }

  function damageGoon(g, dmg) {
    if (g.hp <= 0) return;
    g.hp -= dmg; g.flash = 0.16; game.hitMarkerT = 0.14; SFX.hit();
    addDmgPop(g.x, g.y + 2.0, g.z, Math.round(dmg), "#fef08a");
    if (g.hp <= 0) {
      SFX.boom(); spawnBurst(g.x, g.y+1.0, g.z, g.col, 16, 9);
      game.score += 120; game.kills++;
      const r = Math.random();
      if (r < 0.14) game.pickups.push({ x: g.x, y: 0.75, z: g.z, kind: "medkit", val: 1 });
      else if (r < 0.24) game.pickups.push({ x: g.x, y: 0.75, z: g.z, kind: "battery", val: 1 });
      else game.pickups.push({ x: g.x, y: 0.75, z: g.z, kind: "token", val: 85 });
      game.goons = game.goons.filter(x=>x!==g);
    }
  }
  function damageSkyDrone(dr, dmg) {
    if (dr.hp <= 0) return;
    dr.hp -= dmg; dr.flash = 0.16; game.hitMarkerT = 0.14; SFX.hit();
    if (dr.hp <= 0) { SFX.boom(); spawnBurst(dr.x, dr.y, dr.z, "#38bdf8", 14, 9); game.score+=140; game.kills++; game.player.tokens=Math.min(game.player.maxTokens,game.player.tokens+40); }
  }
  function damageBoss(dmg) {
    const b = game.boss; if (!b || b.hp <= 0) return;
    b.hp -= dmg; b.flash = 0.14; game.hitMarkerT = 0.16; SFX.hit();
    addDmgPop(b.x+rand(-0.8,0.8), b.y+3.8, b.z, Math.round(dmg), "#fb7185");
    if (!b.enraged && b.hp < b.maxHp * 0.5) {
      b.enraged = true;
      SFX.boom();
      showToast(`⚠ ${b.name} ENRAGED — PHASE 2!`, 2.4);
      spawnBurst(b.x, b.y+2.2, b.z, b.color, 34, 12);
    }
    if (b.hp <= 0) {
      b.hp = 0; SFX.fanfare(); SFX.boom();
      spawnBurst(b.x, b.y+2.2, b.z, b.color, 52, 16);
      game.flashT = 0.7; game.score += 1500; game.kills++;
      game.completed.add(game.levelIdx); game.trophies.add(LEVELS[game.levelIdx].bossName);
      if (b.onDeathSwap) {
        game.deathStatue = { key: b.onDeathSwap, x: b.x, y: 0.0, z: b.z, yaw: b.yaw, scale: 2.35 };
        showToast("💀 ELON DEFEATED → TURNED INTO DEAD TWITTER BIRD!", 3.6);
      } else showToast(`★ ${b.name} NEUTRALIZED!`, 2.6);
      const di = game.levelIdx;
      game.boss = null; game.goons = []; game.projectiles = []; game.shockwaves = [];
      setTimeout(() => {
        if (game.mode !== "playing") return;
        if (di < LEVELS.length - 1) startSkyTransit(di + 1);
        else openEndModal("VICTORY!", "GLOBAL TOKENS SAVED", "C.L.A.U.D.E. has defeated all 6 Mutant Sinister Titans! No more Rate Limits!", true);
      }, b.onDeathSwap ? 4000 : 2300);
    }
  }
  function hurtPlayer(rawDmg) {
    if (game.mode !== "playing" && game.mode !== "sky") return;
    let dmg = rawDmg;
    if (game.player.crouching) dmg *= 0.80;
    if (game.player.shieldTimer > 0) dmg *= 0.45;
    game.player.hp = Math.max(0, game.player.hp - dmg);
    game.dmgVig = 0.88; game.shakeT = 0.22; SFX.hurt();
    if (game.player.hp <= 0) openEndModal("AGENT DOWN", "RATE LIMITED!", "The Mutant Sinister 6 overwhelmed your defenses. Regroup at C.L.A.U.D.E. HQ!", false);
  }
  function explodeGrenade(x, y, z, dmg) {
    SFX.boom(); spawnBurst(x,y,z,"#a855f7",30,13); spawnBurst(x,y,z,"#38bdf8",16,9);
    const R = 7.8;
    if (game.mode === "sky") { for (const dr of game.sky.drones) if (Math.hypot(dr.x-x,dr.y-y,dr.z-z)<R) damageSkyDrone(dr,dmg); return; }
    for (const ob of game.objectives) if (!ob.done && Math.hypot(ob.x-x,ob.y-y,ob.z-z)<R) completeObjective(ob);
    for (const g of [...game.goons]) { const d=Math.hypot(g.x-x,g.y+0.8-y,g.z-z); if (d<R) damageGoon(g, dmg*(1-d/(R*1.4))); }
    if (game.boss && game.doorOpen) { const d=Math.hypot(game.boss.x-x,game.boss.y+2-y,game.boss.z-z); if (d<R+2.2) damageBoss(dmg*(1-d/(R*1.9))); }
  }

  function resolveWorld(ent, rad, isPlayer=false) {
    const lv = LEVELS[game.levelIdx];
    ent.x = clamp(ent.x, -lv.halfW + rad, lv.halfW - rad);
    ent.z = clamp(ent.z, -lv.halfL + rad, lv.halfL - rad);
    // Locked Blast Door barrier at z = lv.doorZ until all 3 objectives complete!
    if (!game.doorOpen && isPlayer && ent.z < lv.doorZ + rad + 0.6) {
      ent.z = lv.doorZ + rad + 0.6;
    }
    for (const pr of game.props) {
      if (!pr.solid) continue;
      const hx=pr.w*0.5+rad, hz=pr.d*0.5+rad, dx=ent.x-pr.x, dz=ent.z-pr.z;
      if (Math.abs(dx)<hx && Math.abs(dz)<hz) {
        if (hx-Math.abs(dx) < hz-Math.abs(dz)) ent.x = pr.x + Math.sign(dx||1)*hx;
        else ent.z = pr.z + Math.sign(dz||1)*hz;
      }
    }
  }

  // -------------------------------------------------------------------------
  // Update Loop
  // -------------------------------------------------------------------------
  function update(dt) {
    game.time += dt;
    game.fpsAcc += dt; game.fpsCnt++;
    if (game.fpsAcc >= 0.4) { game.fpsVal = Math.round(game.fpsCnt/game.fpsAcc); game.fpsAcc = 0; game.fpsCnt = 0; }

    // Briefing typewriter
    if (game.mode === "briefing") {
      const full = BRIEFING_SLIDES[game.slideIdx];
      if (game.typeChars < full.length) {
        game.typeTimer += dt;
        while (game.typeTimer > 0.016 && game.typeChars < full.length) { game.typeTimer -= 0.016; game.typeChars++; }
        document.getElementById("dialogueText").textContent = full.slice(0, game.typeChars);
      }
      return;
    }

    if (game.toastT > 0) { game.toastT -= dt; if (game.toastT <= 0) document.getElementById("centerToast").style.opacity = "0"; }
    game.hitMarkerT = Math.max(0, game.hitMarkerT - dt);
    game.dmgVig = Math.max(0, game.dmgVig - dt * 2.2);
    game.flashT = Math.max(0, game.flashT - dt * 2.2);
    game.shakeT = Math.max(0, game.shakeT - dt * 1.8);

    const p = game.player;
    if (game.mode === "playing" || game.mode === "sky") {
      p.tokens = Math.min(p.maxTokens, p.tokens + dt * 16);
      p.fireCd = Math.max(0, p.fireCd - dt);
      p.recoil = Math.max(0, p.recoil - dt * 5.0);
      p.muzzle = Math.max(0, p.muzzle - dt);
      p.shieldTimer = Math.max(0, p.shieldTimer - dt);
    }

    if (game.mode === "sky") { updateSky(dt); return; }
    if (game.mode !== "playing") return;

    // Arrow key look fallback
    if (game.keys.ArrowLeft) p.yaw += 2.2*dt;
    if (game.keys.ArrowRight) p.yaw -= 2.2*dt;
    if (game.keys.ArrowUp) p.pitch = clamp(p.pitch+1.5*dt, -1.1, 1.1);
    if (game.keys.ArrowDown) p.pitch = clamp(p.pitch-1.5*dt, -1.1, 1.1);

    // Shift = Crouch! Ctrl = Sprint!
    p.crouching = !!(game.keys.ShiftLeft || game.keys.ShiftRight);
    const sprinting = !p.crouching && !!(game.keys.ControlLeft || game.keys.ControlRight);
    const spd = p.crouching ? 5.6 : (sprinting ? 18.0 : 11.2);
    const goalEye = p.crouching ? 0.98 : 1.72;
    p.eyeH += (goalEye - p.eyeH) * Math.min(1, dt * 12);

    let mx=0, mz=0;
    const fx=-Math.sin(p.yaw), fz=-Math.cos(p.yaw), rx=Math.cos(p.yaw), rz=-Math.sin(p.yaw);
    if (game.keys.KeyW) { mx+=fx; mz+=fz; } if (game.keys.KeyS) { mx-=fx; mz-=fz; }
    if (game.keys.KeyD) { mx+=rx; mz+=rz; } if (game.keys.KeyA) { mx-=rx; mz-=rz; }
    const ml = Math.hypot(mx, mz);
    if (ml > 0) { p.x += mx/ml*spd*dt; p.z += mz/ml*spd*dt; if (p.onGround) p.bobT += dt*(sprinting?14:(p.crouching?6:9.5)); }

    if (game.keys.Space && p.onGround) { p.vy = 10.6; p.onGround = false; p.crouching = false; SFX.jump(); }
    p.vy -= 26.0 * dt; p.y += p.vy * dt;
    if (p.y <= 0) { p.y = 0; p.vy = 0; p.onGround = true; }
    resolveWorld(p, 0.85, true);

    if (game.mouseDown) fireWeapon();

    // Check proximity to an Objective node (or Biden pulley!) for [E] prompt
    game.nearInteract = null;
    for (const ob of game.objectives) {
      if (!ob.done && Math.hypot(ob.x-p.x, ob.z-p.z) < 4.5 && ob.y < 3.5) {
        game.nearInteract = ob; break;
      }
    }
    if (!game.nearInteract && game.biden && !game.biden.saved && Math.hypot(p.x, p.z-12) < 4.2) {
      game.nearInteract = { kind: "pulley" };
    }
    const prEl = document.getElementById("interactPrompt");
    if (game.nearInteract) {
      prEl.textContent = game.nearInteract.kind === "pulley" ? "[E] LOWER CHANDELIER LOCK" : "[E] HACK SECURITY NODE";
      prEl.classList.remove("hidden");
    } else prEl.classList.add("hidden");

    // Joe Biden lowering animation
    if (game.biden && game.biden.saved && game.biden.dropY > 0.05) {
      game.biden.dropY = Math.max(0, game.biden.dropY - dt * 3.6);
    }

    // Ambient flyers (Tesla Flying Cars & UFOs)
    for (const af of game.ambientFlyers) af.ang += af.spd * dt;

    // Boss AI (only activates once Blast Door opens OR player enters Sanctum!)
    const b = game.boss;
    const lv = LEVELS[game.levelIdx];
    if (b && game.doorOpen) {
      b.active = true;
      b.flash = Math.max(0, b.flash - dt);
      const dx=p.x-b.x, dz=p.z-b.z, dist=Math.hypot(dx,dz)||1;
      b.yaw = Math.atan2(dx, dz);
      const spdB = b.enraged ? 6.2 : 4.1;
      b.x += (-dz/dist)*b.strafeDir*spdB*dt;
      b.z += (dx/dist)*(dist>16?3.0:(dist<8?-2.4:0))*dt;
      b.z = clamp(b.z, -lv.halfL+4, lv.doorZ-3);
      b.x = clamp(b.x, -lv.halfW+4, lv.halfW-4);
      if (Math.random() < dt*0.55) b.strafeDir *= -1;

      b.atkTimer -= dt;
      if (b.atkTimer <= 0) {
        b.atkTimer = b.enraged ? rand(0.95, 1.45) : rand(1.45, 2.1);
        const baseA = Math.atan2(dx, dz);
        const fans = b.enraged ? [-0.30,-0.20,-0.10,0,0.10,0.20,0.30] : [-0.20,-0.10,0,0.10,0.20];
        for (const off of fans) {
          const a = baseA + off;
          game.projectiles.push({ fromPlayer: false, x: b.x, y: b.y+2.8, z: b.z,
            vx: Math.sin(a)*(b.enraged?26:21), vy: (p.y+1.4-(b.y+2.8))*0.45, vz: Math.cos(a)*(b.enraged?26:21),
            dmg: b.enraged ? 15 : 12, col: b.color, r: 0.36, life: 4.2 });
        }
        if (Math.random() < (b.enraged ? 0.60 : 0.42)) spawnGoon(lv, [b.x+rand(-5,5), b.z+rand(2,5)]);
      }
      // Expanding ground shockwave ring (JUMP OVER WITH SPACE!)
      b.shockTimer -= dt;
      if (b.shockTimer <= 0) {
        b.shockTimer = b.enraged ? 4.8 : 7.5;
        game.shockwaves.push({ x: b.x, z: b.z, r: 1.5, maxR: 34, spd: b.enraged?15:11, col: b.color, hit: false });
        showToast("⚡ SHOCKWAVE — JUMP [SPACE]!", 1.2);
      }
    }

    // Shockwave updates
    for (const sw of game.shockwaves) {
      sw.r += sw.spd * dt;
      const d = Math.hypot(p.x-sw.x, p.z-sw.z);
      if (!sw.hit && Math.abs(d-sw.r) < 1.2 && p.y < 0.85) { sw.hit = true; hurtPlayer(18); }
    }
    game.shockwaves = game.shockwaves.filter(s => s.r < s.maxR);

    if (game.deathStatue) game.deathStatue.yaw += dt * 0.85;

    // Periodic goon trickle
    if (b) { game.spawnTimer -= dt; if (game.spawnTimer <= 0) { spawnGoon(lv); game.spawnTimer = rand(4.5, 6.6); } }

    // Update Goons
    for (const g of game.goons) {
      g.flash = Math.max(0, g.flash - dt); g.phase += dt*3.0;
      const dx=p.x-g.x, dz=p.z-g.z, dist=Math.hypot(dx,dz)||1;
      if (g.spd > 0 && dist > 3.2 && (game.doorOpen || Math.sign(g.z-lv.doorZ) === Math.sign(p.z-lv.doorZ))) {
        g.x += dx/dist*g.spd*dt; g.z += dz/dist*g.spd*dt;
        resolveWorld(g, g.r, false);
      }
      if (g.fly > 0) g.y = g.fly + Math.sin(g.phase)*0.55;
      else if (g.type === "lizard_zuck") g.y = Math.abs(Math.sin(g.phase*1.5))*0.72;
      else g.y = 0;

      g.atkCd -= dt;
      if (dist < 2.5 && g.atkCd <= 0) { hurtPlayer(g.dmg); g.atkCd = 1.05; }
      else if (g.atkCd <= 0 && dist < 44 && (game.doorOpen || g.z > lv.doorZ)) {
        g.atkCd = rand(2.0, 3.4);
        const sp = g.type==="x_star"?22:16;
        game.projectiles.push({ fromPlayer: false, x: g.x, y: g.y+1.4, z: g.z,
          vx: dx/dist*sp, vy: (p.y+1.3-(g.y+1.4))*0.45, vz: dz/dist*sp, dmg: g.dmg*0.75, col: g.col, r: 0.24, life: 3.8 });
      }
    }

    updateProjectilesAndFx(dt, lv.halfW, lv.halfL);
  }

  function updateSky(dt) {
    const sk = game.sky, p = game.player;
    sk.t += dt;
    if (game.keys.KeyA||game.keys.ArrowLeft) sk.px-=18*dt;
    if (game.keys.KeyD||game.keys.ArrowRight) sk.px+=18*dt;
    if (game.keys.KeyW||game.keys.ArrowUp) sk.py+=14*dt;
    if (game.keys.KeyS||game.keys.ArrowDown) sk.py-=14*dt;
    sk.px=clamp(sk.px,-11,11); sk.py=clamp(sk.py,-5.5,6.5);
    p.x=sk.px; p.y=sk.py; p.z=0;
    if (game.mouseDown) fireWeapon();
    for (const c of sk.clouds) { c.z+=20*dt; if(c.z>12){c.z=-140;c.x=rand(-36,36);c.y=rand(-12,12);} }
    for (const r of sk.rings) {
      r.z+=24*dt;
      if(!r.hit && Math.abs(r.z)<2.2 && Math.hypot(r.x-p.x,r.y-p.y)<3.8){
        r.hit=true; sk.ringCount++; SFX.ring();
        p.tokens=Math.min(p.maxTokens,p.tokens+90); p.hp=Math.min(p.maxHp,p.hp+18); game.score+=160;
        showToast("◎ BOOST RING! +90 TOKENS", 0.9);
      }
    }
    for (const dr of sk.drones) {
      dr.flash=Math.max(0,dr.flash-dt); dr.z+=15*dt;
      if(dr.hp>0){ dr.atkCd-=dt; if(dr.atkCd<=0 && dr.z<-6 && dr.z>-65){ dr.atkCd=1.8; const dx=p.x-dr.x,dy=p.y-dr.y,dz=p.z-dr.z,l=Math.hypot(dx,dy,dz)||1; game.projectiles.push({fromPlayer:false,x:dr.x,y:dr.y,z:dr.z,vx:dx/l*26,vy:dy/l*26,vz:dz/l*26,dmg:9,col:"#f43f5e",r:0.35,life:3}); } }
    }
    sk.drones = sk.drones.filter(d=>d.hp>0 && d.z<10);
    updateProjectilesAndFx(dt, 60, 80);
    if (sk.t >= sk.duration) {
      if (sk.nextLevel < LEVELS.length) buildLevel(sk.nextLevel);
      else openEndModal("VICTORY!", "SKY CLEARED", "All 6 Mutant Sinister sectors liberated!", true);
    }
  }

  function updateProjectilesAndFx(dt, halfW, halfL) {
    const p = game.player, eyeY = game.mode==="sky" ? p.y : p.y + p.eyeH * 0.85;
    for (const pr of game.projectiles) {
      pr.life -= dt; if (pr.grenade) pr.vy -= 22*dt;
      pr.x+=pr.vx*dt; pr.y+=pr.vy*dt; pr.z+=pr.vz*dt;
      if (pr.grenade && pr.y<0.3 && game.mode==="playing") {
        if(!pr.bounced){pr.bounced=true;pr.y=0.3;pr.vy=Math.abs(pr.vy)*0.55;}
        else {pr.life=0;explodeGrenade(pr.x,pr.y,pr.z,pr.dmg);continue;}
      }
      if (pr.fromPlayer) {
        if (game.mode === "sky") {
          for (const dr of game.sky.drones) if (Math.hypot(pr.x-dr.x,pr.y-dr.y,pr.z-dr.z)<1.9) { pr.grenade?explodeGrenade(pr.x,pr.y,pr.z,pr.dmg):damageSkyDrone(dr,pr.dmg); pr.life=0; break; }
        } else {
          let hit = false;
          for (const ob of game.objectives) {
            if (!ob.done && Math.hypot(pr.x-ob.x, pr.y-ob.y, pr.z-ob.z) < ob.r + 0.65) { completeObjective(ob); pr.life=0; hit=true; break; }
          }
          if (!hit) for (const g of [...game.goons]) {
            if (Math.hypot(pr.x-g.x, pr.y-(g.y+1.1), pr.z-g.z) < g.r+0.6) { pr.grenade?explodeGrenade(pr.x,pr.y,pr.z,pr.dmg):damageGoon(g,pr.dmg); pr.life=0; hit=true; break; }
          }
          if (!hit && game.boss && game.doorOpen && Math.hypot(pr.x-game.boss.x, pr.y-(game.boss.y+2.5), pr.z-game.boss.z)<2.65) {
            pr.grenade?explodeGrenade(pr.x,pr.y,pr.z,pr.dmg):damageBoss(pr.dmg); pr.life=0; hit=true;
          }
          if (!hit && (Math.abs(pr.x)>halfW || Math.abs(pr.z)>halfL)) { if(pr.grenade)explodeGrenade(pr.x,pr.y,pr.z,pr.dmg); pr.life=0; }
        }
      } else {
        if (Math.hypot(pr.x-p.x, pr.y-eyeY, pr.z-p.z) < (p.crouching ? 0.85 : 1.15)) { hurtPlayer(pr.dmg); pr.life=0; }
      }
    }
    game.projectiles = game.projectiles.filter(x=>x.life>0);

    for (const pk of game.pickups) {
      if (Math.hypot(pk.x-p.x, pk.z-p.z)<2.0) {
        SFX.pickup();
        if (pk.kind==="token") { p.tokens=Math.min(p.maxTokens,p.tokens+pk.val); showToast(`+${pk.val} TOKENS`,0.9); }
        else if (pk.kind==="medkit") { p.medkits++; showToast("+1 MEDKIT [E]",1.0); }
        else if (pk.kind==="battery") { p.batteries++; showToast("+1 TOKEN BATTERY [E]",1.0); }
        else if (pk.kind==="weapon") { p.owned[pk.weaponId]=true; renderWeaponBar(); showToast(`PICKED UP ${WEAPON_DEFS[pk.weaponId].name.toUpperCase()}`,1.3); }
        pk.taken = true;
      }
    }
    game.pickups = game.pickups.filter(x=>!x.taken);

    for (const pt of game.particles) { pt.life-=dt; pt.vy-=14*dt; pt.x+=pt.vx*dt; pt.y+=pt.vy*dt; pt.z+=pt.vz*dt; if(game.mode==="playing"&&pt.y<0.08){pt.y=0.08;pt.vy*=-0.4;} }
    game.particles = game.particles.filter(x=>x.life>0);
    for (const bm of game.beams) bm.life-=dt; game.beams = game.beams.filter(x=>x.life>0);
    for (const dp of game.dmgPops) { dp.t-=dt; dp.y+=dt*1.4; } game.dmgPops = game.dmgPops.filter(x=>x.t>0);
  }

  // -------------------------------------------------------------------------
  // UPGRADED Articulated & Animated 3D Goon Models!
  // -------------------------------------------------------------------------
  function drawBiped(g, yaw, f, suitCol, skinCol, opts={}) {
    const sw = Math.sin(g.phase * 2.2) * 0.42 * (g.spd > 0 ? 1 : 0);
    const y = g.y;
    // Animated swinging legs!
    for (const sgn of [-1, 1]) {
      drawPrim(PRIM.box, M4.trs(g.x + Math.cos(yaw)*sgn*0.18, y+0.42, g.z - Math.sin(yaw)*sgn*0.18, sgn*sw, yaw, 0, 0.26, 0.84, 0.28), opts.pants || suitCol, { flash: f });
    }
    // Torso
    drawPrim(PRIM.box, M4.trs(g.x, y+1.22, g.z, 0, yaw, 0, opts.torsoW||0.78, opts.torsoH||0.92, 0.48), suitCol, { met: opts.met||0.15, flash: f });
    // Animated arms!
    for (const sgn of [-1, 1]) {
      drawPrim(PRIM.box, M4.trs(g.x + Math.cos(yaw)*sgn*0.52, y+1.24, g.z - Math.sin(yaw)*sgn*0.52, -sgn*sw*0.8, yaw, 0, 0.22, 0.72, 0.22), suitCol, { met: opts.met||0.15, flash: f });
    }
    // Head
    drawPrim(PRIM.sphere, M4.trs(g.x, y+1.96, g.z, 0, yaw, 0, opts.headW||0.56, opts.headH||0.62, 0.56), skinCol, { met: opts.headMet||0.05, flash: f });
    // Tie / Dress accent
    if (opts.tieCol) drawPrim(PRIM.box, M4.trs(g.x+Math.sin(yaw)*0.25, y+1.26, g.z+Math.cos(yaw)*0.25, 0, yaw, 0, 0.14, 0.58, 0.08), opts.tieCol, { flash: f });
    // Glasses / Visor / Beard
    if (opts.visorCol) drawPrim(PRIM.box, M4.trs(g.x+Math.sin(yaw)*0.25, y+2.00, g.z+Math.cos(yaw)*0.25, 0, yaw, 0, 0.44, 0.13, 0.12), opts.visorCol, { em: opts.visorEm, flash: f });
    if (opts.beard) drawPrim(PRIM.box, M4.trs(g.x+Math.sin(yaw)*0.22, y+1.82, g.z+Math.cos(yaw)*0.22, 0, yaw, 0, 0.36, 0.18, 0.18), opts.beard, { flash: f });
    if (opts.hair) drawPrim(PRIM.sphere, M4.trs(g.x, y+2.14, g.z-Math.cos(yaw)*0.04, 0, yaw, 0, 0.60, 0.36, 0.60), opts.hair, { flash: f });
    if (opts.ponytail) drawPrim(PRIM.sphere, M4.trs(g.x-Math.sin(yaw)*0.30, y+2.02, g.z-Math.cos(yaw)*0.30, 0.3, yaw, 0, 0.24, 0.52, 0.26), opts.hair, { flash: f });
    if (opts.antenna) drawPrim(PRIM.cyl, M4.trs(g.x, y+2.42, g.z, 0, 0, 0, 0.06, 0.42, 0.06), "#94a3b8", { met: 0.85, em: opts.visorEm, emStr: 0.5, flash: f });
  }

  function drawGoon(g) {
    const f = g.flash > 0 ? 0.85 : 0;
    const yaw = Math.atan2(game.player.x-g.x, game.player.z-g.z);
    if (g.type === "biped_bot" || g.type === "cyber_robot" || g.type === "optimus_bot" || g.type === "amazon_bot") {
      const mc = g.type==="amazon_bot" ? "#f59e0b" : (g.type==="cyber_robot" ? "#cbd5e1" : (g.type==="optimus_bot" ? "#e2e8f0" : "#64748b"));
      const vc = g.type==="cyber_robot" ? "#22d3ee" : (g.type==="amazon_bot" ? "#39ff14" : "#f43f5e");
      drawBiped(g, yaw, f, mc, "#94a3b8", { met: 0.85, headMet: 0.85, visorCol: vc, visorEm: vc, antenna: true, pants: "#334155" });
    } else if (g.type === "fbi_agent") {
      drawBiped(g, yaw, f, "#1e293b", "#ecc8b0", { visorCol: "#090d14", tieCol: "#b91c1c", hair: "#2b211a" });
      drawPrim(PRIM.box, M4.trs(g.x+Math.sin(yaw)*0.28, g.y+1.42, g.z+Math.cos(yaw)*0.28, 0, yaw, 0, 0.16, 0.10, 0.05), "#fbbf24", { met: 0.9, flash: f }); // FBI badge
    } else if (g.type === "jd_vance") {
      drawBiped(g, yaw, f, "#1d3557", "#ecc8b0", { tieCol: "#dc2626", beard: "#2b2019", hair: "#2b2019", visorCol: "#0f172a" });
    } else if (g.type === "stormy_daniels") {
      drawBiped(g, yaw, f, "#e11d48", "#f1c7ad", { hair: "#f3d16b", ponytail: true, pants: "#1f2937", torsoW: 0.66 });
      drawPrim(PRIM.box, M4.trs(g.x+Math.cos(yaw)*0.55, g.y+1.4, g.z-Math.sin(yaw)*0.55, 0, game.time*3, 0.2, 0.44, 0.30, 0.08), "#fde047", { em: "#facc15", emStr: 0.45, flash: f }); // NDA envelope
    } else if (g.type === "glam_woman") {
      const dresses = ["#be123c", "#6d28d9", "#0f766e"];
      const hairs = ["#1f1816", "#6b3e26", "#d6ad52"];
      drawBiped(g, yaw, f, dresses[g.variant], "#ecc5ae", { hair: hairs[g.variant], ponytail: true, torsoW: 0.62, pants: dresses[g.variant] });
      drawPrim(PRIM.sphere, M4.trs(g.x+Math.cos(yaw)*0.55, g.y+1.45, g.z-Math.sin(yaw)*0.55, 0, 0, 0, 0.22, 0.22, 0.22), "#f43f5e", { em: "#f43f5e", flash: f });
    } else if (g.type === "secret_spy") {
      drawBiped(g, yaw, f, "#334155", "#e9c4a8", { visorCol: "#0a0e14", pants: "#1e293b" });
      drawPrim(PRIM.cyl, M4.trs(g.x, g.y+2.28, g.z, 0, yaw, 0, 0.88, 0.08, 0.88), "#111827", { flash: f });
      drawPrim(PRIM.cyl, M4.trs(g.x, g.y+2.42, g.z, 0, yaw, 0, 0.50, 0.26, 0.50), "#111827", { flash: f });
    } else if (g.type === "baby_bot") {
      // Cute Sci-Fi Baby-Bot (big round head, curl of hair, bib, pacifier!)
      drawPrim(PRIM.sphere, M4.trs(g.x, 0.52, g.z, 0, yaw, 0, 0.82, 0.86, 0.82), "#f8fafc", { flash: f });
      drawPrim(PRIM.box, M4.trs(g.x+Math.sin(yaw)*0.32, 0.65, g.z+Math.cos(yaw)*0.32, 0, yaw, 0, 0.42, 0.30, 0.14), g.variant%2?"#60a5fa":"#f472b6", { flash: f });
      drawPrim(PRIM.sphere, M4.trs(g.x, 1.15, g.z, 0, yaw, 0, 0.72, 0.72, 0.72), "#f2ccb2", { flash: f });
      drawPrim(PRIM.sphere, M4.trs(g.x+Math.sin(yaw)*0.36, 1.04, g.z+Math.cos(yaw)*0.36, 0, 0, 0, 0.22, 0.18, 0.18), "#38bdf8", { em: "#38bdf8", flash: f });
    } else if (g.type === "lizard_zuck") {
      // Scaly green Lizard-Zuck Mutant with snout, jagged dorsal spines & tail!
      const sw = Math.sin(g.phase*3)*0.4;
      drawPrim(PRIM.box, M4.trs(g.x, g.y+1.05, g.z, 0.12, yaw, 0, 0.82, 1.15, 0.58), "#16a34a", { flash: f });
      drawPrim(PRIM.sphere, M4.trs(g.x+Math.sin(yaw)*0.12, g.y+1.88, g.z+Math.cos(yaw)*0.12, 0, yaw, 0, 0.68, 0.58, 1.15), "#22c55e", { flash: f });
      drawPrim(PRIM.sphere, M4.trs(g.x+Math.sin(yaw)*0.45, g.y+1.96, g.z+Math.cos(yaw)*0.45, 0, 0, 0, 0.34, 0.16, 0.16), "#facc15", { em: "#facc15", flash: f });
      drawPrim(PRIM.box, M4.trs(g.x-Math.sin(yaw)*0.75, g.y+0.55, g.z-Math.cos(yaw)*0.75, -0.35, yaw+sw*0.4, 0, 0.24, 0.24, 1.45), "#15803d", { flash: f });
      for (let i=0;i<3;i++) drawPrim(PRIM.cyl, M4.trs(g.x-Math.sin(yaw)*0.34, g.y+0.85+i*0.32, g.z-Math.cos(yaw)*0.34, -0.5, yaw, 0, 0.12, 0.28, 0.16), "#84cc16", { flash: f });
    } else if (g.type === "ufo_saucer") {
      // Classic Flying Saucer UFO with rotating glow rim & dome!
      drawPrim(PRIM.cyl, M4.trs(g.x, g.y, g.z, 0, game.time*2.2, 0, 3.0, 0.42, 3.0), "#94a3b8", { met: 0.9, flash: f });
      drawPrim(PRIM.sphere, M4.trs(g.x, g.y+0.42, g.z, 0, 0, 0, 1.4, 0.85, 1.4), "#22d3ee", { em: "#22d3ee", emStr: 0.8, flash: f });
      drawPrim(PRIM.torus, M4.trs(g.x, g.y-0.08, g.z, Math.PI/2, 0, game.time*3, 1.35, 1.35, 1.35), "#39ff14", { em: "#39ff14", emStr: 0.9, flash: f });
    } else if (g.type === "alien_grey") {
      drawBiped(g, yaw, f, "#6ee7b7", "#a7f3d0", { torsoW: 0.56, headW: 0.68, headH: 0.82, visorCol: "#05070a", pants: "#34d399" });
    } else if (g.type === "tesla_car") {
      // AI-controlled Flying Tesla Wedge Sedan!
      drawPrim(PRIM.box, M4.trs(g.x, g.y, g.z, 0, yaw, 0, 1.85, 0.65, 3.6), "#e2e8f0", { met: 0.88, flash: f });
      drawPrim(PRIM.box, M4.trs(g.x, g.y+0.52, g.z-Math.cos(yaw)*0.15, 0, yaw, 0, 1.5, 0.48, 1.7), "#0f172a", { met: 0.9, flash: f });
      drawPrim(PRIM.box, M4.trs(g.x+Math.sin(yaw)*1.82, g.y+0.08, g.z+Math.cos(yaw)*1.82, 0, yaw, 0, 1.65, 0.14, 0.12), "#ffffff", { em: "#38bdf8", emStr: 1.4, flash: f });
      drawPrim(PRIM.box, M4.trs(g.x-Math.sin(yaw)*1.82, g.y+0.08, g.z-Math.cos(yaw)*1.82, 0, yaw, 0, 1.65, 0.14, 0.12), "#f43f5e", { em: "#f43f5e", emStr: 1.4, flash: f });
      drawPrim(PRIM.cyl, M4.trs(g.x, g.y-0.42, g.z, 0, 0, 0, 1.4, 0.18, 2.2), "#22d3ee", { em: "#22d3ee", emStr: 0.7, flash: f });
    } else if (g.type === "prime_van") {
      // Realistic Blue Amazon Prime Delivery Van w/ golden smile stripe & 4 wheels!
      drawPrim(PRIM.box, M4.trs(g.x, 1.15, g.z, 0, yaw, 0, 1.85, 1.65, 3.6), "#0284c7", { met: 0.4, flash: f });
      drawPrim(PRIM.box, M4.trs(g.x+Math.sin(yaw)*1.4, 1.42, g.z+Math.cos(yaw)*1.4, 0, yaw, 0, 1.68, 0.62, 0.9), "#0f172a", { met: 0.85, flash: f });
      drawPrim(PRIM.box, M4.trs(g.x+Math.sin(yaw)*1.82, 0.78, g.z+Math.cos(yaw)*1.82, 0, yaw, 0, 1.5, 0.24, 0.12), "#fef08a", { em: "#facc15", emStr: 1.2, flash: f });
      // Golden Prime stripe
      drawPrim(PRIM.box, M4.trs(g.x, 0.85, g.z, 0, yaw, 0, 1.90, 0.18, 2.2), "#fbbf24", { flash: f });
      for (const [wx, wz] of [[-0.95,-1.1],[0.95,-1.1],[-0.95,1.1],[0.95,1.1]]) {
        const rx = g.x + wx*Math.cos(yaw) + wz*Math.sin(yaw), rz = g.z - wx*Math.sin(yaw) + wz*Math.cos(yaw);
        drawPrim(PRIM.cyl, M4.trs(rx, 0.36, rz, 0, yaw, Math.PI/2, 0.72, 0.30, 0.72), "#111827", { flash: f });
      }
    } else if (g.type === "x_star") {
      drawPrim(PRIM.box, M4.trs(g.x, g.y+0.6, g.z, 0, yaw, game.time*10, 1.7, 0.24, 0.24), "#111827", { met: 0.9, flash: f });
      drawPrim(PRIM.box, M4.trs(g.x, g.y+0.6, g.z, 0, yaw, game.time*10+Math.PI/2, 1.7, 0.24, 0.24), "#e2e8f0", { met: 0.9, em: "#fbbf24", emStr: 0.4, flash: f });
    } else if (g.type === "flying_book") {
      const fl = Math.sin(game.time*12)*0.45;
      drawPrim(PRIM.box, M4.trs(g.x-0.34, g.y, g.z, 0, yaw, fl, 0.68, 0.10, 1.0), "#92400e", { flash: f });
      drawPrim(PRIM.box, M4.trs(g.x+0.34, g.y, g.z, 0, yaw, -fl, 0.68, 0.10, 1.0), "#b45309", { flash: f });
      drawPrim(PRIM.box, M4.trs(g.x, g.y+0.04, g.z, 0, yaw, 0, 1.1, 0.06, 0.90), "#fef3c7", { flash: f });
    } else if (g.type === "krypto_drone") {
      drawPrim(PRIM.cyl, M4.trs(g.x, g.y, g.z, 0.2, game.time*3, 0.2, 0.62, 1.7, 0.62), "#39ff14", { em: "#39ff14", emStr: 1.0, flash: f });
    } else if (g.type === "ram_drone" || g.type === "rtx_drone") {
      drawPrim(PRIM.box, M4.trs(g.x, g.y, g.z, 0.1, game.time*2.5, 0, 2.0, 0.58, 0.30), "#1f2937", { met: 0.75, flash: f });
      drawPrim(PRIM.box, M4.trs(g.x, g.y+0.32, g.z, 0.1, game.time*2.5, 0, 1.85, 0.14, 0.32), g.col, { em: g.col, emStr: 1.2, flash: f });
    } else {
      drawPrim(PRIM.cyl, M4.trs(g.x, 0.75, g.z, 0, 0, 0, 1.2, 1.5, 1.2), "#334155", { met: 0.75, flash: f });
      drawPrim(PRIM.box, M4.trs(g.x, 1.65, g.z, 0, yaw, 0, 0.85, 0.62, 1.35), g.col, { em: g.col, emStr: 0.55, flash: f });
    }
  }

  // Joe Biden in Golden Chandelier Cage (White House Side Quest!)
  function drawBidenChandelier() {
    const bd = game.biden;
    if (!bd) return;
    const cy = bd.saved ? bd.dropY : 7.4 + Math.sin(game.time * 1.4) * 0.2;
    const bx = bd.x, bz = bd.z;
    // Hanging chain from ceiling
    if (!bd.saved || cy > 0.2) {
      drawPrim(PRIM.cyl, M4.trs(bx, cy + 5.8, bz, 0, 0, 0, 0.14, 8.0, 0.14), "#fbbf24", { met: 0.9 });
      // Grand golden chandelier crown
      drawPrim(PRIM.torus, M4.trs(bx, cy + 2.4, bz, Math.PI/2, 0, game.time*0.4, 2.0, 2.0, 2.0), "#fbbf24", { met: 0.9, em: "#f59e0b", emStr: 0.35 });
    }
    // Golden cage bars (fade/open once saved!)
    if (!bd.saved) {
      drawPrim(PRIM.cyl, M4.trs(bx, cy - 0.1, bz, 0, 0, 0, 2.2, 0.18, 2.2), "#e5b842", { met: 0.9 });
      drawPrim(PRIM.cyl, M4.trs(bx, cy + 2.3, bz, 0, 0, 0, 2.2, 0.18, 2.2), "#e5b842", { met: 0.9 });
      for (let i=0;i<8;i++) {
        const a = (i/8)*Math.PI*2;
        drawPrim(PRIM.cyl, M4.trs(bx+Math.cos(a)*1.0, cy+1.1, bz+Math.sin(a)*1.0, 0, 0, 0, 0.08, 2.4, 0.08), "#eab308", { met: 0.9 });
      }
    }
    // Stylized 3D Joe Biden (white hair, navy suit, red tie, Aviator sunglasses, waving!)
    const yaw = Math.atan2(game.player.x-bx, game.player.z-bz);
    drawPrim(PRIM.box, M4.trs(bx, cy+0.95, bz, 0, yaw, 0, 0.72, 0.92, 0.44), "#1e3a5f");
    drawPrim(PRIM.box, M4.trs(bx+Math.sin(yaw)*0.24, cy+1.0, bz+Math.cos(yaw)*0.24, 0, yaw, 0, 0.14, 0.56, 0.08), "#dc2626");
    drawPrim(PRIM.sphere, M4.trs(bx, cy+1.66, bz, 0, yaw, 0, 0.52, 0.58, 0.52), "#ecc7b0");
    drawPrim(PRIM.sphere, M4.trs(bx, cy+1.88, bz, 0, yaw, 0, 0.54, 0.28, 0.54), "#f1f5f9"); // white hair!
    drawPrim(PRIM.box, M4.trs(bx+Math.sin(yaw)*0.24, cy+1.68, bz+Math.cos(yaw)*0.24, 0, yaw, 0, 0.42, 0.14, 0.10), "#0f172a", { met: 0.9 }); // aviators!
    // Waving hand!
    drawPrim(PRIM.box, M4.trs(bx+Math.cos(yaw)*0.48, cy+1.35+Math.sin(game.time*6)*0.12, bz-Math.sin(yaw)*0.48, 0, yaw, -0.5, 0.18, 0.65, 0.18), "#1e3a5f");
  }

  // First-person weapon viewmodel (hidden while scoped!)
  function drawViewModel() {
    const p = game.player;
    if (!p.owned[p.weapon] || p.scoped) return;
    const w = WEAPON_DEFS[p.weapon];
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const prevVP = curVP;
    curVP = M4.persp(0.95, canvas.width/Math.max(1,canvas.height), 0.05, 10);
    gl.uniform3f(LOC.uCamPos, 0, 0, 0); gl.uniform1f(LOC.uFogDensity, 0.0);
    const bx=Math.sin(p.bobT*0.5)*0.022, by=Math.abs(Math.cos(p.bobT*0.5))*0.018;
    const rec=p.recoil*0.14, tilt=p.recoil*0.18, X=0.36+bx, Y=-0.32-by, Z=-0.68+rec;
    if (w.id === 5) {
      // Sleek Long-Context Sniper Rifle + top scope!
      drawPrim(PRIM.box, M4.trs(X, Y, Z-0.16, tilt, 0, 0, 0.09, 0.10, 1.05), "#0f172a", { met: 0.88 });
      drawPrim(PRIM.cyl, M4.trs(X, Y+0.095, Z-0.06, Math.PI/2+tilt, 0, 0, 0.085, 0.42, 0.085), "#334155", { met: 0.9 });
      drawPrim(PRIM.box, M4.trs(X, Y+0.02, Z-0.46, tilt, 0, 0, 0.032, 0.032, 0.62), w.color, { em: w.color, emStr: 1.2 });
    } else if (w.id === 4) {
      drawPrim(PRIM.box, M4.trs(X, Y, Z-0.06, tilt, 0, 0, 0.15, 0.14, 0.88), "#1e162e", { met: 0.88 });
      drawPrim(PRIM.box, M4.trs(X-0.075, Y, Z-0.20, tilt, 0, 0, 0.03, 0.08, 0.68), w.color, { em: w.color, emStr: 1.3 });
      drawPrim(PRIM.box, M4.trs(X+0.075, Y, Z-0.20, tilt, 0, 0, 0.03, 0.08, 0.68), "#fbbf24", { em: "#fbbf24", emStr: 1.2 });
    } else if (w.id === 3) {
      drawPrim(PRIM.cyl, M4.trs(X, Y, Z, Math.PI/2+tilt, 0, 0, 0.20, 0.56, 0.20), "#2d1d42", { met: 0.6 });
      drawPrim(PRIM.sphere, M4.trs(X, Y+0.05, Z-0.28, 0, 0, 0, 0.16, 0.16, 0.16), w.color, { em: w.color, emStr: 1.4 });
    } else {
      const len = w.id===2?0.74:(w.id===1?0.62:0.46);
      drawPrim(PRIM.box, M4.trs(X, Y, Z-len*0.15, tilt, 0, 0, w.id===1?0.18:0.11, 0.14, len), "#1e293b", { met: 0.78 });
      drawPrim(PRIM.box, M4.trs(X, Y+0.072, Z-len*0.2, tilt, 0, 0, 0.055, 0.03, len*0.85), w.color, { em: w.color, emStr: 1.1 });
    }
    if (p.muzzle > 0) drawPrim(PRIM.sphere, M4.trs(X, Y+0.04, Z-0.55, 0, 0, 0, 0.24, 0.24, 0.24), w.color, { em: "#ffffff", emStr: 1.8 });
    curVP = prevVP;
  }

  // -------------------------------------------------------------------------
  // Main Render Loop
  // -------------------------------------------------------------------------
  function render() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(window.innerWidth*dpr)), h = Math.max(1, Math.floor(window.innerHeight*dpr));
    if (canvas.width!==w || canvas.height!==h) { canvas.width=w; canvas.height=h; }
    gl.viewport(0, 0, w, h); gl.useProgram(prog);

    // LIVE 3D DARIO AMODEI BRIEFING ROOM!
    if (game.mode === "briefing" || game.mode === "missions") {
      gl.clearColor(0.05, 0.09, 0.15, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const cam = [-0.6, 2.15, 4.95];
      curVP = M4.mul(M4.persp(0.82, w/h, 0.2, 80), M4.lookAt(cam, [0.55, 1.55, 0], [0,1,0]));
      gl.uniform3f(LOC.uCamPos, ...cam);
      gl.uniform3f(LOC.uAmbient, 0.44, 0.46, 0.52);
      gl.uniform3f(LOC.uFogCol, 0.05, 0.09, 0.15);
      gl.uniform1f(LOC.uFogDensity, 0.032);
      drawPrim(PRIM.box, M4.trs(0, -0.5, 0, 0, 0, 0, 34, 1, 34), "#101826", { tex: FLOOR_TEX.cyber, uvS: 6 });
      // Sleek C.L.A.U.D.E. briefing podium halo under Dario
      drawPrim(PRIM.torus, M4.trs(-0.9, 0.06, 0, Math.PI/2, 0, game.time*0.4, 1.35, 1.35, 1.35), "#38bdf8", { em: "#38bdf8", emStr: 0.9 });
      drawPrim(PRIM.torus, M4.trs(-0.9, 2.6, -2.5, 0, game.time*0.25, 0, 2.2, 2.2, 2.2), "#d97757", { em: "#d97757", emStr: 0.55 });
      drawCustomModel("dario_amodei", -0.9, 0.0, 0.0, 0.24 + Math.sin(game.time*0.9)*0.08, 1.38, 0, 0);
      return;
    }

    const lv = LEVELS[game.levelIdx];
    const isSky = game.mode === "sky";
    const bg = isSky ? [0.16, 0.34, 0.62] : lv.sky;
    const fog = isSky ? [0.32, 0.52, 0.78] : lv.fog;
    gl.clearColor(bg[0], bg[1], bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const p = game.player;
    const shake = game.shakeT > 0 ? Math.sin(game.time*48)*game.shakeT*0.18 : 0;
    const sprinting = !p.crouching && (game.keys.ControlLeft||game.keys.ControlRight);
    const fov = p.scoped ? 0.32 : (sprinting && game.mode==="playing" ? 1.12 : 1.02);

    if (isSky) {
      const cam = [p.x, p.y+shake, p.z];
      curVP = M4.mul(M4.persp(fov, w/h, 0.2, 220), M4.lookAt(cam, [p.x, p.y, -40], [0,1,0]));
      gl.uniform3f(LOC.uCamPos, ...cam); gl.uniform3f(LOC.uAmbient, 0.56, 0.62, 0.72);
      gl.uniform3f(LOC.uFogCol, ...fog); gl.uniform1f(LOC.uFogDensity, 0.008);
      for (const c of game.sky.clouds) drawPrim(PRIM.sphere, M4.trs(c.x,c.y,c.z,0,0,0,c.s*2.2,c.s*0.85,c.s*1.4), "#f1f5f9", { rough: 0.9 });
      for (const r of game.sky.rings) if (!r.hit) drawPrim(PRIM.torus, M4.trs(r.x,r.y,r.z,0,0,game.time*1.8,3.2,3.2,3.2), "#fbbf24", { em: "#fbbf24", emStr: 1.0 });
      for (const dr of game.sky.drones) {
        const fl = dr.flash>0?0.85:0;
        drawPrim(PRIM.box, M4.trs(dr.x,dr.y,dr.z,0,game.time*2.2,0.2,2.0,0.5,1.6), "#1e293b", { met: 0.8, flash: fl });
        drawPrim(PRIM.sphere, M4.trs(dr.x,dr.y,dr.z+0.85,0,0,0,0.55,0.55,0.55), "#f43f5e", { em: "#f43f5e", emStr: 1.2, flash: fl });
      }
    } else {
      const bobY = p.onGround ? Math.sin(p.bobT)*0.055 : 0;
      const cam = [p.x+shake, p.y+p.eyeH+bobY, p.z];
      const d = getAimDir();
      curVP = M4.mul(M4.persp(fov, w/h, 0.2, 220), M4.lookAt(cam, [cam[0]+d[0], cam[1]+d[1], cam[2]+d[2]], [0,1,0]));
      gl.uniform3f(LOC.uCamPos, ...cam); gl.uniform3f(LOC.uAmbient, ...lv.ambient);
      gl.uniform3f(LOC.uFogCol, ...fog); gl.uniform1f(LOC.uFogDensity, lv.fogDensity);

      const W = lv.halfW, L = lv.halfL;
      drawPrim(PRIM.box, M4.trs(0, -0.5, 0, 0, 0, 0, W*2, 1.0, L*2), "#fff", { tex: FLOOR_TEX[lv.floorType], uvS: 8 });
      const wh = 6.2;
      for (const [wx, wz, sx, sz] of [[0,-L,W*2,1.2],[0,L,W*2,1.2],[-W,0,1.2,L*2],[W,0,1.2,L*2]]) {
        drawPrim(PRIM.box, M4.trs(wx, wh*0.5, wz, 0, 0, 0, sx, wh, sz), lv.wallColor, { rough: 0.72 });
        drawPrim(PRIM.box, M4.trs(wx, wh+0.15, wz, 0, 0, 0, sx+0.1, 0.3, sz+0.1), lv.accentColor, { em: lv.accentColor, emStr: 0.75 });
      }
      // Locked Blast Door dividing Zone 2 & Boss Sanctum!
      if (!game.doorOpen) {
        drawPrim(PRIM.box, M4.trs(0, 3.8, lv.doorZ, 0, 0, 0, W*2-1, 7.6, 1.1), "#1c2532", { met: 0.85 });
        drawPrim(PRIM.box, M4.trs(0, 3.8, lv.doorZ+0.6, 0, 0, 0, W*1.6, 0.45, 0.2), "#f43f5e", { em: "#f43f5e", emStr: 1.2 });
      }
      for (const pr of game.props) {
        const mesh = pr.kind==="cyl"?PRIM.cyl:(pr.kind==="sphere"?PRIM.sphere:(pr.kind==="torus"?PRIM.torus:PRIM.box));
        drawPrim(mesh, M4.trs(pr.x,pr.y,pr.z, pr.kind==="torus"?Math.PI/2:0, pr.spin?game.time*0.7:0, 0, pr.w,pr.h,pr.d), pr.col, { met: pr.met||0.2, em: pr.em, emStr: pr.emStr||0.85 });
      }
      // Ambient Flyers (Flying Tesla Cars & UFOs!)
      for (const af of game.ambientFlyers) {
        const x = Math.cos(af.ang)*af.r, z = Math.sin(af.ang)*af.r - 12, yaw = -af.ang;
        if (af.kind === "tesla") {
          drawPrim(PRIM.box, M4.trs(x, af.y, z, 0, yaw, 0, 1.9, 0.65, 3.8), "#e2e8f0", { met: 0.9 });
          drawPrim(PRIM.box, M4.trs(x, af.y-0.4, z, 0, yaw, 0, 1.4, 0.16, 2.2), "#22d3ee", { em: "#22d3ee", emStr: 1.1 });
        } else {
          drawPrim(PRIM.cyl, M4.trs(x, af.y, z, 0, game.time*2, 0, 4.2, 0.5, 4.2), "#94a3b8", { met: 0.9 });
          drawPrim(PRIM.sphere, M4.trs(x, af.y+0.55, z, 0, 0, 0, 1.8, 1.0, 1.8), "#22d3ee", { em: "#22d3ee", emStr: 0.9 });
        }
      }
      // Objective Nodes / Chain Locks
      for (const ob of game.objectives) {
        if (ob.done) continue;
        const bob = Math.sin(game.time*4+ob.id)*0.18;
        drawPrim(PRIM.sphere, M4.trs(ob.x, ob.y+bob, ob.z, 0, 0, 0, ob.r*1.1, ob.r*1.1, ob.r*1.1), ob.col, { em: ob.col, emStr: 1.3 });
        drawPrim(PRIM.torus, M4.trs(ob.x, ob.y+bob, ob.z, 0, game.time*2.2, 0, ob.r*0.95, ob.r*0.95, ob.r*0.95), "#ffffff", { em: ob.col, emStr: 1.0 });
      }
      if (game.biden) drawBidenChandelier();

      // Boss (NO pedestal base — stands right on the floor!)
      if (game.boss) {
        const b = game.boss;
        if (b.enraged) drawPrim(PRIM.torus, M4.trs(b.x, 0.25, b.z, Math.PI/2, 0, game.time*3, 2.8, 2.8, 2.8), b.color, { em: b.color, emStr: 1.3 });
        drawCustomModel(b.key, b.x, b.y, b.z, b.yaw, b.scale, b.flash>0?0.75:0, Math.sin(game.time*2.5)*0.05);
      }
      // Elon Dead Twitter Bird (KEEPS its cool memorial base & RIP tombstone!)
      if (game.deathStatue) drawCustomModel(game.deathStatue.key, game.deathStatue.x, 0, game.deathStatue.z, game.deathStatue.yaw, game.deathStatue.scale, 0, 0);

      for (const sw of game.shockwaves) {
        drawPrim(PRIM.torus, M4.trs(sw.x, 0.32, sw.z, Math.PI/2, 0, 0, sw.r, sw.r, 2.6), sw.col, { em: sw.col, emStr: 1.2 });
      }
      for (const g of game.goons) drawGoon(g);
      for (const pk of game.pickups) {
        const y = pk.y + Math.sin(game.time*4+pk.x)*0.15;
        const c = pk.kind==="token"?"#38bdf8":(pk.kind==="medkit"?"#10b981":(pk.kind==="battery"?"#fbbf24":pk.col));
        drawPrim(pk.kind==="token"?PRIM.sphere:PRIM.box, M4.trs(pk.x,y,pk.z,0,game.time*2,0,0.65,0.45,0.65), c, { em: c, emStr: 1.0 });
      }
    }

    for (const pr of game.projectiles) drawPrim(PRIM.sphere, M4.trs(pr.x,pr.y,pr.z,0,0,0,pr.r*2,pr.r*2,pr.r*2), pr.col, { em: pr.col, emStr: 1.4 });
    for (const bm of game.beams) {
      const mx=(bm.x0+bm.x1)/2, my=(bm.y0+bm.y1)/2, mz=(bm.z0+bm.z1)/2, dx=bm.x1-bm.x0, dy=bm.y1-bm.y0, dz=bm.z1-bm.z0, l=Math.hypot(dx,dy,dz);
      drawPrim(PRIM.box, M4.trs(mx,my,mz,-Math.asin(clamp(dy/(l||1),-1,1)),Math.atan2(dx,dz),0,0.22,0.22,l), bm.col, { em: bm.col, emStr: 1.6 });
    }
    for (const pt of game.particles) { const s=pt.sz*(pt.life/pt.maxLife); drawPrim(PRIM.box, M4.trs(pt.x,pt.y,pt.z,0,game.time*5,0,s,s,s), pt.col, { em: pt.col, emStr: 0.9 }); }
    if (game.mode==="playing" || game.mode==="sky") drawViewModel();
    updateHUD();
  }

  // -------------------------------------------------------------------------
  // HUD, Radar, Inventory & Modals
  // -------------------------------------------------------------------------
  const rctx = document.getElementById("radarCanvas").getContext("2d");
  function drawRadar() {
    const cx=63, cy=63, R=58;
    rctx.clearRect(0,0,126,126);
    rctx.fillStyle="rgba(8,16,26,0.9)"; rctx.beginPath(); rctx.arc(cx,cy,R,0,Math.PI*2); rctx.fill();
    rctx.strokeStyle="rgba(56,189,248,0.35)"; rctx.lineWidth=1.5; rctx.stroke();
    const p = game.player, sc = game.mode==="sky"?0.6:1.25;
    const toR = (wx, wz) => {
      const dx=wx-p.x, dz=wz-p.z, c=Math.cos(p.yaw), s=Math.sin(p.yaw);
      let rx=(dx*c-dz*s)*sc, rz=(dx*s+dz*c)*sc, d=Math.hypot(rx,rz);
      if(d>R-5){rx=rx/d*(R-5);rz=rz/d*(R-5);} return [cx+rx, cy+rz];
    };
    if (game.mode === "sky") {
      for (const r of game.sky.rings) if(!r.hit){const[x,y]=toR(r.x,r.z);rctx.fillStyle="#fbbf24";rctx.beginPath();rctx.arc(x,y,4,0,Math.PI*2);rctx.fill();}
      for (const dr of game.sky.drones){const[x,y]=toR(dr.x,dr.z);rctx.fillStyle="#f43f5e";rctx.fillRect(x-2.5,y-2.5,5,5);}
    } else {
      for (const ob of game.objectives) if(!ob.done){const[x,y]=toR(ob.x,ob.z);rctx.fillStyle="#fbbf24";rctx.beginPath();rctx.arc(x,y,4.5,0,Math.PI*2);rctx.fill();}
      for (const g of game.goons){const[x,y]=toR(g.x,g.z);rctx.fillStyle="#fb7185";rctx.beginPath();rctx.arc(x,y,2.8,0,Math.PI*2);rctx.fill();}
      if (game.boss){const[x,y]=toR(game.boss.x,game.boss.z);rctx.fillStyle="#39ff14";rctx.beginPath();rctx.arc(x,y,5.5,0,Math.PI*2);rctx.fill();}
    }
    rctx.fillStyle="#34d399"; rctx.beginPath(); rctx.moveTo(cx,cy-6); rctx.lineTo(cx-4,cy+4); rctx.lineTo(cx+4,cy+4); rctx.closePath(); rctx.fill();
  }

  function updateHUD() {
    if (game.mode!=="playing" && game.mode!=="sky") return;
    const p = game.player, lv = LEVELS[game.levelIdx];
    const rem = game.objectives.filter(o=>!o.done).length;
    document.getElementById("objText").textContent = game.mode==="sky" ? "Reach next HQ!" : (!game.doorOpen ? `${lv.puzzleVerb} (${3-rem}/3)` : `Neutralize ${lv.bossName}!`);
    document.getElementById("hpNum").textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    document.getElementById("hpFill").style.width = `${clamp(p.hp/p.maxHp*100,0,100)}%`;
    document.getElementById("tokNum").textContent = `${Math.floor(p.tokens)} / ${p.maxTokens}`;
    document.getElementById("tokFill").style.width = `${clamp(p.tokens/p.maxTokens*100,0,100)}%`;
    document.getElementById("crouchChip").classList.toggle("hidden", !p.crouching);
    document.getElementById("shieldChip").classList.toggle("hidden", p.shieldTimer <= 0);
    document.getElementById("rateWarn").classList.toggle("hidden", p.tokens > 85);
    document.getElementById("scoreVal").textContent = `PTS ${game.score}`;
    document.getElementById("killsVal").textContent = `KO ${game.kills}`;
    document.getElementById("medVal").textContent = `MED ${p.medkits}`;
    document.getElementById("fpsVal").textContent = `${game.fpsVal}`;
    document.getElementById("hitmarker").style.opacity = game.hitMarkerT>0?"1":"0";
    document.getElementById("vignette").style.background = `radial-gradient(circle, transparent 52%, rgba(244,63,94,${game.dmgVig*0.55}) 100%)`;
    document.getElementById("flashOverlay").style.opacity = String(game.flashT*0.6);
    if (game.boss) document.getElementById("bossHpFill").style.width = `${clamp(game.boss.hp/game.boss.maxHp*100,0,100)}%`;
    if (game.mode==="sky") document.getElementById("skyHud").textContent = `✈ SKY TRANSIT — ${Math.max(0,game.sky.duration-game.sky.t).toFixed(1)}s · RINGS ${game.sky.ringCount} · DRONES ${game.sky.drones.length}`;
    const layer = document.getElementById("dmgFloatLayer"); layer.innerHTML = "";
    for (const dp of game.dmgPops) {
      const s = M4.project(curVP, dp.x, dp.y, dp.z, window.innerWidth, window.innerHeight);
      if (!s) continue;
      const e = document.createElement("div"); e.className="dmg-pop"; e.textContent=dp.val;
      e.style.left=`${s[0]}px`; e.style.top=`${s[1]}px`; e.style.color=dp.col; e.style.opacity=String(clamp(dp.t/0.78,0,1)); layer.appendChild(e);
    }
    drawRadar();
  }

  function renderWeaponBar() {
    const bar = document.getElementById("weaponBar"); bar.innerHTML = "";
    for (const w of WEAPON_DEFS) {
      const d = document.createElement("div");
      d.className = "w-slot" + (game.player.weapon===w.id?" active":"") + (!game.player.owned[w.id]?" dropped":"");
      d.innerHTML = `<div class="w-key">[${w.key}]</div><div class="w-name">${w.short}</div><div class="w-ammo">${w.cost===0?"∞":w.cost+"T"}</div>`;
      bar.appendChild(d);
    }
  }
  function renderMissionGrid() {
    const g = document.getElementById("missionGrid"); g.innerHTML = "";
    for (const lv of LEVELS) {
      const c = document.createElement("button");
      c.className = "m-card" + (game.completed.has(lv.id)?" done":"");
      c.innerHTML = `<div class="m-num">${lv.code}${game.completed.has(lv.id)?" • ✓":""}</div><div class="m-name">${lv.title}</div><div class="m-boss">BOSS: ${lv.bossName} (${lv.bossHp} HP)</div><div class="m-goons">${lv.goonsLabel}</div>`;
      c.addEventListener("click", () => { SFX.init(); buildLevel(lv.id); lockPointer(); });
      g.appendChild(c);
    }
  }
  function openInventory() {
    if (game.mode!=="playing" && game.mode!=="sky") return;
    game.prevMode = game.mode; game.mode = "inv"; game.player.scoped = false;
    document.getElementById("scopeOverlay").classList.add("hidden"); unlockPointer();
    const wDiv = document.getElementById("invWeapons"); wDiv.innerHTML = "";
    for (const w of WEAPON_DEFS) {
      const owned = game.player.owned[w.id], eq = game.player.weapon===w.id;
      const r = document.createElement("div"); r.className = "inv-row" + (eq?" eq":"");
      r.innerHTML = `<div><div style="font-weight:800;color:${owned?w.color:"#64748b"}">[${w.key}] ${w.name}${owned?"":" (Dropped)"}</div><div style="font-size:11px;color:var(--muted)">${w.desc}</div></div>`;
      if (owned) {
        const b = document.createElement("button"); b.className="btn "+(eq?"btn-primary":"btn-secondary"); b.style.cssText="padding:5px 10px;font-size:10px";
        b.textContent = eq?"EQUIPPED":"EQUIP"; b.addEventListener("click", ()=>{game.player.weapon=w.id;renderWeaponBar();openInventory();}); r.appendChild(b);
      }
      wDiv.appendChild(r);
    }
    document.getElementById("invMedCnt").textContent = String(game.player.medkits);
    document.getElementById("invBatCnt").textContent = String(game.player.batteries);
    document.getElementById("invShdCnt").textContent = String(game.player.shields);
    const tr = document.getElementById("invTrophies"); tr.innerHTML = "";
    for (const name of [...LEVELS.map(l=>l.bossName), "JOE BIDEN SAVED"]) {
      const p = document.createElement("span"); const u = game.trophies.has(name);
      p.className = "trophy-pill" + (u?" unlocked":""); p.textContent = (u?"★ ":"○ ") + name; tr.appendChild(p);
    }
    document.getElementById("invModal").classList.remove("hidden");
  }
  function closeInventory() { document.getElementById("invModal").classList.add("hidden"); game.mode = game.prevMode||"playing"; lockPointer(); }
  function openEndModal(tag, title, body, isWin) {
    game.mode = "end"; game.player.scoped = false; document.getElementById("scopeOverlay").classList.add("hidden"); unlockPointer();
    document.getElementById("endTag").textContent = tag; document.getElementById("endTitle").textContent = title;
    document.getElementById("endBody").textContent = body;
    document.getElementById("endStats").textContent = `SCORE: ${game.score}  •  KO: ${game.kills}  •  TROPHIES: ${game.trophies.size} / 7`;
    const btns = document.getElementById("endButtons"); btns.innerHTML = "";
    const b1 = document.createElement("button"); b1.className="btn btn-primary"; b1.textContent = isWin?"▶ Play Again":"↻ Retry Sector";
    b1.addEventListener("click", () => { game.player.hp=100; game.player.tokens=600; buildLevel(isWin?0:game.levelIdx); lockPointer(); });
    const b2 = document.createElement("button"); b2.className="btn btn-secondary"; b2.textContent = "← Mission Select";
    b2.addEventListener("click", openMissions);
    btns.appendChild(b1); btns.appendChild(b2);
    document.getElementById("endModal").classList.remove("hidden");
  }
  function openMissions() {
    hideModals(); unlockPointer(); game.mode = "missions";
    document.getElementById("hud").classList.add("hidden"); document.getElementById("crosshairWrap").classList.add("hidden");
    document.getElementById("scopeOverlay").classList.add("hidden"); document.getElementById("skyHud").classList.add("hidden");
    document.getElementById("missionModal").classList.remove("hidden"); renderMissionGrid();
  }
  function hideModals() {
    for (const id of ["briefingScreen","missionModal","invModal","endModal"]) document.getElementById(id).classList.add("hidden");
  }
  function togglePause() {
    if (game.mode==="playing" || game.mode==="sky") {
      game.prevMode = game.mode; game.mode = "paused"; unlockPointer();
      document.getElementById("endTag").textContent="PAUSED"; document.getElementById("endTitle").textContent="ON HOLD";
      document.getElementById("endBody").textContent="C.L.A.U.D.E. standing by.";
      document.getElementById("endStats").textContent=`SCORE ${game.score} • HP ${Math.ceil(game.player.hp)} • TOKENS ${Math.floor(game.player.tokens)}`;
      const btns=document.getElementById("endButtons"); btns.innerHTML="";
      const br=document.createElement("button"); br.className="btn btn-primary"; br.textContent="▶ Resume"; br.addEventListener("click",()=>{document.getElementById("endModal").classList.add("hidden");game.mode=game.prevMode;lockPointer();});
      const bm=document.createElement("button"); bm.className="btn btn-secondary"; bm.textContent="← Mission Select"; bm.addEventListener("click",openMissions);
      btns.appendChild(br); btns.appendChild(bm); document.getElementById("endModal").classList.remove("hidden");
    } else if (game.mode==="paused") { document.getElementById("endModal").classList.add("hidden"); game.mode=game.prevMode||"playing"; lockPointer(); }
  }

  // -------------------------------------------------------------------------
  // Input Listeners
  // -------------------------------------------------------------------------
  const lockPointer = () => { try { canvas.requestPointerLock && canvas.requestPointerLock(); } catch(_){} };
  const unlockPointer = () => { try { document.pointerLockElement && document.exitPointerLock(); } catch(_){} };
  document.addEventListener("pointerlockchange", () => { game.pointerLocked = document.pointerLockElement === canvas; });
  canvas.addEventListener("contextmenu", e => e.preventDefault());
  canvas.addEventListener("mousedown", e => {
    if (game.mode!=="playing" && game.mode!=="sky") return;
    SFX.init();
    if (e.button === 2) { toggleScope(); return; }
    if (e.button !== 0) return;
    game.mouseDown = true; game.draggingLook = true; game.lastMouse = [e.clientX, e.clientY];
    if (!game.pointerLocked) lockPointer();
    fireWeapon();
  });
  window.addEventListener("mouseup", () => { game.mouseDown=false; game.draggingLook=false; });
  window.addEventListener("mousemove", e => {
    if (game.mode!=="playing" && game.mode!=="sky") return;
    let dx=0, dy=0;
    if (game.pointerLocked) { dx=e.movementX; dy=e.movementY; }
    else if (game.draggingLook) { dx=e.clientX-game.lastMouse[0]; dy=e.clientY-game.lastMouse[1]; game.lastMouse=[e.clientX,e.clientY]; }
    else return;
    const sens = game.player.scoped ? 0.00095 : 0.0024;
    if (game.mode === "sky") { game.sky.px=clamp(game.sky.px+dx*0.024,-11,11); game.sky.py=clamp(game.sky.py-dy*0.022,-5.5,6.5); }
    else { game.player.yaw -= dx*sens; game.player.pitch = clamp(game.player.pitch-dy*sens, -1.15, 1.15); }
  });
  window.addEventListener("wheel", e => {
    if (game.mode!=="playing" && game.mode!=="sky") return;
    const dir = Math.sign(e.deltaY);
    for (let k=1;k<=6;k++) { const ni=(game.player.weapon+dir*k+6)%6; if(game.player.owned[ni]){game.player.weapon=ni;game.player.scoped=false;document.getElementById("scopeOverlay").classList.add("hidden");document.getElementById("crosshairWrap").classList.remove("hidden");renderWeaponBar();break;} }
  }, { passive: true });

  window.addEventListener("keydown", e => {
    game.keys[e.code] = true;
    if (["Space","ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.code)) e.preventDefault();
    if (e.code.startsWith("Digit")) {
      const n = Number(e.code.slice(5)) - 1;
      if (n>=0 && n<6 && game.player.owned[n]) {
        game.player.weapon=n; game.player.scoped=false;
        document.getElementById("scopeOverlay").classList.add("hidden");
        document.getElementById("crosshairWrap").classList.toggle("hidden", game.mode!=="playing"&&game.mode!=="sky");
        renderWeaponBar();
      }
    } else if (e.code === "KeyF") toggleScope();
    else if (e.code === "KeyE") {
      if (game.mode==="inv") closeInventory();
      else if (game.mode==="playing" && game.nearInteract) {
        if (game.nearInteract.kind === "pulley") { for (const ob of game.objectives) completeObjective(ob); }
        else completeObjective(game.nearInteract);
      } else if (game.mode==="playing" || game.mode==="sky") openInventory();
    } else if (e.code === "KeyQ") dropActiveWeapon();
    else if (e.code === "KeyR") { game.player.tokens=Math.min(game.player.maxTokens,game.player.tokens+35); showToast("TOKEN CACHE FLUSHED (+35)",0.8); }
    else if (e.code === "KeyM") { const m=SFX.toggleMute(); showToast(m?"AUDIO MUTED":"AUDIO ON",0.9); }
    else if (e.code === "KeyP") togglePause();
  });
  window.addEventListener("keyup", e => { game.keys[e.code] = false; });

  // UI Buttons
  document.getElementById("btnNextSlide").addEventListener("click", () => {
    SFX.init();
    const full = BRIEFING_SLIDES[game.slideIdx];
    if (game.typeChars < full.length) { game.typeChars = full.length; document.getElementById("dialogueText").textContent = full; return; }
    if (game.slideIdx < BRIEFING_SLIDES.length - 1) { game.slideIdx++; game.typeChars = 0; updateBriefingUI(); }
    else { game.score=0; game.kills=0; buildLevel(0); lockPointer(); }
  });
  document.getElementById("btnOpenMissions").addEventListener("click", () => { SFX.init(); openMissions(); });
  document.getElementById("btnBackBriefing").addEventListener("click", startBriefing);
  document.getElementById("btnStartCampaign").addEventListener("click", () => { SFX.init(); game.score=0; game.kills=0; game.player.owned=[true,true,true,true,true,true]; buildLevel(0); lockPointer(); });
  document.getElementById("btnPlaySky").addEventListener("click", () => { SFX.init(); startSkyTransit(0); lockPointer(); });
  document.getElementById("btnToggleMuteTitle").addEventListener("click", e => { SFX.init(); e.currentTarget.textContent = SFX.toggleMute()?"🔇":"🔊"; });
  document.getElementById("btnCloseInv").addEventListener("click", closeInventory);
  document.getElementById("btnUseMed").addEventListener("click", () => { if(game.player.medkits>0){game.player.medkits--;game.player.hp=Math.min(game.player.maxHp,game.player.hp+60);SFX.pickup();openInventory();} });
  document.getElementById("btnUseBat").addEventListener("click", () => { if(game.player.batteries>0){game.player.batteries--;game.player.tokens=Math.min(game.player.maxTokens,game.player.tokens+260);SFX.pickup();openInventory();} });
  document.getElementById("btnUseShield").addEventListener("click", () => { if(game.player.shields>0){game.player.shields--;game.player.shieldTimer=6.0;SFX.ring();openInventory();} });

  // Boot!
  loadModels();
  renderMissionGrid();
  renderWeaponBar();
  startBriefing();

  let lastT = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastT) * 0.001); lastT = now;
    update(dt); render(); requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
