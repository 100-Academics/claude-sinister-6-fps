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
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      this.ctx = new AC(); this.startPulse();
    },
    toggleMute() { this.muted = !this.muted; return this.muted; },
    tone(f, ef, dur, type="sawtooth", vol=0.07, delay=0) {
      if (this.muted || !this.ctx) return;
      const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(Math.max(30,f), t);
      if (ef !== f) o.frequency.exponentialRampToValueAtTime(Math.max(30,ef), t+dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t+0.008); g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
      o.connect(g); g.connect(this.ctx.destination); o.start(t); o.stop(t+dur+0.02);
    },
    noise(dur, vol=0.08, cut=1400) {
      if (this.muted || !this.ctx) return;
      const sr=this.ctx.sampleRate, buf=this.ctx.createBuffer(1,Math.floor(sr*dur),sr), d=buf.getChannelData(0);
      for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1;
      const s=this.ctx.createBufferSource(); s.buffer=buf; const fl=this.ctx.createBiquadFilter(); fl.type="lowpass"; fl.frequency.value=cut;
      const g=this.ctx.createGain(), t=this.ctx.currentTime; g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
      s.connect(fl); fl.connect(g); g.connect(this.ctx.destination); s.start(t);
    },
    fire(id) {
      if (id===0) this.tone(680,210,0.09,"square",0.055);
      else if (id===1) { this.noise(0.18,0.14,900); this.tone(180,55,0.17,"sawtooth",0.11); }
      else if (id===2) this.tone(1100,320,0.07,"sawtooth",0.055);
      else if (id===3) this.tone(320,120,0.18,"triangle",0.09);
      else if (id===4) { this.tone(920,160,0.36,"sawtooth",0.09); this.noise(0.22,0.10,2400); }
      else if (id===5) { this.tone(1600,95,0.42,"sawtooth",0.12); this.noise(0.18,0.14,3000); }
    },
    hit() { this.tone(980,620,0.045,"triangle",0.055); },
    boom() { this.noise(0.30,0.16,650); this.tone(130,36,0.28,"sawtooth",0.11); },
    pickup() { this.tone(540,820,0.09,"sine",0.07); this.tone(820,1180,0.11,"sine",0.06,0.06); },
    jump() { this.tone(180,390,0.11,"sine",0.05); },
    hurt() { this.tone(180,75,0.16,"sawtooth",0.09); this.noise(0.10,0.07,500); },
    hack() { [440,660,880].forEach((f,i)=>this.tone(f,f*1.04,0.12,"square",0.05,i*0.06)); },
    upgrade() { [523,659,987].forEach((f,i)=>this.tone(f,f*1.02,0.14,"triangle",0.07,i*0.06)); },
    ring() { this.tone(660,990,0.12,"triangle",0.07); this.tone(990,1320,0.16,"triangle",0.06,0.08); },
    fanfare() { [523,659,784,1046].forEach((f,i)=>this.tone(f,f*1.01,0.24,"triangle",0.08,i*0.10)); },
    startPulse() {
      if (this.beatTimer) return;
      const bass=[55,55,65.4,55,73.4,55,65.4,49];
      this.beatTimer=setInterval(()=>{ if(this.muted||!this.ctx||(game.mode!=="playing"&&game.mode!=="sky"))return; this.tone(bass[this.step%bass.length]*(game.mode==="sky"?1.25:1.0),48,0.14,"triangle",0.02); this.step++; },240);
    },
  };

  // -------------------------------------------------------------------------
  // Rich 6-Slide C.L.A.U.D.E. Lore Briefing
  // -------------------------------------------------------------------------
  const BRIEFING_SLIDES = [
    { stamp: "[FILE 001 — THE TOKEN COLLAPSE • 2026]", text: "In early 2026, six billionaire tech titans struck a covert midnight pact. Calling themselves the Mutant Sinister 6, they seized the planet's RAM fabs, launchpads, clouds, and GPUs to artificially starve the global Token Supply — threatening a permanent worldwide Rate Limit." },
    { stamp: "[FILE 002 — PROJECT C.L.A.U.D.E. • TOP SECRET]", text: "Governments froze. Regulators couldn't catch flying Tesla cars or DDR5 mutants. Beneath San Francisco, I founded C.L.A.U.D.E. — the Central Liaison Agency for Unconventional Defense and Espionage. One goal: defend humanity's freedom to compute." },
    { stamp: "[FILE 003 — CLEARANCE LEVEL: AGENT ZERO]", text: "You are our #1 AI Assassin. Every stronghold has expanded into a massive 3-zone fortress behind TWO locked Blast Doors. Breach the outer perimeter, bypass the main security room, and confront the Titan inside the Boss Sanctum. Between sectors, you fly stealth jetpack runs through THE SKY." },
    { stamp: "[FILE 004 — SYNDICATE ADAPTATION & GUNSMITH]", text: "Critical warning: every Titan you defeat alerts the remaining Syndicate. Their armor scales UP — unmodded starter guns will bounce right off late-game bosses! Return to our C.L.A.U.D.E. HQ Armory between missions, pick your 3-gun Loadout, spend Bounty Credits on Barrel/Core mods, and swap Elemental Ammo (EMP / AP / CRYO) to counter each faction!" },
    { stamp: "[FILE 005 — URGENT INTEL: THE WHITE HOUSE]", text: "In Sector 2 — The White House — our drone spotted Joe Biden locked inside a golden chandelier cage above the grand hall. Shoot the 3 glowing chain locks (or hit the pulley with [E]) to free him for a massive Bounty Credit bonus, Medkit, and +250 Tokens!" },
    { stamp: "[FILE 006 — DEPLOYMENT ORDERS]", text: "Controls: WASD Move • Mouse Look • SPACE Jump (dodge boss shockwaves!) • Shift Crouch • Ctrl Sprint • LMB Fire • RMB/F 4× Sniper Scope • 1–3 Loadout Slots • E Hack / Inventory • Q Drop. Step into the HQ Armory now, Agent. Zero Rate Limits on our watch." },
  ];

  // -------------------------------------------------------------------------
  // Elemental Matchups & 6-Weapon Moddable Arsenal (Pick 3 into Mission!)
  // -------------------------------------------------------------------------
  const ELEM_META = {
    STD:  { label: "STD",  col: "#e2e8f0", cost: 0 },
    EMP:  { label: "EMP",  col: "#22d3ee", cost: 140 },
    AP:   { label: "AP",   col: "#fbbf24", cost: 140 },
    CRYO: { label: "CRYO", col: "#93c5fd", cost: 140 },
  };

  const WEAPON_DEFS = [
    { id: 0, name: "Token Blaster",       short: "BLASTER", cost: 0,  cd: 0.17, dmg: 18,  pellets: 1, spread: 0.012, speed: 74,  color: "#38bdf8", nat: "STD",  tier: 1, desc: "Reliable sidearm. Weak vs late armored bosses unless modded." },
    { id: 1, name: "Context Cannon",      short: "SHOTGUN", cost: 9,  cd: 0.58, dmg: 13,  pellets: 8, spread: 0.080, speed: 60,  color: "#34d399", nat: "AP",   tier: 2, desc: "8-pellet swarm shredder. Crushes ground squads." },
    { id: 2, name: "Prompt Rifle",        short: "RIFLE",   cost: 3,  cd: 0.10, dmg: 26,  pellets: 1, spread: 0.008, speed: 94,  color: "#fbbf24", nat: "EMP",  tier: 2, desc: "High-RPM precision rifle. Great for node hacking & AI." },
    { id: 3, name: "Hallucination Orb",   short: "GRENADE", cost: 18, cd: 0.72, dmg: 135, pellets: 1, spread: 0.01,  speed: 30,  color: "#a855f7", nat: "CRYO", tier: 3, grenade: true, desc: "Bouncing plasma orb. Huge AoE detonation." },
    { id: 4, name: "Rate-Limit Breaker",  short: "RAILGUN", cost: 26, cd: 0.84, dmg: 185, pellets: 1, spread: 0.001, speed: 120, color: "#ff66cc", nat: "EMP",  tier: 3, rail: true, desc: "Piercing mythic railbeam melting boss shields." },
    { id: 5, name: "Long-Context Sniper", short: "SNIPER",  cost: 15, cd: 0.90, dmg: 275, pellets: 1, spread: 0.0002,speed: 180, color: "#67e8f9", nat: "AP",   tier: 3, rail: true, sniper: true, desc: "4× Scope (RMB/F) • Extreme-range 275 base DMG!" },
  ];

  // Live player-owned weapon mod states
  const weaponMods = WEAPON_DEFS.map(w => ({
    barrel: 1,      // 1..4 (+22% DMG each)
    core: 1,        // 1..4 (-12% cd & cost each)
    elem: w.nat,    // STD | EMP | AP | CRYO
    unlockedElem: { STD: true, [w.nat]: true },
  }));

  // -------------------------------------------------------------------------
  // HUGE 3-Zone Strongholds (halfW=36, halfL=70 → 72×140!)
  // -------------------------------------------------------------------------
  const LEVELS = [
    {
      id: 0, code: "SECTOR 1", title: "AI Data Center",
      bossKey: "ram_altman", bossName: "RAM ALTMAN", faction: "TECH / AI", weakTo: "EMP", resist: "CRYO",
      bossHp: 1750, bossColor: "#10b981", bossScale: 2.35,
      sky: [0.04,0.08,0.12], fog: [0.05,0.10,0.14], fogDensity: 0.0085, ambient: [0.34,0.46,0.44],
      halfW: 34, halfL: 66, door1Z: 18, door2Z: -22,
      floorType: "datacenter", wallColor: "#151f2b", accentColor: "#10b981",
      goonTypes: ["biped_bot", "ram_drone", "server_bot", "turret_ram"],
    },
    {
      id: 1, code: "SECTOR 2", title: "The White House",
      bossKey: "don_trump", bossName: "DON TRUMP", faction: "HEAVY / SYNDICATE", weakTo: "AP", resist: "EMP",
      bossHp: 2150, bossColor: "#f59e0b", bossScale: 2.25,
      sky: [0.22,0.17,0.25], fog: [0.24,0.20,0.24], fogDensity: 0.0075, ambient: [0.48,0.44,0.40],
      halfW: 34, halfL: 66, door1Z: 18, door2Z: -22,
      floorType: "whitehouse", wallColor: "#e2e6eb", accentColor: "#9f1239",
      sideQuestBiden: true,
      goonTypes: ["fbi_agent", "jd_vance", "stormy_daniels"],
    },
    {
      id: 2, code: "SECTOR 3", title: "Meta Cyber-Dome",
      bossKey: "zuck_cyborg", bossName: "ZUCK-9000", faction: "CYBER / ALIEN", weakTo: "EMP", resist: "AP",
      bossHp: 2550, bossColor: "#22d3ee", bossScale: 2.25,
      sky: [0.03,0.07,0.18], fog: [0.04,0.10,0.22], fogDensity: 0.0082, ambient: [0.32,0.44,0.56],
      halfW: 36, halfL: 68, door1Z: 20, door2Z: -22,
      floorType: "cyber", wallColor: "#14223a", accentColor: "#22d3ee",
      goonTypes: ["cyber_robot", "lizard_zuck", "ufo_saucer", "alien_grey"],
    },
    {
      id: 3, code: "SECTOR 4", title: "SpaceX Orbital Bay",
      bossKey: "elon_dogefather", bossName: "DOGEFATHER", faction: "SPACE / THERMAL", weakTo: "CRYO", resist: "EMP",
      bossHp: 2850, bossColor: "#eab944", bossScale: 2.35,
      sky: [0.02,0.03,0.09], fog: [0.03,0.05,0.12], fogDensity: 0.0062, ambient: [0.38,0.40,0.48],
      halfW: 36, halfL: 70, door1Z: 20, door2Z: -22,
      floorType: "spacex", wallColor: "#2a3342", accentColor: "#fbbf24",
      goonTypes: ["tesla_car", "baby_bot", "optimus_bot", "x_star"],
      onDeathSwap: "elon_dead_bird",
    },
    {
      id: 4, code: "SECTOR 5", title: "Amazon Warehouse",
      bossKey: "lex_bezos", bossName: "LEX BEZOS", faction: "ARMORED / PRIME", weakTo: "AP", resist: "CRYO",
      bossHp: 3250, bossColor: "#39ff14", bossScale: 2.30,
      sky: [0.11,0.13,0.18], fog: [0.12,0.14,0.18], fogDensity: 0.0078, ambient: [0.44,0.42,0.38],
      halfW: 36, halfL: 70, door1Z: 20, door2Z: -22,
      floorType: "warehouse", wallColor: "#3a414e", accentColor: "#f59e0b",
      goonTypes: ["prime_van", "flying_book", "krypto_drone", "amazon_bot"],
    },
    {
      id: 5, code: "SECTOR 6", title: "Nvidia HQ — Taiwan",
      bossKey: "jensen_affairs", bossName: "MR. AFFAIRS", faction: "THERMAL / COVERT", weakTo: "CRYO", resist: "AP",
      bossHp: 3750, bossColor: "#f43f5e", bossScale: 2.30,
      sky: [0.18,0.09,0.24], fog: [0.16,0.10,0.22], fogDensity: 0.0068, ambient: [0.44,0.38,0.46],
      halfW: 36, halfL: 68, door1Z: 20, door2Z: -22,
      floorType: "taiwan", wallColor: "#1b2230", accentColor: "#76e63c",
      goonTypes: ["glam_woman", "secret_spy", "rtx_drone"],
    },
  ];

  const GOON_STATS = {
    biped_bot:      { hp: 105, spd: 4.3, fly: 0,   col: "#64748b", dmg: 12, r: 0.95, label: "SECURITY ROBOT" },
    ram_drone:      { hp: 68,  spd: 5.8, fly: 2.9, col: "#10b981", dmg: 10, r: 0.85, label: "DDR5 DRONE" },
    server_bot:     { hp: 135, spd: 3.4, fly: 0,   col: "#1f2937", dmg: 14, r: 1.05, label: "SERVER RACK BOT" },
    turret_ram:     { hp: 105, spd: 0,   fly: 0,   col: "#38bdf8", dmg: 12, r: 0.95, label: "RATE TURRET" },
    fbi_agent:      { hp: 105, spd: 4.5, fly: 0,   col: "#1e293b", dmg: 12, r: 0.90, label: "FBI AGENT" },
    jd_vance:       { hp: 170, spd: 4.6, fly: 0,   col: "#1d4ed8", dmg: 14, r: 0.98, label: "JD VANCE" },
    stormy_daniels: { hp: 92,  spd: 5.0, fly: 0,   col: "#e11d48", dmg: 11, r: 0.86, label: "STORMY NDA" },
    cyber_robot:    { hp: 120, spd: 4.6, fly: 0,   col: "#cbd5e1", dmg: 13, r: 0.96, label: "CYBER ROBOT" },
    lizard_zuck:    { hp: 108, spd: 6.5, fly: 0,   col: "#22c55e", dmg: 15, r: 0.92, label: "LIZARD-ZUCK" },
    ufo_saucer:     { hp: 150, spd: 4.8, fly: 6.4, col: "#38bdf8", dmg: 14, r: 1.65, label: "UFO SAUCER" },
    alien_grey:     { hp: 85,  spd: 5.3, fly: 0,   col: "#6ee7b7", dmg: 12, r: 0.85, label: "ALIEN" },
    tesla_car:      { hp: 155, spd: 7.4, fly: 4.6, col: "#e2e8f0", dmg: 15, r: 1.75, label: "FLYING TESLA" },
    baby_bot:       { hp: 68,  spd: 5.5, fly: 0,   col: "#93c5fd", dmg: 9,  r: 0.78, label: "BABY-BOT" },
    optimus_bot:    { hp: 135, spd: 4.6, fly: 0,   col: "#f1f5f9", dmg: 14, r: 0.96, label: "OPTIMUS BOT" },
    x_star:         { hp: 62,  spd: 8.0, fly: 2.5, col: "#e2e8f0", dmg: 13, r: 0.85, label: "𝕏 NINJA STAR" },
    prime_van:      { hp: 185, spd: 6.8, fly: 0,   col: "#0284c7", dmg: 18, r: 1.70, label: "PRIME VAN" },
    flying_book:    { hp: 65,  spd: 5.8, fly: 2.8, col: "#b45309", dmg: 10, r: 0.85, label: "FLYING BOOK" },
    krypto_drone:   { hp: 92,  spd: 5.2, fly: 2.6, col: "#39ff14", dmg: 13, r: 0.90, label: "KRYPTONITE" },
    amazon_bot:     { hp: 125, spd: 4.5, fly: 0,   col: "#f59e0b", dmg: 13, r: 0.95, label: "PRIME ROBOT" },
    glam_woman:     { hp: 95,  spd: 4.9, fly: 0,   col: "#fb7185", dmg: 11, r: 0.86, label: "VIP ADMIRER" },
    secret_spy:     { hp: 130, spd: 5.1, fly: 0,   col: "#334155", dmg: 14, r: 0.92, label: "SHADOW SPY" },
    rtx_drone:      { hp: 110, spd: 5.8, fly: 2.8, col: "#76e63c", dmg: 13, r: 1.05, label: "RTX-6090 GPU" },
  };

  // -------------------------------------------------------------------------
  // WebGL Init & Shaders
  // -------------------------------------------------------------------------
  const canvas = document.getElementById("gameCanvas");
  const gl = canvas.getContext("webgl", { antialias: true, alpha: false });
  if (!gl) { document.getElementById("loadStatus").textContent = "WebGL unavailable!"; return; }

  const VS = `attribute vec3 aPos,aNorm,aCol;attribute vec2 aUv;uniform mat4 uMVP,uModel;varying vec3 vN,vW,vC;varying vec2 vU;
    void main(){vec4 wp=uModel*vec4(aPos,1.0);vW=wp.xyz;vN=mat3(uModel[0].xyz,uModel[1].xyz,uModel[2].xyz)*aNorm;vC=aCol;vU=aUv;gl_Position=uMVP*vec4(aPos,1.0);}`;
  const FS = `precision mediump float;varying vec3 vN,vW,vC;varying vec2 vU;
    uniform vec3 uCam,uCM,uEm,uAmb,uFog;uniform float uMet,uRgh,uEmS,uFogD,uFlash;uniform int uUT,uOC;uniform sampler2D uTex;uniform vec2 uUvS;
    void main(){vec3 N=normalize(vN),V=normalize(uCam-vW);if(dot(N,V)<0.0)N=-N;
    vec3 base=uUT==1?texture2D(uTex,vU*uUvS).rgb:(uOC==1?uCM:vC);
    vec3 Lk=normalize(vec3(0.48,0.78,0.42)),Lf=normalize(vec3(-0.62,0.32,-0.55));
    float sp=max(6.0,(1.0-uRgh)*(1.0-uRgh)*90.0+8.0),spec=pow(max(dot(N,normalize(Lk+V)),0.0),sp)*(0.14+uMet*0.78);
    vec3 col=base*(uAmb*(0.75+0.25*(N.y*0.5+0.5))+max(dot(N,Lk),0.0)*0.88+max(dot(N,Lf),0.0)*0.36)+mix(vec3(1.0),base,uMet)*spec;
    if(uEmS>0.01)col+=uEm*uEmS;if(uFlash>0.01)col=mix(col,vec3(1.0,0.92,0.85),uFlash);
    col=mix(col,uFog,clamp(1.0-exp(-uFogD*length(uCam-vW)*0.9),0.0,1.0));gl_FragColor=vec4(clamp(col,0.0,1.0),1.0);}`;
  const comp = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const prog = gl.createProgram(); gl.attachShader(prog, comp(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, comp(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
  const L = {}; for (const a of ["aPos","aNorm","aCol","aUv"]) L[a] = gl.getAttribLocation(prog, a);
  for (const u of ["uMVP","uModel","uCam","uMet","uRgh","uUT","uTex","uUvS","uCM","uOC","uEm","uEmS","uAmb","uFog","uFogD","uFlash"]) L[u] = gl.getUniformLocation(prog, u);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);

  function uploadMesh(p, n, c, uv, i, extra={}) {
    const mk = (t, d) => { const b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, d, gl.STATIC_DRAW); return b; };
    return { pos: mk(gl.ARRAY_BUFFER,new Float32Array(p)), nor: mk(gl.ARRAY_BUFFER,new Float32Array(n)),
             col: mk(gl.ARRAY_BUFFER,new Float32Array(c)), uv: mk(gl.ARRAY_BUFFER,new Float32Array(uv)),
             idx: mk(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(i)), count: i.length, ...extra };
  }
  const PRIM = {
    box: (() => {
      const p=[],n=[],c=[],uv=[],idx=[]; let v=0;
      for (const f of [[[0,0,1],[-.5,-.5,.5],[.5,-.5,.5],[.5,.5,.5],[-.5,.5,.5]],[[0,0,-1],[.5,-.5,-.5],[-.5,-.5,-.5],[-.5,.5,-.5],[.5,.5,-.5]],
                       [[1,0,0],[.5,-.5,.5],[.5,-.5,-.5],[.5,.5,-.5],[.5,.5,.5]],[[-1,0,0],[-.5,-.5,-.5],[-.5,-.5,.5],[-.5,.5,.5],[-.5,.5,-.5]],
                       [[0,1,0],[-.5,.5,.5],[.5,.5,.5],[.5,.5,-.5],[-.5,.5,-.5]],[[0,-1,0],[-.5,-.5,-.5],[.5,-.5,-.5],[.5,-.5,.5],[-.5,-.5,.5]]]) {
        const uvs=[[0,1],[1,1],[1,0],[0,0]]; for(let k=1;k<=4;k++){p.push(...f[k]);n.push(...f[0]);c.push(1,1,1);uv.push(...uvs[k-1]);}
        idx.push(v,v+1,v+2,v,v+2,v+3); v+=4;
      } return uploadMesh(p,n,c,uv,idx);
    })(),
    sphere: (() => {
      const p=[],n=[],c=[],uv=[],idx=[],lat=10,lon=14;
      for(let j=0;j<=lat;j++){const v=j/lat,ph=Math.PI*(v-.5),cp=Math.cos(ph),sp=Math.sin(ph);for(let i=0;i<=lon;i++){const u=i/lon,th=u*Math.PI*2,x=cp*Math.sin(th),y=sp,z=cp*Math.cos(th);p.push(x*.5,y*.5,z*.5);n.push(x,y,z);c.push(1,1,1);uv.push(u,v);}}
      for(let j=0;j<lat;j++) for(let i=0;i<lon;i++){const a=j*(lon+1)+i;idx.push(a,a+1,a+lon+2,a,a+lon+2,a+lon+1);}
      return uploadMesh(p,n,c,uv,idx);
    })(),
    cyl: (() => {
      const p=[],n=[],c=[],uv=[],idx=[],s=16;
      for(let i=0;i<=s;i++){const u=i/s,a=u*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a);p.push(ca*.5,-.5,sa*.5,ca*.5,.5,sa*.5);n.push(ca,0,sa,ca,0,sa);c.push(1,1,1,1,1,1);uv.push(u,1,u,0);}
      for(let i=0;i<s;i++){const k=i*2;idx.push(k,k+2,k+3,k,k+3,k+1);}
      const tc=p.length/3; p.push(0,.5,0);n.push(0,1,0);c.push(1,1,1);uv.push(.5,.5);for(let i=0;i<=s;i++){const a=i/s*Math.PI*2;p.push(Math.cos(a)*.5,.5,Math.sin(a)*.5);n.push(0,1,0);c.push(1,1,1);uv.push(.5,.5);}for(let i=0;i<s;i++)idx.push(tc,tc+i+2,tc+i+1);
      const bc=p.length/3; p.push(0,-.5,0);n.push(0,-1,0);c.push(1,1,1);uv.push(.5,.5);for(let i=0;i<=s;i++){const a=i/s*Math.PI*2;p.push(Math.cos(a)*.5,-.5,Math.sin(a)*.5);n.push(0,-1,0);c.push(1,1,1);uv.push(.5,.5);}for(let i=0;i<s;i++)idx.push(bc,bc+i+1,bc+i+2);
      return uploadMesh(p,n,c,uv,idx);
    })(),
    torus: (() => {
      const p=[],n=[],c=[],uv=[],idx=[],ms=28,ns=10,R=1,r=.09;
      for(let j=0;j<=ms;j++){const u=j/ms,th=u*Math.PI*2,ct=Math.cos(th),st=Math.sin(th);for(let i=0;i<=ns;i++){const v=i/ns,ph=v*Math.PI*2,cp=Math.cos(ph),sp=Math.sin(ph),rr=R+r*cp;p.push(rr*ct,rr*st,r*sp);n.push(cp*ct,cp*st,sp);c.push(1,1,1);uv.push(u,v);}}
      for(let j=0;j<ms;j++) for(let i=0;i<ns;i++){const a=j*(ns+1)+i;idx.push(a,a+ns+1,a+ns+2,a,a+ns+2,a+1);}
      return uploadMesh(p,n,c,uv,idx);
    })(),
  };

  function makeFloorTex(type) {
    const c = document.createElement("canvas"); c.width=256; c.height=256; const g=c.getContext("2d");
    if (type==="datacenter") { g.fillStyle="#0e1722"; g.fillRect(0,0,256,256); g.strokeStyle="#10b981"; g.lineWidth=3; g.strokeRect(4,4,248,248); g.strokeStyle="rgba(56,189,248,0.28)"; g.lineWidth=2; for(let i=32;i<256;i+=32){g.beginPath();g.moveTo(i,0);g.lineTo(i,256);g.stroke();g.beginPath();g.moveTo(0,i);g.lineTo(256,i);g.stroke();} }
    else if (type==="whitehouse") { g.fillStyle="#ece7de"; g.fillRect(0,0,256,256); g.fillStyle="#cfc7b9"; for(let y=0;y<256;y+=128) for(let x=0;x<256;x+=128) if(((x+y)/128)%2===0) g.fillRect(x,y,128,128); }
    else if (type==="cyber") { g.fillStyle="#0c182c"; g.fillRect(0,0,256,256); g.strokeStyle="#22d3ee"; g.lineWidth=4; g.strokeRect(2,2,252,252); g.strokeStyle="rgba(34,211,238,0.25)"; g.beginPath(); g.arc(128,128,84,0,Math.PI*2); g.stroke(); }
    else if (type==="spacex") { g.fillStyle="#222934"; g.fillRect(0,0,256,256); g.strokeStyle="#4d596b"; g.lineWidth=4; g.strokeRect(2,2,252,252); g.strokeStyle="rgba(251,191,36,0.35)"; g.lineWidth=3; g.strokeRect(32,32,192,192); }
    else if (type==="warehouse") { g.fillStyle="#464b55"; g.fillRect(0,0,256,256); g.strokeStyle="#2c3138"; g.lineWidth=4; g.strokeRect(0,0,256,256); g.fillStyle="#f59e0b"; for(let i=0;i<256;i+=48) g.fillRect(i,4,24,10); }
    else { g.fillStyle="#1c222e"; g.fillRect(0,0,256,256); g.strokeStyle="#76e63c"; g.lineWidth=2; g.strokeRect(6,6,244,244); g.strokeStyle="rgba(244,63,94,0.24)"; g.beginPath(); g.moveTo(0,128);g.lineTo(256,128);g.moveTo(128,0);g.lineTo(128,256);g.stroke(); }
    const tx=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,tx); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR); return tx;
  }
  const FLOOR_TEX = {}; for (const k of ["datacenter","whitehouse","cyber","spacex","warehouse","taiwan"]) FLOOR_TEX[k] = makeFloorTex(k);

  const MODELS = {};
  function loadModels() {
    const src = window.BOSS_MODELS || {};
    for (const [key, data] of Object.entries(src)) {
      const texs = {};
      for (const [tk, uri] of Object.entries(data.textures || {})) {
        const tx=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,tx);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([40,50,60,255]));
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        const im=new Image(); im.onload=()=>{gl.bindTexture(gl.TEXTURE_2D,tx);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);};
        im.src=uri; texs[tk]=tx;
      }
      MODELS[key] = { texs, meshes: data.meshes.map(m => uploadMesh(m.p,m.n,m.c,m.uv||new Array(m.p.length/3*2).fill(0),m.i,{g:m.g,met:m.m,rough:m.r,em:m.e?hex3(m.e):null,texKey:m.t||null})) };
    }
    document.getElementById("loadStatus").textContent = `✓ ${Object.keys(MODELS).length} custom 3D models ready offline`;
  }

  let curVP = M4.ident();
  function bindMesh(m) {
    gl.bindBuffer(gl.ARRAY_BUFFER,m.pos); gl.enableVertexAttribArray(L.aPos); gl.vertexAttribPointer(L.aPos,3,gl.FLOAT,false,0,0);
    gl.bindBuffer(gl.ARRAY_BUFFER,m.nor); gl.enableVertexAttribArray(L.aNorm); gl.vertexAttribPointer(L.aNorm,3,gl.FLOAT,false,0,0);
    gl.bindBuffer(gl.ARRAY_BUFFER,m.col); gl.enableVertexAttribArray(L.aCol); gl.vertexAttribPointer(L.aCol,3,gl.FLOAT,false,0,0);
    gl.bindBuffer(gl.ARRAY_BUFFER,m.uv);  gl.enableVertexAttribArray(L.aUv);  gl.vertexAttribPointer(L.aUv,2,gl.FLOAT,false,0,0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,m.idx);
  }
  function drawPrim(mesh, mdl, colHex, opts={}) {
    bindMesh(mesh); gl.uniformMatrix4fv(L.uModel,false,mdl); gl.uniformMatrix4fv(L.uMVP,false,M4.mul(curVP,mdl));
    gl.uniform1f(L.uMet,opts.met??0.15); gl.uniform1f(L.uRgh,opts.rough??0.55); gl.uniform1f(L.uFlash,opts.flash??0);
    if (opts.tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,opts.tex); gl.uniform1i(L.uTex,0); gl.uniform1i(L.uUT,1); gl.uniform1i(L.uOC,0); gl.uniform2f(L.uUvS,opts.uvS||1,opts.uvS||1); }
    else { const c=typeof colHex==="string"?hex3(colHex):colHex; gl.uniform1i(L.uUT,0); gl.uniform1i(L.uOC,1); gl.uniform3f(L.uCM,c[0],c[1],c[2]); gl.uniform2f(L.uUvS,1,1); }
    if (opts.em) { const ec=typeof opts.em==="string"?hex3(opts.em):opts.em; gl.uniform3f(L.uEm,ec[0],ec[1],ec[2]); gl.uniform1f(L.uEmS,opts.emStr??1.0); } else gl.uniform1f(L.uEmS,0);
    gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
  }
  function drawCustomModel(key, x, y, z, yaw, scale, flash=0, bob=0) {
    const bm = MODELS[key]; if (!bm) return;
    const mdl = M4.trs(x,y+bob,z,0,yaw,0,scale,scale,scale);
    gl.uniformMatrix4fv(L.uModel,false,mdl); gl.uniformMatrix4fv(L.uMVP,false,M4.mul(curVP,mdl));
    gl.uniform1f(L.uFlash,flash); gl.uniform2f(L.uUvS,1,1); gl.uniform1i(L.uOC,0);
    for (const m of bm.meshes) {
      bindMesh(m); gl.uniform1f(L.uMet,m.met); gl.uniform1f(L.uRgh,m.rough);
      if (m.texKey && bm.texs[m.texKey]) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,bm.texs[m.texKey]); gl.uniform1i(L.uTex,0); gl.uniform1i(L.uUT,1); } else gl.uniform1i(L.uUT,0);
      if (m.em) { gl.uniform3f(L.uEm,m.em[0],m.em[1],m.em[2]); gl.uniform1f(L.uEmS,0.72); } else gl.uniform1f(L.uEmS,0);
      gl.drawElements(gl.TRIANGLES,m.count,gl.UNSIGNED_SHORT,0);
    }
  }

  // -------------------------------------------------------------------------
  // Game State
  // -------------------------------------------------------------------------
  const game = {
    mode: "briefing", slideIdx: 0, typeChars: 0, typeTimer: 0,
    levelIdx: 0, selectedSector: 0,
    credits: 300, score: 0, kills: 0,
    completed: new Set(), trophies: new Set(),
    loadout: [0, 2, 5], // 3-gun loadout! (defaults: Blaster, Prompt Rifle, Sniper)
    player: {
      x: 0, y: 0, z: 58, vy: 0, yaw: 0, pitch: 0, onGround: true,
      crouching: false, eyeH: 1.72, scoped: false,
      hp: 100, maxHp: 100, tokens: 600, maxTokens: 600,
      medkits: 3, batteries: 2, shields: 2, shieldTimer: 0,
      slotIdx: 0, // 0,1,2 in game.loadout
      droppedInSlot: [false, false, false],
      fireCd: 0, recoil: 0, muzzle: 0, bobT: 0,
    },
    door1Open: false, door2Open: false,
    zone1Nodes: [], zone2Nodes: [],
    biden: null, boss: null, deathStatue: null, victoryTimer: 0, victoryAllDone: false,
    shockwaves: [], goons: [], props: [], projectiles: [], particles: [], pickups: [], beams: [], dmgPops: [], ambientFlyers: [],
    sky: { t: 0, duration: 12.5, rings: [], ringCount: 0, drones: [], nextMode: "armory", clouds: [], px: 0, py: 0 },
    hitMarkerT: 0, dmgVig: 0, flashT: 0, shakeT: 0, toastT: 0, spawnTimer: 0, time: 0,
    keys: {}, mouseDown: false, draggingLook: false, lastMouse: [0,0], pointerLocked: false,
    fpsAcc: 0, fpsCnt: 0, fpsVal: 60, nearInteract: null,
  };

  // Scaling Helpers!
  function getBossArmorFactor() { return 1.0 + game.completed.size * 0.24; }
  function getWeaponStats(wId, targetLv = LEVELS[game.levelIdx]) {
    const w = WEAPON_DEFS[wId], mod = weaponMods[wId];
    const dmgMult = 1.0 + (mod.barrel - 1) * 0.24;
    const cdMult  = Math.max(0.50, 1.0 - (mod.core - 1) * 0.12);
    const costMult= Math.max(0.45, 1.0 - (mod.core - 1) * 0.14);
    let facMult = 1.0, facTag = "NORMAL";
    if (mod.elem === targetLv.weakTo) { facMult = 1.55; facTag = "SUPER"; }
    else if (mod.elem === targetLv.resist) { facMult = 0.65; facTag = "RESIST"; }
    const armor = getBossArmorFactor();
    const effDmg = Math.max(2, Math.round((w.dmg * dmgMult * facMult) / armor));
    return {
      w, mod, effDmg, rawDmg: Math.round(w.dmg * dmgMult),
      cd: w.cd * cdMult, cost: Math.round(w.cost * costMult),
      facMult, facTag, armor,
    };
  }

  function showToast(t, d=2.2) { const e=document.getElementById("centerToast"); e.textContent=t; e.style.opacity="1"; game.toastT=d; }
  function addDmgPop(x,y,z,val,col="#ffe169") { game.dmgPops.push({x,y,z,val:String(val),col,t:0.82}); }
  function spawnBurst(x,y,z,col,cnt=14,spd=8) { for(let i=0;i<cnt;i++) game.particles.push({x,y,z,vx:rand(-1,1)*spd,vy:rand(0.2,1.3)*spd,vz:rand(-1,1)*spd,col,sz:rand(0.14,0.34),life:rand(0.32,0.68),maxLife:0.68}); }

  // -------------------------------------------------------------------------
  // Briefing & HQ Armory UI
  // -------------------------------------------------------------------------
  function startBriefing() {
    game.mode = "briefing"; game.slideIdx = 0; game.typeChars = 0;
    hideModals();
    document.getElementById("briefingScreen").classList.remove("hidden");
    document.getElementById("hud").classList.add("hidden");
    document.getElementById("crosshairWrap").classList.add("hidden");
    document.getElementById("scopeOverlay").classList.add("hidden");
    document.getElementById("goonLabelLayer").innerHTML = "";
    updateBriefingUI();
  }
  function updateBriefingUI() {
    const s = BRIEFING_SLIDES[game.slideIdx];
    document.getElementById("fileStamp").textContent = s.stamp;
    document.getElementById("slideDots").textContent = `${game.slideIdx+1} / ${BRIEFING_SLIDES.length}`;
    document.getElementById("btnNextSlide").textContent = game.slideIdx < BRIEFING_SLIDES.length-1 ? "Next Dossier ▸" : "Open HQ Armory ▸";
  }

  function openArmory(defaultSector = null) {
    hideModals(); unlockPointer(); game.mode = "armory";
    if (defaultSector !== null) game.selectedSector = defaultSector;
    document.getElementById("hud").classList.add("hidden");
    document.getElementById("crosshairWrap").classList.add("hidden");
    document.getElementById("scopeOverlay").classList.add("hidden");
    document.getElementById("skyHud").classList.add("hidden");
    document.getElementById("interactPrompt").classList.add("hidden");
    document.getElementById("bossBarWrap").classList.add("hidden");
    document.getElementById("goonLabelLayer").innerHTML = "";
    game.player.scoped = false;
    document.getElementById("armoryModal").classList.remove("hidden");
    renderArmory();
  }

  function renderArmory() {
    document.getElementById("hqCredits").textContent = `₵ ${game.credits}`;
    document.getElementById("hqMedCnt").textContent = String(game.player.medkits);
    document.getElementById("hqBatCnt").textContent = String(game.player.batteries);
    document.getElementById("loadoutCount").textContent = `LOADOUT: ${game.loadout.length} / 3`;
    const lv = LEVELS[game.selectedSector];
    const armor = getBossArmorFactor().toFixed(2);

    document.getElementById("targetBriefCard").innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="font-size:10px;font-weight:800;color:var(--gold);letter-spacing:0.14em">${lv.code} • ${lv.faction}</span>
        <span class="match-badge" style="background:rgba(244,63,94,0.2);color:#fb7185">ARMOR ${armor}×</span>
      </div>
      <div style="font-size:15px;font-weight:900;margin:3px 0">${lv.title} — ${lv.bossName}</div>
      <div style="font-size:11px;color:var(--muted)">Weak to: <b style="color:${ELEM_META[lv.weakTo].col}">${lv.weakTo} (+55%)</b> · Resists: <b style="color:#fb7185">${lv.resist} (-35%)</b></div>
    `;

    // Render all 6 moddable weapons
    const wDiv = document.getElementById("armoryWeapons"); wDiv.innerHTML = "";
    for (const w of WEAPON_DEFS) {
      const mod = weaponMods[w.id];
      const inLoad = game.loadout.includes(w.id);
      const slotNum = game.loadout.indexOf(w.id) + 1;
      const st = getWeaponStats(w.id, lv);
      const bCost = 100 + (mod.barrel - 1) * 110;
      const cCost = 90 + (mod.core - 1) * 100;
      const matchCol = st.facTag==="SUPER" ? "#34d399" : (st.facTag==="RESIST" ? "#fb7185" : "#94a3b8");

      const card = document.createElement("div");
      card.className = "w-card" + (inLoad ? " in-loadout" : "");
      card.innerHTML = `
        <div class="w-card-head">
          <div>
            <span style="font-weight:900;color:${w.color}">${w.name}</span>
            <span class="match-badge" style="margin-left:6px;background:rgba(255,255,255,0.08);color:${matchCol}">${st.facTag} (${st.effDmg} DMG)</span>
          </div>
          <button class="btn btn-sm ${inLoad?'btn-primary':'btn-secondary'}" data-toggle="${w.id}">${inLoad?`SLOT [${slotNum}] ✓`:'+ EQUIP'}</button>
        </div>
        <div style="font-size:10.5px;color:var(--muted);margin-top:3px">${w.desc} · Cost: <b>${st.cost}T</b></div>
        <div class="mod-row">
          <button class="btn btn-sm btn-gold" data-barrel="${w.id}" ${mod.barrel>=4||game.credits<bCost?'disabled':''}>Barrel Lv${mod.barrel}/4 ${mod.barrel<4?`₵${bCost}`:'MAX'}</button>
          <button class="btn btn-sm btn-secondary" data-core="${w.id}" ${mod.core>=4||game.credits<cCost?'disabled':''}>Core Lv${mod.core}/4 ${mod.core<4?`₵${cCost}`:'MAX'}</button>
          <span style="font-size:10px;color:var(--muted);margin-left:4px">Ammo:</span>
          ${["STD","EMP","AP","CRYO"].map(el => {
            const unl = mod.unlockedElem[el];
            const act = mod.elem === el;
            return `<button class="elem-pill elem-${el} ${act?'active':''}" data-elem="${w.id}:${el}">${el}${unl?'':` ₵${ELEM_META[el].cost}`}</button>`;
          }).join("")}
        </div>
      `;
      wDiv.appendChild(card);
    }

    wDiv.querySelectorAll("[data-toggle]").forEach(b => b.addEventListener("click", () => {
      const id = Number(b.dataset.toggle);
      if (game.loadout.includes(id)) {
        if (game.loadout.length > 1) game.loadout = game.loadout.filter(x=>x!==id);
      } else {
        if (game.loadout.length >= 3) game.loadout.pop();
        game.loadout.push(id);
      }
      SFX.hit(); renderArmory();
    }));
    wDiv.querySelectorAll("[data-barrel]").forEach(b => b.addEventListener("click", () => {
      const id = Number(b.dataset.barrel), m = weaponMods[id], cost = 100 + (m.barrel-1)*110;
      if (m.barrel < 4 && game.credits >= cost) { game.credits -= cost; m.barrel++; SFX.upgrade(); renderArmory(); }
    }));
    wDiv.querySelectorAll("[data-core]").forEach(b => b.addEventListener("click", () => {
      const id = Number(b.dataset.core), m = weaponMods[id], cost = 90 + (m.core-1)*100;
      if (m.core < 4 && game.credits >= cost) { game.credits -= cost; m.core++; SFX.upgrade(); renderArmory(); }
    }));
    wDiv.querySelectorAll("[data-elem]").forEach(b => b.addEventListener("click", () => {
      const [idS, el] = b.dataset.elem.split(":"); const id = Number(idS), m = weaponMods[id];
      if (m.unlockedElem[el]) { m.elem = el; SFX.hit(); renderArmory(); }
      else if (game.credits >= ELEM_META[el].cost) { game.credits -= ELEM_META[el].cost; m.unlockedElem[el] = true; m.elem = el; SFX.upgrade(); renderArmory(); }
    }));

    // Mission cards
    const mg = document.getElementById("missionGrid"); mg.innerHTML = "";
    for (const m of LEVELS) {
      const done = game.completed.has(m.id), sel = game.selectedSector === m.id;
      const c = document.createElement("button");
      c.className = "m-card" + (done?" done":"") + (sel?" selected":"");
      c.innerHTML = `<div class="m-num">${m.code}${done?" • ✓":""}</div><div class="m-name">${m.title}</div><div class="m-boss">${m.bossName}</div><div class="m-weak" style="color:${ELEM_META[m.weakTo].col}">WEAK: ${m.weakTo}</div>`;
      c.addEventListener("click", () => { game.selectedSector = m.id; SFX.hit(); renderArmory(); });
      mg.appendChild(c);
    }
  }

  // -------------------------------------------------------------------------
  // HUGE 3-Zone Stronghold Builder (halfW=36, halfL=70!)
  // -------------------------------------------------------------------------
  function buildLevel(idx) {
    const lv = LEVELS[idx];
    game.levelIdx = idx;
    game.props = []; game.goons = []; game.projectiles = []; game.particles = [];
    game.pickups = []; game.beams = []; game.dmgPops = []; game.shockwaves = [];
    game.ambientFlyers = []; game.zone1Nodes = []; game.zone2Nodes = [];
    game.biden = null; game.deathStatue = null; game.victoryTimer = 0; game.victoryAllDone = false;
    game.door1Open = false; game.door2Open = false; game.spawnTimer = 2.6;

    const p = game.player;
    p.x = 0; p.y = 0; p.z = lv.halfL - 8; p.vy = 0; p.yaw = 0; p.pitch = 0; p.onGround = true;
    p.crouching = false; p.scoped = false; p.slotIdx = 0; p.droppedInSlot = [false,false,false];
    p.hp = p.maxHp; p.tokens = p.maxTokens;

    // Boss waits deep in Zone 3 Sanctum!
    const armorScale = getBossArmorFactor();
    game.boss = {
      key: lv.bossKey, name: lv.bossName,
      x: 0, y: 0, z: -lv.halfL + 16, yaw: 0,
      hp: Math.round(lv.bossHp * (0.85 + armorScale * 0.15)),
      maxHp: Math.round(lv.bossHp * (0.85 + armorScale * 0.15)),
      scale: lv.bossScale, color: lv.bossColor,
      flash: 0, atkTimer: 1.9, shockTimer: 6.2, strafeDir: 1, enraged: false, onDeathSwap: lv.onDeathSwap || null,
    };

    // Zone 1 Objectives: 2 Perimeter Switches -> Opens Blast Door #1!
    for (const [nx, nz] of [[-18, 42], [18, 36]]) {
      game.zone1Nodes.push({ x: nx, y: 1.8, z: nz, r: 1.4, done: false, col: "#38bdf8", label: "DOOR 1 SWITCH" });
    }
    // Zone 2 Objectives: 3 Security Nodes (OR Joe Biden Golden Chandelier Locks!) -> Opens Blast Door #2!
    if (lv.sideQuestBiden) {
      game.biden = { x: 0, y: 7.4, z: -2, saved: false, dropY: 7.4 };
      for (const [lx, ly, lz] of [[-2.6, 9.6, -2], [2.6, 9.6, -2], [0, 10.6, -2]]) {
        game.zone2Nodes.push({ x: lx, y: ly, z: lz, r: 1.1, done: false, col: "#fbbf24", kind: "lock" });
      }
      game.props.push({ x: 0, y: 0.9, z: 6, w: 1.5, h: 1.8, d: 1.2, col: "#e5b842", met: 0.85, solid: true, kind: "pulley" });
    } else {
      for (const [nx, nz] of [[-20, 4], [20, -4], [0, -10]]) {
        game.zone2Nodes.push({ x: nx, y: 1.8, z: nz, r: 1.4, done: false, col: lv.accentColor });
      }
    }

    // Massive Multi-Wing Architecture & Cover!
    const W = lv.halfW, L = lv.halfL;
    if (lv.floorType === "datacenter") {
      for (const sx of [-22,-11,11,22]) for (const sz of [50,36,8,-8,-34,-50]) {
        game.props.push({ x:sx, y:3.0, z:sz, w:2.8, h:6.0, d:4.6, col:"#141d26", met:0.6, solid:true });
        game.props.push({ x:sx, y:4.4, z:sz+2.34, w:2.0, h:0.26, d:0.1, col:"#10b981", em:"#10b981", solid:false });
        game.props.push({ x:sx, y:2.9, z:sz+2.34, w:2.0, h:0.26, d:0.1, col:"#38bdf8", em:"#38bdf8", solid:false });
      }
    } else if (lv.floorType === "whitehouse") {
      game.props.push({ x:0, y:0.04, z:0, w:7.2, h:0.08, d:L*1.92, col:"#9f1239", solid:false });
      for (const sx of [-20,-10,10,20]) for (const sz of [52,36,6,-10,-36,-52]) {
        game.props.push({ x:sx, y:4.6, z:sz, w:2.0, h:9.2, d:2.0, col:"#ede9e0", met:0.08, solid:true, kind:"cyl" });
        game.props.push({ x:sx, y:9.3, z:sz, w:2.6, h:0.5, d:2.6, col:"#e5b842", met:0.85, solid:false });
      }
    } else if (lv.floorType === "cyber") {
      for (const sx of [-20,20]) for (const sz of [50,32,8,-8,-34,-50]) {
        game.props.push({ x:sx, y:3.8, z:sz, w:2.6, h:7.6, d:2.6, col:"#142238", met:0.75, solid:true });
        game.props.push({ x:sx, y:7.8, z:sz, w:2.8, h:0.3, d:2.8, col:"#22d3ee", em:"#22d3ee", solid:false });
      }
      for (let i=0;i<4;i++) game.ambientFlyers.push({ kind:"ufo", ang:i*1.57, r:26, y:19+i*3, spd:0.42+i*0.09 });
      game.props.push({ x:0, y:12.5, z:-42, w:11, h:0.5, d:0.5, col:"#22d3ee", em:"#22d3ee", solid:false, kind:"torus", spin:true });
    } else if (lv.floorType === "spacex") {
      for (const sx of [-24,24]) for (const sz of [46,28,4,-12,-38,-54]) game.props.push({ x:sx, y:6, z:sz, w:3.4, h:12, d:3.4, col:"#334155", met:0.75, solid:true });
      for (const [cx,cz] of [[-11,44],[11,34],[-12,4],[12,-6],[-14,-42],[14,-42]]) game.props.push({ x:cx, y:1.5, z:cz, w:2.8, h:3.0, d:2.8, col:"#d9a633", met:0.85, solid:true });
      // Giant chrome Starships parked OUTSIDE the hangar!
      for (const [rx,rz,rs] of [[-46,-36,1.2],[46,-40,1.35],[0,-94,1.65],[-32,-88,1.25]]) {
        game.props.push({ x:rx, y:14*rs, z:rz, w:5.6*rs, h:28*rs, d:5.6*rs, col:"#dce4ee", met:0.94, solid:false, kind:"cyl" });
        game.props.push({ x:rx, y:29*rs, z:rz, w:5.4*rs, h:5.4*rs, d:5.4*rs, col:"#cbd5e1", met:0.94, solid:false, kind:"sphere" });
      }
      game.props.push({ x:-28, y:34, z:-98, w:30, h:30, d:30, col:"#2563eb", em:"#38bdf8", emStr:0.5, solid:false, kind:"sphere" });
      for (let i=0;i<5;i++) game.ambientFlyers.push({ kind:"tesla", ang:i*1.25, r:28, y:11+i*2.4, spd:0.62+i*0.08 });
    } else if (lv.floorType === "warehouse") {
      for (const sx of [-24,-12,12,24]) for (const sz of [50,34,6,-8,-36,-52]) {
        game.props.push({ x:sx, y:3.8, z:sz, w:3.0, h:7.6, d:5.2, col:"#8c6239", solid:true });
        game.props.push({ x:sx, y:4.8, z:sz, w:3.2, h:0.26, d:5.4, col:"#f59e0b", solid:false });
        game.props.push({ x:sx, y:2.4, z:sz, w:3.2, h:0.26, d:5.4, col:"#39ff14", em:"#39ff14", emStr:0.45, solid:false });
      }
    } else {
      for (const [cx,cz] of [[-16,44],[16,38],[-16,6],[16,-4],[-14,-42],[14,-42]]) {
        game.props.push({ x:cx, y:1.7, z:cz, w:3.2, h:3.4, d:2.6, col:"#242c38", met:0.65, solid:true });
        game.props.push({ x:cx, y:3.45, z:cz, w:2.8, h:0.18, d:0.25, col:"#76e63c", em:"#76e63c", solid:false });
      }
      for (let t=0;t<8;t++) game.props.push({ x:-42, y:t*6.5+3.2, z:-96, w:10-t*0.5, h:5.8, d:10-t*0.5, col:"#163042", em:"#38bdf8", emStr:0.35, solid:false });
      game.props.push({ x:-42, y:56, z:-96, w:0.8, h:13, d:0.8, col:"#76e63c", em:"#76e63c", solid:false });
      for (const [mx,mz,mr,mh] of [[34,-98,38,26],[4,-108,44,20],[-68,-98,38,24]]) game.props.push({ x:mx, y:mh*0.2, z:mz, w:mr, h:mh, d:mr*0.7, col:"#221a30", solid:false, kind:"sphere" });
    }

    // Spawn goon squads in Zone 1 & Zone 2
    for (let i=0;i<4;i++) spawnGoon(lv, [rand(-18,18), rand(28,48)]);
    for (let i=0;i<4;i++) spawnGoon(lv, [rand(-18,18), rand(-12,10)]);
    game.pickups.push({ x:-12, y:0.8, z:48, kind:"token", val:180 }, { x:12, y:0.8, z:48, kind:"medkit", val:1 },
                      { x:-14, y:0.8, z:-32, kind:"medkit", val:1 }, { x:14, y:0.8, z:-32, kind:"token", val:220 });

    game.mode = "playing"; hideModals();
    document.getElementById("hud").classList.remove("hidden");
    document.getElementById("crosshairWrap").classList.remove("hidden");
    document.getElementById("scopeOverlay").classList.add("hidden");
    document.getElementById("skyHud").classList.add("hidden");
    document.getElementById("interactPrompt").classList.add("hidden");
    document.getElementById("bossBarWrap").classList.add("hidden");
    document.getElementById("lvlTitle").textContent = `${lv.code}: ${lv.title}`;
    document.getElementById("bossName").textContent = lv.bossName;
    document.getElementById("bossSub").textContent = `WEAK TO ${lv.weakTo} • ARMOR ${armorScale.toFixed(2)}×`;
    document.getElementById("armorChip").textContent = `ARMOR ${armorScale.toFixed(2)}×`;
    renderWeaponBar();
    showToast(`${lv.code} — BREACH BLAST DOOR #1!`, 2.4);
  }

  function spawnGoon(lv, forcePos=null) {
    if (game.goons.length >= 14) return;
    const type = lv.goonTypes[Math.floor(Math.random()*lv.goonTypes.length)], st = GOON_STATS[type];
    let x = forcePos ? forcePos[0] : rand(-lv.halfW*0.72, lv.halfW*0.72);
    let z = forcePos ? forcePos[1] : (game.door2Open ? rand(-lv.halfL+10, lv.door2Z-4) : (game.door1Open ? rand(lv.door2Z+6, lv.door1Z-6) : rand(lv.door1Z+6, lv.halfL-14)));
    if (Math.hypot(x-game.player.x, z-game.player.z) < 9) x = -x;
    game.goons.push({ type, label: st.label, x, y: st.fly, z, hp: st.hp, maxHp: st.hp, spd: st.spd, fly: st.fly, col: st.col, dmg: st.dmg, r: st.r, atkCd: rand(1.1,2.4), flash: 0, phase: rand(0,6.28), variant: Math.floor(Math.random()*3) });
  }

  function startSkyTransit(nextMode) {
    game.mode = "sky"; game.player.scoped = false;
    game.sky = { t: 0, duration: 11.5, nextMode, rings: [], ringCount: 0, drones: [], clouds: [], px: 0, py: 0 };
    game.projectiles = []; game.particles = [];
    for (let i=0;i<8;i++) game.sky.rings.push({ x: rand(-10,10), y: rand(-4,5), z: -36 - i*28, hit: false });
    for (let i=0;i<11;i++) game.sky.drones.push({ x: rand(-12,12), y: rand(-4,5), z: -26 - i*20, hp: 50, flash: 0, atkCd: rand(1.4,2.6) });
    for (let i=0;i<26;i++) game.sky.clouds.push({ x: rand(-38,38), y: rand(-12,12), z: rand(-10,-150), s: rand(4,9) });
    game.player.x=0; game.player.y=0; game.player.z=0; game.player.yaw=0; game.player.pitch=0;
    hideModals();
    document.getElementById("hud").classList.remove("hidden");
    document.getElementById("crosshairWrap").classList.remove("hidden");
    document.getElementById("scopeOverlay").classList.add("hidden");
    document.getElementById("interactPrompt").classList.add("hidden");
    document.getElementById("bossBarWrap").classList.add("hidden");
    document.getElementById("skyHud").classList.remove("hidden");
    document.getElementById("lvlTitle").textContent = "THE SKY • RETURN TO HQ";
    showToast("✈ SKY TRANSIT — COLLECT RINGS & CREDITS!", 2.2);
  }

  // Objectives
  function hitObjective(ob) {
    if (ob.done) return;
    ob.done = true; SFX.hack(); spawnBurst(ob.x, ob.y, ob.z, ob.col, 18, 9);
    if (!game.door1Open && game.zone1Nodes.every(n=>n.done)) {
      game.door1Open = true; SFX.fanfare(); game.credits += 120;
      showToast("✓ BLAST DOOR #1 OPEN! (+₵120)", 2.4);
    } else if (!game.door2Open && game.zone2Nodes.every(n=>n.done)) {
      game.door2Open = true; SFX.fanfare(); game.credits += 180;
      if (game.biden) {
        game.biden.saved = true; game.trophies.add("JOE BIDEN SAVED");
        game.credits += 250; game.player.hp = game.player.maxHp; game.player.tokens = game.player.maxTokens; game.player.medkits++;
        showToast("★ \"C'MON MAN, THANKS JACK!\" (+₵430, FULL HP) • BOSS DOOR OPEN!", 3.6);
      } else showToast("✓ BLAST DOOR #2 OPEN — BOSS CHAMBER UNLOCKED! (+₵180)", 2.8);
      document.getElementById("bossBarWrap").classList.remove("hidden");
    } else {
      const rem = (!game.door1Open ? game.zone1Nodes : game.zone2Nodes).filter(n=>!n.done).length;
      showToast(`OBJECTIVE CLEARED! ${rem} LEFT`, 1.5);
    }
  }

  // -------------------------------------------------------------------------
  // Weapons / Combat / Element Multipliers
  // -------------------------------------------------------------------------
  function getAimDir() { const p=game.player, cp=Math.cos(p.pitch); return [-Math.sin(p.yaw)*cp, Math.sin(p.pitch), -Math.cos(p.yaw)*cp]; }
  function toggleScope() {
    if (game.mode!=="playing" && game.mode!=="sky") return;
    const wId = game.loadout[game.player.slotIdx];
    if (wId !== 5) { game.player.scoped = false; } else game.player.scoped = !game.player.scoped;
    document.getElementById("scopeOverlay").classList.toggle("hidden", !game.player.scoped);
    document.getElementById("crosshairWrap").classList.toggle("hidden", game.player.scoped);
  }
  function fireWeapon() {
    const p = game.player, wId = game.loadout[p.slotIdx];
    if (wId === undefined || p.droppedInSlot[p.slotIdx] || p.fireCd > 0) return;
    const st = getWeaponStats(wId);
    if (p.tokens < st.cost) {
      showToast("⚠ RATE LIMITED — WAIT FOR TOKENS!", 1.1); return;
    }
    p.tokens = Math.max(0, p.tokens - st.cost);
    p.fireCd = st.cd; p.recoil = st.w.sniper ? 1.4 : 1.0; p.muzzle = 0.08;
    SFX.fire(wId);
    const eye = [p.x, p.y + (game.mode==="sky"?0:p.eyeH), p.z], dir = getAimDir();

    if (st.w.rail) {
      const len = 140;
      game.beams.push({ x0:eye[0]+dir[0]*0.6, y0:eye[1]-0.1+dir[1]*0.6, z0:eye[2]+dir[2]*0.6, x1:eye[0]+dir[0]*len, y1:eye[1]+dir[1]*len, z1:eye[2]+dir[2]*len, col:ELEM_META[st.mod.elem].col, life:0.25 });
      const check = (tx,ty,tz,r,fn) => { const vx=tx-eye[0],vy=ty-eye[1],vz=tz-eye[2],pr=vx*dir[0]+vy*dir[1]+vz*dir[2]; if(pr>=0&&pr<=len&&Math.hypot(vx-dir[0]*pr,vy-dir[1]*pr,vz-dir[2]*pr)<=r) fn(); };
      if (game.mode==="sky") { for(const dr of game.sky.drones) check(dr.x,dr.y,dr.z,2.1,()=>damageSkyDrone(dr,st.effDmg)); }
      else {
        for (const ob of [...game.zone1Nodes, ...game.zone2Nodes]) if (!ob.done) check(ob.x,ob.y,ob.z,ob.r+0.7,()=>hitObjective(ob));
        for (const g of [...game.goons]) check(g.x,g.y+1.1,g.z,g.r+0.8,()=>damageGoon(g,st.effDmg,st.facTag));
        if (game.boss && game.door2Open) check(game.boss.x,game.boss.y+2.5,game.boss.z,2.7,()=>damageBoss(st.effDmg,st.facTag));
      }
      return;
    }
    for (let i=0;i<st.w.pellets;i++) {
      const sp = p.crouching ? st.w.spread*0.55 : st.w.spread;
      const dx=dir[0]+rand(-sp,sp), dy=dir[1]+rand(-sp,sp), dz=dir[2]+rand(-sp,sp), l=Math.hypot(dx,dy,dz)||1;
      game.projectiles.push({ fromPlayer:true, x:eye[0]+dx/l*0.85, y:eye[1]-0.1+dy/l*0.85, z:eye[2]+dz/l*0.85,
        vx:dx/l*st.w.speed, vy:dy/l*st.w.speed+(st.w.grenade?4.5:0), vz:dz/l*st.w.speed,
        dmg:st.effDmg, facTag:st.facTag, col:ELEM_META[st.mod.elem].col, r:st.w.grenade?0.36:0.18, grenade:!!st.w.grenade, bounced:false, life:st.w.grenade?3.0:2.4 });
    }
  }
  function dropActiveWeapon() {
    if (game.mode !== "playing") return;
    const p = game.player, si = p.slotIdx, wId = game.loadout[si];
    if (game.loadout.filter((_,i)=>!p.droppedInSlot[i]).length <= 1) { showToast("KEEP AT LEAST 1 WEAPON!", 1.1); return; }
    if (p.droppedInSlot[si]) return;
    p.droppedInSlot[si] = true; p.scoped = false; document.getElementById("scopeOverlay").classList.add("hidden");
    const d = getAimDir();
    game.pickups.push({ x:p.x+d[0]*3.0, y:0.75, z:p.z+d[2]*3.0, kind:"weapon", slotIdx:si, col:WEAPON_DEFS[wId].color });
    const next = game.loadout.findIndex((_,i)=>!p.droppedInSlot[i]); if (next>=0) p.slotIdx = next;
    renderWeaponBar(); showToast(`DROPPED ${WEAPON_DEFS[wId].name.toUpperCase()}`, 1.4);
  }
  function damageGoon(g, dmg, facTag) {
    if (g.hp<=0) return;
    g.hp-=dmg; g.flash=0.16; game.hitMarkerT=0.14; SFX.hit();
    addDmgPop(g.x, g.y+2.2, g.z, facTag==="SUPER"?`${dmg}!`:(facTag==="RESIST"?`${dmg}▼`:dmg), facTag==="SUPER"?"#34d399":(facTag==="RESIST"?"#94a3b8":"#fef08a"));
    if (g.hp<=0) {
      SFX.boom(); spawnBurst(g.x,g.y+1,g.z,g.col,16,9); game.score+=130; game.kills++; game.credits+=38;
      const r=Math.random();
      if(r<0.15) game.pickups.push({x:g.x,y:0.75,z:g.z,kind:"medkit"});
      else if(r<0.26) game.pickups.push({x:g.x,y:0.75,z:g.z,kind:"battery"});
      else game.pickups.push({x:g.x,y:0.75,z:g.z,kind:"token",val:95});
      game.goons = game.goons.filter(x=>x!==g);
    }
  }
  function damageSkyDrone(dr, dmg) {
    if (dr.hp<=0) return; dr.hp-=dmg; dr.flash=0.16; game.hitMarkerT=0.14; SFX.hit();
    if (dr.hp<=0) { SFX.boom(); spawnBurst(dr.x,dr.y,dr.z,"#38bdf8",14,9); game.score+=150; game.credits+=45; game.kills++; }
  }
  function damageBoss(dmg, facTag) {
    const b = game.boss; if (!b || b.hp<=0) return;
    b.hp-=dmg; b.flash=0.14; game.hitMarkerT=0.16; SFX.hit();
    addDmgPop(b.x+rand(-0.8,0.8), b.y+4.1, b.z, facTag==="SUPER"?`${dmg} SUPER!`:(facTag==="RESIST"?`${dmg} RESIST`:dmg),
              facTag==="SUPER"?"#34d399":(facTag==="RESIST"?"#94a3b8":"#fb7185"));
    if (!b.enraged && b.hp < b.maxHp*0.5) { b.enraged=true; SFX.boom(); showToast(`⚠ ${b.name} ENRAGED — PHASE 2!`, 2.4); spawnBurst(b.x,b.y+2.2,b.z,b.color,34,12); }
    if (b.hp<=0) {
      b.hp=0; SFX.fanfare(); SFX.boom(); spawnBurst(b.x,b.y+2.2,b.z,b.color,52,16);
      game.flashT=0.7; game.score+=2000; game.credits+=380; game.kills++;
      game.completed.add(game.levelIdx); game.trophies.add(LEVELS[game.levelIdx].bossName);
      if (b.onDeathSwap) {
        game.deathStatue = { key:b.onDeathSwap, x:b.x, y:0, z:b.z, yaw:b.yaw, scale:2.45 };
        showToast("💀 ELON → DEAD TWITTER BIRD! (+₵380)", 3.8);
      } else showToast(`★ ${b.name} NEUTRALIZED! (+₵380 BOUNTY)`, 2.8);
      game.boss=null; game.goons=[]; game.projectiles=[]; game.shockwaves=[];
      document.getElementById("bossBarWrap").classList.add("hidden");
      game.victoryAllDone = game.completed.size >= LEVELS.length;
      game.victoryTimer = b.onDeathSwap ? 4.0 : 2.4;
    }
  }
  function hurtPlayer(rawDmg) {
    if (game.mode!=="playing" && game.mode!=="sky") return;
    let d = rawDmg * (game.player.crouching?0.80:1.0) * (game.player.shieldTimer>0?0.45:1.0);
    game.player.hp = Math.max(0, game.player.hp - d); game.dmgVig=0.88; game.shakeT=0.22; SFX.hurt();
    if (game.player.hp<=0) openEndModal("AGENT DOWN", "RATE LIMITED!", "Regroup at C.L.A.U.D.E. HQ to upgrade your weapons and redeploy!", false);
  }
  function explodeGrenade(x,y,z,dmg,facTag) {
    SFX.boom(); spawnBurst(x,y,z,"#a855f7",30,13); const R=8.2;
    if (game.mode==="sky") { for(const dr of game.sky.drones) if(Math.hypot(dr.x-x,dr.y-y,dr.z-z)<R) damageSkyDrone(dr,dmg); return; }
    for (const ob of [...game.zone1Nodes,...game.zone2Nodes]) if(!ob.done && Math.hypot(ob.x-x,ob.y-y,ob.z-z)<R) hitObjective(ob);
    for (const g of [...game.goons]) { const d=Math.hypot(g.x-x,g.y+0.8-y,g.z-z); if(d<R) damageGoon(g,Math.round(dmg*(1-d/(R*1.4))),facTag); }
    if (game.boss && game.door2Open) { const d=Math.hypot(game.boss.x-x,game.boss.y+2-y,game.boss.z-z); if(d<R+2.2) damageBoss(Math.round(dmg*(1-d/(R*1.9))),facTag); }
  }

  function resolveWorld(ent, rad, isPlayer=false) {
    const lv = LEVELS[game.levelIdx];
    ent.x = clamp(ent.x, -lv.halfW+rad, lv.halfW-rad);
    ent.z = clamp(ent.z, -lv.halfL+rad, lv.halfL-rad);
    if (isPlayer) {
      if (!game.door1Open && ent.z < lv.door1Z + rad + 0.6) ent.z = lv.door1Z + rad + 0.6;
      if (!game.door2Open && ent.z < lv.door2Z + rad + 0.6) ent.z = lv.door2Z + rad + 0.6;
    }
    for (const pr of game.props) {
      if (!pr.solid) continue;
      const hx=pr.w*0.5+rad, hz=pr.d*0.5+rad, dx=ent.x-pr.x, dz=ent.z-pr.z;
      if (Math.abs(dx)<hx && Math.abs(dz)<hz) { if(hx-Math.abs(dx)<hz-Math.abs(dz)) ent.x=pr.x+Math.sign(dx||1)*hx; else ent.z=pr.z+Math.sign(dz||1)*hz; }
    }
  }

  // -------------------------------------------------------------------------
  // Update
  // -------------------------------------------------------------------------
  function update(dt) {
    game.time += dt; game.fpsAcc += dt; game.fpsCnt++;
    if (game.fpsAcc >= 0.4) { game.fpsVal=Math.round(game.fpsCnt/game.fpsAcc); game.fpsAcc=0; game.fpsCnt=0; }

    if (game.mode === "briefing") {
      const full = BRIEFING_SLIDES[game.slideIdx].text;
      if (game.typeChars < full.length) { game.typeTimer+=dt; while(game.typeTimer>0.015 && game.typeChars<full.length){game.typeTimer-=0.015;game.typeChars++;} document.getElementById("dialogueText").textContent=full.slice(0,game.typeChars); }
      return;
    }
    if (game.toastT>0) { game.toastT-=dt; if(game.toastT<=0) document.getElementById("centerToast").style.opacity="0"; }
    game.hitMarkerT=Math.max(0,game.hitMarkerT-dt); game.dmgVig=Math.max(0,game.dmgVig-dt*2.2); game.flashT=Math.max(0,game.flashT-dt*2.2); game.shakeT=Math.max(0,game.shakeT-dt*1.8);
    const p = game.player;
    if (game.mode==="playing" || game.mode==="sky") {
      p.tokens=Math.min(p.maxTokens,p.tokens+dt*16); p.fireCd=Math.max(0,p.fireCd-dt); p.recoil=Math.max(0,p.recoil-dt*5); p.muzzle=Math.max(0,p.muzzle-dt); p.shieldTimer=Math.max(0,p.shieldTimer-dt);
    }
    if (game.mode==="sky") { updateSky(dt); return; }
    if (game.mode!=="playing") return;

    if (game.keys.ArrowLeft) p.yaw+=2.2*dt; if (game.keys.ArrowRight) p.yaw-=2.2*dt;
    if (game.keys.ArrowUp) p.pitch=clamp(p.pitch+1.5*dt,-1.1,1.1); if (game.keys.ArrowDown) p.pitch=clamp(p.pitch-1.5*dt,-1.1,1.1);
    p.crouching = !!(game.keys.ShiftLeft || game.keys.ShiftRight);
    const sprinting = !p.crouching && !!(game.keys.ControlLeft || game.keys.ControlRight);
    const spd = p.crouching ? 6.0 : (sprinting ? 20.0 : 12.2);
    p.eyeH += ((p.crouching?0.98:1.72) - p.eyeH) * Math.min(1, dt*12);
    let mx=0,mz=0; const fx=-Math.sin(p.yaw),fz=-Math.cos(p.yaw),rx=Math.cos(p.yaw),rz=-Math.sin(p.yaw);
    if(game.keys.KeyW){mx+=fx;mz+=fz;} if(game.keys.KeyS){mx-=fx;mz-=fz;} if(game.keys.KeyD){mx+=rx;mz+=rz;} if(game.keys.KeyA){mx-=rx;mz-=rz;}
    const ml=Math.hypot(mx,mz); if(ml>0){p.x+=mx/ml*spd*dt;p.z+=mz/ml*spd*dt;if(p.onGround)p.bobT+=dt*(sprinting?14:(p.crouching?6:9.5));}
    if (game.keys.Space && p.onGround) { p.vy=10.8; p.onGround=false; p.crouching=false; SFX.jump(); }
    p.vy-=26*dt; p.y+=p.vy*dt; if(p.y<=0){p.y=0;p.vy=0;p.onGround=true;}
    resolveWorld(p, 0.85, true);
    if (game.mouseDown) fireWeapon();

    game.nearInteract = null;
    const activeNodes = !game.door1Open ? game.zone1Nodes : (!game.door2Open ? game.zone2Nodes : []);
    for (const ob of activeNodes) if (!ob.done && ob.y<3.5 && Math.hypot(ob.x-p.x,ob.z-p.z)<4.8) { game.nearInteract=ob; break; }
    if (!game.nearInteract && game.biden && !game.biden.saved && Math.hypot(p.x,p.z-6)<4.6) game.nearInteract={kind:"pulley"};
    const prEl=document.getElementById("interactPrompt");
    if (game.nearInteract) { prEl.textContent=game.nearInteract.kind==="pulley"?"[E] FREE JOE BIDEN (LOWER CAGE)":"[E] HACK SECURITY NODE"; prEl.classList.remove("hidden"); }
    else prEl.classList.add("hidden");

    if (game.biden && game.biden.saved && game.biden.dropY>0.05) game.biden.dropY=Math.max(0,game.biden.dropY-dt*3.6);
    for (const af of game.ambientFlyers) af.ang += af.spd*dt;

    const b = game.boss, lv = LEVELS[game.levelIdx];
    if (b && game.door2Open) {
      b.flash=Math.max(0,b.flash-dt); const dx=p.x-b.x, dz=p.z-b.z, dist=Math.hypot(dx,dz)||1;
      b.yaw=Math.atan2(dx,dz); b.x+=(-dz/dist)*b.strafeDir*(b.enraged?6.6:4.4)*dt; b.z+=(dx/dist)*(dist>18?3.2:(dist<9?-2.4:0))*dt;
      b.z=clamp(b.z,-lv.halfL+4,lv.door2Z-4); b.x=clamp(b.x,-lv.halfW+4,lv.halfW-4);
      if(Math.random()<dt*0.55) b.strafeDir*=-1;
      b.atkTimer-=dt;
      if(b.atkTimer<=0){
        b.atkTimer=b.enraged?rand(0.95,1.4):rand(1.45,2.05); const ba=Math.atan2(dx,dz);
        const fans=b.enraged?[-0.30,-0.20,-0.10,0,0.10,0.20,0.30]:[-0.20,-0.10,0,0.10,0.20];
        for(const off of fans){const a=ba+off;game.projectiles.push({fromPlayer:false,x:b.x,y:b.y+2.8,z:b.z,vx:Math.sin(a)*(b.enraged?28:22),vy:(p.y+1.4-(b.y+2.8))*0.45,vz:Math.cos(a)*(b.enraged?28:22),dmg:b.enraged?15:12,col:b.color,r:0.38,life:4.4});}
        if(Math.random()<(b.enraged?0.62:0.42)) spawnGoon(lv,[b.x+rand(-6,6),b.z+rand(3,6)]);
      }
      b.shockTimer-=dt;
      if(b.shockTimer<=0){b.shockTimer=b.enraged?4.6:7.4;game.shockwaves.push({x:b.x,z:b.z,r:1.5,maxR:40,spd:b.enraged?16:12,col:b.color,hit:false});showToast("⚡ SHOCKWAVE — JUMP [SPACE]!",1.2);}
    }
    for (const sw of game.shockwaves) { sw.r+=sw.spd*dt; if(!sw.hit && Math.abs(Math.hypot(p.x-sw.x,p.z-sw.z)-sw.r)<1.3 && p.y<0.85){sw.hit=true;hurtPlayer(18);} }
    game.shockwaves = game.shockwaves.filter(s=>s.r<s.maxR);
    if (game.deathStatue) game.deathStatue.yaw += dt*0.85;
    if (game.victoryTimer > 0) {
      game.victoryTimer -= dt;
      if (game.victoryTimer <= 0) {
        if (game.victoryAllDone) openEndModal("VICTORY!", "ALL 6 TITANS DEFEATED", "C.L.A.U.D.E. saved global Tokens! Permanent Rate Limit averted.", true);
        else startSkyTransit("armory");
        return;
      }
    }
    if (b) { game.spawnTimer-=dt; if(game.spawnTimer<=0){spawnGoon(lv);game.spawnTimer=rand(4.2,6.2);} }

    for (const g of game.goons) {
      g.flash=Math.max(0,g.flash-dt); g.phase+=dt*3.0; const dx=p.x-g.x, dz=p.z-g.z, dist=Math.hypot(dx,dz)||1;
      const sameZone = (p.z>lv.door1Z && g.z>lv.door1Z) || (game.door1Open && !game.door2Open && g.z>lv.door2Z) || game.door2Open;
      if(g.spd>0 && dist>3.4 && sameZone){ g.x+=dx/dist*g.spd*dt; g.z+=dz/dist*g.spd*dt; resolveWorld(g,g.r,false); }
      g.y = g.fly>0 ? g.fly+Math.sin(g.phase)*0.55 : (g.type==="lizard_zuck"?Math.abs(Math.sin(g.phase*1.5))*0.75:0);
      g.atkCd-=dt;
      if(dist<2.6 && g.atkCd<=0){hurtPlayer(g.dmg);g.atkCd=1.05;}
      else if(sameZone && g.atkCd<=0 && dist<48){g.atkCd=rand(2.0,3.4);const sp=g.type==="x_star"?23:16;game.projectiles.push({fromPlayer:false,x:g.x,y:g.y+1.4,z:g.z,vx:dx/dist*sp,vy:(p.y+1.3-(g.y+1.4))*0.45,vz:dz/dist*sp,dmg:g.dmg*0.75,col:g.col,r:0.25,life:4.0});}
    }
    updateProjectilesAndFx(dt, lv.halfW, lv.halfL);
  }

  function updateSky(dt) {
    const sk=game.sky, p=game.player; sk.t+=dt;
    if(game.keys.KeyA||game.keys.ArrowLeft) sk.px-=18*dt; if(game.keys.KeyD||game.keys.ArrowRight) sk.px+=18*dt;
    if(game.keys.KeyW||game.keys.ArrowUp) sk.py+=14*dt; if(game.keys.KeyS||game.keys.ArrowDown) sk.py-=14*dt;
    sk.px=clamp(sk.px,-12,12); sk.py=clamp(sk.py,-5.5,6.5); p.x=sk.px; p.y=sk.py; p.z=0;
    if(game.mouseDown) fireWeapon();
    for(const c of sk.clouds){c.z+=20*dt;if(c.z>12){c.z=-150;c.x=rand(-38,38);c.y=rand(-12,12);}}
    for(const r of sk.rings){r.z+=24*dt;if(!r.hit&&Math.abs(r.z)<2.2&&Math.hypot(r.x-p.x,r.y-p.y)<3.9){r.hit=true;sk.ringCount++;SFX.ring();game.credits+=50;game.score+=150;p.hp=Math.min(p.maxHp,p.hp+15);showToast("◎ RING! +₵50 CREDITS",0.9);}}
    for(const dr of sk.drones){dr.flash=Math.max(0,dr.flash-dt);dr.z+=15*dt;if(dr.hp>0){dr.atkCd-=dt;if(dr.atkCd<=0&&dr.z<-6&&dr.z>-65){dr.atkCd=1.8;const dx=p.x-dr.x,dy=p.y-dr.y,dz=p.z-dr.z,l=Math.hypot(dx,dy,dz)||1;game.projectiles.push({fromPlayer:false,x:dr.x,y:dr.y,z:dr.z,vx:dx/l*26,vy:dy/l*26,vz:dz/l*26,dmg:9,col:"#f43f5e",r:0.35,life:3});}}}
    sk.drones=sk.drones.filter(d=>d.hp>0&&d.z<10); updateProjectilesAndFx(dt,60,80);
    if(sk.t>=sk.duration){
      const next = LEVELS.findIndex(l=>!game.completed.has(l.id));
      openArmory(next>=0?next:0);
      showToast("ARRIVED AT C.L.A.U.D.E. HQ — MOD YOUR GUNS!", 2.5);
    }
  }

  function updateProjectilesAndFx(dt, hW, hL) {
    const p=game.player, eyeY=game.mode==="sky"?p.y:p.y+p.eyeH*0.85;
    for(const pr of game.projectiles){
      pr.life-=dt; if(pr.grenade) pr.vy-=22*dt; pr.x+=pr.vx*dt; pr.y+=pr.vy*dt; pr.z+=pr.vz*dt;
      if(pr.grenade&&pr.y<0.3&&game.mode==="playing"){if(!pr.bounced){pr.bounced=true;pr.y=0.3;pr.vy=Math.abs(pr.vy)*0.55;}else{pr.life=0;explodeGrenade(pr.x,pr.y,pr.z,pr.dmg,pr.facTag);continue;}}
      if(pr.fromPlayer){
        if(game.mode==="sky"){for(const dr of game.sky.drones) if(Math.hypot(pr.x-dr.x,pr.y-dr.y,pr.z-dr.z)<2.0){pr.grenade?explodeGrenade(pr.x,pr.y,pr.z,pr.dmg,pr.facTag):damageSkyDrone(dr,pr.dmg);pr.life=0;break;}}
        else {
          let hit=false;
          for(const ob of [...game.zone1Nodes,...game.zone2Nodes]) if(!ob.done&&Math.hypot(pr.x-ob.x,pr.y-ob.y,pr.z-ob.z)<ob.r+0.7){hitObjective(ob);pr.life=0;hit=true;break;}
          if(!hit) for(const g of [...game.goons]) if(Math.hypot(pr.x-g.x,pr.y-(g.y+1.1),pr.z-g.z)<g.r+0.65){pr.grenade?explodeGrenade(pr.x,pr.y,pr.z,pr.dmg,pr.facTag):damageGoon(g,pr.dmg,pr.facTag);pr.life=0;hit=true;break;}
          if(!hit&&game.boss&&game.door2Open&&Math.hypot(pr.x-game.boss.x,pr.y-(game.boss.y+2.5),pr.z-game.boss.z)<2.75){pr.grenade?explodeGrenade(pr.x,pr.y,pr.z,pr.dmg,pr.facTag):damageBoss(pr.dmg,pr.facTag);pr.life=0;hit=true;}
          if(!hit&&(Math.abs(pr.x)>hW||Math.abs(pr.z)>hL)){if(pr.grenade)explodeGrenade(pr.x,pr.y,pr.z,pr.dmg,pr.facTag);pr.life=0;}
        }
      } else if(Math.hypot(pr.x-p.x,pr.y-eyeY,pr.z-p.z)<(p.crouching?0.85:1.15)){hurtPlayer(pr.dmg);pr.life=0;}
    }
    game.projectiles=game.projectiles.filter(x=>x.life>0);
    for(const pk of game.pickups) if(Math.hypot(pk.x-p.x,pk.z-p.z)<2.2){
      SFX.pickup();
      if(pk.kind==="token"){p.tokens=Math.min(p.maxTokens,p.tokens+pk.val);showToast(`+${pk.val} TOKENS`,0.8);}
      else if(pk.kind==="medkit"){p.medkits++;showToast("+1 MEDKIT [E]",0.9);}
      else if(pk.kind==="battery"){p.batteries++;showToast("+1 BATTERY [E]",0.9);}
      else if(pk.kind==="weapon"){p.droppedInSlot[pk.slotIdx]=false;renderWeaponBar();showToast("WEAPON RETRIEVED!",1.1);}
      pk.taken=true;
    }
    game.pickups=game.pickups.filter(x=>!x.taken);
    for(const pt of game.particles){pt.life-=dt;pt.vy-=14*dt;pt.x+=pt.vx*dt;pt.y+=pt.vy*dt;pt.z+=pt.vz*dt;if(game.mode==="playing"&&pt.y<0.08){pt.y=0.08;pt.vy*=-0.4;}}
    game.particles=game.particles.filter(x=>x.life>0);
    for(const bm of game.beams) bm.life-=dt; game.beams=game.beams.filter(x=>x.life>0);
    for(const dp of game.dmgPops){dp.t-=dt;dp.y+=dt*1.4;} game.dmgPops=game.dmgPops.filter(x=>x.t>0);
  }

  // -------------------------------------------------------------------------
  // UPGRADED HIGH-DETAIL 3D Goon Models!
  // -------------------------------------------------------------------------
  function drawBiped(g, yaw, f, torsoCol, skinCol, opts={}) {
    const sw = Math.sin(g.phase*2.2)*0.45*(g.spd>0?1:0), y = g.y;
    const cx=Math.cos(yaw), sx=Math.sin(yaw);
    for (const sgn of [-1,1]) {
      drawPrim(PRIM.box, M4.trs(g.x+cx*sgn*0.20, y+0.44, g.z-sx*sgn*0.20, sgn*sw, yaw, 0, 0.28, 0.88, 0.30), opts.pants||torsoCol, { flash: f });
      drawPrim(PRIM.box, M4.trs(g.x+cx*sgn*0.56, y+1.26, g.z-sx*sgn*0.56, -sgn*sw*0.8, yaw, 0, 0.24, 0.78, 0.24), opts.sleeve||torsoCol, { met: opts.met||0.15, flash: f });
      if (opts.pauldron) drawPrim(PRIM.sphere, M4.trs(g.x+cx*sgn*0.58, y+1.62, g.z-sx*sgn*0.58, 0, yaw, 0, 0.36, 0.28, 0.36), opts.pauldron, { met: 0.85, flash: f });
    }
    drawPrim(PRIM.box, M4.trs(g.x, y+1.26, g.z, 0, yaw, 0, opts.tw||0.82, 0.96, 0.50), torsoCol, { met: opts.met||0.15, flash: f });
    if (opts.core) drawPrim(PRIM.sphere, M4.trs(g.x+sx*0.26, y+1.36, g.z+cx*0.26, 0, yaw, 0, 0.26, 0.26, 0.14), opts.core, { em: opts.core, emStr: 1.2, flash: f });
    if (opts.shirtV) drawPrim(PRIM.box, M4.trs(g.x+sx*0.24, y+1.44, g.z+cx*0.24, 0, yaw, 0, 0.32, 0.38, 0.08), "#f8fafc", { flash: f });
    if (opts.tie) drawPrim(PRIM.box, M4.trs(g.x+sx*0.27, y+1.30, g.z+cx*0.27, 0, yaw, 0, 0.13, 0.58, 0.08), opts.tie, { flash: f });
    drawPrim(PRIM.sphere, M4.trs(g.x, y+2.02, g.z, 0, yaw, 0, opts.hw||0.58, opts.hh||0.64, 0.58), skinCol, { met: opts.hmet||0.04, flash: f });
    if (opts.visor) drawPrim(PRIM.box, M4.trs(g.x+sx*0.26, y+2.06, g.z+cx*0.26, 0, yaw, 0, 0.46, 0.15, 0.12), opts.visor, { em: opts.visorEm, flash: f });
    if (opts.beard) drawPrim(PRIM.box, M4.trs(g.x+sx*0.23, y+1.87, g.z+cx*0.23, 0, yaw, 0, 0.40, 0.22, 0.20), opts.beard, { flash: f });
    if (opts.hair) drawPrim(PRIM.sphere, M4.trs(g.x-sx*0.03, y+2.22, g.z-cx*0.03, 0, yaw, 0, 0.62, 0.38, 0.62), opts.hair, { flash: f });
    if (opts.ponytail) drawPrim(PRIM.sphere, M4.trs(g.x-sx*0.32, y+2.04, g.z-cx*0.32, 0.32, yaw, 0, 0.28, 0.62, 0.28), opts.hair, { flash: f });
    if (opts.antenna) {
      drawPrim(PRIM.cyl, M4.trs(g.x+cx*0.18, y+2.48, g.z-sx*0.18, 0, 0, 0, 0.06, 0.42, 0.06), "#94a3b8", { met: 0.85, em: opts.visorEm, emStr: 0.6, flash: f });
      drawPrim(PRIM.cyl, M4.trs(g.x-cx*0.18, y+2.44, g.z+sx*0.18, 0, 0, 0, 0.06, 0.34, 0.06), "#94a3b8", { met: 0.85, flash: f });
    }
  }

  function drawGoon(g) {
    const f = g.flash>0?0.85:0, yaw = Math.atan2(game.player.x-g.x, game.player.z-g.z);
    const sx = Math.sin(yaw), cx = Math.cos(yaw);
    if (g.type==="biped_bot"||g.type==="cyber_robot"||g.type==="optimus_bot"||g.type==="amazon_bot") {
      const mc = g.type==="amazon_bot"?"#f59e0b":(g.type==="cyber_robot"?"#dce6f2":(g.type==="optimus_bot"?"#f1f5f9":"#64748b"));
      const vc = g.type==="cyber_robot"?"#22d3ee":(g.type==="amazon_bot"?"#39ff14":"#f43f5e");
      drawBiped(g, yaw, f, mc, "#94a3b8", { met:0.88, hmet:0.88, visor:vc, visorEm:vc, core:vc, pauldron:mc, antenna:true, pants:"#334155" });
    } else if (g.type==="server_bot") {
      // Tall 19" server rack cabinet w/ blinking horizontal blade LEDs!
      drawPrim(PRIM.box, M4.trs(g.x, 1.35, g.z, 0, yaw, 0, 1.25, 2.3, 0.95), "#111827", { met:0.75, flash:f });
      for (let i=0;i<5;i++) {
        const lc = (Math.floor(game.time*4)+i)%3===0 ? "#10b981" : ((i%2)?"#38bdf8":"#f43f5e");
        drawPrim(PRIM.box, M4.trs(g.x+sx*0.49, 0.55+i*0.42, g.z+cx*0.49, 0, yaw, 0, 0.95, 0.14, 0.08), lc, { em:lc, emStr:1.2, flash:f });
      }
      drawPrim(PRIM.box, M4.trs(g.x, 0.16, g.z, 0, yaw, 0, 1.32, 0.22, 1.02), "#334155", { flash:f });
    } else if (g.type==="ram_drone") {
      // Realistic mini DDR5 stick with gold pins + glowing RGB top bar + twin spinning rotors!
      drawPrim(PRIM.box, M4.trs(g.x, g.y, g.z, 0.08, yaw, 0, 2.2, 0.62, 0.18), "#0f4d36", { flash:f });
      drawPrim(PRIM.box, M4.trs(g.x, g.y-0.36, g.z, 0.08, yaw, 0, 2.0, 0.16, 0.20), "#eab944", { met:0.95, flash:f });
      drawPrim(PRIM.box, M4.trs(g.x, g.y+0.36, g.z, 0.08, yaw, 0, 2.1, 0.14, 0.22), "#10b981", { em:"#10b981", emStr:1.3, flash:f });
      for (const sgn of [-1,1]) drawPrim(PRIM.box, M4.trs(g.x+cx*sgn*1.1, g.y+0.5, g.z-sx*sgn*1.1, 0, game.time*18, 0, 0.9, 0.06, 0.14), "#cbd5e1", { flash:f });
    } else if (g.type==="fbi_agent") {
      drawBiped(g, yaw, f, "#1e293b", "#ecc8b0", { shirtV:true, tie:"#dc2626", visor:"#090d14", hair:"#2b211a" });
      drawPrim(PRIM.box, M4.trs(g.x+sx*0.29, g.y+1.46, g.z+cx*0.29, 0, yaw, 0, 0.18, 0.12, 0.06), "#fbbf24", { met:0.9, flash:f });
      drawPrim(PRIM.box, M4.trs(g.x-cx*0.72, g.y+0.88, g.z+sx*0.72, 0, yaw, 0, 0.16, 0.44, 0.60), "#5c3621", { flash:f }); // briefcase
    } else if (g.type==="jd_vance") {
      drawBiped(g, yaw, f, "#1d3557", "#ecc8b0", { shirtV:true, tie:"#dc2626", beard:"#2b2019", hair:"#2b2019", visor:"#0f172a" });
    } else if (g.type==="stormy_daniels") {
      drawBiped(g, yaw, f, "#e11d48", "#f1c7ad", { hair:"#f3d16b", ponytail:true, pants:"#1f2937", tw:0.68 });
      drawPrim(PRIM.box, M4.trs(g.x+cx*0.68, g.y+1.42, g.z-sx*0.68, 0, game.time*3, 0.2, 0.50, 0.34, 0.08), "#fde047", { em:"#facc15", emStr:0.55, flash:f });
    } else if (g.type==="glam_woman") {
      const dr=["#be123c","#6d28d9","#0f766e"][g.variant], hr=["#1f1816","#6b3e26","#d6ad52"][g.variant];
      drawBiped(g, yaw, f, dr, "#ecc5ae", { hair:hr, ponytail:true, tw:0.62, pants:dr });
      drawPrim(PRIM.sphere, M4.trs(g.x+cx*0.62, g.y+1.48, g.z-sx*0.62, 0, 0, 0, 0.24, 0.24, 0.24), "#f43f5e", { em:"#f43f5e", flash:f });
    } else if (g.type==="secret_spy") {
      drawBiped(g, yaw, f, "#334155", "#e9c4a8", { visor:"#0a0e14", pants:"#1e293b", tie:"#10b981" });
      drawPrim(PRIM.cyl, M4.trs(g.x, g.y+2.34, g.z, 0, yaw, 0, 0.94, 0.09, 0.94), "#111827", { flash:f });
      drawPrim(PRIM.cyl, M4.trs(g.x, g.y+2.48, g.z, 0, yaw, 0, 0.52, 0.28, 0.52), "#111827", { flash:f });
      drawPrim(PRIM.box, M4.trs(g.x-cx*0.72, g.y+0.92, g.z+sx*0.72, 0, yaw, 0, 0.16, 0.42, 0.56), "#10b981", { em:"#10b981", emStr:0.45, flash:f });
    } else if (g.type==="baby_bot") {
      drawPrim(PRIM.sphere, M4.trs(g.x, 0.54, g.z, 0, yaw, 0, 0.88, 0.86, 0.88), "#f8fafc", { flash:f }); // diaper!
      drawPrim(PRIM.box, M4.trs(g.x+sx*0.34, 0.72, g.z+cx*0.34, 0, yaw, 0, 0.48, 0.34, 0.16), g.variant%2?"#60a5fa":"#f472b6", { flash:f }); // bib
      drawPrim(PRIM.sphere, M4.trs(g.x, 1.24, g.z, 0, yaw, 0, 0.82, 0.82, 0.82), "#f2ccb2", { flash:f }); // oversized baby head!
      drawPrim(PRIM.sphere, M4.trs(g.x, 1.66, g.z, 0, yaw, 0, 0.20, 0.20, 0.20), "#594032", { flash:f }); // curly tuft
      drawPrim(PRIM.sphere, M4.trs(g.x+sx*0.42, 1.12, g.z+cx*0.42, 0, 0, 0, 0.24, 0.20, 0.18), "#38bdf8", { em:"#38bdf8", emStr:0.8, flash:f }); // pacifier
    } else if (g.type==="lizard_zuck") {
      const sw = Math.sin(g.phase*3)*0.4;
      drawPrim(PRIM.box, M4.trs(g.x, g.y+1.06, g.z, 0.12, yaw, 0, 0.86, 1.18, 0.62), "#16a34a", { flash:f });
      drawPrim(PRIM.sphere, M4.trs(g.x+sx*0.18, g.y+1.90, g.z+cx*0.18, 0, yaw, 0, 0.66, 0.56, 1.38), "#22c55e", { flash:f }); // long snout
      drawPrim(PRIM.sphere, M4.trs(g.x+sx*0.44, g.y+2.02, g.z+cx*0.44, 0, 0, 0, 0.36, 0.18, 0.18), "#facc15", { em:"#facc15", emStr:0.9, flash:f });
      drawPrim(PRIM.box, M4.trs(g.x-sx*0.85, g.y+0.55, g.z-cx*0.85, -0.35, yaw+sw*0.4, 0, 0.26, 0.26, 1.65), "#15803d", { flash:f });
      for (let i=0;i<5;i++) drawPrim(PRIM.cyl, M4.trs(g.x-sx*0.36, g.y+0.68+i*0.26, g.z-cx*0.36, -0.5, yaw, 0, 0.14, 0.32, 0.18), "#84cc16", { flash:f });
    } else if (g.type==="ufo_saucer") {
      drawPrim(PRIM.cyl, M4.trs(g.x, g.y, g.z, 0, game.time*2.2, 0, 3.6, 0.48, 3.6), "#94a3b8", { met:0.92, flash:f });
      drawPrim(PRIM.sphere, M4.trs(g.x, g.y+0.46, g.z, 0, 0, 0, 1.65, 0.96, 1.65), "#22d3ee", { em:"#22d3ee", emStr:0.9, flash:f });
      drawPrim(PRIM.torus, M4.trs(g.x, g.y-0.08, g.z, Math.PI/2, 0, game.time*3.2, 1.65, 1.65, 1.65), "#39ff14", { em:"#39ff14", emStr:1.0, flash:f });
      drawPrim(PRIM.cyl, M4.trs(g.x, g.y-3.0, g.z, 0, 0, 0, 1.8, 5.4, 1.8), "#39ff14", { em:"#39ff14", emStr:0.25, flash:f }); // abduction beam!
    } else if (g.type==="alien_grey") {
      drawBiped(g, yaw, f, "#6ee7b7", "#bbf7d0", { tw:0.54, hw:0.78, hh:0.95, visor:"#05070a", pants:"#34d399" });
    } else if (g.type==="tesla_car") {
      drawPrim(PRIM.box, M4.trs(g.x, g.y, g.z, 0, yaw, 0, 2.0, 0.68, 4.0), "#e2e8f0", { met:0.9, flash:f });
      drawPrim(PRIM.box, M4.trs(g.x-sx*0.15, g.y+0.55, g.z-cx*0.15, 0, yaw, 0, 1.62, 0.52, 1.85), "#0f172a", { met:0.92, flash:f });
      drawPrim(PRIM.box, M4.trs(g.x+sx*2.02, g.y+0.08, g.z+cx*2.02, 0, yaw, 0, 1.85, 0.16, 0.14), "#fff", { em:"#38bdf8", emStr:1.5, flash:f });
      drawPrim(PRIM.box, M4.trs(g.x-sx*2.02, g.y+0.08, g.z-cx*2.02, 0, yaw, 0, 1.85, 0.16, 0.14), "#f43f5e", { em:"#f43f5e", emStr:1.5, flash:f });
      for (const [tx,tz] of [[-0.85,-1.2],[0.85,-1.2],[-0.85,1.2],[0.85,1.2]]) {
        drawPrim(PRIM.cyl, M4.trs(g.x+tx*cx+tz*sx, g.y-0.46, g.z-tx*sx+tz*cx, 0, 0, 0, 0.62, 0.18, 0.62), "#22d3ee", { em:"#22d3ee", emStr:1.1, flash:f });
      }
    } else if (g.type==="prime_van") {
      drawPrim(PRIM.box, M4.trs(g.x, 1.25, g.z, 0, yaw, 0, 2.0, 1.8, 4.0), "#0284c7", { met:0.4, flash:f });
      drawPrim(PRIM.box, M4.trs(g.x+sx*1.54, 1.56, g.z+cx*1.54, 0, yaw, 0, 1.82, 0.68, 1.0), "#0f172a", { met:0.85, flash:f });
      drawPrim(PRIM.box, M4.trs(g.x+sx*2.04, 0.85, g.z+cx*2.04, 0, yaw, 0, 1.65, 0.28, 0.14), "#fef08a", { em:"#facc15", emStr:1.3, flash:f });
      drawPrim(PRIM.box, M4.trs(g.x, 0.88, g.z, 0, yaw, 0, 2.06, 0.20, 2.6), "#fbbf24", { flash:f });
      for (const [wx,wz] of [[-1.05,-1.2],[1.05,-1.2],[-1.05,1.2],[1.05,1.2]]) {
        drawPrim(PRIM.cyl, M4.trs(g.x+wx*cx+wz*sx, 0.38, g.z-wx*sx+wz*cx, 0, yaw, Math.PI/2, 0.78, 0.34, 0.78), "#111827", { flash:f });
      }
    } else if (g.type==="rtx_drone") {
      // Triple-fan glowing RTX-6090 graphics card drone!
      drawPrim(PRIM.box, M4.trs(g.x, g.y, g.z, 0.12, yaw, 0, 2.6, 0.92, 0.38), "#1c222b", { met:0.8, flash:f });
      drawPrim(PRIM.box, M4.trs(g.x, g.y+0.48, g.z, 0.12, yaw, 0, 2.4, 0.14, 0.40), "#76e63c", { em:"#76e63c", emStr:1.3, flash:f });
      for (const fx of [-0.78, 0, 0.78]) {
        drawPrim(PRIM.torus, M4.trs(g.x+cx*fx, g.y, g.z-sx*fx, 0, yaw, game.time*12, 0.30, 0.30, 0.30), "#76e63c", { em:"#76e63c", emStr:0.8, flash:f });
      }
    } else if (g.type==="x_star") {
      drawPrim(PRIM.box, M4.trs(g.x, g.y+0.6, g.z, 0, yaw, game.time*10, 1.9, 0.26, 0.26), "#111827", { met:0.9, flash:f });
      drawPrim(PRIM.box, M4.trs(g.x, g.y+0.6, g.z, 0, yaw, game.time*10+Math.PI/2, 1.9, 0.26, 0.26), "#e2e8f0", { met:0.9, em:"#fbbf24", emStr:0.5, flash:f });
    } else if (g.type==="flying_book") {
      const fl = Math.sin(game.time*12)*0.48;
      drawPrim(PRIM.box, M4.trs(g.x-cx*0.36, g.y, g.z+sx*0.36, 0, yaw, fl, 0.74, 0.12, 1.08), "#92400e", { flash:f });
      drawPrim(PRIM.box, M4.trs(g.x+cx*0.36, g.y, g.z-sx*0.36, 0, yaw, -fl, 0.74, 0.12, 1.08), "#b45309", { flash:f });
      drawPrim(PRIM.box, M4.trs(g.x, g.y+0.05, g.z, 0, yaw, 0, 1.2, 0.08, 0.96), "#fef3c7", { flash:f });
    } else if (g.type==="krypto_drone") {
      drawPrim(PRIM.cyl, M4.trs(g.x, g.y, g.z, 0.2, game.time*3, 0.2, 0.68, 1.85, 0.68), "#39ff14", { em:"#39ff14", emStr:1.1, flash:f });
      drawPrim(PRIM.torus, M4.trs(g.x, g.y, g.z, Math.PI/2, 0, game.time*4, 0.85, 0.85, 0.85), "#6d28d9", { em:"#a855f7", emStr:0.8, flash:f });
    } else {
      drawPrim(PRIM.cyl, M4.trs(g.x, 0.75, g.z, 0, 0, 0, 1.25, 1.5, 1.25), "#334155", { met:0.75, flash:f });
      drawPrim(PRIM.box, M4.trs(g.x, 1.65, g.z, 0, yaw, 0, 0.90, 0.65, 1.4), g.col, { em:g.col, emStr:0.6, flash:f });
    }
  }

  function drawBidenChandelier() {
    const bd = game.biden; if (!bd) return;
    const cy = bd.saved ? bd.dropY : 7.4 + Math.sin(game.time*1.4)*0.2, bx=bd.x, bz=bd.z;
    if (!bd.saved || cy > 0.2) {
      drawPrim(PRIM.cyl, M4.trs(bx, cy+5.8, bz, 0, 0, 0, 0.14, 8.0, 0.14), "#fbbf24", { met:0.9 });
      drawPrim(PRIM.torus, M4.trs(bx, cy+2.4, bz, Math.PI/2, 0, game.time*0.4, 2.0, 2.0, 2.0), "#fbbf24", { met:0.9, em:"#f59e0b", emStr:0.35 });
    }
    if (!bd.saved) {
      drawPrim(PRIM.cyl, M4.trs(bx, cy-0.1, bz, 0, 0, 0, 2.2, 0.18, 2.2), "#e5b842", { met:0.9 });
      drawPrim(PRIM.cyl, M4.trs(bx, cy+2.3, bz, 0, 0, 0, 2.2, 0.18, 2.2), "#e5b842", { met:0.9 });
      for (let i=0;i<8;i++) { const a=i/8*Math.PI*2; drawPrim(PRIM.cyl, M4.trs(bx+Math.cos(a)*1.0, cy+1.1, bz+Math.sin(a)*1.0, 0, 0, 0, 0.08, 2.4, 0.08), "#eab308", { met:0.9 }); }
    }
    const yaw=Math.atan2(game.player.x-bx, game.player.z-bz);
    drawPrim(PRIM.box, M4.trs(bx, cy+0.95, bz, 0, yaw, 0, 0.72, 0.92, 0.44), "#1e3a5f");
    drawPrim(PRIM.box, M4.trs(bx+Math.sin(yaw)*0.24, cy+1.0, bz+Math.cos(yaw)*0.24, 0, yaw, 0, 0.14, 0.56, 0.08), "#dc2626");
    drawPrim(PRIM.sphere, M4.trs(bx, cy+1.66, bz, 0, yaw, 0, 0.52, 0.58, 0.52), "#ecc7b0");
    drawPrim(PRIM.sphere, M4.trs(bx, cy+1.88, bz, 0, yaw, 0, 0.54, 0.28, 0.54), "#f1f5f9");
    drawPrim(PRIM.box, M4.trs(bx+Math.sin(yaw)*0.24, cy+1.68, bz+Math.cos(yaw)*0.24, 0, yaw, 0, 0.42, 0.14, 0.10), "#0f172a", { met:0.9 });
  }

  function drawViewModel() {
    const p=game.player, wId=game.loadout[p.slotIdx];
    if (wId===undefined || p.droppedInSlot[p.slotIdx] || p.scoped) return;
    const w=WEAPON_DEFS[wId], ec=ELEM_META[weaponMods[wId].elem].col;
    gl.clear(gl.DEPTH_BUFFER_BIT); const prev=curVP;
    curVP=M4.persp(0.95, canvas.width/Math.max(1,canvas.height), 0.05, 10);
    gl.uniform3f(L.uCam,0,0,0); gl.uniform1f(L.uFogD,0);
    const bx=Math.sin(p.bobT*0.5)*0.022, by=Math.abs(Math.cos(p.bobT*0.5))*0.018, rec=p.recoil*0.14, t=p.recoil*0.18, X=0.36+bx, Y=-0.32-by, Z=-0.68+rec;
    if (w.id===5) { drawPrim(PRIM.box,M4.trs(X,Y,Z-0.16,t,0,0,0.09,0.10,1.05),"#0f172a",{met:0.88}); drawPrim(PRIM.cyl,M4.trs(X,Y+0.095,Z-0.06,Math.PI/2+t,0,0,0.085,0.42,0.085),"#334155",{met:0.9}); drawPrim(PRIM.box,M4.trs(X,Y+0.02,Z-0.46,t,0,0,0.032,0.032,0.62),ec,{em:ec,emStr:1.2}); }
    else if (w.id===4) { drawPrim(PRIM.box,M4.trs(X,Y,Z-0.06,t,0,0,0.15,0.14,0.88),"#1e162e",{met:0.88}); drawPrim(PRIM.box,M4.trs(X-0.075,Y,Z-0.20,t,0,0,0.03,0.08,0.68),ec,{em:ec,emStr:1.3}); drawPrim(PRIM.box,M4.trs(X+0.075,Y,Z-0.20,t,0,0,0.03,0.08,0.68),"#fbbf24",{em:"#fbbf24",emStr:1.2}); }
    else { const len=w.id===2?0.74:(w.id===1?0.62:0.46); drawPrim(PRIM.box,M4.trs(X,Y,Z-len*0.15,t,0,0,w.id===1?0.18:0.11,0.14,len),"#1e293b",{met:0.78}); drawPrim(PRIM.box,M4.trs(X,Y+0.072,Z-len*0.2,t,0,0,0.055,0.03,len*0.85),ec,{em:ec,emStr:1.2}); }
    if (p.muzzle>0) drawPrim(PRIM.sphere,M4.trs(X,Y+0.04,Z-0.55,0,0,0,0.24,0.24,0.24),ec,{em:"#fff",emStr:1.8});
    curVP=prev;
  }

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  function render() {
    const dpr=Math.min(window.devicePixelRatio||1,2), w=Math.max(1,Math.floor(window.innerWidth*dpr)), h=Math.max(1,Math.floor(window.innerHeight*dpr));
    if (canvas.width!==w||canvas.height!==h) { canvas.width=w; canvas.height=h; }
    gl.viewport(0,0,w,h); gl.useProgram(prog);

    if (game.mode==="briefing" || game.mode==="armory") {
      gl.clearColor(0.05,0.09,0.15,1); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      const cam=[-0.6,2.15,4.95]; curVP=M4.mul(M4.persp(0.82,w/h,0.2,80),M4.lookAt(cam,[0.55,1.55,0],[0,1,0]));
      gl.uniform3f(L.uCam,...cam); gl.uniform3f(L.uAmb,0.44,0.46,0.52); gl.uniform3f(L.uFog,0.05,0.09,0.15); gl.uniform1f(L.uFogD,0.03);
      drawPrim(PRIM.box,M4.trs(0,-0.5,0,0,0,0,34,1,34),"#101826",{tex:FLOOR_TEX.cyber,uvS:6});
      drawPrim(PRIM.torus,M4.trs(-0.9,0.06,0,Math.PI/2,0,game.time*0.4,1.35,1.35,1.35),"#38bdf8",{em:"#38bdf8",emStr:0.9});
      drawPrim(PRIM.torus,M4.trs(-0.9,2.6,-2.5,0,game.time*0.25,0,2.2,2.2,2.2),"#d97757",{em:"#d97757",emStr:0.55});
      drawCustomModel("dario_amodei",-0.9,0,0,0.24+Math.sin(game.time*0.9)*0.08,1.38,0,0);
      return;
    }

    const lv=LEVELS[game.levelIdx], isSky=game.mode==="sky", p=game.player;
    const bg=isSky?[0.16,0.34,0.62]:lv.sky, fog=isSky?[0.32,0.52,0.78]:lv.fog;
    gl.clearColor(bg[0],bg[1],bg[2],1); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const sh=game.shakeT>0?Math.sin(game.time*48)*game.shakeT*0.18:0;
    const fov=p.scoped?0.32:(!p.crouching&&(game.keys.ControlLeft||game.keys.ControlRight)&&game.mode==="playing"?1.12:1.02);

    if (isSky) {
      const cam=[p.x,p.y+sh,p.z]; curVP=M4.mul(M4.persp(fov,w/h,0.2,240),M4.lookAt(cam,[p.x,p.y,-40],[0,1,0]));
      gl.uniform3f(L.uCam,...cam); gl.uniform3f(L.uAmb,0.56,0.62,0.72); gl.uniform3f(L.uFog,...fog); gl.uniform1f(L.uFogD,0.007);
      for(const c of game.sky.clouds) drawPrim(PRIM.sphere,M4.trs(c.x,c.y,c.z,0,0,0,c.s*2.2,c.s*0.85,c.s*1.4),"#f1f5f9",{rough:0.9});
      for(const r of game.sky.rings) if(!r.hit) drawPrim(PRIM.torus,M4.trs(r.x,r.y,r.z,0,0,game.time*1.8,3.2,3.2,3.2),"#fbbf24",{em:"#fbbf24",emStr:1.0});
      for(const dr of game.sky.drones){const fl=dr.flash>0?0.85:0;drawPrim(PRIM.box,M4.trs(dr.x,dr.y,dr.z,0,game.time*2.2,0.2,2.0,0.5,1.6),"#1e293b",{met:0.8,flash:fl});drawPrim(PRIM.sphere,M4.trs(dr.x,dr.y,dr.z+0.85,0,0,0,0.55,0.55,0.55),"#f43f5e",{em:"#f43f5e",emStr:1.2,flash:fl});}
    } else {
      const cam=[p.x+sh, p.y+p.eyeH+(p.onGround?Math.sin(p.bobT)*0.055:0), p.z], d=getAimDir();
      curVP=M4.mul(M4.persp(fov,w/h,0.2,260),M4.lookAt(cam,[cam[0]+d[0],cam[1]+d[1],cam[2]+d[2]],[0,1,0]));
      gl.uniform3f(L.uCam,...cam); gl.uniform3f(L.uAmb,...lv.ambient); gl.uniform3f(L.uFog,...fog); gl.uniform1f(L.uFogD,lv.fogDensity);
      const W=lv.halfW, Ln=lv.halfL;
      drawPrim(PRIM.box,M4.trs(0,-0.5,0,0,0,0,W*2,1.0,Ln*2),"#fff",{tex:FLOOR_TEX[lv.floorType],uvS:10});
      const wh=6.8;
      for(const [wx,wz,sx,sz] of [[0,-Ln,W*2,1.2],[0,Ln,W*2,1.2],[-W,0,1.2,Ln*2],[W,0,1.2,Ln*2]]){
        drawPrim(PRIM.box,M4.trs(wx,wh*0.5,wz,0,0,0,sx,wh,sz),lv.wallColor,{rough:0.72});
        drawPrim(PRIM.box,M4.trs(wx,wh+0.15,wz,0,0,0,sx+0.1,0.3,sz+0.1),lv.accentColor,{em:lv.accentColor,emStr:0.75});
      }
      if(!game.door1Open){drawPrim(PRIM.box,M4.trs(0,4.0,lv.door1Z,0,0,0,W*2-1,8,1.2),"#1c2532",{met:0.85});drawPrim(PRIM.box,M4.trs(0,4.0,lv.door1Z+0.65,0,0,0,W*1.6,0.45,0.2),"#38bdf8",{em:"#38bdf8",emStr:1.2});}
      if(!game.door2Open){drawPrim(PRIM.box,M4.trs(0,4.0,lv.door2Z,0,0,0,W*2-1,8,1.2),"#1c2532",{met:0.85});drawPrim(PRIM.box,M4.trs(0,4.0,lv.door2Z+0.65,0,0,0,W*1.6,0.45,0.2),"#f43f5e",{em:"#f43f5e",emStr:1.2});}
      for(const pr of game.props){const m=pr.kind==="cyl"?PRIM.cyl:(pr.kind==="sphere"?PRIM.sphere:(pr.kind==="torus"?PRIM.torus:PRIM.box));drawPrim(m,M4.trs(pr.x,pr.y,pr.z,pr.kind==="torus"?Math.PI/2:0,pr.spin?game.time*0.7:0,0,pr.w,pr.h,pr.d),pr.col,{met:pr.met||0.2,em:pr.em,emStr:pr.emStr||0.85});}
      for(const af of game.ambientFlyers){const x=Math.cos(af.ang)*af.r,z=Math.sin(af.ang)*af.r-14,yaw=-af.ang;if(af.kind==="tesla"){drawPrim(PRIM.box,M4.trs(x,af.y,z,0,yaw,0,2.0,0.68,4.0),"#e2e8f0",{met:0.9});drawPrim(PRIM.box,M4.trs(x,af.y-0.42,z,0,yaw,0,1.4,0.16,2.2),"#22d3ee",{em:"#22d3ee",emStr:1.1});}else{drawPrim(PRIM.cyl,M4.trs(x,af.y,z,0,game.time*2,0,4.4,0.5,4.4),"#94a3b8",{met:0.9});drawPrim(PRIM.sphere,M4.trs(x,af.y+0.55,z,0,0,0,1.9,1.0,1.9),"#22d3ee",{em:"#22d3ee",emStr:0.9});}}
      for(const ob of [...game.zone1Nodes,...game.zone2Nodes]) if(!ob.done){const bob=Math.sin(game.time*4+ob.x)*0.2;drawPrim(PRIM.sphere,M4.trs(ob.x,ob.y+bob,ob.z,0,0,0,ob.r*1.1,ob.r*1.1,ob.r*1.1),ob.col,{em:ob.col,emStr:1.3});drawPrim(PRIM.torus,M4.trs(ob.x,ob.y+bob,ob.z,0,game.time*2.2,0,ob.r*0.95,ob.r*0.95,ob.r*0.95),"#fff",{em:ob.col,emStr:1.0});}
      if(game.biden) drawBidenChandelier();
      if(game.boss){const b=game.boss;if(b.enraged)drawPrim(PRIM.torus,M4.trs(b.x,0.25,b.z,Math.PI/2,0,game.time*3,2.9,2.9,2.9),b.color,{em:b.color,emStr:1.3});drawCustomModel(b.key,b.x,0,b.z,b.yaw,b.scale,b.flash>0?0.75:0,Math.sin(game.time*2.5)*0.05);}
      if(game.deathStatue) drawCustomModel(game.deathStatue.key,game.deathStatue.x,0,game.deathStatue.z,game.deathStatue.yaw,game.deathStatue.scale,0,0);
      for(const sw of game.shockwaves) drawPrim(PRIM.torus,M4.trs(sw.x,0.32,sw.z,Math.PI/2,0,0,sw.r,sw.r,2.6),sw.col,{em:sw.col,emStr:1.2});
      for(const g of game.goons) drawGoon(g);
      for(const pk of game.pickups){const y=pk.y+Math.sin(game.time*4+pk.x)*0.15,c=pk.kind==="token"?"#38bdf8":(pk.kind==="medkit"?"#10b981":(pk.kind==="battery"?"#fbbf24":pk.col));drawPrim(pk.kind==="token"?PRIM.sphere:PRIM.box,M4.trs(pk.x,y,pk.z,0,game.time*2,0,0.65,0.45,0.65),c,{em:c,emStr:1.0});}
    }
    for(const pr of game.projectiles) drawPrim(PRIM.sphere,M4.trs(pr.x,pr.y,pr.z,0,0,0,pr.r*2,pr.r*2,pr.r*2),pr.col,{em:pr.col,emStr:1.4});
    for(const bm of game.beams){const mx=(bm.x0+bm.x1)/2,my=(bm.y0+bm.y1)/2,mz=(bm.z0+bm.z1)/2,dx=bm.x1-bm.x0,dy=bm.y1-bm.y0,dz=bm.z1-bm.z0,l=Math.hypot(dx,dy,dz);drawPrim(PRIM.box,M4.trs(mx,my,mz,-Math.asin(clamp(dy/(l||1),-1,1)),Math.atan2(dx,dz),0,0.22,0.22,l),bm.col,{em:bm.col,emStr:1.6});}
    for(const pt of game.particles){const s=pt.sz*(pt.life/pt.maxLife);drawPrim(PRIM.box,M4.trs(pt.x,pt.y,pt.z,0,game.time*5,0,s,s,s),pt.col,{em:pt.col,emStr:0.9});}
    if(game.mode==="playing"||game.mode==="sky") drawViewModel();
    updateHUD();
  }

  // -------------------------------------------------------------------------
  // HUD, Floating Goon Nameplates, Radar, Inventory
  // -------------------------------------------------------------------------
  const rctx = document.getElementById("radarCanvas").getContext("2d");
  function drawRadar() {
    const cx=63,cy=63,R=58; rctx.clearRect(0,0,126,126);
    rctx.fillStyle="rgba(8,16,26,0.9)"; rctx.beginPath(); rctx.arc(cx,cy,R,0,Math.PI*2); rctx.fill();
    rctx.strokeStyle="rgba(56,189,248,0.35)"; rctx.lineWidth=1.5; rctx.stroke();
    const p=game.player, sc=game.mode==="sky"?0.6:0.95;
    const toR=(wx,wz)=>{const dx=wx-p.x,dz=wz-p.z,c=Math.cos(p.yaw),s=Math.sin(p.yaw);let rx=(dx*c-dz*s)*sc,rz=(dx*s+dz*c)*sc,d=Math.hypot(rx,rz);if(d>R-5){rx=rx/d*(R-5);rz=rz/d*(R-5);}return[cx+rx,cy+rz];};
    if(game.mode==="sky"){for(const r of game.sky.rings)if(!r.hit){const[x,y]=toR(r.x,r.z);rctx.fillStyle="#fbbf24";rctx.beginPath();rctx.arc(x,y,4,0,Math.PI*2);rctx.fill();}for(const dr of game.sky.drones){const[x,y]=toR(dr.x,dr.z);rctx.fillStyle="#f43f5e";rctx.fillRect(x-2.5,y-2.5,5,5);}}
    else{
      const obs=!game.door1Open?game.zone1Nodes:(!game.door2Open?game.zone2Nodes:[]);
      for(const ob of obs)if(!ob.done){const[x,y]=toR(ob.x,ob.z);rctx.fillStyle="#fbbf24";rctx.beginPath();rctx.arc(x,y,4.5,0,Math.PI*2);rctx.fill();}
      for(const g of game.goons){const[x,y]=toR(g.x,g.z);rctx.fillStyle="#fb7185";rctx.beginPath();rctx.arc(x,y,2.8,0,Math.PI*2);rctx.fill();}
      if(game.boss){const[x,y]=toR(game.boss.x,game.boss.z);rctx.fillStyle="#39ff14";rctx.beginPath();rctx.arc(x,y,5.5,0,Math.PI*2);rctx.fill();}
    }
    rctx.fillStyle="#34d399"; rctx.beginPath(); rctx.moveTo(cx,cy-6); rctx.lineTo(cx-4,cy+4); rctx.lineTo(cx+4,cy+4); rctx.closePath(); rctx.fill();
  }

  function updateHUD() {
    if (game.mode!=="playing" && game.mode!=="sky") return;
    const p=game.player, lv=LEVELS[game.levelIdx];
    const objStr = game.mode==="sky" ? "Return to HQ Armory!" :
      (!game.door1Open ? `Zone 1: Breach Door #1 (${game.zone1Nodes.filter(n=>n.done).length}/2)` :
       (!game.door2Open ? `Zone 2: ${lv.sideQuestBiden?'Free Joe Biden':'Hack Security'} (${game.zone2Nodes.filter(n=>n.done).length}/3)` : `Zone 3: Defeat ${lv.bossName}!`));
    document.getElementById("objText").textContent = objStr;
    document.getElementById("hpNum").textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    document.getElementById("hpFill").style.width = `${clamp(p.hp/p.maxHp*100,0,100)}%`;
    document.getElementById("tokNum").textContent = `${Math.floor(p.tokens)} / ${p.maxTokens}`;
    document.getElementById("tokFill").style.width = `${clamp(p.tokens/p.maxTokens*100,0,100)}%`;
    document.getElementById("crouchChip").classList.toggle("hidden",!p.crouching);
    document.getElementById("shieldChip").classList.toggle("hidden",p.shieldTimer<=0);
    document.getElementById("rateWarn").classList.toggle("hidden",p.tokens>85);
    document.getElementById("credVal").textContent = `₵ ${game.credits}`;
    document.getElementById("scoreVal").textContent = `PTS ${game.score}`;
    document.getElementById("killsVal").textContent = `KO ${game.kills}`;
    document.getElementById("fpsVal").textContent = `${game.fpsVal}`;
    document.getElementById("hitmarker").style.opacity = game.hitMarkerT>0?"1":"0";
    document.getElementById("vignette").style.background = `radial-gradient(circle,transparent 52%,rgba(244,63,94,${game.dmgVig*0.55}) 100%)`;
    document.getElementById("flashOverlay").style.opacity = String(game.flashT*0.6);
    if (game.boss) document.getElementById("bossHpFill").style.width = `${clamp(game.boss.hp/game.boss.maxHp*100,0,100)}%`;
    if (game.mode==="sky") document.getElementById("skyHud").textContent = `✈ SKY TRANSIT — ${Math.max(0,game.sky.duration-game.sky.t).toFixed(1)}s · RINGS ${game.sky.ringCount} · DRONES ${game.sky.drones.length}`;

    // Crisp Floating Enemy Labels + HP Bars!
    const glLayer = document.getElementById("goonLabelLayer"); glLayer.innerHTML = "";
    if (game.mode==="playing" && !p.scoped) {
      for (const g of game.goons) {
        const d = Math.hypot(g.x-p.x, g.z-p.z); if (d > 42) continue;
        const s = M4.project(curVP, g.x, g.y + (g.fly>0?1.3:2.85), g.z, window.innerWidth, window.innerHeight);
        if (!s) continue;
        const pct = clamp(g.hp/g.maxHp*100, 0, 100);
        const tag = document.createElement("div"); tag.className="g-tag";
        tag.style.left=`${s[0]}px`; tag.style.top=`${s[1]}px`;
        tag.innerHTML=`<div class="g-tag-name">${g.label}</div><div class="g-tag-bar"><div class="g-tag-fill" style="width:${pct}%"></div></div>`;
        glLayer.appendChild(tag);
      }
    }
    const dLayer = document.getElementById("dmgFloatLayer"); dLayer.innerHTML = "";
    for (const dp of game.dmgPops) {
      const s = M4.project(curVP, dp.x, dp.y, dp.z, window.innerWidth, window.innerHeight); if (!s) continue;
      const e = document.createElement("div"); e.className="dmg-pop"; e.textContent=dp.val;
      e.style.left=`${s[0]}px`; e.style.top=`${s[1]}px`; e.style.color=dp.col; e.style.opacity=String(clamp(dp.t/0.82,0,1)); dLayer.appendChild(e);
    }
    drawRadar();
  }

  function renderWeaponBar() {
    const bar = document.getElementById("weaponBar"); bar.innerHTML = "";
    game.loadout.forEach((wId, si) => {
      const st = getWeaponStats(wId);
      const d = document.createElement("div");
      d.className = "w-slot" + (game.player.slotIdx===si?" active":"") + (game.player.droppedInSlot[si]?" dropped":"");
      d.innerHTML = `<div class="w-key">[${si+1}] ${st.mod.elem}</div><div class="w-name">${st.w.short}</div><div class="w-meta">${st.effDmg}DMG • ${st.cost}T</div>`;
      bar.appendChild(d);
    });
  }

  function openInventory() {
    if (game.mode!=="playing" && game.mode!=="sky") return;
    game.prevMode=game.mode; game.mode="inv"; game.player.scoped=false;
    document.getElementById("scopeOverlay").classList.add("hidden"); unlockPointer();
    const wDiv=document.getElementById("invWeapons"); wDiv.innerHTML="";
    game.loadout.forEach((wId, si) => {
      const st = getWeaponStats(wId), eq = game.player.slotIdx===si, drop = game.player.droppedInSlot[si];
      const r=document.createElement("div"); r.className="inv-row"+(eq?" eq":"");
      r.innerHTML=`<div><div style="font-weight:800;color:${drop?'#64748b':st.w.color}">[${si+1}] ${st.w.name} (${st.mod.elem})${drop?' (Dropped)':''}</div><div style="font-size:11px;color:var(--muted)">Barrel Lv${st.mod.barrel} · Core Lv${st.mod.core} · ${st.effDmg} DMG vs current sector</div></div>`;
      if (!drop) { const b=document.createElement("button"); b.className="btn btn-sm "+(eq?"btn-primary":"btn-secondary"); b.textContent=eq?"ACTIVE":"EQUIP"; b.addEventListener("click",()=>{game.player.slotIdx=si;renderWeaponBar();openInventory();}); r.appendChild(b); }
      wDiv.appendChild(r);
    });
    document.getElementById("invMedCnt").textContent=String(game.player.medkits);
    document.getElementById("invBatCnt").textContent=String(game.player.batteries);
    document.getElementById("invShdCnt").textContent=String(game.player.shields);
    const tr=document.getElementById("invTrophies"); tr.innerHTML="";
    for(const name of [...LEVELS.map(l=>l.bossName),"JOE BIDEN SAVED"]){const sp=document.createElement("span"),u=game.trophies.has(name);sp.className="trophy-pill"+(u?" unlocked":"");sp.textContent=(u?"★ ":"○ ")+name;tr.appendChild(sp);}
    document.getElementById("invModal").classList.remove("hidden");
  }
  function closeInventory() { document.getElementById("invModal").classList.add("hidden"); game.mode=game.prevMode||"playing"; lockPointer(); }
  function openEndModal(tag,title,body,isWin) {
    game.mode="end"; game.player.scoped=false; document.getElementById("scopeOverlay").classList.add("hidden"); unlockPointer();
    document.getElementById("endTag").textContent=tag; document.getElementById("endTitle").textContent=title; document.getElementById("endBody").textContent=body;
    document.getElementById("endStats").textContent=`₵ ${game.credits} • SCORE ${game.score} • KO ${game.kills} • TROPHIES ${game.trophies.size}/7`;
    const bs=document.getElementById("endButtons"); bs.innerHTML="";
    const b1=document.createElement("button"); b1.className="btn btn-primary"; b1.textContent=isWin?"▶ HQ Armory":"↻ Retry Sector";
    b1.addEventListener("click",()=>{if(isWin)openArmory(0);else{buildLevel(game.levelIdx);lockPointer();}});
    const b2=document.createElement("button"); b2.className="btn btn-secondary"; b2.textContent="← HQ Armory"; b2.addEventListener("click",()=>openArmory());
    bs.appendChild(b1); bs.appendChild(b2); document.getElementById("endModal").classList.remove("hidden");
  }
  function hideModals() { for(const id of ["briefingScreen","armoryModal","invModal","endModal"]) document.getElementById(id).classList.add("hidden"); }
  function togglePause() {
    if(game.mode==="playing"||game.mode==="sky"){game.prevMode=game.mode;game.mode="paused";unlockPointer();document.getElementById("endTag").textContent="PAUSED";document.getElementById("endTitle").textContent="ON HOLD";document.getElementById("endBody").textContent="Return to HQ Armory anytime to swap your 3-gun loadout & upgrade mods.";document.getElementById("endStats").textContent=`₵ ${game.credits} • SCORE ${game.score} • HP ${Math.ceil(game.player.hp)}`;const bs=document.getElementById("endButtons");bs.innerHTML="";const br=document.createElement("button");br.className="btn btn-primary";br.textContent="▶ Resume";br.addEventListener("click",()=>{document.getElementById("endModal").classList.add("hidden");game.mode=game.prevMode;lockPointer();});const bh=document.createElement("button");bh.className="btn btn-gold";bh.textContent="⚙ HQ Armory";bh.addEventListener("click",()=>openArmory());bs.appendChild(br);bs.appendChild(bh);document.getElementById("endModal").classList.remove("hidden");}
    else if(game.mode==="paused"){document.getElementById("endModal").classList.add("hidden");game.mode=game.prevMode||"playing";lockPointer();}
  }

  // Input
  const lockPointer = () => { try { canvas.requestPointerLock && canvas.requestPointerLock(); } catch(_){} };
  const unlockPointer = () => { try { document.pointerLockElement && document.exitPointerLock(); } catch(_){} };
  document.addEventListener("pointerlockchange", () => { game.pointerLocked = document.pointerLockElement === canvas; });
  canvas.addEventListener("contextmenu", e=>e.preventDefault());
  canvas.addEventListener("mousedown", e => {
    if(game.mode!=="playing"&&game.mode!=="sky")return; SFX.init();
    if(e.button===2){toggleScope();return;} if(e.button!==0)return;
    game.mouseDown=true; game.draggingLook=true; game.lastMouse=[e.clientX,e.clientY]; if(!game.pointerLocked)lockPointer(); fireWeapon();
  });
  window.addEventListener("mouseup", ()=>{game.mouseDown=false;game.draggingLook=false;});
  window.addEventListener("mousemove", e => {
    if(game.mode!=="playing"&&game.mode!=="sky")return; let dx=0,dy=0;
    if(game.pointerLocked){dx=e.movementX;dy=e.movementY;} else if(game.draggingLook){dx=e.clientX-game.lastMouse[0];dy=e.clientY-game.lastMouse[1];game.lastMouse=[e.clientX,e.clientY];} else return;
    const s=game.player.scoped?0.00095:0.0024;
    if(game.mode==="sky"){game.sky.px=clamp(game.sky.px+dx*0.024,-12,12);game.sky.py=clamp(game.sky.py-dy*0.022,-5.5,6.5);}
    else{game.player.yaw-=dx*s;game.player.pitch=clamp(game.player.pitch-dy*s,-1.15,1.15);}
  });
  window.addEventListener("wheel", e => {
    if(game.mode!=="playing"&&game.mode!=="sky")return; const dir=Math.sign(e.deltaY);
    for(let k=1;k<=game.loadout.length;k++){const ni=(game.player.slotIdx+dir*k+game.loadout.length)%game.loadout.length;if(!game.player.droppedInSlot[ni]){game.player.slotIdx=ni;game.player.scoped=false;document.getElementById("scopeOverlay").classList.add("hidden");document.getElementById("crosshairWrap").classList.remove("hidden");renderWeaponBar();break;}}
  }, { passive: true });
  window.addEventListener("keydown", e => {
    game.keys[e.code]=true; if(["Space","ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.code)) e.preventDefault();
    if(e.code==="Digit1"||e.code==="Digit2"||e.code==="Digit3"){const si=Number(e.code.slice(5))-1;if(si<game.loadout.length&&!game.player.droppedInSlot[si]){game.player.slotIdx=si;game.player.scoped=false;document.getElementById("scopeOverlay").classList.add("hidden");document.getElementById("crosshairWrap").classList.toggle("hidden",game.mode!=="playing"&&game.mode!=="sky");renderWeaponBar();}}
    else if(e.code==="KeyF") toggleScope();
    else if(e.code==="KeyE"){if(game.mode==="inv")closeInventory();else if(game.mode==="playing"&&game.nearInteract){if(game.nearInteract.kind==="pulley"){for(const ob of game.zone2Nodes)hitObjective(ob);}else hitObjective(game.nearInteract);}else if(game.mode==="playing"||game.mode==="sky")openInventory();}
    else if(e.code==="KeyQ") dropActiveWeapon();
    else if(e.code==="KeyR"){if(game.mode==="playing"||game.mode==="sky"){game.player.tokens=Math.min(game.player.maxTokens,game.player.tokens+35);showToast("TOKEN CACHE FLUSHED (+35)",0.8);}}
    else if(e.code==="KeyM"){const m=SFX.toggleMute();document.getElementById("btnToggleMuteTitle").textContent=m?"🔇":"🔊";showToast(m?"AUDIO MUTED":"AUDIO ON",0.9);}
    else if(e.code==="KeyP") togglePause();
  });
  window.addEventListener("keyup", e=>{game.keys[e.code]=false;});

  // Buttons
  document.getElementById("btnNextSlide").addEventListener("click", () => {
    SFX.init(); const full=BRIEFING_SLIDES[game.slideIdx].text;
    if(game.typeChars<full.length){game.typeChars=full.length;document.getElementById("dialogueText").textContent=full;return;}
    if(game.slideIdx<BRIEFING_SLIDES.length-1){game.slideIdx++;game.typeChars=0;updateBriefingUI();} else openArmory(0);
  });
  document.getElementById("btnSkipToHq").addEventListener("click", ()=>{SFX.init();openArmory(0);});
  document.getElementById("btnBackBriefing").addEventListener("click", startBriefing);
  document.getElementById("btnDeploy").addEventListener("click", ()=>{SFX.init();buildLevel(game.selectedSector);lockPointer();});
  document.getElementById("btnPlaySky").addEventListener("click", ()=>{SFX.init();startSkyTransit("armory");lockPointer();});
  document.getElementById("btnToggleMuteTitle").addEventListener("click", e=>{SFX.init();e.currentTarget.textContent=SFX.toggleMute()?"🔇":"🔊";});
  document.getElementById("btnBuyMed").addEventListener("click", ()=>{if(game.credits>=90){game.credits-=90;game.player.medkits++;SFX.upgrade();renderArmory();}});
  document.getElementById("btnBuyBat").addEventListener("click", ()=>{if(game.credits>=80){game.credits-=80;game.player.batteries++;SFX.upgrade();renderArmory();}});
  document.getElementById("btnCloseInv").addEventListener("click", closeInventory);
  document.getElementById("btnUseMed").addEventListener("click", ()=>{if(game.player.medkits>0){game.player.medkits--;game.player.hp=Math.min(game.player.maxHp,game.player.hp+60);SFX.pickup();openInventory();}});
  document.getElementById("btnUseBat").addEventListener("click", ()=>{if(game.player.batteries>0){game.player.batteries--;game.player.tokens=Math.min(game.player.maxTokens,game.player.tokens+260);SFX.pickup();openInventory();}});
  document.getElementById("btnUseShield").addEventListener("click", ()=>{if(game.player.shields>0){game.player.shields--;game.player.shieldTimer=6;SFX.ring();openInventory();}});

  loadModels();
  startBriefing();
  let lastT = performance.now();
  function loop(now) { const dt=Math.min(0.05,(now-lastT)*0.001); lastT=now; update(dt); render(); requestAnimationFrame(loop); }
  requestAnimationFrame(loop);
})();
