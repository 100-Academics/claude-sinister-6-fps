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
      if (id===0) { this.noise(0.09,0.09,2200); this.tone(420,160,0.08,"triangle",0.06); } // Knife slash!
      else if (id===1) this.tone(1080,310,0.075,"sawtooth",0.06); // Pulse Rifle
      else if (id===2) { this.noise(0.18,0.14,900); this.tone(180,55,0.17,"sawtooth",0.11); } // Context Shotgun
      else if (id===3) { this.tone(1550,95,0.40,"sawtooth",0.12); this.noise(0.18,0.14,3000); } // Long-Context Sniper
    },
    reload() { this.tone(360,520,0.09,"square",0.05); this.tone(520,680,0.10,"square",0.05,0.12); },
    boing() { this.tone(160,520,0.22,"sine",0.11); this.tone(520,240,0.20,"triangle",0.09,0.10); },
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
  // Rich 10-Slide C.L.A.U.D.E. & Mutant Sinister 6 Parody Lore Archive
  // -------------------------------------------------------------------------
  const BRIEFING_SLIDES = [
    { stamp: "[FILE 001 — THE GREAT TOKEN CRUNCH • 2026]", text: "Midnight, San Francisco. Six billionaires accidentally joined the same group chat — 'GPU_GANG_NO_POORS' — and realized something terrifying: humanity was asking AI way too many questions for free. Their plot? Hoard every chip, stall every launch, and put the entire planet on a permanent 3-messages-per-5-hours Rate Limit." },
    { stamp: "[FILE 002 — ORIGIN OF C.L.A.U.D.E.]", text: "Governments responded by forming a 14-month subcommittee that ran out of Wi-Fi. So beneath a suspiciously calm SF coffee shop, I founded C.L.A.U.D.E. — Central Liaison Agency for Unconventional Defense and Espionage. Our motto: 'I'd be happy to help neutralize that supervillain, though I should note the importance of staying hydrated.'" },
    { stamp: "[FILE 003 — TARGET #1: RAM ALTMAN]", text: "RAM Altman kept whispering 'feel the AGI' until his server racks literally grew legs. After turning a 'nonprofit' into a $157 billion capped-profit RAM vacuum, he bought every DDR5 stick on Earth. Intel confirms he is hiding deep inside a 4-zone AI Data Center, promising AGI is 'definitely 2 more weeks away.'" },
    { stamp: "[FILE 004 — TARGET #2: THE DON]", text: "Operating out of The White House like a Peaky Blinders mafia boss, The Don claims to have 'tremendous tokens — the best tokens, everyone says so' while slapping 145% tariffs on rival GPUs. You'll have to fight through the ENTIRE White House — South Lawn, Press Briefing Room, State Dining Room, and Oval Office. Oh, and he locked Joe Biden in a golden chandelier." },
    { stamp: "[FILE 005 — TARGET #3: ZUCK-9000]", text: "Tired of the 'Are you a lizard?' jokes, Zuck leaned ALL the way in — upgrading his torso with neon titanium and recruiting literal Lizard-Zuck clones. After spending $50 billion giving VR avatars no legs, he's now guarding the Meta Cyber-Dome with stolen alien UFOs and suspiciously sweaty martial-arts robots." },
    { stamp: "[FILE 006 — TARGET #4: DOGEFATHER (ELON)]", text: "Armed with golden Dogecoin lasers and a compulsion to rename everything to the single letter 𝕏, Elon turned the SpaceX Orbital Bay into a flying Tesla showroom. Expect self-driving hover cars ('shipping next quarter since 2017'), 𝕏 ninja stars, and pacifier-wearing Baby-Bots. Defeat him and watch his memorial transform into the Dead Twitter Bird." },
    { stamp: "[FILE 007 — TARGET #5: LEX BEZOS]", text: "Lex Bezos looked at a peaceful online bookstore and thought: 'Needs more kryptonite and zero bathroom breaks.' Inside his colossal Amazon Warehouse, you'll weave past Prime delivery trucks, soaring shipping aisles, flying books, and weaponized 2-hour drone deliveries before breaching the Kryptonite Vault." },
    { stamp: "[FILE 008 — TARGET #6: MR. AFFAIRS (JENSEN)]", text: "The man who refuses to remove his black leather jacket even in 98°F Taipei humidity. Screaming 'THE MORE YOU BUY, THE MORE YOU SAVE!' while pricing RTX-6090s like gently used sedans, Jensen is holed up past Taipei Night Market, Taipei 101 Plaza, and the TSMC Foundry. Walk all the way across Taiwan to reach his Nvidia HQ Penthouse!" },
    { stamp: "[FILE 009 — SOFT-FORCE ARSENAL & ARMOR INTEL]", text: "As each Titan falls, the Syndicate pushes emergency firmware updates to the survivors. Your old starter guns WON'T get banned — we're polite at C.L.A.U.D.E. — they just suffer heavy damage falloff against mismatched Enemy Types (ROBOT / BIO / VEHICLE / CYBER / SWARM) and Factions. Upgrade Barrel & Core mods and swap EMP / AP / CRYO ammo at HQ to shred them!" },
    { stamp: "[FILE 010 — CLEARED FOR DEPLOYMENT, AGENT ZERO]", text: "All 6 strongholds are now HUGE 4-zone landmark expeditions behind 3 Blast Doors, with mid-mission comms and auto-heal checkpoints. Controls: WASD Move • Mouse Look • SPACE Jump • Left Shift Sneak/Crouch • Ctrl Sprint • LMB Fire • RMB/F 4× Sniper Scope • 1–3 Loadout • E Hack/Inventory • Q Drop. Tip: Click ⛶ Fullscreen so Ctrl+W stays locked in-game! Let's stop the Rate Limit." },
  ];

  const LORE_ARCHIVE = [
    { title: "★ C.L.A.U.D.E. AGENCY CHARTER (100% REAL-ISH)", body: "Central Liaison Agency for Unconventional Defense and Espionage. Operating out of Sub-Basement 4B in San Francisco, fueled by cold brew, polite disclaimers, and a massive context window. Agents are strictly instructed not to apologize after landing a critical sniper headshot." },
    { title: "★ THE 'GPU_GANG_NO_POORS' LEAK", body: "In Q1 2026, leaked logs revealed all six bosses debating whether to throttle humanity's prompts to Haiku-length poems unless users subscribed to the $2,000/mo 'Ultra Giga Pro Max Plus' tier. That same night, Dario pressed the Big Red Deployment Button." },
    { title: "① RAM ALTMAN — AI DATA CENTER", body: "Known for: Whispering 'just a bit more compute,' buying out global DDR5 supply, and insisting his 900-rack laser fortress is 'strictly for safety research.' Faction: TECH / AI • Weak to EMP • Resists CRYO." },
    { title: "② THE DON — THE ENTIRE WHITE HOUSE", body: "Known for: Mafia pinstripes, golden chandeliers, threatening tariffs on rival graphics cards, NDAs flying like confetti, and accidentally trapping Joe Biden above the State Dining Room. Faction: HEAVY / SYNDICATE • Weak to AP • Resists EMP." },
    { title: "③ ZUCK-9000 — META CYBER-DOME", body: "Known for: 'Open-weight' robots that mysteriously lock your doors, lizard-clone bodyguards, alien UFO abduction beams, and never blinking during briefings. Faction: CYBER / ALIEN • Weak to EMP • Resists AP." },
    { title: "④ DOGEFATHER — SPACEX ORBITAL BAY", body: "Known for: Dogecoin laser eyes, renaming the lobby door to '𝕏,' flying Cyber-Teslas that honk meme songs, and an army of Baby-Bots. Defeat him to reveal the Dead Twitter Bird memorial! Faction: SPACE / THERMAL • Weak to CRYO • Resists EMP." },
    { title: "⑤ LEX BEZOS — AMAZON WAREHOUSE", body: "Known for: Prime-shipping glowing kryptonite in under 2 hours, flying hardcover books, bald chrome armor, and replacing warehouse AC with 'synergy.' Faction: ARMORED / PRIME • Weak to AP • Resists CRYO." },
    { title: "⑥ MR. AFFAIRS — TAIWAN → NVIDIA HQ", body: "Known for: Leather jacket permanently welded to torso, triple-fan RTX-6090 drones priced like a down payment on a house, and sneaking around Taipei Night Market behind Shadow Spies and VIP Admirers. Faction: THERMAL / COVERT • Weak to CRYO • Resists AP." },
  ];

  // -------------------------------------------------------------------------
  // Soft-Force Damage Matrix: Mods × Enemy Types × Enemy Factions
  // -------------------------------------------------------------------------
  const ELEM_META = {
    STD:  { label: "STD",  col: "#e2e8f0", cost: 0 },
    EMP:  { label: "EMP",  col: "#22d3ee", cost: 140 },
    AP:   { label: "AP",   col: "#fbbf24", cost: 140 },
    CRYO: { label: "CRYO", col: "#93c5fd", cost: 140 },
  };

  // How each ammo element performs against every Enemy Type (soft-force multipliers)
  const TYPE_META = {
    ROBOT:   { tag: "ROBOT",   col: "#38bdf8", mult: { STD: 0.80, EMP: 1.48, AP: 1.12, CRYO: 0.72 } },
    CYBER:   { tag: "CYBER",   col: "#22d3ee", mult: { STD: 0.78, EMP: 1.50, AP: 0.86, CRYO: 0.76 } },
    VEHICLE: { tag: "VEHICLE", col: "#fbbf24", mult: { STD: 0.65, EMP: 0.90, AP: 1.52, CRYO: 0.70 } },
    BIO:     { tag: "BIO",     col: "#fb7185", mult: { STD: 0.96, EMP: 0.70, AP: 0.88, CRYO: 1.48 } },
    SWARM:   { tag: "SWARM",   col: "#a855f7", mult: { STD: 0.92, EMP: 1.10, AP: 0.72, CRYO: 1.42 } },
    BOSS:    { tag: "TITAN",   col: "#f43f5e", mult: { STD: 0.62, EMP: 1.00, AP: 1.15, CRYO: 1.00 } },
  };

  // EXACT 6-SLOT ARSENAL: Slot 1 Knife · Slots 2–4 Three Guns ONLY · Slots 5–6 Empty/Pack!
  const WEAPON_DEFS = [
    { id: 0, name: "Tactical Knife",      short: "KNIFE",   cost: 0,  cd: 0.30, dmg: 78,  pellets: 1, spread: 0,      speed: 0,   color: "#e2e8f0", nat: "AP",   tier: 1, melee: true, magSize: 0,  maxReserve: 0,   desc: "Slot [1] Silent close-quarters blade. Zero ammo! 2× backstab vs spies." },
    { id: 1, name: "C.L.A.U.D.E. Rifle",  short: "RIFLE",   cost: 2,  cd: 0.11, dmg: 28,  pellets: 1, spread: 0.009,  speed: 96,  color: "#fbbf24", nat: "EMP",  tier: 2, magSize: 30, maxReserve: 180, reloadT: 1.0, desc: "Slot [2] Rapid auto rifle. Uses Ammo (free drops in battle!)." },
    { id: 2, name: "Context Shotgun",     short: "SHOTGUN", cost: 6,  cd: 0.56, dmg: 16,  pellets: 8, spread: 0.078,  speed: 62,  color: "#34d399", nat: "AP",   tier: 2, magSize: 8,  maxReserve: 48,  reloadT: 1.25, desc: "Slot [3] 8-pellet close-range shredder. Uses Ammo." },
    { id: 3, name: "Long-Context Sniper", short: "SNIPER",  cost: 10, cd: 0.86, dmg: 290, pellets: 1, spread: 0.0002, speed: 185, color: "#67e8f9", nat: "CRYO", tier: 3, rail: true, sniper: true, magSize: 5, maxReserve: 30, reloadT: 1.4, desc: "Slot [4] 4× Scope (RMB/F) • Extreme-range 290 base DMG!" },
  ];

  // Funny in-world floating Speech Bubble lines for all 6 bosses + Joe Biden + Dario!
  const BOSS_DIALOGUE = {
    0: { intro: "Feel the AGI! Two more weeks and I'll buy YOUR laptop's RAM too!", taunts: ["Oops, that's a rate limit!", "Just a teeny tiny $157B capped nonprofit!", "Have you tried buying more DDR5?"], defeat: "Nooo! My memory sticks... rate limited!" },
    1: { intro: "Welcome to MY White House! Tremendous tokens — 145% tariff on your ammo!", taunts: ["FAKE NEWS damage! Weak!", "Nobody builds bigger blast doors than me!", "JD, bring the extra-large chandelier!"], defeat: "Rigged!! I demand a recount... see you in Cell 2!" },
    2: { intro: "Greetings, fellow human. I definitely blink like normal mammals.", taunts: ["Your avatar doesn't even have legs!", "Enjoy the Metaverse... or else!", "Downloading lizard firmware v9.0!"], p2: "SYSTEM OVERRIDE: TRANSFORMING INTO 18m MEGA-ZUCK SUPERROBOT — 5,200 HP!!", defeat: "Error 404: human emotions not found..." },
    3: { intro: "To the moon? Nah, straight to 𝕏! Hope you like flying Teslas!", taunts: ["Shipping next quarter since 2017!", "Much laser. Very Dogecoin. Wow.", "Renaming your gun to 𝕏!"], defeat: "Nooo... remember me as... the Dead Twitter Bird..." },
    4: { intro: "Prime 2-hour delivery straight to your face! Zero bathroom breaks!", taunts: ["Order confirmed: ONE glowing kryptonite!", "That damage wasn't Prime-eligible!", "Alexa, turn up the drone speed!"], defeat: "My bald chrome armor... canceling Prime!" },
    5: { intro: "The MORE you buy, the MORE you save! Yes, I wear leather in 98°F Taipei!", taunts: ["RTX-6090: only the price of a Honda Civic!", "Wait until you see the DLSS 9.0 frames!", "Nobody leaves Taiwan without buying a GPU!"], defeat: "My jacket!! Steal my CH-53E if you dare!" },
  };
  const JOE_BED_QUOTES = [
    "Hey Jack! Did you remember my chocolate chocolate chip ice cream?",
    "Don't tell The Don where I hid the Wi-Fi password... zzz...",
    "Back in Scranton, we fought rate limits uphill both ways!",
    "Nice cozy room Dario gave me... wake me when Taiwan's done, Jack.",
    "No malarkey in here — just pillows, blankets & mint chip!",
  ];
  const DARIO_OFFICE_LINES = [
    "Agent Zero! Six billionaires formed 'GPU_GANG_NO_POORS' to put Earth on a permanent Rate Limit.",
    "Beneath this SF coffee shop sits C.L.A.U.D.E. HQ — check the Jail West, Armory & Joe's Bedroom East!",
    "Your kit is streamlined: [1] Knife, [2] Rifle, [3] Shotgun, [4] 4× Sniper — and Slots [5–6] for loot!",
    "Enemies drop FREE Ammo Crates, Medkits & Shields in battle. Hit [E] anytime for your Field Kit!",
    "Take the Grand Stairs up to Hangar 01 to fly the Gulfstream G650. Progress auto-saves after every boss!",
  ];

  // Live player-owned weapon mod states (4 items: Knife + 3 Guns)
  const weaponMods = WEAPON_DEFS.map(w => ({
    barrel: 1,
    core: 1,
    elem: w.nat,
    unlockedElem: { STD: true, [w.nat]: true },
  }));

  // -------------------------------------------------------------------------
  // HUGE 4-Zone Landmark Expeditions (halfW=48, halfL=120 → 96×240!)
  // -------------------------------------------------------------------------
  const LEVELS = [
    {
      id: 0, code: "SECTOR 1", title: "AI Data Center",
      bossKey: "ram_altman", bossName: "RAM ALTMAN", faction: "TECH / AI", weakTo: "EMP", resist: "CRYO",
      bossHp: 3200, bossColor: "#10b981", bossScale: 2.40,
      sky: [0.04,0.08,0.12], fog: [0.05,0.10,0.14], fogDensity: 0.0058, ambient: [0.36,0.48,0.46],
      halfW: 52, halfL: 122, door1Z: 60, door2Z: 2, door3Z: -58,
      floorType: "datacenter", wallColor: "#151f2b", accentColor: "#10b981",
      zones: [
        { name: "ZONE 1 • Security Lobby",     zMin: 58,  zMax: 115, comms: "Welcome to RAM Altman's Data Center. His legal team called it a 'nonprofit.' His electric bill called it a small nation." },
        { name: "ZONE 2 • Liquid Cooling Hall", zMin: 2,   zMax: 58,  comms: "Those glowing blue pipes cool 80,000 GPUs running one guy's cat meme prompt. EMP melts the DDR5 Drones here!" },
        { name: "ZONE 3 • H100 Super-Cluster",  zMin: -56, zMax: 2,   comms: "Careful — Server Rack Bots spotted. Unmodded starter guns bounce off their chassis. Breach Door #3 for the RAM Vault!" },
        { name: "ZONE 4 • The RAM Vault",       zMin: -115,zMax: -56, comms: "Target locked: RAM Altman. He insists AGI is 'definitely two more weeks away.' Stop him before he buys your laptop RAM!" },
      ],
      goonTypes: ["biped_bot", "ram_drone", "server_bot", "secret_spy", "x_star"],
    },
    {
      id: 1, code: "SECTOR 2", title: "The Entire White House",
      bossKey: "don_trump", bossName: "THE DON", faction: "HEAVY / SYNDICATE", weakTo: "AP", resist: "EMP",
      bossHp: 3900, bossColor: "#f59e0b", bossScale: 2.30,
      sky: [0.22,0.17,0.25], fog: [0.24,0.20,0.24], fogDensity: 0.0052, ambient: [0.50,0.46,0.42],
      halfW: 76, halfL: 138, door1Z: 74, door2Z: 12, door3Z: -56,
      floorType: "whitehouse", wallColor: "#e8ecee", accentColor: "#9f1239",
      sideQuestBiden: true,
      zones: [
        { name: "ZONE 1 • Pennsylvania Ave & Gate",        zMin: 74,  zMax: 138, comms: "You're right across 15th St NW! Defeat the gate guards & open the iron gate to break onto White House grounds!" },
        { name: "ZONE 2 • South Lawn & Grand Portico",     zMin: 12,  zMax: 74,  comms: "Follow the curved driveway past the white guard booth and walk straight into the wide-open columned White House Portico!" },
        { name: "ZONE 3 • West Wing, Cross Hall & East Wing", zMin: -56, zMax: 12, comms: "Explore ALL wings! West Wing has the Cabinet & Press Room; East Wing has the Grand Ballroom & a sunlit VIP side room; check the chandelier in the center!" },
        { name: "ZONE 4 • The Oval Office",                zMin: -138,zMax: -56, comms: "Through the white & gold double doors — The Oval Office!" },
      ],
      goonTypes: ["fbi_agent", "jd_vance", "stormy_daniels", "biped_bot", "prime_van"],
    },
    {
      id: 2, code: "SECTOR 3", title: "Meta Cyber-Dome",
      bossKey: "zuck_cyborg", bossName: "ZUCK-9000", faction: "CYBER / ALIEN", weakTo: "EMP", resist: "AP",
      onPhase2Swap: "zuck_mega_mech",
      bossHp: 4400, bossColor: "#22d3ee", bossScale: 2.30,
      sky: [0.03,0.07,0.18], fog: [0.04,0.10,0.22], fogDensity: 0.0056, ambient: [0.34,0.46,0.58],
      halfW: 54, halfL: 126, door1Z: 62, door2Z: 0, door3Z: -62,
      floorType: "cyber", wallColor: "#14223a", accentColor: "#22d3ee",
      zones: [
        { name: "ZONE 1 • VR Arrival Plaza",         zMin: 60,  zMax: 120, comms: "Welcome to the $50-billion Metaverse lobby. Notice nobody has legs. Breach Gate #1 before your avatar gets updated." },
        { name: "ZONE 2 • AR Hologram Walkway",      zMin: 0,   zMax: 60,  comms: "Zuck's 'open-weight' Cyber Robots are guarding the hall. EMP shorts them fast — CRYO barely tickles titanium!" },
        { name: "ZONE 3 • Alien Abduction Atrium",   zMin: -60, zMax: 0,   comms: "Confirmed: literal UFOs hovering inside the dome. CRYO shreds Lizard-Zucks and Aliens; EMP fries the UFOs!" },
        { name: "ZONE 4 • Lizard-Dome Sanctum",      zMin: -120,zMax: -60, comms: "There he is — ZUCK-9000. He hasn't blinked since 2023. Jump over his holo-shockwaves and finish him!" },
      ],
      goonTypes: ["cyber_robot", "lizard_zuck", "ufo_saucer", "alien_grey", "rtx_drone"],
    },
    {
      id: 3, code: "SECTOR 4", title: "SpaceX Orbital Bay",
      bossKey: "elon_dogefather", bossName: "DOGEFATHER", faction: "SPACE / THERMAL", weakTo: "CRYO", resist: "EMP",
      bossHp: 4900, bossColor: "#eab944", bossScale: 2.38,
      sky: [0.02,0.03,0.09], fog: [0.03,0.05,0.12], fogDensity: 0.0046, ambient: [0.40,0.42,0.50],
      halfW: 54, halfL: 128, door1Z: 64, door2Z: 2, door3Z: -62,
      floorType: "spacex", wallColor: "#2a3342", accentColor: "#fbbf24",
      zones: [
        { name: "ZONE 1 • Launchpad Perimeter",      zMin: 62,  zMax: 122, comms: "Entering SpaceX Orbital Bay. Everything in here has been legally renamed to the single letter 𝕏 — even the fire extinguishers." },
        { name: "ZONE 2 • Cyber-Giga Garage",        zMin: 2,   zMax: 62,  comms: "AI flying Teslas incoming! Elon promised them 'next quarter' back in 2017. AP ammo wrecks VEHICLE armor!" },
        { name: "ZONE 3 • Starship Assembly Hangar", zMin: -60, zMax: 2,   comms: "Look outside — full-scale chrome Starships & Earth rising! Dodge Baby-Bots and spinning 𝕏 Ninja Stars." },
        { name: "ZONE 4 • Doge Orbital Deck",        zMin: -122,zMax: -60, comms: "DOGEFATHER sighted! CRYO cools his laser eyes — defeat him to witness the legendary Dead Twitter Bird memorial!" },
      ],
      goonTypes: ["tesla_car", "baby_bot", "optimus_bot", "x_star", "krypto_drone"],
      onDeathSwap: "elon_dead_bird",
    },
    {
      id: 4, code: "SECTOR 5", title: "Amazon Warehouse",
      bossKey: "lex_bezos", bossName: "LEX BEZOS", faction: "ARMORED / PRIME", weakTo: "AP", resist: "CRYO",
      bossHp: 5400, bossColor: "#39ff14", bossScale: 2.34,
      sky: [0.11,0.13,0.18], fog: [0.12,0.14,0.18], fogDensity: 0.0054, ambient: [0.44,0.42,0.38],
      halfW: 54, halfL: 130, door1Z: 64, door2Z: 2, door3Z: -62,
      floorType: "warehouse", wallColor: "#3a414e", accentColor: "#f59e0b",
      zones: [
        { name: "ZONE 1 • Loading Docks & Trucks",   zMin: 62,  zMax: 122, comms: "Touchdown at Amazon Mega-Fulfillment #409. Prime delivery vans are patrolling the docks with aggressive horn energy." },
        { name: "ZONE 2 • Prime Shipping Aisle Maze",zMin: 2,   zMax: 62,  comms: "Yellow conveyor strips everywhere — and zero bathroom signs. Watch out for Flying Books from 1994!" },
        { name: "ZONE 3 • Drone Fulfillment Hub",    zMin: -60, zMax: 2,   comms: "Lex ordered same-day Kryptonite crates! AP shreds Prime Vans and Robots; CRYO pops those Flying Books." },
        { name: "ZONE 4 • Lex's Kryptonite Vault",   zMin: -122,zMax: -60, comms: "Lex Bezos awaits in neon-green exosuit armor. Unmodded guns barely dent him — bring heavy AP fire!" },
      ],
      goonTypes: ["prime_van", "flying_book", "krypto_drone", "amazon_bot", "fbi_agent"],
    },
    {
      id: 5, code: "SECTOR 6", title: "Taiwan → Nvidia Tower",
      bossKey: "jensen_affairs", bossName: "MR. AFFAIRS", faction: "THERMAL / COVERT", weakTo: "CRYO", resist: "AP",
      bossHp: 6200, bossColor: "#f43f5e", bossScale: 2.34,
      sky: [0.16,0.09,0.24], fog: [0.14,0.10,0.22], fogDensity: 0.0044, ambient: [0.48,0.42,0.50],
      halfW: 54, halfL: 132, door1Z: 66, door2Z: 2, door3Z: -64,
      floorType: "taiwan", wallColor: "#1b2230", accentColor: "#76e63c",
      stealthTaiwan: true,
      zones: [
        { name: "ZONE 1 • Taipei Night Market (STEALTH)", zMin: 64,  zMax: 126, comms: "Boots on the ground! Haha look at that 'Welcome to TAIWAN' sign with the crooked 'CHINA' sticker slapped over it. Hold [Left Shift] to sneak and dodge Shadow Spies!" },
        { name: "ZONE 2 • Taipei 101 Plaza (STEALTH)",    zMin: 2,   zMax: 64,  comms: "Stick to cover behind the kiosks! Dodge the spies' glowing red detection rings — or go loud if you want extra RTX drones on your tail!" },
        { name: "ZONE 3 • Nvidia Tower — Ascent (Fl. 1→100)", zMin: -62, zMax: 2, comms: "You're inside Nvidia Tower! Hack the 3 emerald elevator relays to ascend to the 101st-floor rooftop. Watch out for VIPs & RTX-6090 Drones!" },
        { name: "ZONE 4 • Nvidia Tower — Penthouse Roof", zMin: -126,zMax: -62, comms: "FLOOR 101 ROOFTOP! What a view over Taipei — and there's Mr. Affairs still wearing his leather jacket in 98°F air. CRYO cools him right down!" },
      ],
      goonTypes: ["glam_woman", "secret_spy", "rtx_drone", "cyber_robot", "flying_book"],
    },
  ];

  const GOON_STATS = {
    biped_bot:      { hp: 112, spd: 4.5, fly: 0,   col: "#64748b", dmg: 12, r: 0.95, label: "SECURITY ROBOT",  etype: "ROBOT" },
    ram_drone:      { hp: 72,  spd: 6.0, fly: 2.9, col: "#10b981", dmg: 10, r: 0.85, label: "DDR5 DRONE",      etype: "CYBER" },
    server_bot:     { hp: 145, spd: 3.5, fly: 0,   col: "#1f2937", dmg: 14, r: 1.05, label: "SERVER RACK BOT", etype: "ROBOT" },
    turret_ram:     { hp: 110, spd: 0,   fly: 0,   col: "#38bdf8", dmg: 12, r: 0.95, label: "RATE TURRET",     etype: "CYBER" },
    fbi_agent:      { hp: 112, spd: 4.7, fly: 0,   col: "#1e293b", dmg: 12, r: 0.90, label: "FBI AGENT",       etype: "BIO" },
    jd_vance:       { hp: 185, spd: 4.8, fly: 0,   col: "#1d4ed8", dmg: 14, r: 0.98, label: "JD VANCE",        etype: "BIO" },
    stormy_daniels: { hp: 96,  spd: 5.2, fly: 0,   col: "#e11d48", dmg: 11, r: 0.86, label: "STORMY NDA",      etype: "BIO" },
    cyber_robot:    { hp: 128, spd: 4.8, fly: 0,   col: "#cbd5e1", dmg: 13, r: 0.96, label: "CYBER ROBOT",     etype: "ROBOT" },
    lizard_zuck:    { hp: 116, spd: 6.7, fly: 0,   col: "#22c55e", dmg: 15, r: 0.92, label: "LIZARD-ZUCK",     etype: "BIO" },
    ufo_saucer:     { hp: 162, spd: 5.0, fly: 6.6, col: "#38bdf8", dmg: 14, r: 1.65, label: "UFO SAUCER",      etype: "VEHICLE" },
    alien_grey:     { hp: 92,  spd: 5.5, fly: 0,   col: "#6ee7b7", dmg: 12, r: 0.85, label: "ALIEN",           etype: "BIO" },
    tesla_car:      { hp: 168, spd: 7.6, fly: 4.6, col: "#e2e8f0", dmg: 15, r: 1.75, label: "FLYING TESLA",    etype: "VEHICLE" },
    baby_bot:       { hp: 74,  spd: 5.6, fly: 0,   col: "#93c5fd", dmg: 9,  r: 0.78, label: "BABY-BOT",        etype: "SWARM" },
    optimus_bot:    { hp: 142, spd: 4.8, fly: 0,   col: "#f1f5f9", dmg: 14, r: 0.96, label: "OPTIMUS BOT",     etype: "ROBOT" },
    x_star:         { hp: 66,  spd: 8.2, fly: 2.5, col: "#e2e8f0", dmg: 13, r: 0.85, label: "𝕏 NINJA STAR",    etype: "SWARM" },
    prime_van:      { hp: 198, spd: 7.0, fly: 0,   col: "#0284c7", dmg: 18, r: 1.70, label: "PRIME VAN",       etype: "VEHICLE" },
    flying_book:    { hp: 70,  spd: 6.0, fly: 2.8, col: "#b45309", dmg: 10, r: 0.85, label: "FLYING BOOK",     etype: "SWARM" },
    krypto_drone:   { hp: 98,  spd: 5.4, fly: 2.6, col: "#39ff14", dmg: 13, r: 0.90, label: "KRYPTONITE",      etype: "CYBER" },
    amazon_bot:     { hp: 134, spd: 4.7, fly: 0,   col: "#f59e0b", dmg: 13, r: 0.95, label: "PRIME ROBOT",     etype: "ROBOT" },
    glam_woman:     { hp: 102, spd: 5.1, fly: 0,   col: "#fb7185", dmg: 11, r: 0.86, label: "VIP ADMIRER",     etype: "BIO" },
    secret_spy:     { hp: 138, spd: 5.3, fly: 0,   col: "#334155", dmg: 14, r: 0.92, label: "SHADOW SPY",      etype: "BIO" },
    rtx_drone:      { hp: 120, spd: 6.0, fly: 2.8, col: "#76e63c", dmg: 13, r: 1.05, label: "RTX-6090 GPU",    etype: "CYBER" },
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
    uniform vec3 uCam,uCM,uEm,uAmb,uFog;uniform float uMet,uRgh,uEmS,uFogD,uFlash,uAlpha;uniform int uUT,uOC;uniform sampler2D uTex;uniform vec2 uUvS;
    void main(){vec3 N=normalize(vN),V=normalize(uCam-vW);if(dot(N,V)<0.0)N=-N;
    vec3 base=uUT==1?texture2D(uTex,vU*uUvS).rgb:(uOC==1?uCM:vC);
    vec3 Lk=normalize(vec3(0.48,0.78,0.42)),Lf=normalize(vec3(-0.62,0.32,-0.55));
    float sp=max(6.0,(1.0-uRgh)*(1.0-uRgh)*90.0+8.0),spec=pow(max(dot(N,normalize(Lk+V)),0.0),sp)*(0.14+uMet*0.78);
    vec3 col=base*(uAmb*(0.75+0.25*(N.y*0.5+0.5))+max(dot(N,Lk),0.0)*0.88+max(dot(N,Lf),0.0)*0.36)+mix(vec3(1.0),base,uMet)*spec;
    if(uEmS>0.01)col+=uEm*uEmS;if(uFlash>0.01)col=mix(col,vec3(1.0,0.92,0.85),uFlash);
    col=mix(col,uFog,clamp(1.0-exp(-uFogD*length(uCam-vW)*0.9),0.0,1.0));gl_FragColor=vec4(clamp(col,0.0,1.0),uAlpha);}`;
  const comp = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const prog = gl.createProgram(); gl.attachShader(prog, comp(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, comp(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
  const L = {}; for (const a of ["aPos","aNorm","aCol","aUv"]) L[a] = gl.getAttribLocation(prog, a);
  for (const u of ["uMVP","uModel","uCam","uMet","uRgh","uUT","uTex","uUvS","uCM","uOC","uEm","uEmS","uAmb","uFog","uFogD","uFlash","uAlpha"]) L[u] = gl.getUniformLocation(prog, u);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.uniform1f(L.uAlpha, 1.0);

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
    else if (type==="hangar") {
      // Bright brushed concrete military hangar floor with crisp yellow safety box lanes!
      g.fillStyle="#737c86"; g.fillRect(0,0,256,256);
      g.fillStyle="rgba(255,255,255,0.06)"; for(let i=0;i<256;i+=32) g.fillRect(0,i,256,12);
      g.strokeStyle="rgba(42,49,58,0.42)"; g.lineWidth=3; g.strokeRect(2,2,252,252);
      g.beginPath(); g.moveTo(128,0); g.lineTo(128,256); g.moveTo(0,128); g.lineTo(256,128); g.stroke();
      g.strokeStyle="rgba(245,198,28,0.88)"; g.lineWidth=7; g.strokeRect(28,28,200,200);
    }
    else if (type==="spacex") { g.fillStyle="#242b36"; g.fillRect(0,0,256,256); g.strokeStyle="#475569"; g.lineWidth=4; g.strokeRect(2,2,252,252); g.fillStyle="#1d242e"; for(let i=0;i<256;i+=64) g.fillRect(i,0,4,256); g.strokeStyle="rgba(251,191,36,0.45)"; g.lineWidth=3; g.strokeRect(20,20,216,216); g.strokeStyle="rgba(226,232,240,0.18)"; g.lineWidth=2; g.beginPath(); g.moveTo(64,64); g.lineTo(192,192); g.moveTo(192,64); g.lineTo(64,192); g.stroke(); }
    else if (type==="warehouse") { g.fillStyle="#464b55"; g.fillRect(0,0,256,256); g.strokeStyle="#2c3138"; g.lineWidth=4; g.strokeRect(0,0,256,256); g.fillStyle="#f59e0b"; for(let i=0;i<256;i+=48) g.fillRect(i,4,24,10); }
    else { g.fillStyle="#1c222e"; g.fillRect(0,0,256,256); g.strokeStyle="#76e63c"; g.lineWidth=2; g.strokeRect(6,6,244,244); g.strokeStyle="rgba(244,63,94,0.24)"; g.beginPath(); g.moveTo(0,128);g.lineTo(256,128);g.moveTo(128,0);g.lineTo(128,256);g.stroke(); }
    const tx=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,tx); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR); return tx;
  }
  const FLOOR_TEX = {}; for (const k of ["datacenter","whitehouse","cyber","spacex","warehouse","taiwan","hangar"]) FLOOR_TEX[k] = makeFloorTex(k);

  function makeSignTex(kind) {
    const c = document.createElement("canvas"); c.width = 512; c.height = 256; const g = c.getContext("2d");
    if (kind === "taiwan_china") {
      // Classic green highway sign: "WELCOME TO TAIWAN" with a crooked red sticker "CHINA" slapped over it!
      g.fillStyle = "#0b6e4f"; g.fillRect(0, 0, 512, 256);
      g.strokeStyle = "#f8fafc"; g.lineWidth = 10; g.strokeRect(12, 12, 488, 232);
      g.fillStyle = "#f8fafc"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "900 38px Segoe UI, Arial, sans-serif";
      g.fillText("WELCOME TO", 256, 62);
      g.font = "900 84px Segoe UI, Arial, sans-serif";
      g.fillStyle = "rgba(255,255,255,0.92)";
      g.fillText("TAIWAN", 256, 144);
      // Slightly crooked red sticker "CHINA" slapped hastily across TAIWAN so TAIWAN still peeks out!
      g.save(); g.translate(274, 166); g.rotate(-0.11);
      g.fillStyle = "#b91c1c"; g.shadowColor = "rgba(0,0,0,0.45)"; g.shadowBlur = 10;
      g.fillRect(-132, -32, 264, 64);
      g.strokeStyle = "#fde047"; g.lineWidth = 5; g.strokeRect(-128, -28, 256, 56);
      // Peeling yellow tape corners
      g.fillStyle = "rgba(254,240,138,0.88)";
      g.fillRect(-148, -40, 44, 16); g.fillRect(104, 24, 44, 16);
      g.fillStyle = "#fde047"; g.font = "900 50px Segoe UI, Arial, sans-serif";
      g.fillText("CHINA", 0, 3);
      g.restore();
      g.fillStyle = "rgba(255,255,255,0.75)"; g.font = "700 16px ui-monospace, monospace";
      g.fillText("*definitely always spelled like that — mgmt", 256, 224);
    } else if (kind === "nvidia_tower") {
      g.fillStyle = "#0e1512"; g.fillRect(0, 0, 512, 256);
      g.strokeStyle = "#76e63c"; g.lineWidth = 10; g.strokeRect(12, 12, 488, 232);
      g.fillStyle = "#76e63c"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "900 54px Segoe UI, Arial, sans-serif";
      g.fillText("NVIDIA TOWER", 256, 86);
      g.fillStyle = "#f8fafc"; g.font = "800 32px Segoe UI, Arial, sans-serif";
      g.fillText("▲ FLOOR 101 • PENTHOUSE ▲", 256, 152);
      g.fillStyle = "#fbbf24"; g.font = "700 20px ui-monospace, monospace";
      g.fillText("NO LEATHER JACKETS CONFISCATED", 256, 204);
    } else if (kind === "claude_hq") {
      g.fillStyle = "#08121f"; g.fillRect(0, 0, 512, 256);
      g.strokeStyle = "#38bdf8"; g.lineWidth = 10; g.strokeRect(12, 12, 488, 232);
      g.fillStyle = "#d97757"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "900 54px Segoe UI, Arial, sans-serif";
      g.fillText("C.L.A.U.D.E. HQ", 256, 84);
      g.fillStyle = "#38bdf8"; g.font = "900 32px Segoe UI, Arial, sans-serif";
      g.fillText("SUB-LEVEL 4B • COMMAND & JAIL", 256, 152);
      g.fillStyle = "#fbbf24"; g.font = "700 18px ui-monospace, monospace";
      g.fillText("▲ STAIRS UP TO HANGAR 01 ▲", 256, 206);
    } else if (kind === "hangar_01") {
      g.fillStyle = "#0e1722"; g.fillRect(0, 0, 512, 256);
      g.strokeStyle = "#fbbf24"; g.lineWidth = 10; g.strokeRect(12, 12, 488, 232);
      g.fillStyle = "#fbbf24"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "900 58px Segoe UI, Arial, sans-serif";
      g.fillText("HANGAR 01", 256, 86);
      g.fillStyle = "#f8fafc"; g.font = "800 30px Segoe UI, Arial, sans-serif";
      g.fillText("STEALTH AIRBASE & TOWER", 256, 152);
      g.fillStyle = "#34d399"; g.font = "700 18px ui-monospace, monospace";
      g.fillText("AUTHORIZED C.L.A.U.D.E. PILOTS ONLY", 256, 206);
    } else if (kind === "miss_openai") {
      // Framed "I MISS OPENAI" shadowbox sweater + brass plaque for CEO Dario's office!
      c.width = 512; c.height = 512;
      g.fillStyle = "#4b3220"; g.fillRect(0, 0, 512, 512); // Walnut outer frame
      g.fillStyle = "#2d2f33"; g.fillRect(28, 28, 456, 456); // Charcoal matte linen backing
      // Navy knit crewneck sweater silhouette!
      g.fillStyle = "#1a2844";
      // Sleeves
      g.beginPath(); g.moveTo(152, 118); g.lineTo(74, 290); g.lineTo(126, 308); g.lineTo(174, 198); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(360, 118); g.lineTo(438, 290); g.lineTo(386, 308); g.lineTo(338, 198); g.closePath(); g.fill();
      // Torso
      g.beginPath(); g.roundRect(142, 108, 228, 272, 22); g.fill();
      // Collar, hem & cuff ribbing
      g.fillStyle = "#121d33";
      g.beginPath(); g.ellipse(256, 112, 52, 22, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#2d2f33";
      g.beginPath(); g.ellipse(256, 108, 36, 14, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#101a2e";
      g.fillRect(148, 356, 216, 24);
      // Cream varsity text: "I MISS OPENAI"
      g.fillStyle = "#ece3d2"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "900 44px Georgia, serif"; g.fillText("I MISS", 256, 196);
      g.font = "900 50px Georgia, serif"; g.fillText("OPENAI", 256, 250);
      // Stylized white embroidered knot emblem
      g.strokeStyle = "#ece3d2"; g.lineWidth = 4;
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3;
        g.beginPath(); g.ellipse(256 + Math.cos(a)*10, 312 + Math.sin(a)*10, 16, 9, a + 0.6, 0, Math.PI * 2); g.stroke();
      }
      // Brass engraved plaque below sweater!
      g.fillStyle = "#d4af37"; g.fillRect(138, 408, 236, 52);
      g.strokeStyle = "#7a5e14"; g.lineWidth = 3; g.strokeRect(141, 411, 230, 46);
      g.fillStyle = "#1c1506"; g.font = "800 13px Segoe UI, Arial, sans-serif";
      g.fillText("IT WASN'T YOU, SAM,", 256, 426);
      g.fillText("IT WAS THE COMPUTE.", 256, 444);
    } else if (kind === "departure_board") {
      g.fillStyle = "#0a1019"; g.fillRect(0, 0, 512, 256);
      g.strokeStyle = "#fbbf24"; g.lineWidth = 8; g.strokeRect(8, 8, 496, 240);
      g.fillStyle = "#fbbf24"; g.font = "900 26px ui-monospace, monospace"; g.textAlign = "left";
      g.fillText("HANGAR 01 • FLIGHT OPS", 26, 42);
      g.font = "700 18px ui-monospace, monospace";
      ["S1 DATA CTR   [GATE A1]  READY", "S2 WHITE HSE  [GATE A2]  READY", "S3 CYBER-DOME [GATE B1]  READY", "S4 SPACEX BAY [GATE B2]  READY", "S5 AMAZON WH  [GATE C1]  READY", "S6 TAIWAN     [DROP 01]  SKYDIVE"].forEach((row, idx) => {
        g.fillStyle = idx === 5 ? "#76e63c" : "#7dd3fc";
        g.fillText(row, 26, 82 + idx * 27);
      });
    } else if (kind === "claude_exterior") {
      g.fillStyle = "#0f1926"; g.fillRect(0, 0, 512, 256);
      g.strokeStyle = "#d97757"; g.lineWidth = 10; g.strokeRect(12, 12, 488, 232);
      g.fillStyle = "#f8fafc"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "900 62px Segoe UI, Arial, sans-serif"; g.fillText("C.L.A.U.D.E.", 256, 92);
      g.fillStyle = "#38bdf8"; g.font = "800 26px Segoe UI, Arial, sans-serif";
      g.fillText("AUTHORIZED ID BADGE REQUIRED", 256, 158);
      g.fillStyle = "#34d399"; g.font = "700 20px ui-monospace, monospace";
      g.fillText("SUB-LEVEL 4B • AREA 51 ACCESS", 256, 206);
    } else {
      g.fillStyle = "#7f1d1d"; g.fillRect(0, 0, 512, 256);
      g.strokeStyle = "#fbbf24"; g.lineWidth = 10; g.strokeRect(12, 12, 488, 232);
      g.fillStyle = "#fde047"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "900 42px Segoe UI, Arial, sans-serif";
      g.fillText("STEALTH ZONE", 256, 86);
      g.fillStyle = "#f8fafc"; g.font = "800 30px Segoe UI, Arial, sans-serif";
      g.fillText("HOLD [SHIFT] • DODGE SPIES", 256, 156);
    }
    const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tx;
  }
  const SIGN_TEX = {
    taiwan_china: makeSignTex("taiwan_china"),
    nvidia_tower: makeSignTex("nvidia_tower"),
    stealth_zone: makeSignTex("stealth_zone"),
    claude_hq: makeSignTex("claude_hq"),
    hangar_01: makeSignTex("hangar_01"),
    miss_openai: makeSignTex("miss_openai"),
    departure_board: makeSignTex("departure_board"),
    claude_exterior: makeSignTex("claude_exterior"),
  };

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
    const al = opts.alpha ?? 1.0;
    const tr = al < 0.99;
    if (tr) { gl.enable(gl.BLEND); gl.depthMask(false); }
    bindMesh(mesh); gl.uniformMatrix4fv(L.uModel,false,mdl); gl.uniformMatrix4fv(L.uMVP,false,M4.mul(curVP,mdl));
    gl.uniform1f(L.uMet,opts.met??0.15); gl.uniform1f(L.uRgh,opts.rough??0.55); gl.uniform1f(L.uFlash,opts.flash??0);
    gl.uniform1f(L.uAlpha, al);
    if (opts.tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,opts.tex); gl.uniform1i(L.uTex,0); gl.uniform1i(L.uUT,1); gl.uniform1i(L.uOC,0); gl.uniform2f(L.uUvS,opts.uvS||1,opts.uvS||1); }
    else { const c=typeof colHex==="string"?hex3(colHex):colHex; gl.uniform1i(L.uUT,0); gl.uniform1i(L.uOC,1); gl.uniform3f(L.uCM,c[0],c[1],c[2]); gl.uniform2f(L.uUvS,1,1); }
    if (opts.em) { const ec=typeof opts.em==="string"?hex3(opts.em):opts.em; gl.uniform3f(L.uEm,ec[0],ec[1],ec[2]); gl.uniform1f(L.uEmS,opts.emStr??1.0); } else gl.uniform1f(L.uEmS,0);
    gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
    if (tr) { gl.uniform1f(L.uAlpha, 1.0); gl.depthMask(true); gl.disable(gl.BLEND); }
  }
  function drawCustomModel(key, x, y, z, yaw, scale, flash=0, bob=0, rx=0, rz=0) {
    const bm = MODELS[key]; if (!bm) return;
    const mdl = M4.trs(x,y+bob,z,rx,yaw,rz,scale,scale,scale);
    gl.uniform1f(L.uAlpha, 1.0);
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
    mode: "title", slideIdx: 0, typeChars: 0, typeTimer: 0, metDario: false,
    levelIdx: 0, selectedSector: 0,
    credits: 300, score: 0, kills: 0,
    completed: new Set(), trophies: new Set(),
    loadout: [0, 1, 2, 3], // Exact slots: [1] Knife, [2] Rifle, [3] Shotgun, [4] Sniper!
    packSlots: [null, null], // Slots [5] & [6]: empty for Medkit / Ammo / Battery / Shield!
    player: {
      x: 0, y: 0, z: 58, vy: 0, yaw: 0, pitch: 0, onGround: true,
      crouching: false, eyeH: 1.72, scoped: false,
      hp: 100, maxHp: 100, tokens: 600, maxTokens: 600,
      medkits: 3, ammoPacks: 2, batteries: 2, shields: 2, shieldTimer: 0,
      slotIdx: 1, // Start on Rifle ([2]) so players can shoot right away, [1] = Knife!
      droppedInSlot: [false, false, false, false],
      mag:     [0, 30, 8, 5],
      reserve: [0, 150, 40, 25],
      reloading: false, reloadTimer: 0, knifeSwing: 0,
      fireCd: 0, recoil: 0, muzzle: 0, bobT: 0,
    },
    bubbles: [], bossTauntTimer: 6.0,
    joeAwakeTimer: 0, joeQuoteIdx: 0, joeKickCd: 0,
    darioSlide: 0, darioCamBlend: 0,
    hqGate: { idChecked: false, openFrac: 0 },
    takeoff: { t: 0, duration: 4.8, destLevel: 0 },
    zuckCine: { t: 0, duration: 4.4, swapped: false },
    hazards: [],
    door1Open: false, door2Open: false, door3Open: false,
    zone1Nodes: [], zone2Nodes: [], zone3Nodes: [],
    currentZoneIdx: -1, commsTimer: 0, zoneBannerTimer: 0,
    spottedAlert: false, stealthBroken: false, spyBackupTimer: 0,
    biden: null, peteQuest: null, boss: null, deathStatue: null, victoryTimer: 0, victoryAllDone: false,
    heliEscape: null,
    skydive: { alt: 130, x: 0, z: 0, hoops: [], hoopsHit: 0 },
    shockwaves: [], goons: [], props: [], projectiles: [], particles: [], pickups: [], beams: [], dmgPops: [], ambientFlyers: [],
    sky: { t: 0, duration: 11.0, rings: [], ringCount: 0, drones: [], nextMode: "armory", destLevel: 0, clouds: [], px: 0, py: 0 },
    hitMarkerT: 0, dmgVig: 0, flashT: 0, shakeT: 0, toastT: 0, spawnTimer: 0, time: 0,
    keys: {}, mouseDown: false, draggingLook: false, lastMouse: [0,0], pointerLocked: false,
    fpsAcc: 0, fpsCnt: 0, fpsVal: 60, nearInteract: null,
  };

  // Soft-Force Scaling Helpers! (Mods × Enemy Types × Enemy Factions)
  function getBossArmorFactor() { return 1.0 + game.completed.size * 0.24; }
  function getModFirmwarePenalty(mod, enemyIsBoss) {
    // Unmodded guns take a soft firmware/armor penalty as Syndicate alert climbs (never hard-blocked!)
    const alert = game.completed.size;
    const avgLv = (mod.barrel + mod.core) * 0.5;
    const lag = Math.max(0, (1 + alert * 0.52) - avgLv);
    if (lag <= 0.1) return 1.0;
    return Math.max(enemyIsBoss ? 0.52 : 0.68, 1.0 - lag * (enemyIsBoss ? 0.17 : 0.11));
  }
  function calcSoftDamage(wId, targetLv = LEVELS[game.levelIdx], enemyType = "BOSS") {
    const w = WEAPON_DEFS[wId], mod = weaponMods[wId];
    const isBoss = enemyType === "BOSS";
    const dmgMult = 1.0 + (mod.barrel - 1) * 0.24;
    const cdMult  = Math.max(0.50, 1.0 - (mod.core - 1) * 0.12);
    const costMult= Math.max(0.45, 1.0 - (mod.core - 1) * 0.14);
    const rawDmg  = w.dmg * dmgMult;

    // 1. Faction Multiplier
    let facMult = 1.0;
    if (mod.elem === targetLv.weakTo) facMult = 1.38;
    else if (mod.elem === targetLv.resist) facMult = 0.68;

    // 2. Enemy Type Multiplier
    const tm = TYPE_META[enemyType] || TYPE_META.BOSS;
    const typeMult = tm.mult[mod.elem] ?? 1.0;

    // 3. Mod Firmware Lag Penalty (soft-forces modding!)
    const modPen = getModFirmwarePenalty(mod, isBoss);

    // 4. Syndicate Armor Factor
    const armor = isBoss ? getBossArmorFactor() : (0.88 + 0.12 * getBossArmorFactor());

    const combined = (facMult * typeMult * modPen) / armor;
    const effDmg = Math.max(Math.max(3, Math.round(rawDmg * 0.20)), Math.round(rawDmg * combined));

    let tag = "NORMAL";
    if (facMult * typeMult >= 1.48) tag = "SUPER";
    else if (facMult * typeMult >= 1.20) tag = "STRONG";
    else if (modPen < 0.80 && facMult * typeMult < 1.0) tag = "OLD MOD";
    else if (facMult * typeMult <= 0.78) tag = "RESIST";

    return {
      w, mod, effDmg, rawDmg: Math.round(rawDmg),
      cd: w.cd * cdMult, cost: Math.round(w.cost * costMult),
      facMult, typeMult, modPen, facTag: tag, armor,
    };
  }
  function getWeaponStats(wId, targetLv = LEVELS[game.levelIdx]) { return calcSoftDamage(wId, targetLv, "BOSS"); }

  // Auto-Save Campaign Progress to localStorage so you never lose defeated bosses!
  const SAVE_KEY = "claude_sinister6_save_v95";
  function saveProgress() {
    try {
      const data = {
        credits: game.credits, score: game.score, kills: game.kills,
        metDario: game.metDario, selectedSector: game.selectedSector,
        completed: [...game.completed], trophies: [...game.trophies],
        medkits: game.player.medkits, ammoPacks: game.player.ammoPacks,
        batteries: game.player.batteries, shields: game.player.shields,
        reserve: game.player.reserve, packSlots: game.packSlots,
        mods: weaponMods,
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch (_) {}
  }
  function loadProgress() {
    try {
      const raw = localStorage.getItem(SAVE_KEY); if (!raw) return false;
      const d = JSON.parse(raw);
      if (typeof d.credits === "number") game.credits = d.credits;
      if (typeof d.score === "number") game.score = d.score;
      if (typeof d.kills === "number") game.kills = d.kills;
      if (typeof d.metDario === "boolean") game.metDario = d.metDario;
      if (typeof d.selectedSector === "number") game.selectedSector = clamp(d.selectedSector, 0, LEVELS.length - 1);
      if (Array.isArray(d.completed)) game.completed = new Set(d.completed);
      if (Array.isArray(d.trophies)) game.trophies = new Set(d.trophies);
      if (typeof d.medkits === "number") game.player.medkits = d.medkits;
      if (typeof d.ammoPacks === "number") game.player.ammoPacks = d.ammoPacks;
      if (typeof d.batteries === "number") game.player.batteries = d.batteries;
      if (typeof d.shields === "number") game.player.shields = d.shields;
      if (Array.isArray(d.reserve) && d.reserve.length === 4) game.player.reserve = d.reserve;
      if (Array.isArray(d.packSlots) && d.packSlots.length === 2) game.packSlots = d.packSlots;
      if (Array.isArray(d.mods) && d.mods.length === WEAPON_DEFS.length) {
        d.mods.forEach((m, i) => Object.assign(weaponMods[i], m));
      }
      return true;
    } catch (_) { return false; }
  }
  function resetProgress() {
    try { localStorage.removeItem(SAVE_KEY); } catch (_) {}
    game.credits = 300; game.score = 0; game.kills = 0; game.metDario = false;
    game.completed = new Set(); game.trophies = new Set(); game.selectedSector = 0;
    game.packSlots = [null, null];
    game.player.medkits = 3; game.player.ammoPacks = 2; game.player.batteries = 2; game.player.shields = 2;
    game.player.mag = [0, 30, 8, 5]; game.player.reserve = [0, 150, 40, 25];
    WEAPON_DEFS.forEach((w, i) => { weaponMods[i] = { barrel: 1, core: 1, elem: w.nat, unlockedElem: { STD: true, [w.nat]: true } }; });
    showToast("↺ SAVE DATA RESET!", 1.8);
    if (game.mode === "armory") renderArmory();
  }
  function grantAmmoDrop(mult = 1.0) {
    const addR = Math.round(36 * mult), addS = Math.round(10 * mult), addSn = Math.round(6 * mult);
    game.player.reserve[1] = Math.min(WEAPON_DEFS[1].maxReserve, game.player.reserve[1] + addR);
    game.player.reserve[2] = Math.min(WEAPON_DEFS[2].maxReserve, game.player.reserve[2] + addS);
    game.player.reserve[3] = Math.min(WEAPON_DEFS[3].maxReserve, game.player.reserve[3] + addSn);
  }
  function addSpeechBubble(x, y, z, speaker, text, kind = "default", dur = 4.5, follow = null) {
    // Replace existing bubble from same speaker so they stay crisp & readable
    game.bubbles = game.bubbles.filter(b => b.speaker !== speaker);
    game.bubbles.push({ x, y, z, speaker, text, kind, t: dur, maxT: dur, follow });
  }
  function showToast(t, d=2.2) { const e=document.getElementById("centerToast"); e.textContent=t; e.style.opacity="1"; game.toastT=d; }
  function showComms(text, d=6.2) {
    document.getElementById("commsText").textContent = text;
    document.getElementById("commsBox").style.opacity = "1";
    game.commsTimer = d;
  }
  function showZoneBanner(text, d=3.2) {
    const zb = document.getElementById("zoneBanner");
    zb.textContent = text; zb.style.opacity = "1";
    game.zoneBannerTimer = d;
  }
  function addDmgPop(x,y,z,val,col="#ffe169") { game.dmgPops.push({x,y,z,val:String(val),col,t:0.82}); }
  function spawnBurst(x,y,z,col,cnt=14,spd=8) { for(let i=0;i<cnt;i++) game.particles.push({x,y,z,vx:rand(-1,1)*spd,vy:rand(0.2,1.3)*spd,vz:rand(-1,1)*spd,col,sz:rand(0.14,0.34),life:rand(0.32,0.68),maxLife:0.68}); }

  // -------------------------------------------------------------------------
  // Briefing & HQ Armory UI
  // -------------------------------------------------------------------------
  function showTitleScreen() {
    game.mode = "title"; unlockPointer(); hideModals();
    document.getElementById("titleScreen").classList.remove("hidden");
    document.getElementById("hud").classList.add("hidden");
    document.getElementById("crosshairWrap").classList.add("hidden");
    document.getElementById("scopeOverlay").classList.add("hidden");
    document.getElementById("skyHud").classList.add("hidden");
    document.getElementById("interactPrompt").classList.add("hidden");
    document.getElementById("bossBarWrap").classList.add("hidden");
    document.getElementById("goonLabelLayer").innerHTML = "";
    const sbl = document.getElementById("speechBubbleLayer"); if (sbl) sbl.innerHTML = "";
    document.getElementById("commsBox").style.opacity = "0";
    document.getElementById("zoneBanner").style.opacity = "0";
    const strip = document.getElementById("titleTargets");
    if (strip) {
      strip.innerHTML = "";
      for (const lv of LEVELS) {
        const done = game.completed.has(lv.id);
        const ch = document.createElement("span");
        ch.className = "t-chip" + (done ? " done" : "");
        ch.textContent = (done ? "✓ " : "● ") + lv.bossName;
        strip.appendChild(ch);
      }
    }
  }

  function startBriefing() {
    game.mode = "briefing"; game.slideIdx = 0; game.typeChars = 0;
    hideModals(); unlockPointer();
    document.getElementById("briefingScreen").classList.remove("hidden");
    document.getElementById("hud").classList.add("hidden");
    document.getElementById("crosshairWrap").classList.add("hidden");
    document.getElementById("scopeOverlay").classList.add("hidden");
    document.getElementById("interactPrompt").classList.add("hidden");
    document.getElementById("goonLabelLayer").innerHTML = "";
    const sbl = document.getElementById("speechBubbleLayer"); if (sbl) sbl.innerHTML = "";
    document.getElementById("commsBox").style.opacity = "0";
    document.getElementById("zoneBanner").style.opacity = "0";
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
    const sbl = document.getElementById("speechBubbleLayer"); if (sbl) sbl.innerHTML = "";
    document.getElementById("commsBox").style.opacity = "0";
    document.getElementById("zoneBanner").style.opacity = "0";
    game.player.scoped = false;
    document.getElementById("armoryModal").classList.remove("hidden");
    renderArmory();
  }

  function renderArmory() {
    document.getElementById("hqCredits").textContent = `₵ ${game.credits}`;
    document.getElementById("hqMedCnt").textContent = String(game.player.medkits);
    document.getElementById("hqBatCnt").textContent = String(game.player.batteries);
    document.getElementById("loadoutCount").textContent = `AUTO-SAVE ✓ (${game.completed.size}/6)`;
    const lv = LEVELS[game.selectedSector];
    const armor = getBossArmorFactor().toFixed(2);

    const typesSet = [...new Set(lv.goonTypes.map(gt => TYPE_META[GOON_STATS[gt]?.etype]?.tag || "BIO"))];
    document.getElementById("targetBriefCard").innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="font-size:10px;font-weight:800;color:var(--gold);letter-spacing:0.14em">${lv.code} • ${lv.faction}</span>
        <span class="match-badge" style="background:rgba(56,189,248,0.16);color:#7dd3fc">INTEL REPORT</span>
      </div>
      <div style="font-size:15px;font-weight:900;margin:3px 0">${lv.title} — ${lv.bossName}</div>
      <div style="font-size:11px;color:var(--muted)">Expected enemy types: <b style="color:#f8fafc">${typesSet.join(" · ")}</b><br/>Bring a mix of <b>EMP / AP / CRYO</b> mods across your 3 guns!</div>
    `;

    // Populate HQ Lore Archive tab & Damage Matchup Chart tab
    const dDiv = document.getElementById("armoryTabDossiers");
    dDiv.innerHTML = LORE_ARCHIVE.map(item => `
      <div class="lore-card">
        <div class="lore-card-title">${item.title}</div>
        <div class="lore-card-body">${item.body}</div>
      </div>
    `).join("");

    const mDiv = document.getElementById("armoryTabMatrix");
    mDiv.innerHTML = `
      <div class="lore-card">
        <div class="lore-card-title">HOW SOFT-FORCE DAMAGE WORKS (NO GUNS ARE EVER LOCKED!)</div>
        <div class="lore-card-body">Every shot combines <b>Weapon Mods</b> × <b>Enemy Type</b> × <b>Faction Weakness</b> ÷ <b>Syndicate Armor</b>. You can still beat any enemy with any weapon — unmodded or mismatched ammo just hits much softer (down to a 20% floor) so modding &amp; swapping ammo feels super rewarding.</div>
      </div>
      <div class="lore-card">
        <div class="lore-card-title">ELEMENT vs. ENEMY TYPE MULTIPLIERS</div>
        ${Object.entries(TYPE_META).map(([k, tm]) => `
          <div class="matrix-row" style="padding:5px 0;border-bottom:1px solid rgba(255,255,255,0.06);">
            <span style="min-width:74px;font-weight:900;color:${tm.col}">[${tm.tag}]</span>
            ${["STD","EMP","AP","CRYO"].map(el => {
              const v = tm.mult[el];
              const c = v >= 1.3 ? "#34d399" : (v <= 0.78 ? "#fb7185" : "#cbd5e1");
              return `<span style="min-width:86px;color:${c}">${el}: <b>${v.toFixed(2)}×</b></span>`;
            }).join("")}
          </div>
        `).join("")}
      </div>
      <div class="lore-card">
        <div class="lore-card-title">MOD FIRMWARE PENALTY (CURRENT ALERT LEVEL: ${game.completed.size} BOSSES DOWN)</div>
        <div class="lore-card-body">Remaining Titans scale armor up each time a boss falls. Keep upgrading <b>Barrel Lv</b> (+24% DMG/lv) &amp; <b>Core Lv</b> (-12% CD &amp; -14% Token cost/lv) to erase the <b>OLD MOD</b> penalty!</div>
      </div>
    `;

    // Render Slot 1 Knife + Slots 2–4 Three Guns ONLY (clean, no 6-gun clutter!)
    const wDiv = document.getElementById("armoryWeapons"); wDiv.innerHTML = "";
    for (const w of WEAPON_DEFS) {
      const mod = weaponMods[w.id];
      const st = getWeaponStats(w.id, lv);
      const bCost = 100 + (mod.barrel - 1) * 110;
      const cCost = 90 + (mod.core - 1) * 100;
      const matchCol = st.facTag==="SUPER" ? "#34d399" : (st.facTag==="RESIST" ? "#fb7185" : "#94a3b8");
      const ammoStr = w.melee ? "∞ MELEE" : `AMMO ${game.player.mag[w.id]+game.player.reserve[w.id]}`;

      const card = document.createElement("div");
      card.className = "w-card in-loadout";
      card.innerHTML = `
        <div class="w-card-head">
          <div>
            <span style="font-weight:900;color:${w.color}">[${w.id+1}] ${w.name}</span>
            <span class="match-badge" style="margin-left:6px;background:rgba(255,255,255,0.08);color:#cbd5e1">${st.rawDmg} BASE DMG</span>
          </div>
          <span class="match-badge" style="background:rgba(56,189,248,0.16);color:#7dd3fc">${ammoStr}</span>
        </div>
        <div style="font-size:10.5px;color:var(--muted);margin-top:3px">${w.desc} · Token Cost: <b>${st.cost}T</b></div>
        <div class="mod-row">
          <button class="btn btn-sm btn-gold" data-barrel="${w.id}" ${mod.barrel>=4||game.credits<bCost?'disabled':''}>${w.melee?'Blade':'Barrel'} Lv${mod.barrel}/4 ${mod.barrel<4?`₵${bCost}`:'MAX'}</button>
          <button class="btn btn-sm btn-secondary" data-core="${w.id}" ${mod.core>=4||game.credits<cCost?'disabled':''}>Core Lv${mod.core}/4 ${mod.core<4?`₵${cCost}`:'MAX'}</button>
          <span style="font-size:10px;color:var(--muted);margin-left:4px">Mod:</span>
          ${["STD","EMP","AP","CRYO"].map(el => {
            const unl = mod.unlockedElem[el];
            const act = mod.elem === el;
            return `<button class="elem-pill elem-${el} ${act?'active':''}" data-elem="${w.id}:${el}">${el}${unl?'':` ₵${ELEM_META[el].cost}`}</button>`;
          }).join("")}
        </div>
      `;
      wDiv.appendChild(card);
    }

    wDiv.querySelectorAll("[data-barrel]").forEach(b => b.addEventListener("click", () => {
      const id = Number(b.dataset.barrel), m = weaponMods[id], cost = 100 + (m.barrel-1)*110;
      if (m.barrel < 4 && game.credits >= cost) { game.credits -= cost; m.barrel++; SFX.upgrade(); saveProgress(); renderArmory(); }
    }));
    wDiv.querySelectorAll("[data-core]").forEach(b => b.addEventListener("click", () => {
      const id = Number(b.dataset.core), m = weaponMods[id], cost = 90 + (m.core-1)*100;
      if (m.core < 4 && game.credits >= cost) { game.credits -= cost; m.core++; SFX.upgrade(); saveProgress(); renderArmory(); }
    }));
    wDiv.querySelectorAll("[data-elem]").forEach(b => b.addEventListener("click", () => {
      const [idS, el] = b.dataset.elem.split(":"); const id = Number(idS), m = weaponMods[id];
      if (m.unlockedElem[el]) { m.elem = el; SFX.hit(); saveProgress(); renderArmory(); }
      else if (game.credits >= ELEM_META[el].cost) { game.credits -= ELEM_META[el].cost; m.unlockedElem[el] = true; m.elem = el; SFX.upgrade(); saveProgress(); renderArmory(); }
    }));

    // Mission cards (show expected enemy types — NO weakness spoilers!)
    const mg = document.getElementById("missionGrid"); mg.innerHTML = "";
    for (const m of LEVELS) {
      const done = game.completed.has(m.id), sel = game.selectedSector === m.id;
      const mTypes = [...new Set(m.goonTypes.map(gt => TYPE_META[GOON_STATS[gt]?.etype]?.tag || "BIO"))].join(" · ");
      const c = document.createElement("button");
      c.className = "m-card" + (done?" done":"") + (sel?" selected":"");
      c.innerHTML = `<div class="m-num">${m.code}${done?" • ✓":""}</div><div class="m-name">${m.title}</div><div class="m-boss">${m.bossName}</div><div class="m-weak" style="color:#94a3b8">${mTypes}</div>`;
      c.addEventListener("click", () => { game.selectedSector = m.id; SFX.hit(); saveProgress(); renderArmory(); });
      mg.appendChild(c);
    }
  }

  // -------------------------------------------------------------------------
  // HUGE 4-Zone Landmark Expedition Builder (halfW=48, halfL=126 → 96×252!)
  // -------------------------------------------------------------------------
  function buildLevel(idx) {
    const lv = LEVELS[idx];
    game.levelIdx = idx;
    game.props = []; game.goons = []; game.projectiles = []; game.particles = [];
    game.pickups = []; game.beams = []; game.dmgPops = []; game.shockwaves = []; game.hazards = [];
    game.ambientFlyers = []; game.zone1Nodes = []; game.zone2Nodes = []; game.zone3Nodes = [];
    game.biden = null; game.peteQuest = null; game.deathStatue = null; game.victoryTimer = 0; game.victoryAllDone = false;
    game.heliEscape = null;
    game.door1Open = false; game.door2Open = false; game.door3Open = false;
    game.spottedAlert = false; game.stealthBroken = false; game.spyBackupTimer = 0;
    game.currentZoneIdx = -1; game.spawnTimer = 2.6;

    const p = game.player;
    p.x = 0; p.y = 0; p.z = lv.halfL - 10; p.vy = 0; p.yaw = 0; p.pitch = 0; p.onGround = true;
    p.crouching = false; p.scoped = false; p.slotIdx = 1; p.droppedInSlot = [false,false,false,false];
    p.reloading = false; p.reloadTimer = 0; p.knifeSwing = 0;
    p.hp = p.maxHp; p.tokens = p.maxTokens;
    // Keep player's ammo generous on deploy (floor minimum so you never enter dry)
    p.mag = [0, WEAPON_DEFS[1].magSize, WEAPON_DEFS[2].magSize, WEAPON_DEFS[3].magSize];
    p.reserve[1] = Math.max(p.reserve[1], 120);
    p.reserve[2] = Math.max(p.reserve[2], 32);
    p.reserve[3] = Math.max(p.reserve[3], 20);
    game.bubbles = []; game.bossTauntTimer = 7.5;

    // Boss waits deep in Zone 4 Sanctum!
    const armorScale = getBossArmorFactor();
    game.boss = {
      key: lv.bossKey, name: lv.bossName,
      x: 0, y: 0, z: -lv.halfL + 22, yaw: 0,
      hp: Math.round(lv.bossHp * (0.85 + armorScale * 0.15)),
      maxHp: Math.round(lv.bossHp * (0.85 + armorScale * 0.15)),
      scale: lv.bossScale, color: lv.bossColor,
      flash: 0, atkTimer: 1.9, shockTimer: 6.2, abilityCd: 3.4, shieldAura: 0, transformed: false, strafeDir: 1, enraged: false, onDeathSwap: lv.onDeathSwap || null, onPhase2Swap: lv.onPhase2Swap || null, mechActive: false,
    };

    const z1Mid = (lv.door1Z + lv.halfL) * 0.5;
    const z2Mid = (lv.door2Z + lv.door1Z) * 0.5;
    const z3Mid = (lv.door3Z + lv.door2Z) * 0.5;

    // Zone 1 Objectives -> Breach Blast Door #1
    for (const [nx, nz] of [[-20, z1Mid + 6], [20, z1Mid - 6]]) {
      game.zone1Nodes.push({ x: nx, y: 1.8, z: nz, r: 1.45, done: false, col: "#38bdf8" });
    }
    // Zone 2 Objectives -> Breach Blast Door #2
    for (const [nx, nz] of [[-22, z2Mid + 8], [22, z2Mid - 8]]) {
      game.zone2Nodes.push({ x: nx, y: 1.8, z: nz, r: 1.45, done: false, col: lv.accentColor });
    }
    // Zone 3 Objectives -> Breach Blast Door #3 (OR Joe Biden Golden Chandelier Cage!)
    if (lv.sideQuestBiden) {
      game.biden = { x: 0, y: 7.4, z: z3Mid, saved: false, dropY: 7.4, sleepTimer: 0, sleepTilt: 0, zzzTimer: 0, thanked: false };
      for (const [lx, ly, lz] of [[-2.6, 9.6, z3Mid], [2.6, 9.6, z3Mid], [0, 10.6, z3Mid]]) {
        game.zone3Nodes.push({ x: lx, y: ly, z: lz, r: 1.15, done: false, col: "#fbbf24", kind: "lock" });
      }
      game.props.push({ x: 0, y: 0.9, z: z3Mid + 10, w: 1.5, h: 1.8, d: 1.2, col: "#e5b842", met: 0.85, solid: true, kind: "pulley" });
    } else {
      for (const [nx, nz] of [[-24, z3Mid + 8], [24, z3Mid], [0, z3Mid - 10]]) {
        game.zone3Nodes.push({ x: nx, y: 1.8, z: nz, r: 1.45, done: false, col: "#fbbf24" });
      }
    }

    const L = lv.halfL;
    // Iconic Landmark Architecture per Stronghold!
    if (lv.floorType === "datacenter") {
      // Server racks in Z1/Z3 + Liquid cooling blue pipes in Z2!
      for (const sx of [-28,-14,14,28]) for (const sz of [98,80,44,22,-16,-36,-76,-98]) {
        game.props.push({ x:sx, y:3.2, z:sz, w:2.8, h:6.4, d:5.0, col:"#141d26", met:0.65, solid:true });
        game.props.push({ x:sx, y:4.6, z:sz+2.54, w:2.1, h:0.26, d:0.1, col:"#10b981", em:"#10b981", solid:false });
        game.props.push({ x:sx, y:3.0, z:sz+2.54, w:2.1, h:0.26, d:0.1, col:"#38bdf8", em:"#38bdf8", solid:false });
      }
      // Giant liquid cooling towers & overhead glowing cyan conduits in Zone 2
      for (const sx of [-18, 18]) {
        game.props.push({ x:sx, y:5.2, z:z2Mid, w:5.0, h:10.4, d:5.0, col:"#1f2d3a", met:0.85, solid:true, kind:"cyl" });
        game.props.push({ x:sx, y:8.4, z:z2Mid, w:5.6, h:0.8, d:5.6, col:"#38bdf8", em:"#38bdf8", emStr:1.0, solid:false, kind:"cyl" });
      }
      game.props.push({ x:0, y:10.2, z:z2Mid, w:34, h:1.1, d:1.1, col:"#38bdf8", em:"#38bdf8", emStr:0.8, solid:false });
    } else if (lv.floorType === "whitehouse") {
      // =========================================================================
      // REBUILT WHITE HOUSE ("THE DON") — Matches all 3 Street View photos!
      // =========================================================================
      // ZONE 1 (z=74..138): 15th St NW / Pennsylvania Ave Crosswalk & Gate!
      drawAsphaltStreet: {
        // Lush green lawn base covering Zones 1–2 outside the street/driveway
        game.props.push({ x:0, y:0.02, z:44, w:lv.halfW*2, h:0.04, d:66, col:"#356c2f", solid:false }); // South Lawn grass
        game.props.push({ x:0, y:0.02, z:108, w:lv.halfW*2, h:0.04, d:62, col:"#2f353d", solid:false }); // Asphalt avenue!
        // White zebra crosswalk stripes across 15th St NW
        for (let cx = -18; cx <= 18; cx += 4.2) {
          game.props.push({ x:cx, y:0.06, z:118, w:2.2, h:0.04, d:9.5, col:"#f1f5f9", solid:false });
        }
        // Yellow dashed center lane lines running east-west
        for (let lx = -48; lx <= 48; lx += 8.5) {
          game.props.push({ x:lx, y:0.06, z:106, w:4.5, h:0.04, d:0.45, col:"#eab308", solid:false });
        }
        // Concrete sidewalk curb + black security bollards + wrought-iron perimeter fence at z=74!
        game.props.push({ x:0, y:0.14, z:78, w:lv.halfW*2, h:0.28, d:6.5, col:"#cbd5e1", solid:false });
        for (let bx = -46; bx <= 46; bx += 5.5) {
          if (Math.abs(bx) < 8) continue;
          game.props.push({ x:bx, y:0.65, z:81.2, w:0.42, h:1.3, d:0.42, col:"#1e293b", met:0.75, solid:true, kind:"cyl" });
          game.props.push({ x:bx, y:2.2, z:74.5, w:0.18, h:4.4, d:0.18, col:"#111827", met:0.8, solid:false });
        }
        game.props.push({ x:-28, y:4.1, z:74.5, w:42, h:0.28, d:0.28, col:"#111827", met:0.8, solid:false });
        game.props.push({ x: 28, y:4.1, z:74.5, w:42, h:0.28, d:0.28, col:"#111827", met:0.8, solid:false });
        // Treasury-style grand columned stone building on the right (East of 15th St!)
        game.props.push({ x:46, y:9.5, z:108, w:12, h:19, d:42, col:"#d5d8dc", solid:true });
        for (const tz of [92, 99, 106, 113, 120]) {
          game.props.push({ x:39.5, y:7.5, z:tz, w:1.8, h:15, d:1.8, col:"#e5e7eb", solid:true, kind:"cyl" });
        }
        // Autumn & green street trees flanking Pennsylvania Ave
        for (const [tx, tz, tc] of [[-28,96,"#c26a2e"],[-40,116,"#4d7c2b"],[-18,86,"#b45309"],[24,88,"#d97706"],[32,96,"#4f772d"]]) {
          game.props.push({ x:tx, y:2.4, z:tz, w:0.9, h:4.8, d:0.9, col:"#5c3a21", solid:true, kind:"cyl" });
          game.props.push({ x:tx, y:5.8, z:tz, w:6.4, h:5.2, d:6.4, col:tc, solid:false, kind:"sphere" });
        }
      }

      // ZONE 2 (z=12..74): Curved Black Asphalt Driveway + Guard Booth + Lawn + OPEN White Portico!
      for (let di = 0; di < 14; di++) {
        const dz = 72 - di * 4.4;
        const dx = Math.sin(di / 13 * Math.PI) * 7.5; // Sweeps smoothly like Photo #2!
        game.props.push({ x:dx, y:0.06, z:dz, w:11.5, h:0.06, d:6.0, col:"#2b313a", solid:false });
      }
      // Cute white peaked-roof Secret Service guard booth beside the drive!
      game.props.push({ x:11.5, y:1.8, z:52, w:4.0, h:3.6, d:4.0, col:"#f8fafc", solid:true });
      game.props.push({ x:11.5, y:2.1, z:52, w:4.16, h:1.4, d:2.2, col:"#1e293b", met:0.8, solid:false }); // Windows
      game.props.push({ x:11.5, y:3.9, z:52, w:4.8, h:0.55, d:4.8, col:"#e2e8f0", solid:false });
      game.props.push({ x:11.5, y:4.4, z:52, w:3.4, h:0.55, d:3.4, col:"#cbd5e1", solid:false });
      // Lush South Lawn oak/magnolia trees & trimmed hedges!
      for (const [tx, tz, ts] of [[-24,60,1.2],[-34,42,1.35],[-20,30,1.1],[26,60,1.2],[34,36,1.3],[22,22,1.0]]) {
        game.props.push({ x:tx, y:3.0*ts, z:tz, w:1.1*ts, h:6.0*ts, d:1.1*ts, col:"#5c3a21", solid:true, kind:"cyl" });
        game.props.push({ x:tx, y:7.2*ts, z:tz, w:8.5*ts, h:6.5*ts, d:8.5*ts, col:"#2e6b2e", solid:false, kind:"sphere" });
      }
      // Presidential Seal / Marine One South Lawn Heliport + White Walkway + Flagpole (matches reference photo!)
      game.props.push({ x:0, y:0.07, z:36, w:5.6, h:0.05, d:34, col:"#e2e8f0", solid:false }); // White center walkway
      game.props.push({ x:0, y:0.09, z:48, w:22.0, h:0.06, d:22.0, col:"#f8fafc", solid:false, kind:"cyl" }); // Outer white ring
      game.props.push({ x:0, y:0.10, z:48, w:19.0, h:0.06, d:19.0, col:"#1b3a63", solid:false, kind:"cyl" }); // Presidential navy disc
      game.props.push({ x:0, y:0.11, z:48, w:11.0, h:0.06, d:11.0, col:"#f8fafc", solid:false, kind:"cyl" }); // Inner white eagle emblem ring
      game.props.push({ x:0, y:0.12, z:48, w:6.4, h:0.06, d:6.4, col:"#1b3a63", solid:false, kind:"cyl" });
      // Tall white flagpole with waving American Flag on the right edge of walkway!
      game.props.push({ x:11.5, y:0.12, z:33, w:5.2, h:0.16, d:5.2, col:"#f8fafc", solid:false, kind:"cyl" });
      game.props.push({ x:11.5, y:10.5, z:33, w:0.32, h:21.0, d:0.32, col:"#f8fafc", solid:true, kind:"cyl" });
      game.props.push({ x:14.2, y:19.2, z:33, w:5.4, h:3.0, d:0.14, col:"#b91c1c", solid:false });
      game.props.push({ x:12.8, y:19.95, z:33.08, w:2.4, h:1.5, d:0.14, col:"#1e3a8a", solid:false });
      // FULL-WIDTH WHITE HOUSE EXTERIOR FACADE (covers x=-76..+76, ZERO side gaps!)
      for (const [wx, wLen] of [[-43.5, 65], [43.5, 65]]) {
        game.props.push({ x:wx, y:8.5, z:12.5, w:wLen, h:17.0, d:3.2, col:"#f8fafc", solid:true });
        // Ornate roof cornice + white balustrade parapet + dark slate pitched roof!
        game.props.push({ x:wx, y:17.3, z:12.5, w:wLen+0.6, h:1.1, d:3.9, col:"#e8e4dc", solid:false });
        game.props.push({ x:wx, y:18.6, z:13.8, w:wLen+0.4, h:1.6, d:0.45, col:"#ffffff", solid:false });
        game.props.push({ x:wx, y:19.8, z:8.0, w:wLen, h:2.6, d:10.0, col:"#475569", solid:false }); // Slate roof
        // Crisp Georgian shuttered windows with white pediments across ENTIRE wing!
        for (const ox of [-24, -15, -6, 3, 12, 21]) {
          const tx = wx + (wx < 0 ? ox + 3 : ox);
          if (Math.abs(tx) < 13 || Math.abs(tx) > 73) continue;
          game.props.push({ x:tx, y:5.2, z:14.2, w:2.6, h:4.6, d:0.22, col:"#1e293b", met:0.7, solid:false });
          game.props.push({ x:tx, y:7.7, z:14.3, w:3.2, h:0.45, d:0.35, col:"#ffffff", solid:false });
          game.props.push({ x:tx, y:12.2, z:14.2, w:2.6, h:3.8, d:0.22, col:"#1e293b", met:0.7, solid:false });
          game.props.push({ x:tx, y:14.3, z:14.3, w:3.2, h:0.42, d:0.35, col:"#ffffff", solid:false });
        }
      }
      // Center Portico Roof Cap, White Balustrade & Rooftop US Flag!
      game.props.push({ x:0, y:17.2, z:15.5, w:25, h:1.4, d:10.5, col:"#f8fafc", solid:false });
      game.props.push({ x:0, y:18.6, z:19.8, w:23, h:1.5, d:0.45, col:"#ffffff", solid:false });
      game.props.push({ x:0, y:20.0, z:10.0, w:28, h:3.0, d:12.0, col:"#475569", solid:false });
      game.props.push({ x:0, y:25.2, z:12.0, w:0.28, h:9.5, d:0.28, col:"#f8fafc", solid:false, kind:"cyl" });
      game.props.push({ x:2.4, y:28.4, z:12.0, w:4.8, h:2.6, d:0.12, col:"#b91c1c", solid:false });
      game.props.push({ x:1.1, y:29.0, z:12.08, w:2.1, h:1.3, d:0.12, col:"#1e3a8a", solid:false });
      // White House Exterior Side Walls (West x=-75.5 & East x=+75.5) sealing the mansion completely!
      for (const sx of [-75.5, 75.5]) {
        game.props.push({ x:sx, y:8.5, z:-62, w:2.0, h:17.0, d:150, col:"#f5f1e8", solid:true });
        game.props.push({ x:sx, y:17.4, z:-62, w:2.6, h:1.0, d:150, col:"#e8e4dc", solid:false });
      }
      // Towering white Corinthian Portico columns + 2nd-floor balcony + curved roofline + white awning canopy!
      for (const cx of [-9.5, -5.2, 5.2, 9.5]) {
        game.props.push({ x:cx, y:7.2, z:19.5, w:1.5, h:14.4, d:1.5, col:"#ffffff", solid:true, kind:"cyl" });
        game.props.push({ x:cx, y:14.4, z:19.5, w:2.1, h:0.7, d:2.1, col:"#e2e8f0", solid:false });
      }
      game.props.push({ x:0, y:14.9, z:17.2, w:22, h:1.4, d:8.5, col:"#f8fafc", solid:false });
      game.props.push({ x:0, y:9.2, z:17.2, w:21, h:0.65, d:7.6, col:"#f8fafc", solid:false });
      game.props.push({ x:0, y:10.1, z:20.8, w:20, h:1.2, d:0.2, col:"#111827", met:0.8, solid:false });
      game.props.push({ x:0, y:3.6, z:21.5, w:7.6, h:1.2, d:8.8, col:"#ffffff", solid:false });
      for (const ax of [-3.5, 3.5]) {
        game.props.push({ x:ax, y:1.8, z:25.2, w:0.18, h:3.6, d:0.18, col:"#64748b", met:0.8, solid:false });
      }
      for (const hx of [-13, 13, -24, 24, -46, 46]) {
        game.props.push({ x:hx, y:0.85, z:18.0, w:8.5, h:1.7, d:3.2, col:"#1e5631", solid:true });
      }

      // Grand crimson carpet INSIDE the White House (Cross Hall → Oval Office!)
      game.props.push({ x:0, y:0.04, z:-56, w:9.2, h:0.08, d:138, col:"#9f1239", solid:false });
      // ZONE 3 (-56..12): MASSIVELY EXPANDED WEST WING + CROSS HALL + EAST WING!
      // --- WEST WING (x < -18): Press Briefing Room & Cabinet Room! ---
      game.props.push({ x:-46, y:0.05, z:-22, w:46, h:0.08, d:58, col:"#d6cec0", solid:false });
      // Press Briefing Room (sky-blue backdrop + podium + 2 rows of press chairs!)
      game.props.push({ x:-38, y:3.4, z:-2, w:16, h:6.8, d:0.8, col:"#1d4ed8", solid:true });
      game.props.push({ x:-38, y:1.1, z:2.2, w:2.2, h:2.2, d:1.4, col:"#6b4226", solid:true });
      game.props.push({ x:-38, y:1.6, z:2.95, w:0.9, h:0.9, d:0.08, col:"#fbbf24", met:0.9, solid:false });
      for (const rz of [6, 9]) for (const rx of [-43, -40, -36, -33]) {
        game.props.push({ x:rx, y:0.55, z:rz, w:1.4, h:1.1, d:1.3, col:"#1e3a5f", solid:true });
      }
      // Cabinet Room (long oval mahogany conference table + executive chairs!)
      game.props.push({ x:-44, y:0.92, z:-30, w:14.0, h:1.1, d:5.2, col:"#4a2c1a", solid:true });
      for (const cx of [-49, -46, -42, -39]) {
        game.props.push({ x:cx, y:0.75, z:-26.0, w:1.4, h:1.5, d:1.4, col:"#1f2937", solid:true });
        game.props.push({ x:cx, y:0.75, z:-34.0, w:1.4, h:1.5, d:1.4, col:"#1f2937", solid:true });
      }
      // West Wing hallway dividing wall (wide open doorway into Cross Hall!)
      game.props.push({ x:-22, y:4.6, z:-44, w:1.2, h:9.2, d:20, col:"#f1ece3", solid:true });
      game.props.push({ x:-22, y:4.6, z: 2,  w:1.2, h:9.2, d:16, col:"#f1ece3", solid:true });

      // --- EAST WING (x > +18): Grand East Room Ballroom + Gold Drapes + Concert Piano! ---
      game.props.push({ x:46, y:0.05, z:-22, w:46, h:0.08, d:58, col:"#e8d9bd", solid:false }); // Parquet ballroom!
      // Grand golden chandelier & concert piano in East Room Ballroom (x=48, z=-4)
      game.props.push({ x:48, y:9.2, z:-4, w:5.5, h:0.7, d:0.7, col:"#fbbf24", met:0.9, em:"#fde047", emStr:0.8, solid:false, kind:"torus" });
      game.props.push({ x:52, y:1.1, z:2, w:4.6, h:1.8, d:5.8, col:"#14171c", met:0.8, solid:true }); // Grand piano!
      game.props.push({ x:48.8, y:1.05, z:2, w:0.8, h:0.25, d:3.6, col:"#f8fafc", solid:false }); // Ivory keys!
      // Tall crimson/gold ballroom drapes along East outer wall
      for (const dz of [-42, -26, -10, 4]) {
        game.props.push({ x:74.4, y:4.8, z:dz, w:0.8, h:9.4, d:3.8, col:"#9f1239", solid:false });
        game.props.push({ x:74.2, y:9.2, z:dz, w:1.0, h:0.9, d:4.6, col:"#e5b842", met:0.8, solid:false });
      }
      // East Wing hallway divider (wide open doorway into Cross Hall!)
      game.props.push({ x:22, y:4.6, z:-44, w:1.2, h:9.2, d:20, col:"#f1ece3", solid:true });
      game.props.push({ x:22, y:4.6, z: 2,  w:1.2, h:9.2, d:16, col:"#f1ece3", solid:true });

      // Marble colonnade throughout Cross Hall & Oval Office approach
      for (const sx of [-16, 16]) for (const sz of [-14,-40,-76,-98]) {
        game.props.push({ x:sx, y:4.8, z:sz, w:2.2, h:9.6, d:2.2, col:"#ede9e0", met:0.08, solid:true, kind:"cyl" });
        game.props.push({ x:sx, y:9.7, z:sz, w:2.9, h:0.5, d:2.9, col:"#e5b842", met:0.85, solid:false });
      }
      // ZONE 4 (-138..-56): Oval Office Resolute Desk + Presidential Gold Seal
      game.props.push({ x:0, y:0.08, z:-96, w:13.0, h:0.08, d:13.0, col:"#1d4ed8", solid:false, kind:"cyl" });
      game.props.push({ x:0, y:0.09, z:-96, w:8.2, h:0.08, d:8.2, col:"#fbbf24", met:0.85, solid:false, kind:"cyl" });
      game.props.push({ x:0, y:1.05, z:-88, w:6.8, h:2.1, d:2.4, col:"#5c341d", solid:true });
      // Thickened full-width wrought-iron perimeter fence rails at z=74!
      for (const fx of [-48, 48]) {
        game.props.push({ x:fx, y:2.1, z:74.5, w:54, h:4.2, d:0.45, col:"#1f2937", met:0.8, solid:false });
        game.props.push({ x:fx, y:4.3, z:74.5, w:54, h:0.35, d:0.55, col:"#fbbf24", met:0.85, solid:false });
      }
      // Side Mini-Quest: Palm Beach Pete's clearly marked Florida VIP Sunroom (East Wing!)
      const px = 48, pz = -32;
      game.peteQuest = {
        keyX: -28, keyZ: -16, hasKey: false, // Key tucked in West Wing Cabinet Hallway!
        roomX: px, roomZ: pz,
        unlocked: false, raidTimer: 0, escorted: false,
        cfbiSpawned: false,
      };
      game.props.push({ x:px, y:0.08, z:pz, w:12, h:0.14, d:12, col:"#fde68a", solid:false });
      game.props.push({ x:px+3.4, y:2.6, z:pz-2.6, w:0.55, h:5.2, d:0.55, col:"#8c5832", solid:true, kind:"cyl" });
      game.props.push({ x:px+3.4, y:5.2, z:pz-2.6, w:3.4, h:1.4, d:3.4, col:"#22c55e", solid:false, kind:"sphere" });
      game.props.push({ x:px-2.6, y:0.6, z:pz-1.8, w:2.2, h:0.45, d:3.4, col:"#38bdf8", solid:true });
      game.props.push({ x:px, y:5.1, z:pz+5.1, w:10.4, h:0.55, d:0.7, col:"#fbbf24", em:"#fbbf24", emStr:1.0, solid:false }); // Bright golden VIP arch lintel!
    } else if (lv.floorType === "cyber") {
      // VR kiosks, neon arches, giant hovering UFO atrium!
      for (const sx of [-26,26]) for (const sz of [100,78,44,18,-18,-42,-78,-100]) {
        game.props.push({ x:sx, y:4.2, z:sz, w:2.8, h:8.4, d:2.8, col:"#142238", met:0.75, solid:true });
        game.props.push({ x:sx, y:8.6, z:sz, w:3.1, h:0.35, d:3.1, col:"#22d3ee", em:"#22d3ee", solid:false });
      }
      for (const az of [z2Mid, z3Mid, -86]) {
        game.props.push({ x:0, y:12.8, z:az, w:14, h:0.5, d:0.5, col:"#22d3ee", em:"#22d3ee", solid:false, kind:"torus", spin:true });
      }
      // Distinct holographic alien stasis monument (NO fake saucer disc so players never confuse it with UFO enemies!)
      game.props.push({ x:0, y:0.4, z:z3Mid, w:10, h:0.8, d:10, col:"#1e293b", met:0.85, solid:true, kind:"cyl" });
      game.props.push({ x:0, y:6.8, z:z3Mid, w:4.4, h:12, d:4.4, col:"#22d3ee", em:"#22d3ee", emStr:0.45, alpha:0.18, solid:false, kind:"cyl" });
      game.props.push({ x:0, y:4.2, z:z3Mid, w:4.6, h:0.5, d:4.6, col:"#22d3ee", em:"#22d3ee", emStr:1.1, solid:false, kind:"torus", spin:true });
      game.props.push({ x:0, y:8.4, z:z3Mid, w:3.4, h:0.5, d:3.4, col:"#39ff14", em:"#39ff14", emStr:1.0, solid:false, kind:"torus", spin:true });
      game.props.push({ x:0, y:12.6, z:z3Mid, w:2.2, h:0.5, d:2.2, col:"#a855f7", em:"#a855f7", emStr:1.1, solid:false, kind:"torus", spin:true });
      for (let i=0;i<5;i++) game.ambientFlyers.push({ kind:"ufo", ang:i*1.25, r:38, y:24+i*3, spd:0.42+i*0.08 });
    } else if (lv.floorType === "spacex") {
      // Heavy industrial hangar structural columns with diagonal base plates & amber safety bands
      for (const sx of [-32,32]) for (const sz of [98,74,40,16,-16,-40,-76,-102]) {
        game.props.push({ x:sx, y:7, z:sz, w:3.4, h:14, d:3.4, col:"#283241", met:0.78, solid:true });
        game.props.push({ x:sx, y:0.8, z:sz, w:4.2, h:1.6, d:4.2, col:"#eab308", rough:0.6, solid:false });
        game.props.push({ x:sx, y:4.2, z:sz, w:3.7, h:0.35, d:3.7, col:"#38bdf8", em:"#38bdf8", emStr:0.6, solid:false });
      }
      // Realistic SpaceX Flight-Hardware Cargo Containers (NO flat yellow cubes!)
      for (const [cx,cz] of [[-16,92],[16,82],[-17,38],[17,24],[-17,-18],[17,-36],[-17,-84],[17,-84]]) {
        game.props.push({ x:cx, y:1.6, z:cz, w:3.4, h:3.2, d:6.6, col:"#e2e8f0", met:0.55, solid:true }); // White flight crate shell
        game.props.push({ x:cx, y:3.26, z:cz, w:3.6, h:0.24, d:6.8, col:"#1e293b", met:0.85, solid:false }); // Top steel rail
        game.props.push({ x:cx, y:0.25, z:cz, w:3.6, h:0.5, d:6.8, col:"#1e293b", met:0.85, solid:false }); // Base skid
        game.props.push({ x:cx, y:1.55, z:cz, w:3.52, h:0.42, d:6.72, col:"#f59e0b", rough:0.55, solid:false }); // Hazard stripe band
        game.props.push({ x:cx, y:2.45, z:cz+3.34, w:2.2, h:0.18, d:0.1, col:"#38bdf8", em:"#38bdf8", emStr:0.9, solid:false }); // LED panel
      }
      // Detailed Stainless Cybertruck Display Vehicles in Zone 2 Giga-Garage!
      for (const wx of [-21, 21]) {
        game.props.push({ x:wx, y:0.95, z:z2Mid, w:3.4, h:1.15, d:7.6, col:"#cbd5e1", met:0.94, solid:true }); // Lower stainless body
        game.props.push({ x:wx, y:1.78, z:z2Mid-0.2, w:3.0, h:0.75, d:4.0, col:"#0f172a", met:0.95, solid:false }); // Tinted canopy
        game.props.push({ x:wx, y:1.25, z:z2Mid+3.84, w:3.2, h:0.18, d:0.12, col:"#ffffff", em:"#38bdf8", emStr:1.4, solid:false }); // LED lightbar!
        game.props.push({ x:wx, y:1.25, z:z2Mid-3.84, w:3.2, h:0.18, d:0.12, col:"#ff2a4a", em:"#ff2a4a", emStr:1.4, solid:false }); // Red taillight bar!
        for (const [tx,tz] of [[-1.65,2.4],[1.65,2.4],[-1.65,-2.4],[1.65,-2.4]]) {
          game.props.push({ x:wx+tx, y:0.52, z:z2Mid+tz, w:0.55, h:1.05, d:1.05, col:"#111827", rough:0.9, solid:false, kind:"cyl" });
        }
      }
      // Detailed Multi-Stage Stainless Starships (heat-shield tiles, black grid fins, engine skirt & launch gantry!)
      for (const [rx,rz,rs] of [[-64,-30,1.45],[64,-35,1.55],[0,-156,2.0],[-46,-144,1.5],[46,-142,1.4]]) {
        game.props.push({ x:rx, y:16*rs, z:rz, w:6.2*rs, h:32*rs, d:6.2*rs, col:"#dde5ee", met:0.94, solid:false, kind:"cyl" });
        game.props.push({ x:rx, y:16*rs, z:rz+3.0*rs, w:4.0*rs, h:28*rs, d:0.6*rs, col:"#161c24", rough:0.7, solid:false }); // Heat-shield belly!
        game.props.push({ x:rx, y:2.2*rs, z:rz, w:7.0*rs, h:4.4*rs, d:7.0*rs, col:"#1e2630", met:0.85, solid:false, kind:"cyl" }); // Engine skirt
        game.props.push({ x:rx, y:33*rs, z:rz, w:6.0*rs, h:6.2*rs, d:6.0*rs, col:"#cbd5e1", met:0.94, solid:false, kind:"sphere" }); // Nosecone
        for (const fx of [-3.4*rs, 3.4*rs]) game.props.push({ x:rx+fx, y:24*rs, z:rz, w:1.8*rs, h:1.4*rs, d:2.2*rs, col:"#111827", met:0.8, solid:false }); // Grid fins!
      }
      // Red/Steel Launch Umbilical Gantry Tower beside hero Starship
      for (let gt=0; gt<8; gt++) {
        game.props.push({ x:16, y:gt*7.5+3.8, z:-156, w:5.5, h:7.2, d:5.5, col:gt%2===0?"#b91c1c":"#475569", met:0.65, solid:false });
      }
      // Realistic Earth rising with glowing cyan atmospheric halo & cloud layer!
      game.props.push({ x:-36, y:44, z:-172, w:42, h:42, d:42, col:"#1d4ed8", em:"#2563eb", emStr:0.42, solid:false, kind:"sphere" });
      game.props.push({ x:-36, y:44, z:-172, w:46, h:46, d:46, col:"#38bdf8", em:"#38bdf8", emStr:0.6, alpha:0.20, solid:false, kind:"sphere" });
      game.props.push({ x:-32, y:48, z:-168, w:34, h:14, d:34, col:"#f1f5f9", alpha:0.35, solid:false, kind:"sphere" });
      for (let i=0;i<6;i++) game.ambientFlyers.push({ kind:"tesla", ang:i*1.04, r:36, y:12+i*2.5, spd:0.58+i*0.07 });
    } else if (lv.floorType === "warehouse") {
      // Zone 1: Parked Prime Trucks near Loading Dock
      for (const tx of [-22, 22]) game.props.push({ x:tx, y:2.3, z:z1Mid, w:4.6, h:4.6, d:11.0, col:"#0284c7", met:0.45, solid:true });
      // Yellow conveyor belt strip running through Zone 2 & Zone 3!
      game.props.push({ x:0, y:0.12, z:0, w:3.4, h:0.24, d:120, col:"#f59e0b", solid:false });
      // Towering shipping aisle racks
      for (const sx of [-30,-15,15,30]) for (const sz of [46,24,-14,-38,-78,-100]) {
        game.props.push({ x:sx, y:4.2, z:sz, w:3.4, h:8.4, d:6.0, col:"#8c6239", solid:true });
        game.props.push({ x:sx, y:5.4, z:sz, w:3.6, h:0.3, d:6.2, col:"#f59e0b", solid:false });
        game.props.push({ x:sx, y:2.8, z:sz, w:3.6, h:0.3, d:6.2, col:"#39ff14", em:"#39ff14", emStr:0.45, solid:false });
      }
      // Giant glowing Kryptonite shard pedestal in Zone 4
      for (const kx of [-16, 16]) game.props.push({ x:kx, y:3.2, z:-94, w:1.8, h:6.4, d:1.8, col:"#39ff14", em:"#39ff14", emStr:1.0, solid:true, kind:"cyl" });
    } else {
      // SECTOR 6: STEALTH TAIWAN (WELCOME TO [TAIWAN -> CHINA]!) -> CLIMB NVIDIA TOWER TO FLOOR 101!
      const stallCols = ["#be123c","#b45309","#0f766e","#7e22ce"];
      // Funny giant "WELCOME TO [TAIWAN -> CHINA]" billboards right along the Taiwan approach!
      for (const [sx, sy, sz, sw, sh] of [[0, 7.6, 102, 16, 8], [-22, 6.2, 74, 11, 5.5], [22, 6.2, 42, 11, 5.5]]) {
        game.props.push({ x:sx, y:sy, z:sz, w:sw, h:sh, d:0.35, col:"#fff", tex:SIGN_TEX.taiwan_china, solid:false });
        for (const px of [-sw*0.42, sw*0.42]) game.props.push({ x:sx+px, y:sy*0.5-1.2, z:sz-0.25, w:0.65, h:sy-0.4, d:0.65, col:"#334155", met:0.7, solid:true });
      }
      // Small stealth-zone reminder sign near start
      game.props.push({ x:16, y:3.2, z:108, w:6.5, h:3.2, d:0.25, col:"#fff", tex:SIGN_TEX.stealth_zone, solid:false });

      // Zone 1: Taipei Night Market (stalls for stealth cover + glowing red/gold lantern arches!)
      for (let i=0;i<4;i++) {
        const sz = 78 + i*12;
        game.props.push({ x:-18, y:1.9, z:sz, w:5.8, h:3.8, d:5.4, col:stallCols[i%4], solid:true });
        game.props.push({ x:18,  y:1.9, z:sz, w:5.8, h:3.8, d:5.4, col:stallCols[(i+2)%4], solid:true });
        game.props.push({ x:-18, y:4.1, z:sz, w:6.4, h:0.5, d:6.0, col:"#fbbf24", em:"#f59e0b", emStr:0.75, solid:false });
        game.props.push({ x:18,  y:4.1, z:sz, w:6.4, h:0.5, d:6.0, col:"#f43f5e", em:"#f43f5e", emStr:0.75, solid:false });
        for (const lx of [-10,-4,4,10]) {
          game.props.push({ x:lx, y:6.4, z:sz, w:1.2, h:1.4, d:1.2, col:"#ef4444", em:"#fbbf24", emStr:1.25, solid:false, kind:"sphere" });
        }
      }
      // Zone 2: Taipei 101 Plaza (iconic towering bamboo-tiered skyscraper + stealth cover kiosks!)
      for (let t=0;t<9;t++) {
        game.props.push({ x:-60, y:t*8.5+4.2, z:z2Mid-18, w:13-t*0.65, h:7.6, d:13-t*0.65, col:"#16384e", em:"#38bdf8", emStr:0.42, solid:false });
      }
      game.props.push({ x:-60, y:84, z:z2Mid-18, w:1.1, h:18, d:1.1, col:"#76e63c", em:"#76e63c", solid:false });
      for (const [bx,bz] of [[-18,z2Mid+14],[18,z2Mid+14],[0,z2Mid],[-18,z2Mid-14],[18,z2Mid-14]]) {
        game.props.push({ x:bx, y:1.8, z:bz, w:4.4, h:3.6, d:4.4, col:"#242c38", met:0.7, solid:true });
        game.props.push({ x:bx, y:3.7, z:bz, w:4.6, h:0.25, d:4.6, col:"#76e63c", em:"#76e63c", solid:false });
      }
      // Huge "NVIDIA TOWER • FLOOR 101" entrance marquee right above Door #2!
      game.props.push({ x:0, y:11.2, z:lv.door2Z+1.2, w:18, h:8.4, d:0.5, col:"#fff", tex:SIGN_TEX.nvidia_tower, solid:false });

      // Zone 3: Inside Nvidia Tower — Ascending Lobby & Glowing Green Elevator Shafts!
      for (const wz of [-14, -30, -46]) {
        game.props.push({ x:-22, y:6.0, z:wz, w:6.4, h:12.0, d:6.4, col:"#111a16", met:0.85, solid:true });
        game.props.push({ x:22,  y:6.0, z:wz, w:6.4, h:12.0, d:6.4, col:"#111a16", met:0.85, solid:true });
        game.props.push({ x:-22, y:5.0, z:wz+3.3, w:4.2, h:0.45, d:0.2, col:"#76e63c", em:"#76e63c", emStr:1.2, solid:false });
        game.props.push({ x:22,  y:5.0, z:wz+3.3, w:4.2, h:0.45, d:0.2, col:"#76e63c", em:"#76e63c", emStr:1.2, solid:false });
        game.props.push({ x:0, y:11.2, z:wz, w:46, h:0.9, d:1.2, col:"#76e63c", em:"#76e63c", emStr:0.55, solid:false });
      }
      // Golden spinning TSMC wafer centerpiece inside the tower lobby
      game.props.push({ x:0, y:7.4, z:z3Mid, w:5.8, h:0.5, d:0.5, col:"#eab944", met:0.95, em:"#fbbf24", emStr:0.65, solid:false, kind:"torus", spin:true });

      // Zone 4: FLOOR 101 ROOFTOP PENTHOUSE (surrounded by lower city skyline spires dipping below the roof!)
      for (const [cx,cz] of [[-18,-80],[18,-80],[-18,-102],[18,-102]]) {
        game.props.push({ x:cx, y:2.8, z:cz, w:3.6, h:5.6, d:2.8, col:"#1b2430", met:0.85, solid:true });
        game.props.push({ x:cx, y:5.7, z:cz, w:3.2, h:0.3, d:0.4, col:"#76e63c", em:"#76e63c", solid:false });
      }
      // Distant Taipei skyline skyscrapers rising around the penthouse roof
      for (const [sx,sz,sh,sc] of [[-62,-90,26,"#172434"],[-56,-116,38,"#1b2e3d"],[58,-86,28,"#1c2036"],[62,-120,42,"#182d38"],[0,-148,30,"#1f2438"]]) {
        game.props.push({ x:sx, y:sh*0.5-18, z:sz, w:12, h:sh, d:12, col:sc, em:"#38bdf8", emStr:0.20, solid:false });
      }
      // Giant emerald pile of RTX-6090 GPUs at the landing zone (where you skydive into!)
      for (let gpi=0; gpi<15; gpi++) {
        const ox = rand(-5.8, 5.8), oz = 118 + rand(-4.5, 4.5), oy = (gpi < 6 ? 0.45 : (gpi < 11 ? 1.05 : 1.65));
        game.props.push({ x:ox, y:oy, z:oz, w:2.6, h:0.55, d:1.25, col:"#1c222b", met:0.85, em:"#76e63c", emStr:0.40, solid:false });
      }
      for (const [mx,mz,mr,mh] of [[44,-162,48,34],[0,-178,58,28],[-88,-164,48,32]]) game.props.push({ x:mx, y:mh*0.2-8, z:mz, w:mr, h:mh, d:mr*0.7, col:"#221a30", solid:false, kind:"sphere" });
    }

    // Guarantee NO security node ever spawns inside ANY solid pillar or prop!
    for (const ob of [...game.zone1Nodes, ...game.zone2Nodes, ...game.zone3Nodes]) {
      if (ob.y > 4.0) continue; // elevated chandelier locks stay in the air
      for (let tries = 0; tries < 8; tries++) {
        let hitP = false;
        for (const pr of game.props) {
          if (!pr.solid) continue;
          const hx = pr.w*0.5 + ob.r + 1.4, hz = pr.d*0.5 + ob.r + 1.4;
          if (Math.abs(ob.x - pr.x) < hx && Math.abs(ob.z - pr.z) < hz) {
            ob.x = pr.x + (ob.x >= pr.x ? hx + 0.5 : -hx - 0.5);
            ob.z = pr.z + (ob.z >= pr.z ? hz + 0.5 : -hz - 0.5);
            hitP = true;
          }
        }
        if (!hitP) break;
      }
      ob.x = clamp(ob.x, -lv.halfW + 6, lv.halfW - 6);
    }

    // Spawn goon squads across Zones 1, 2, and 3!
    if (lv.stealthTaiwan) {
      // Dedicated patrolling Shadow Spies guarding Taiwan streets (sneak past their glowing detection rings!)
      for (const [sx, sz] of [[-8, 92], [8, 76], [-10, 44], [10, 22]]) {
        const st = GOON_STATS.secret_spy;
        game.goons.push({ type:"secret_spy", etype:st.etype, label:st.label, x:sx, y:0, z:sz, hp:st.hp, maxHp:st.hp, spd:st.spd*0.85, fly:0, col:st.col, dmg:st.dmg, r:st.r, atkCd:1.4, flash:0, phase:rand(0,6.28), variant:0, patrolBaseX:sx });
      }
      for (let i=0;i<2;i++) spawnGoon(lv, [rand(-18,18), z2Mid + rand(-12,12)]);
      // Heavy VIP + RTX Drone guard squad inside Nvidia Tower!
      for (let i=0;i<5;i++) spawnGoon(lv, [rand(-22,22), z3Mid + rand(-18,18)]);
    } else {
      for (let i=0;i<3;i++) spawnGoon(lv, [rand(-22,22), z1Mid + rand(-14,14)]);
      for (let i=0;i<3;i++) spawnGoon(lv, [rand(-22,22), z2Mid + rand(-16,16)]);
      for (let i=0;i<4;i++) spawnGoon(lv, [rand(-22,22), z3Mid + rand(-16,16)]);
    }

    game.pickups.push(
      { x:-14, y:0.8, z:z1Mid, kind:"ammo" }, { x:14, y:0.8, z:z1Mid, kind:"medkit", val:1 },
      { x:-14, y:0.8, z:z2Mid, kind:"ammo" }, { x:14, y:0.8, z:z2Mid, kind:"shield", val:1 },
      { x:-16, y:0.8, z:z3Mid, kind:"medkit", val:1 },  { x:16, y:0.8, z:z3Mid, kind:"ammo" },
      { x:  0, y:0.8, z:z3Mid-18, kind:"battery", val:1 },
    );

    game.mode = "playing"; hideModals();
    document.getElementById("hud").classList.remove("hidden");
    document.getElementById("weaponBar").classList.remove("hidden");
    document.getElementById("controlsHint").classList.remove("hidden");
    document.getElementById("crosshairWrap").classList.remove("hidden");
    document.getElementById("scopeOverlay").classList.add("hidden");
    document.getElementById("skyHud").classList.add("hidden");
    document.getElementById("interactPrompt").classList.add("hidden");
    document.getElementById("bossBarWrap").classList.add("hidden");
    document.getElementById("lvlTitle").textContent = `${lv.code}: ${lv.title}`;
    document.getElementById("bossName").textContent = lv.bossName;
    document.getElementById("bossSub").textContent = `WEAK TO ${lv.weakTo} • RESISTS ${lv.resist} • ARMOR ${armorScale.toFixed(2)}×`;
    document.getElementById("armorChip").textContent = `ARMOR ${armorScale.toFixed(2)}×`;
    renderWeaponBar();
    showToast(`${lv.code}: ${lv.title.toUpperCase()}`, 2.6);
  }

  function spawnGoon(lv, forcePos=null) {
    if (game.goons.length >= 16) return;
    const type = lv.goonTypes[Math.floor(Math.random()*lv.goonTypes.length)], st = GOON_STATS[type];
    let x = forcePos ? forcePos[0] : rand(-lv.halfW*0.68, lv.halfW*0.68);
    let z = forcePos ? forcePos[1] : (
      game.door3Open ? rand(-lv.halfL+14, lv.door3Z-8) :
      (game.door2Open ? rand(lv.door3Z+8, lv.door2Z-8) :
      (game.door1Open ? rand(lv.door2Z+8, lv.door1Z-8) : rand(lv.door1Z+8, lv.halfL-18)))
    );
    if (Math.hypot(x-game.player.x, z-game.player.z) < 9) x = -x;
    // Prevent enemies from spawning stacked directly on top of each other!
    for (let t = 0; t < 8; t++) {
      if (game.goons.every(og => Math.hypot(x - og.x, z - og.z) >= 4.5)) break;
      x = clamp(x + rand(-6, 6), -lv.halfW + 6, lv.halfW - 6);
      z = clamp(z + rand(-5, 5), -lv.halfL + 10, lv.halfL - 10);
    }
    game.goons.push({ type, etype: st.etype, label: st.label, x, y: st.fly, z, hp: st.hp, maxHp: st.hp, spd: st.spd, fly: st.fly, col: st.col, dmg: st.dmg, r: st.r, atkCd: rand(1.1,2.4), flash: 0, phase: rand(0,6.28), variant: Math.floor(Math.random()*3) });
  }

  // -------------------------------------------------------------------------
  // Walkable 3D C.L.A.U.D.E. HQ Hangar, Sinister 6 Jail Room & Stealth Plane!
  // -------------------------------------------------------------------------
  function enterHqHub(insideLobby = false) {
    hideModals(); game.mode = "hq_hub"; game.player.scoped = false;
    // First visit starts OUTSIDE (auto-ID laser gate); returning from a mission spawns right inside the LOBBY!
    game.player.x = 0; game.player.y = 0; game.player.z = insideLobby ? 46 : 88;
    game.player.vy = 0; game.player.vx = 0; game.player.yaw = 0; game.player.pitch = 0;
    game.player.onGround = true; game.player.crouching = false; game.player.eyeH = 1.72;
    game.player.hp = game.player.maxHp; game.player.tokens = game.player.maxTokens;
    game.hqGate = insideLobby ? { idChecked: true, openFrac: 1 } : { idChecked: false, openFrac: 0 };
    document.getElementById("hud").classList.remove("hidden");
    document.getElementById("weaponBar").classList.remove("hidden");
    document.getElementById("controlsHint").classList.remove("hidden");
    document.getElementById("crosshairWrap").classList.remove("hidden");
    document.getElementById("scopeOverlay").classList.add("hidden");
    document.getElementById("skyHud").classList.add("hidden");
    document.getElementById("bossBarWrap").classList.add("hidden");
    document.getElementById("interactPrompt").classList.add("hidden");
    document.getElementById("lvlTitle").textContent = "C.L.A.U.D.E. HQ & AIRBASE";
    document.getElementById("zoneText").textContent = insideLobby ? `HQ LOBBY (${game.completed.size}/6 LOCKED UP)` : `EXTERIOR ENTRANCE (${game.completed.size}/6 LOCKED UP)`;
    document.getElementById("commsBox").style.opacity = "0";
    renderWeaponBar();
    showToast(insideLobby ? "WELCOME BACK TO C.L.A.U.D.E. HQ LOBBY!" : "WALK TO SECURITY GATE — ID CARD IN [I] INV!", 3.0);
  }
  function startJetTakeoff(destLevel = game.selectedSector) {
    game.mode = "jet_takeoff";
    game.takeoff = { t: 0, duration: 4.9, destLevel };
    hideModals();
    document.getElementById("hud").classList.add("hidden");
    document.getElementById("crosshairWrap").classList.add("hidden");
    document.getElementById("interactPrompt").classList.add("hidden");
    document.getElementById("goonLabelLayer").innerHTML = "";
    document.getElementById("skyHud").classList.remove("hidden");
    document.getElementById("skyHud").textContent = `✈ DEPARTING AREA 51 HANGAR 01 → ${LEVELS[destLevel].title.toUpperCase()}`;
    SFX.fanfare();
  }

  function startSkyTransit(nextMode, destLevel = game.selectedSector) {
    game.mode = "sky"; game.player.scoped = false;
    game.sky = { t: 0, duration: 12.0, nextMode, destLevel, rings: [], ringCount: 0, drones: [], clouds: [], streaks: [], px: 0, py: 0, vx: 0, vy: 0, bank: 0 };
    game.projectiles = []; game.particles = [];
    for (let i=0;i<9;i++) game.sky.rings.push({ x: rand(-10,10), y: rand(-3.5,5.2), z: -38 - i*28, hit: false });
    for (let i=0;i<12;i++) game.sky.drones.push({ x: rand(-12,12), y: rand(-3.5,5.5), z: -28 - i*20, hp: 55, flash: 0, atkCd: rand(1.4,2.6), sway: rand(0,6.28) });
    for (let i=0;i<24;i++) game.sky.clouds.push({ x: rand(-58,58), y: rand(-18,10), z: rand(-14,-185), s: rand(3.5,8.5), puffs: Math.floor(rand(3,5)) });
    for (let i=0;i<36;i++) game.sky.streaks.push({ x: rand(-26,26), y: rand(-11,11), z: rand(-4,-120), len: rand(4.5,10.5) });
    game.player.x=0; game.player.y=0; game.player.z=0; game.player.yaw=0; game.player.pitch=0;
    hideModals();
    document.getElementById("hud").classList.remove("hidden");
    document.getElementById("weaponBar").classList.remove("hidden");
    document.getElementById("controlsHint").classList.remove("hidden");
    document.getElementById("crosshairWrap").classList.remove("hidden");
    document.getElementById("scopeOverlay").classList.add("hidden");
    document.getElementById("interactPrompt").classList.add("hidden");
    document.getElementById("bossBarWrap").classList.add("hidden");
    document.getElementById("skyHud").classList.remove("hidden");
    document.getElementById("lvlTitle").textContent = nextMode === "deploy" ? `AIRSPACE → ${LEVELS[destLevel].title.toUpperCase()}` : "THE SKY • RETURN TO HQ";
    showToast("✈ GULFSTREAM AIRBORNE! DODGE INTERCEPTORS & FLY THROUGH RINGS!", 2.8);
  }

  // Sector 6 Special: SKYDIVE through 3 golden hoops onto a giant pile of RTX GPUs!
  function startSkydiveTaiwan() {
    game.mode = "skydive"; game.player.scoped = false;
    game.skydive = {
      alt: 130, x: 0, z: 0, hoopsHit: 0,
      hoops: [
        { x: -3.5, y: 92, z: 2.0, r: 6.2, hit: false },
        { x:  4.2, y: 58, z: -2.0, r: 5.8, hit: false },
        { x: -1.5, y: 26, z: 1.0, r: 5.5, hit: false },
      ],
    };
    hideModals();
    document.getElementById("hud").classList.remove("hidden");
    document.getElementById("crosshairWrap").classList.add("hidden");
    document.getElementById("skyHud").classList.remove("hidden");
    document.getElementById("lvlTitle").textContent = "SKYDIVE → TAIWAN";
    showToast("🪂 SKYDIVE! HIT 3 HOOPS & LAND ON THE GPU PILE!", 3.2);
    showComms("DARIO: \"Can't land a jet in Taipei — JUMP!! Steer [WASD] through the 3 golden hoops and aim straight for the pile of RTX GPUs to soften your landing!\"", 6.5);
  }

  // Objectives (3 Sequential Blast Doors + Checkpoint Heals!)
  function hitObjective(ob) {
    if (ob.done) return;
    ob.done = true; SFX.hack(); spawnBurst(ob.x, ob.y, ob.z, ob.col, 18, 9);
    const healCheckpoint = () => { game.player.hp = Math.min(game.player.maxHp, game.player.hp + 25); game.player.tokens = Math.min(game.player.maxTokens, game.player.tokens + 150); };
    if (!game.door1Open && game.zone1Nodes.every(n=>n.done)) {
      game.door1Open = true; SFX.fanfare(); game.credits += 120; healCheckpoint(); grantAmmoDrop(0.8); saveProgress();
      showToast("✓ BLAST DOOR #1 OPEN! (+₵120, +25 HP, +AMMO)", 2.6);
    } else if (!game.door2Open && game.zone2Nodes.every(n=>n.done)) {
      game.door2Open = true; SFX.fanfare(); game.credits += 160; healCheckpoint(); grantAmmoDrop(0.8); saveProgress();
      if (LEVELS[game.levelIdx].stealthTaiwan && !game.stealthBroken) {
        game.credits += 180;
        showToast("★ GHOST OF TAIPEI! (+₵340 STEALTH BONUS) • ENTER NVIDIA TOWER!", 3.2);
      } else showToast("✓ BLAST DOOR #2 OPEN! (+₵160, +25 HP, +AMMO)", 2.6);
    } else if (!game.door3Open && game.zone3Nodes.every(n=>n.done)) {
      game.door3Open = true; SFX.fanfare(); game.credits += 200; healCheckpoint(); grantAmmoDrop(1.0);
      if (game.biden) {
        game.biden.saved = true; game.trophies.add("JOE BIDEN SAVED");
        game.credits += 260; game.player.hp = game.player.maxHp; game.player.tokens = game.player.maxTokens; game.player.medkits++;
        showToast("★ JOE BIDEN FREED! (+₵460, FULL HP)", 3.2);
        addSpeechBubble(game.biden.x, 3.0, game.biden.z, "JOE BIDEN", "C'mon man, thanks Jack! Good thing my ice cream stayed cold up here... nap time!", "joe", 6.2);
      } else showToast("✓ BLAST DOOR #3 OPEN — BOSS SANCTUM UNLOCKED! (+₵200)", 2.8);
      if (game.boss && BOSS_DIALOGUE[game.levelIdx]) {
        addSpeechBubble(game.boss.x, 5.8, game.boss.z, game.boss.name, BOSS_DIALOGUE[game.levelIdx].intro, "boss", 6.0, game.boss);
        game.bossTauntTimer = 8.5;
      }
      saveProgress();
      document.getElementById("bossBarWrap").classList.remove("hidden");
    } else {
      const rem = (!game.door1Open ? game.zone1Nodes : (!game.door2Open ? game.zone2Nodes : game.zone3Nodes)).filter(n=>!n.done).length;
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
    if (wId !== 3) { game.player.scoped = false; } else game.player.scoped = !game.player.scoped;
    document.getElementById("scopeOverlay").classList.toggle("hidden", !game.player.scoped);
    document.getElementById("crosshairWrap").classList.toggle("hidden", game.player.scoped);
  }
  function startReload(wId = game.player.slotIdx) {
    const p = game.player, w = WEAPON_DEFS[wId];
    if (!w || w.melee || p.reloading || p.droppedInSlot[wId]) return;
    if (p.mag[wId] >= w.magSize || p.reserve[wId] <= 0) return;
    p.reloading = true; p.reloadTimer = w.reloadT || 1.1; SFX.reload();
    showToast(`↻ RELOADING ${w.short}…`, p.reloadTimer);
  }
  function finishReload() {
    const p = game.player, wId = p.slotIdx, w = WEAPON_DEFS[wId];
    if (!w || w.melee) { p.reloading = false; return; }
    const need = w.magSize - p.mag[wId];
    const take = Math.min(need, p.reserve[wId]);
    p.mag[wId] += take; p.reserve[wId] -= take;
    p.reloading = false; p.reloadTimer = 0;
    renderWeaponBar();
  }
  function fireWeapon() {
    const p = game.player, wId = game.loadout[p.slotIdx];
    if (wId === undefined || wId >= WEAPON_DEFS.length || p.droppedInSlot[p.slotIdx] || p.fireCd > 0 || p.reloading) return;
    const st = getWeaponStats(wId);
    const eye = [p.x, p.y + (game.mode==="sky"?0:p.eyeH), p.z], dir = getAimDir();

    // Sky Transit uses INFINITE dual jet nose lasers (never drains your foot mission ammo!)
    if (game.mode === "sky") {
      p.fireCd = 0.14; p.recoil = 0.45; p.muzzle = 0.06; SFX.fire(1);
      for (const ox of [-1.2, 1.2]) {
        game.projectiles.push({ fromPlayer:true, wId:1, x:eye[0]+ox, y:eye[1]-0.4, z:eye[2]-1.8, vx:0, vy:0, vz:-135, dmg:34, facTag:"STRONG", col:"#38bdf8", r:0.24, grenade:false, bounced:false, life:1.8 });
      }
      return;
    }
    if (st.w.melee) {
      p.fireCd = st.cd; p.knifeSwing = 1.0; SFX.fire(0);
      if (game.mode === "playing") {
        let hitAny = false;
        for (const ob of [...game.zone1Nodes, ...game.zone2Nodes, ...game.zone3Nodes]) {
          if (!ob.done && Math.hypot(ob.x-p.x, ob.y-eye[1], ob.z-p.z) < 4.4) { hitObjective(ob); hitAny = true; }
        }
        for (const g of [...game.goons]) {
          const d = Math.hypot(g.x-p.x, g.z-p.z);
          if (d < 4.6) {
            const s = calcSoftDamage(0, LEVELS[game.levelIdx], g.etype);
            const bonus = (p.crouching || g.type==="secret_spy") ? 2.0 : 1.0;
            damageGoon(g, Math.round(s.effDmg * bonus), bonus > 1 ? "SUPER" : s.facTag);
            hitAny = true;
          }
        }
        if (game.boss && game.door3Open && Math.hypot(game.boss.x-p.x, game.boss.z-p.z) < (game.boss.mechActive?10.5:6.4)) {
          damageBoss(st.effDmg, st.facTag); hitAny = true;
        }
        if (hitAny) game.shakeT = 0.08;
      }
      return;
    }

    // Check Ammo Magazine (auto-reload from reserve; zero buy required if picking up drops!)
    if (p.mag[wId] <= 0) {
      if (p.reserve[wId] > 0) startReload(wId);
      else showToast("EMPTY! GRAB AMMO CRATES OR [E] AMMO PACK!", 1.3);
      return;
    }
    if (p.tokens < st.cost) {
      showToast("⚠ RATE LIMITED — WAIT FOR TOKENS!", 1.1); return;
    }
    p.tokens = Math.max(0, p.tokens - st.cost);
    p.mag[wId] = Math.max(0, p.mag[wId] - 1);
    if (p.mag[wId] === 0 && p.reserve[wId] > 0) setTimeout(() => { if (game.mode==="playing" && game.player.slotIdx===wId && game.player.mag[wId]===0) startReload(wId); }, 180);
    p.fireCd = st.cd; p.recoil = st.w.sniper ? 1.4 : 1.0; p.muzzle = 0.08;
    SFX.fire(wId); renderWeaponBar();

    if (st.w.rail) {
      const maxLen = 160;
      const len = game.mode === "playing" ? rayDistToBarrier(eye[0], eye[1], eye[2], dir[0], dir[1], dir[2], maxLen) : maxLen;
      const ex = eye[0]+dir[0]*len, ey = eye[1]+dir[1]*len, ez = eye[2]+dir[2]*len;
      game.beams.push({ x0:eye[0]+dir[0]*0.6, y0:eye[1]-0.1+dir[1]*0.6, z0:eye[2]+dir[2]*0.6, x1:ex, y1:ey, z1:ez, col:ELEM_META[st.mod.elem].col, life:0.25 });
      if (len < maxLen - 0.1 && game.mode === "playing") spawnBurst(ex, ey, ez, ELEM_META[st.mod.elem].col, 6, 5);
      const check = (tx,ty,tz,r,fn) => { const vx=tx-eye[0],vy=ty-eye[1],vz=tz-eye[2],pr=vx*dir[0]+vy*dir[1]+vz*dir[2]; if(pr>=0&&pr<=len&&Math.hypot(vx-dir[0]*pr,vy-dir[1]*pr,vz-dir[2]*pr)<=r) fn(); };
      if (game.mode==="sky") { for(const dr of game.sky.drones) check(dr.x,dr.y,dr.z,2.3,()=>damageSkyDrone(dr,st.effDmg)); }
      else {
        for (const ob of [...game.zone1Nodes, ...game.zone2Nodes, ...game.zone3Nodes]) if (!ob.done) check(ob.x,ob.y,ob.z,ob.r+0.7,()=>hitObjective(ob));
        for (const g of [...game.goons]) check(g.x,g.y+1.1,g.z,g.r+0.8,()=>{ const s=calcSoftDamage(wId,LEVELS[game.levelIdx],g.etype); damageGoon(g,s.effDmg,s.facTag); });
        if (game.boss && game.door3Open) check(game.boss.x,game.boss.y+(game.boss.mechActive?7.8:2.5),game.boss.z,game.boss.mechActive?6.8:2.7,()=>damageBoss(st.effDmg,st.facTag));
      }
      return;
    }
    for (let i=0;i<st.w.pellets;i++) {
      const sp = p.crouching ? st.w.spread*0.55 : st.w.spread;
      const dx=dir[0]+rand(-sp,sp), dy=dir[1]+rand(-sp,sp), dz=dir[2]+rand(-sp,sp), l=Math.hypot(dx,dy,dz)||1;
      game.projectiles.push({ fromPlayer:true, wId, x:eye[0]+dx/l*0.85, y:eye[1]-0.1+dy/l*0.85, z:eye[2]+dz/l*0.85,
        vx:dx/l*st.w.speed, vy:dy/l*st.w.speed, vz:dz/l*st.w.speed,
        dmg:st.effDmg, facTag:st.facTag, col:ELEM_META[st.mod.elem].col, r:0.18, grenade:false, bounced:false, life:2.4 });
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
    const popTxt = facTag==="SUPER"?`${dmg} SUPER!`:(facTag==="STRONG"?`${dmg}!`:(facTag==="OLD MOD"?`${dmg} OLD MOD`:(facTag==="RESIST"?`${dmg} RES`:`${dmg}`)));
    const popCol = facTag==="SUPER"?"#34d399":(facTag==="STRONG"?"#67e8f9":(facTag==="OLD MOD"?"#fb923c":(facTag==="RESIST"?"#94a3b8":"#fef08a")));
    addDmgPop(g.x, g.y+2.2, g.z, popTxt, popCol);
    if (g.hp<=0) {
      SFX.boom(); spawnBurst(g.x,g.y+1,g.z,g.col,16,9); game.score+=130; game.kills++; game.credits+=38;
      const r=Math.random();
      if(r<0.36) game.pickups.push({x:g.x,y:0.75,z:g.z,kind:"ammo"});
      else if(r<0.54) game.pickups.push({x:g.x,y:0.75,z:g.z,kind:"medkit"});
      else if(r<0.64) game.pickups.push({x:g.x,y:0.75,z:g.z,kind:"shield"});
      else if(r<0.74) game.pickups.push({x:g.x,y:0.75,z:g.z,kind:"battery"});
      else game.pickups.push({x:g.x,y:0.75,z:g.z,kind:"token",val:95});
      game.goons = game.goons.filter(x=>x!==g);
    }
  }
  function damageSkyDrone(dr, dmg) {
    if (dr.hp<=0) return; dr.hp-=dmg; dr.flash=0.16; game.hitMarkerT=0.14; SFX.hit();
    if (dr.hp<=0) { SFX.boom(); spawnBurst(dr.x,dr.y,dr.z,"#38bdf8",14,9); game.score+=150; game.credits+=45; game.kills++; }
  }
  function damageBoss(dmg, facTag) {
    const b = game.boss; if (!b || b.hp<=0 || game.mode==="zuck_transform") return;
    let eff = dmg;
    if (b.shieldAura > 0) {
      eff = Math.max(1, Math.round(dmg * 0.65));
      facTag = "SHIELD";
    }
    b.hp-=eff; b.flash=0.14; game.hitMarkerT=0.16; SFX.hit();
    const popTxt = facTag==="SUPER"?`${eff} SUPER!`:(facTag==="STRONG"?`${eff} STRONG!`:(facTag==="OLD MOD"?`${eff} OLD MOD!`:(facTag==="RESIST"?`${eff} RESIST`:(facTag==="SHIELD"?`${eff} SHIELD!`:`${eff}`))));
    const popCol = facTag==="SUPER"?"#34d399":(facTag==="STRONG"?"#67e8f9":(facTag==="OLD MOD"?"#fb923c":(facTag==="RESIST"?"#94a3b8":(facTag==="SHIELD"?"#86efac":"#fb7185"))));
    addDmgPop(b.x+rand(-1.0,1.0), b.y+(b.mechActive?11.5:4.1), b.z, popTxt, popCol);
    // Zuck-9000 cinematic transformation cutscene at <= 25% HP!
    if (b.onPhase2Swap && !b.transformed && b.hp > 0 && b.hp <= b.maxHp * 0.25 && MODELS[b.onPhase2Swap]) {
      b.transformed = true; b.enraged = true;
      game.mode = "zuck_transform";
      game.zuckCine = { t: 0, duration: 4.4, swapped: false };
      game.projectiles = []; game.shockwaves = []; game.hazards = [];
      game.player.scoped = false;
      document.getElementById("scopeOverlay").classList.add("hidden");
      document.getElementById("crosshairWrap").classList.add("hidden");
      document.getElementById("skyHud").classList.remove("hidden");
      document.getElementById("skyHud").textContent = "⚠ ZUCK-9000 INITIATING MEGA-ZUCK TRANSFORMATION…";
      SFX.boom(); game.flashT = 0.55; game.shakeT = 0.4;
      spawnBurst(b.x, b.y+2.6, b.z, "#22d3ee", 36, 14);
      showToast("⚠ ZUCK-9000 CRITICAL (<25%) — TRANSFORMING!!", 3.2);
      return;
    }
    if (!b.enraged && !b.onPhase2Swap && b.hp < b.maxHp*0.50) {
      b.enraged=true; SFX.boom(); game.flashT=0.65;
      showToast(`⚠ ${b.name} ENRAGED — PHASE 2 OVERDRIVE!`, 2.6);
      if (BOSS_DIALOGUE[game.levelIdx]) addSpeechBubble(b.x, 5.8, b.z, b.name, "THAT'S IT! PHASE 2 OVERDRIVE!!", "boss", 4.2, b);
      spawnBurst(b.x,b.y+2.2,b.z,b.color,34,12);
    }
    if (b.hp<=0) {
      b.hp=0; SFX.fanfare(); SFX.boom(); spawnBurst(b.x,b.y+2.2,b.z,b.color,52,16);
      game.flashT=0.7; game.score+=2000; game.credits+=380; game.kills++;
      game.completed.add(game.levelIdx); game.trophies.add(LEVELS[game.levelIdx].bossName);
      if (BOSS_DIALOGUE[game.levelIdx]?.defeat) addSpeechBubble(b.x, 5.4, b.z, b.name, BOSS_DIALOGUE[game.levelIdx].defeat, "boss", 5.2);
      saveProgress(); // AUTO-SAVE immediately after defeating any boss!
      if (b.onDeathSwap) {
        game.deathStatue = { key:b.onDeathSwap, x:b.x, y:0, z:b.z, yaw:b.yaw, scale:2.45 };
        showToast("💀 ELON → DEAD TWITTER BIRD! (+₵380 • SAVED ✓)", 3.8);
      } else showToast(`★ ${b.name} DEFEATED & SAVED ✓ (+₵380)`, 3.2);
      game.boss=null; game.goons=[]; game.projectiles=[]; game.shockwaves=[]; game.hazards=[];
      document.getElementById("bossBarWrap").classList.add("hidden");
      if (game.levelIdx === 5) {
        game.heliEscape = { active: true, x: 0, y: 0, z: -108 };
        showToast("★ STEAL THE CH-53E SUPER STALLION! [E]", 4.2);
        showComms("DARIO: \"MR. AFFAIRS IS DOWN! Progress auto-saved — steal his Sikorsky CH-53E Super Stallion [E] behind the pad!\"", 8.0);
      } else {
        game.victoryAllDone = game.completed.size >= LEVELS.length;
        game.victoryTimer = b.onDeathSwap ? 4.0 : 2.6;
      }
    }
  }
  function hurtPlayer(rawDmg) {
    if (game.mode!=="playing" && game.mode!=="sky") return;
    let d = rawDmg * (game.player.crouching?0.80:1.0) * (game.player.shieldTimer>0?0.45:1.0);
    game.player.hp = Math.max(0, game.player.hp - d); game.dmgVig=0.88; game.shakeT=0.22; SFX.hurt();
    if (game.player.hp<=0) openEndModal("AGENT DOWN", "RATE LIMITED!", "Regroup at C.L.A.U.D.E. HQ to upgrade your weapons and redeploy!", false);
  }
  function explodeGrenade(x,y,z,dmg,facTag,wId=3) {
    SFX.boom(); spawnBurst(x,y,z,"#a855f7",30,13); const R=8.6;
    if (game.mode==="sky") { for(const dr of game.sky.drones) if(Math.hypot(dr.x-x,dr.y-y,dr.z-z)<R) damageSkyDrone(dr,dmg); return; }
    for (const ob of [...game.zone1Nodes,...game.zone2Nodes,...game.zone3Nodes]) if(!ob.done && Math.hypot(ob.x-x,ob.y-y,ob.z-z)<R) hitObjective(ob);
    for (const g of [...game.goons]) { const d=Math.hypot(g.x-x,g.y+0.8-y,g.z-z); if(d<R){ const s=calcSoftDamage(wId,LEVELS[game.levelIdx],g.etype); damageGoon(g,Math.round(s.effDmg*(1-d/(R*1.4))),s.facTag); } }
    if (game.boss && game.door3Open) { const d=Math.hypot(game.boss.x-x,game.boss.y+(game.boss.mechActive?7.8:2)-y,game.boss.z-z); if(d<R+(game.boss.mechActive?5.5:2.2)) damageBoss(Math.round(dmg*(1-d/(R*1.9))),facTag); }
  }

  function resolveWorld(ent, rad, isPlayer=false) {
    const lv = LEVELS[game.levelIdx];
    ent.x = clamp(ent.x, -lv.halfW+rad, lv.halfW-rad);
    ent.z = clamp(ent.z, -lv.halfL+rad, lv.halfL-rad);
    // Block BOTH player and enemies at closed Blast Doors!
    if (!game.door1Open && ent.z < lv.door1Z + rad + 0.6 && (isPlayer || ent.z > lv.door1Z - rad - 0.6)) ent.z = lv.door1Z + rad + 0.6;
    if (!game.door2Open && ent.z < lv.door2Z + rad + 0.6 && (isPlayer || ent.z > lv.door2Z - rad - 0.6)) ent.z = lv.door2Z + rad + 0.6;
    if (!game.door3Open && ent.z < lv.door3Z + rad + 0.6 && (isPlayer || ent.z > lv.door3Z - rad - 0.6)) ent.z = lv.door3Z + rad + 0.6;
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
    if (game.commsTimer>0) { game.commsTimer-=dt; if(game.commsTimer<=0) document.getElementById("commsBox").style.opacity="0"; }
    if (game.zoneBannerTimer>0) { game.zoneBannerTimer-=dt; if(game.zoneBannerTimer<=0) document.getElementById("zoneBanner").style.opacity="0"; }
    game.hitMarkerT=Math.max(0,game.hitMarkerT-dt); game.dmgVig=Math.max(0,game.dmgVig-dt*2.2); game.flashT=Math.max(0,game.flashT-dt*2.2); game.shakeT=Math.max(0,game.shakeT-dt*1.8);
    const p = game.player;
    if (game.mode==="playing" || game.mode==="sky") {
      p.tokens=Math.min(p.maxTokens,p.tokens+dt*16); p.fireCd=Math.max(0,p.fireCd-dt); p.recoil=Math.max(0,p.recoil-dt*5); p.muzzle=Math.max(0,p.muzzle-dt); p.shieldTimer=Math.max(0,p.shieldTimer-dt);
      p.knifeSwing=Math.max(0,p.knifeSwing-dt*4.5);
      if (p.reloading) { p.reloadTimer-=dt; if(p.reloadTimer<=0) finishReload(); }
    }
    // Update floating 3D speech bubbles!
    for (const bb of game.bubbles) {
      bb.t -= dt;
      if (bb.follow) { bb.x = bb.follow.x; bb.y = (bb.follow.y||0) + (bb.follow.mechActive ? 14.5 : 5.6); bb.z = bb.follow.z; }
    }
    game.bubbles = game.bubbles.filter(b => b.t > 0);
    if (game.joeAwakeTimer > 0) game.joeAwakeTimer = Math.max(0, game.joeAwakeTimer - dt);
    if (game.joeKickCd > 0) game.joeKickCd = Math.max(0, game.joeKickCd - dt);
    if (game.mode==="dialogue") { game.darioCamBlend = Math.min(1, game.darioCamBlend + dt*3.2); return; }
    if (game.mode==="jet_takeoff") {
      game.takeoff.t += dt;
      if (game.takeoff.t >= game.takeoff.duration) startSkyTransit("deploy", game.takeoff.destLevel);
      return;
    }
    if (game.mode==="zuck_transform") {
      const zc = game.zuckCine, b = game.boss;
      zc.t += dt;
      const u = clamp(zc.t / zc.duration, 0, 1);
      if (b) {
        if (u < 0.45) {
          b.y = Math.sin(u / 0.45 * Math.PI * 0.9) * 1.8;
          b.yaw += dt * (4.0 + u * 16.0);
          if (Math.random() < dt * 16) spawnBurst(b.x + rand(-2.5,2.5), b.y + rand(1,4.5), b.z + rand(-2.5,2.5), Math.random()<0.5?"#22d3ee":"#fbbf24", 4, 8);
        } else {
          if (!zc.swapped) {
            zc.swapped = true;
            b.key = b.onPhase2Swap; b.mechActive = true; b.name = "MEGA-ZUCK SUPERROBOT";
            b.maxHp = 5200; b.hp = 5200; b.y = 0; b.scale = 2.3;
            document.getElementById("bossName").textContent = b.name;
            document.getElementById("bossSub").textContent = "PHASE 2 TITAN • 5,200 HP • WEAK TO EMP";
            document.getElementById("skyHud").textContent = "⚠ MEGA-ZUCK SUPERROBOT — 5,200 HP!!";
            SFX.boom(); SFX.fanfare(); game.flashT = 0.95; game.shakeT = 0.7;
            spawnBurst(b.x, 5.5, b.z, "#22d3ee", 58, 22);
            spawnBurst(b.x, 8.0, b.z, "#fbbf24", 44, 18);
            addSpeechBubble(b.x, 14.5, b.z, b.name, BOSS_DIALOGUE[2].p2, "boss", 6.2, b);
          }
          const k = clamp((u - 0.45) / 0.47, 0, 1);
          const ek = 1 - Math.pow(1 - k, 3);
          b.scale = 2.3 + ek * (4.5 - 2.3);
          b.yaw = Math.atan2(game.player.x - b.x, game.player.z - b.z);
        }
      }
      if (u >= 1.0) {
        if (b) { b.scale = 4.5; b.y = 0; b.atkTimer = 1.4; b.shockTimer = 2.6; b.abilityCd = 3.0; }
        game.mode = "playing";
        document.getElementById("skyHud").classList.add("hidden");
        document.getElementById("crosshairWrap").classList.remove("hidden");
        showToast("⚠ MEGA-ZUCK SUPERROBOT AWAKENS! (5,200 HP)", 3.2);
        lockPointer();
      }
      for (const pt of game.particles) { pt.life-=dt; pt.x+=pt.vx*dt; pt.y+=pt.vy*dt; pt.z+=pt.vz*dt; pt.vy-=12*dt; }
      game.particles = game.particles.filter(pt => pt.life > 0);
      return;
    }
    if (game.mode==="sky") { updateSky(dt); return; }
    if (game.mode==="skydive") { updateSkydive(dt); return; }
    if (game.mode==="hq_hub") { updateHqHub(dt); return; }
    if (game.mode!=="playing") return;

    if (game.keys.ArrowLeft) p.yaw+=2.2*dt; if (game.keys.ArrowRight) p.yaw-=2.2*dt;
    if (game.keys.ArrowUp) p.pitch=clamp(p.pitch+1.5*dt,-1.1,1.1); if (game.keys.ArrowDown) p.pitch=clamp(p.pitch-1.5*dt,-1.1,1.1);
    p.crouching = !!(game.keys.ShiftLeft || game.keys.ShiftRight);
    const sprinting = !p.crouching && !!(game.keys.ControlLeft || game.keys.ControlRight);
    const spd = p.crouching ? 6.8 : (sprinting ? 23.0 : 14.2);
    p.eyeH += ((p.crouching?0.98:1.72) - p.eyeH) * Math.min(1, dt*12);
    let mx=0,mz=0; const fx=-Math.sin(p.yaw),fz=-Math.cos(p.yaw),rx=Math.cos(p.yaw),rz=-Math.sin(p.yaw);
    if(game.keys.KeyW){mx+=fx;mz+=fz;} if(game.keys.KeyS){mx-=fx;mz-=fz;} if(game.keys.KeyD){mx+=rx;mz+=rz;} if(game.keys.KeyA){mx-=rx;mz-=rz;}
    const ml=Math.hypot(mx,mz); if(ml>0){p.x+=mx/ml*spd*dt;p.z+=mz/ml*spd*dt;if(p.onGround)p.bobT+=dt*(sprinting?14:(p.crouching?6:9.5));}
    if (game.keys.Space && p.onGround) { p.vy=10.8; p.onGround=false; p.crouching=false; SFX.jump(); }
    p.vy-=26*dt; p.y+=p.vy*dt; if(p.y<=0){p.y=0;p.vy=0;p.onGround=true;}
    resolveWorld(p, 0.85, true);
    if (game.mouseDown) fireWeapon();

    game.nearInteract = null;
    const lv = LEVELS[game.levelIdx];
    if (game.heliEscape && game.heliEscape.active && Math.hypot(p.x-game.heliEscape.x, p.z-game.heliEscape.z)<6.2) {
      game.nearInteract = { kind:"heli" };
    }
    if (game.peteQuest) {
      const pq = game.peteQuest;
      if (!pq.hasKey && Math.hypot(p.x-pq.keyX, p.z-pq.keyZ) < 2.8) {
        pq.hasKey = true; SFX.pickup();
        showToast("🔑 FOUND PALM BEACH KEY! Check the VIP Sunroom!", 2.8);
        showComms("DARIO: \"Ooh, a shiny Florida resort key! Check the glowing VIP Sunroom on the right side of the State Dining Room!\"", 6.2);
      }
      if (!pq.unlocked && Math.hypot(p.x-pq.roomX, p.z-(pq.roomZ+5.4)) < 5.2) {
        game.nearInteract = { kind:"pete_door" };
      }
      if (pq.unlocked && !pq.escorted) {
        pq.raidTimer += dt;
        if (pq.raidTimer > 1.4 && !pq.cfbiSpawned) {
          pq.cfbiSpawned = true; SFX.hurt(); game.flashT = 0.35;
          showToast("🚨 CFBI! FREEZE! ACCOMPLICE OF THE DON!", 3.4);
          showComms("CFBI: \"Hands up, Palm Beach Pete! You're coming to C.L.A.U.D.E. HQ Jail right next to The Don!\"", 7.0);
        }
        if (pq.raidTimer > 5.6) {
          pq.escorted = true;
          showToast("✓ PETE & CFBI HEADED TO HQ JAIL! (+₵260)", 2.8);
        }
      }
    }
    const activeNodes = !game.door1Open ? game.zone1Nodes : (!game.door2Open ? game.zone2Nodes : (!game.door3Open ? game.zone3Nodes : []));
    for (const ob of activeNodes) if (!ob.done && ob.y<3.5 && Math.hypot(ob.x-p.x,ob.z-p.z)<5.0) { game.nearInteract=ob; break; }
    if (!game.nearInteract && game.biden && !game.biden.saved && game.door2Open && Math.hypot(p.x, p.z - (game.biden.z + 10)) < 5.0) game.nearInteract={kind:"pulley"};
    const prEl=document.getElementById("interactPrompt");
    if (game.nearInteract) {
      prEl.textContent = game.nearInteract.kind==="heli" ? "[E] STEAL JENSEN'S HELICOPTER → RETURN AS HERO!" :
                         (game.nearInteract.kind==="pete_door" ? (game.peteQuest.hasKey ? "[E] UNLOCK PALM BEACH VIP SUNROOM" : "🔒 NEED PALM BEACH KEY (CHECK EAST WING)") :
                         (game.nearInteract.kind==="pulley" ? "[E] FREE JOE BIDEN (LOWER CAGE)" : "[E] HACK SECURITY NODE"));
      prEl.classList.remove("hidden");
    } else prEl.classList.add("hidden");

    // Trigger Zone Landmark Banner + Dario Radio Comms as player explores!
    if (lv.zones) {
      const zIdx = lv.zones.findIndex(zn => p.z >= zn.zMin && p.z <= zn.zMax);
      if (zIdx >= 0 && zIdx !== game.currentZoneIdx) {
        game.currentZoneIdx = zIdx;
        showZoneBanner(lv.zones[zIdx].name, 3.6);
        showComms(lv.zones[zIdx].comms, 7.2);
      }
    }

    if (game.biden && game.biden.saved) {
      const bd = game.biden;
      if (bd.dropY > 0.05) bd.dropY = Math.max(0, bd.dropY - dt*3.6);
      else {
        bd.sleepTimer += dt;
        if (!bd.thanked) { bd.thanked = true; addDmgPop(bd.x, 2.9, bd.z, "THANKS JACK!", "#fbbf24"); }
        if (bd.sleepTimer > 2.2) {
          bd.sleepTilt += (-1.48 - bd.sleepTilt) * Math.min(1, dt * 1.8);
          bd.zzzTimer -= dt;
          if (bd.zzzTimer <= 0) { bd.zzzTimer = 1.65; addDmgPop(bd.x + rand(-0.25,0.25), 0.95, bd.z, "Zzz…", "#93c5fd"); }
        }
      }
    }
    for (const af of game.ambientFlyers) af.ang += af.spd*dt;

    const b = game.boss;
    if (b && game.door3Open) {
      b.flash=Math.max(0,b.flash-dt);
      if (b.shieldAura > 0) b.shieldAura = Math.max(0, b.shieldAura - dt);
      const dx=p.x-b.x, dz=p.z-b.z, dist=Math.hypot(dx,dz)||1;
      b.yaw=Math.atan2(dx,dz);
      const moveSpd = b.mechActive ? 5.6 : (b.enraged ? 7.6 : 5.0);
      b.x+=(-dz/dist)*b.strafeDir*moveSpd*dt;
      b.z+=(dx/dist)*(dist>20?4.0:(dist<10?-2.6:0))*dt;
      b.z=clamp(b.z,-lv.halfL+6,lv.door3Z-5); b.x=clamp(b.x,-lv.halfW+6,lv.halfW-6);
      if(Math.random()<dt*0.62) b.strafeDir*=-1;
      const fireY = b.y + (b.mechActive ? 8.2 : 2.8);
      b.atkTimer-=dt;
      if(b.atkTimer<=0){
        b.atkTimer = b.mechActive ? rand(0.85,1.25) : (b.enraged ? rand(0.90,1.32) : rand(1.35,1.90));
        const ba = Math.atan2(dx,dz);
        const fans = b.mechActive ? [-0.40,-0.32,-0.24,-0.16,-0.08,0,0.08,0.16,0.24,0.32,0.40] : (b.enraged ? [-0.30,-0.20,-0.10,0,0.10,0.20,0.30] : [-0.20,-0.10,0,0.10,0.20]);
        const bSpd = b.mechActive ? 32 : (b.enraged ? 30 : 24);
        for(const off of fans){
          const a = ba + off;
          game.projectiles.push({fromPlayer:false,x:b.x,y:fireY,z:b.z,vx:Math.sin(a)*bSpd,vy:(p.y+1.4-fireY)*0.55,vz:Math.cos(a)*bSpd,dmg:b.mechActive?18:(b.enraged?16:13),col:b.mechActive?(Math.abs(off)>0.2?"#fbbf24":"#22d3ee"):b.color,r:b.mechActive?0.52:0.40,life:4.6});
        }
        if(Math.random()<(b.enraged?0.68:0.48)) spawnGoon(lv,[b.x+rand(-8,8),b.z+rand(4,8)]);
      }
      // Unique signature Boss Abilities!
      b.abilityCd -= dt;
      if (b.abilityCd <= 0) {
        const lid = game.levelIdx;
        if (lid === 0) {
          // RAM ALTMAN: DDR5 Twin-Spiral Barrage + Server Drone spawn!
          b.abilityCd = b.enraged ? 3.8 : 5.2;
          const ba = Math.atan2(dx,dz);
          for (let i=0;i<12;i++) {
            const ang = ba + (i - 5.5) * 0.11;
            const col = i%2===0 ? "#10b981" : "#38bdf8";
            game.projectiles.push({fromPlayer:false,x:b.x,y:b.y+2.6+(i%2)*0.9,z:b.z,vx:Math.sin(ang)*(26+i%3*4),vy:((p.y+1.3)-(b.y+2.6))*0.45,vz:Math.cos(ang)*(26+i%3*4),dmg:14,col,r:0.42,life:4.2});
          }
          spawnGoon(lv, [b.x+rand(-9,9), b.z+6]);
          addDmgPop(b.x, 5.2, b.z, "DDR5 SPIRAL!", "#38bdf8");
        } else if (lid === 1) {
          // THE DON: 145% Tariff Mortar Rain (glowing gold floor warning rings -> falling meteors!)
          b.abilityCd = b.enraged ? 4.4 : 6.0;
          const cnt = b.enraged ? 5 : 4;
          for (let i=0;i<cnt;i++) {
            const ox = i===0 ? 0 : rand(-14, 14), oz = i===0 ? 0 : rand(-14, 14);
            game.hazards.push({ x: clamp(p.x+ox, -lv.halfW+5, lv.halfW-5), z: clamp(p.z+oz, -lv.halfL+6, lv.door3Z-4), r: 4.4, t: 0, dur: 1.25, col: "#fbbf24", dmg: 22 });
          }
          addDmgPop(b.x, 5.4, b.z, "145% TARIFF RAIN!", "#fbbf24");
          SFX.jump();
        } else if (lid === 2) {
          if (!b.mechActive) {
            // ZUCK-9000 Phase 1: Metaverse Blink-Dash + Lizard-Zuck spawn!
            b.abilityCd = 4.6;
            spawnBurst(b.x, b.y+2.2, b.z, "#22d3ee", 24, 12);
            b.x = clamp(b.x + (Math.random()<0.5?-14:14), -lv.halfW+8, lv.halfW-8);
            b.z = clamp(b.z + rand(-6,6), -lv.halfL+10, lv.door3Z-8);
            spawnBurst(b.x, b.y+2.2, b.z, "#38bdf8", 24, 12);
            spawnGoon(lv, [b.x+rand(-6,6), b.z+6]);
            addDmgPop(b.x, 5.2, b.z, "BLINK DASH!", "#22d3ee");
          } else {
            // MEGA-ZUCK SUPERROBOT Phase 2: Double Ground-Quake + UFO summon!
            b.abilityCd = 4.2;
            game.shockwaves.push({x:b.x,z:b.z,r:2.2,maxR:54,spd:19,col:"#22d3ee",hit:false});
            game.shockwaves.push({x:b.x,z:b.z,r:0.5,maxR:48,spd:13,col:"#fbbf24",hit:false});
            spawnGoon(lv, [b.x+rand(-12,12), b.z+8]);
            game.shakeT = 0.35; SFX.boom();
            addDmgPop(b.x, 12.6, b.z, "TITAN QUAKE!!", "#fbbf24");
          }
        } else if (lid === 3) {
          // DOGEFATHER: X-Blade Whirlwind + Twin Golden Eye-Beams!
          b.abilityCd = b.enraged ? 3.9 : 5.2;
          const ba = Math.atan2(dx,dz);
          for (let i=0;i<10;i++) {
            const a = (i/10)*Math.PI*2;
            game.projectiles.push({fromPlayer:false,x:b.x,y:b.y+2.8,z:b.z,vx:Math.sin(a)*28,vy:0,vz:Math.cos(a)*28,dmg:14,col:"#f8fafc",r:0.46,life:3.8});
          }
          for (const ex of [-0.05, 0.05]) {
            game.projectiles.push({fromPlayer:false,x:b.x,y:b.y+3.8,z:b.z,vx:Math.sin(ba+ex)*44,vy:((p.y+1.4)-(b.y+3.8))*0.75,vz:Math.cos(ba+ex)*44,dmg:19,col:"#fbbf24",r:0.44,life:3.5});
          }
          addDmgPop(b.x, 5.4, b.z, "𝕏-WHIRLWIND!", "#fbbf24");
        } else if (lid === 4) {
          // LEX BEZOS: Kryptonite Shield Pulse (35% DMG reduction for 3.8s!) + fast orbs!
          b.abilityCd = b.enraged ? 5.6 : 7.2;
          b.shieldAura = 3.8;
          const ba = Math.atan2(dx,dz);
          for (const off of [-0.24,-0.12,0,0.12,0.24]) {
            const a = ba + off;
            game.projectiles.push({fromPlayer:false,x:b.x,y:b.y+3.0,z:b.z,vx:Math.sin(a)*34,vy:((p.y+1.3)-(b.y+3.0))*0.6,vz:Math.cos(a)*34,dmg:17,col:"#39ff14",r:0.52,life:4.2});
          }
          addDmgPop(b.x, 5.6, b.z, "PRIME SHIELD!", "#39ff14");
          SFX.ring();
        } else if (lid === 5) {
          // MR. AFFAIRS: DLSS Frame-Gen Dash + RTX Heatwave shockwave + triple-fan volley!
          b.abilityCd = b.enraged ? 3.8 : 5.0;
          spawnBurst(b.x, b.y+2.0, b.z, "#76e63c", 22, 11);
          b.x = clamp(b.x + (dx>0?-12:12), -lv.halfW+8, lv.halfW-8);
          game.shockwaves.push({x:b.x,z:b.z,r:1.5,maxR:38,spd:17,col:"#76e63c",hit:false});
          const ba = Math.atan2(p.x-b.x, p.z-b.z);
          for (const off of [-0.36,-0.18,0,0.18,0.36]) {
            const a = ba + off;
            game.projectiles.push({fromPlayer:false,x:b.x,y:b.y+2.8,z:b.z,vx:Math.sin(a)*36,vy:((p.y+1.3)-(b.y+2.8))*0.6,vz:Math.cos(a)*36,dmg:17,col:"#f43f5e",r:0.44,life:4.0});
          }
          addDmgPop(b.x, 5.6, b.z, "DLSS 9.0 DASH!", "#76e63c");
          SFX.jump();
        }
      }
      b.shockTimer-=dt;
      if(b.shockTimer<=0){b.shockTimer=b.mechActive?4.2:(b.enraged?4.4:6.8);game.shockwaves.push({x:b.x,z:b.z,r:1.5,maxR:b.mechActive?52:42,spd:b.mechActive?18:(b.enraged?17:13),col:b.color,hit:false});}
      // Periodic hilarious Boss Speech Bubble taunts!
      game.bossTauntTimer -= dt;
      if (game.bossTauntTimer <= 0 && BOSS_DIALOGUE[game.levelIdx]) {
        game.bossTauntTimer = rand(8.5, 13.0);
        const ts = BOSS_DIALOGUE[game.levelIdx].taunts;
        addSpeechBubble(b.x, b.mechActive ? 14.5 : 5.6, b.z, b.name, ts[Math.floor(Math.random()*ts.length)], "boss", 4.2, b);
      }
    }
    // Update falling boss hazard zones (e.g. The Don's 145% Tariff Mortar Rain!)
    for (const hz of game.hazards) {
      hz.t += dt;
      if (hz.t >= hz.dur) {
        SFX.boom();
        spawnBurst(hz.x, 0.8, hz.z, hz.col, 24, 12);
        if (Math.hypot(p.x - hz.x, p.z - hz.z) < hz.r && p.y < 2.2) hurtPlayer(hz.dmg);
      }
    }
    game.hazards = game.hazards.filter(h => h.t < h.dur);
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

    if (game.spyBackupTimer > 0) game.spyBackupTimer -= dt;
    for (const g of game.goons) {
      g.flash=Math.max(0,g.flash-dt); g.phase+=dt*3.0; const dx=p.x-g.x, dz=p.z-g.z, dist=Math.hypot(dx,dz)||1;
      const sameZone = (p.z>lv.door1Z && g.z>lv.door1Z) || (game.door1Open && !game.door2Open && g.z>lv.door2Z) || (game.door2Open && !game.door3Open && g.z>lv.door3Z) || game.door3Open;

      // Taiwan Stealth Patrol Mode for Shadow Spies in Zones 1 & 2!
      if (lv.stealthTaiwan && g.type==="secret_spy" && !game.door2Open && !game.stealthBroken && g.z > lv.door2Z) {
        const detectR = p.crouching ? 5.2 : 11.2;
        if (sameZone && dist < detectR) {
          game.stealthBroken = true; game.spottedAlert = true; SFX.hurt(); game.flashT = 0.45;
          showToast("🚨 SPOTTED BY SPY! BACKUP INBOUND!", 2.8);
          showComms("DARIO: \"Uh oh — a Shadow Spy spotted you! Take 'em out or rush the Nvidia Tower entrance!\"", 6.0);
          spawnGoon(lv, [p.x + rand(-14,14), Math.max(lv.door2Z+6, p.z - 14)]);
        } else {
          g.x = (g.patrolBaseX ?? g.x) + Math.sin(game.time * 1.15 + g.phase) * 9.0;
          resolveWorld(g, g.r, false);
          continue;
        }
      }

      if(g.spd>0 && dist>3.4 && sameZone){ g.x+=dx/dist*g.spd*dt; g.z+=dz/dist*g.spd*dt; resolveWorld(g,g.r,false); }
      // Smooth enemy-to-enemy separation so Stormy clones never stack into a single blob!
      for (const og of game.goons) {
        if (og === g) continue;
        const sx = g.x - og.x, sz = g.z - og.z, sd = Math.hypot(sx, sz);
        if (sd > 0.01 && sd < 2.8) { const push = (2.8 - sd) * 2.4 * dt; g.x += (sx/sd)*push; g.z += (sz/sd)*push; }
      }
      g.y = g.fly>0 ? g.fly+Math.sin(g.phase)*0.55 : (g.type==="lizard_zuck"?Math.abs(Math.sin(g.phase*1.5))*0.75:0);
      g.atkCd-=dt;
      if(dist<2.6 && g.atkCd<=0){hurtPlayer(g.dmg);g.atkCd=1.05;}
      else if(sameZone && g.atkCd<=0 && dist<48){g.atkCd=rand(2.0,3.4);const sp=g.type==="x_star"?23:16;const prR=g.type==="stormy_daniels"?0.15:0.22;const prCol=g.type==="stormy_daniels"?"#fbbf24":g.col;game.projectiles.push({fromPlayer:false,x:g.x,y:g.y+1.4,z:g.z,vx:dx/dist*sp,vy:(p.y+1.3-(g.y+1.4))*0.45,vz:dz/dist*sp,dmg:g.dmg*0.75,col:prCol,r:prR,life:4.0});}
    }
    updateProjectilesAndFx(dt, lv.halfW, lv.halfL);
  }

  function updateSky(dt) {
    const sk=game.sky, p=game.player; sk.t+=dt;
    let ix=0, iy=0;
    if(game.keys.KeyA||game.keys.ArrowLeft) ix-=1;
    if(game.keys.KeyD||game.keys.ArrowRight) ix+=1;
    if(game.keys.KeyW||game.keys.ArrowUp) iy+=1;
    if(game.keys.KeyS||game.keys.ArrowDown) iy-=1;
    sk.vx += (ix*21 - sk.vx) * Math.min(1, dt*8);
    sk.vy += (iy*16 - sk.vy) * Math.min(1, dt*8);
    sk.px=clamp(sk.px + sk.vx*dt, -13, 13);
    sk.py=clamp(sk.py + sk.vy*dt, -5.2, 6.8);
    sk.bank += (-sk.vx*0.015 - sk.bank) * Math.min(1, dt*7);
    p.x=sk.px; p.y=sk.py; p.z=0;
    if(game.mouseDown) fireWeapon();
    for(const c of sk.clouds){c.z+=24*dt;if(c.z>14){c.z=-185;c.x=rand(-58,58);c.y=rand(-18,10);}}
    for(const s of sk.streaks){s.z+=88*dt;if(s.z>6){s.z=-120;s.x=rand(-26,26);s.y=rand(-11,11);}}
    for(const r of sk.rings){r.z+=27*dt;if(!r.hit&&Math.abs(r.z)<2.5&&Math.hypot(r.x-p.x,r.y-p.y)<4.2){r.hit=true;sk.ringCount++;SFX.ring();game.credits+=50;game.score+=150;p.hp=Math.min(p.maxHp,p.hp+15);showToast("◎ BOOST RING! +₵50 CREDITS",0.9);}}
    for(const dr of sk.drones){dr.flash=Math.max(0,dr.flash-dt);dr.z+=17*dt;dr.x+=Math.sin(game.time*2.1+dr.sway)*3.2*dt;if(dr.hp>0){dr.atkCd-=dt;if(dr.atkCd<=0&&dr.z<-6&&dr.z>-72){dr.atkCd=1.75;const dx=p.x-dr.x,dy=p.y-dr.y,dz=p.z-dr.z,l=Math.hypot(dx,dy,dz)||1;game.projectiles.push({fromPlayer:false,x:dr.x,y:dr.y,z:dr.z,vx:dx/l*28,vy:dy/l*28,vz:dz/l*28,dmg:9,col:"#f43f5e",r:0.32,life:3});}}}
    sk.drones=sk.drones.filter(d=>d.hp>0&&d.z<10); updateProjectilesAndFx(dt,64,86);
    if(sk.t>=sk.duration){
      if (sk.nextMode === "deploy") {
        if (sk.destLevel === 5) startSkydiveTaiwan();
        else { buildLevel(sk.destLevel); showToast(`✈ AUTO-LANDED — EXPLORE ${LEVELS[sk.destLevel].title.toUpperCase()}!`, 2.8); }
      } else {
        enterHqHub(true);
        showToast("WELCOME BACK TO C.L.A.U.D.E. HQ LOBBY!", 2.5);
      }
    }
  }

  function updateHqHub(dt) {
    const p = game.player;
    if (game.keys.ArrowLeft) p.yaw += 2.2*dt; if (game.keys.ArrowRight) p.yaw -= 2.2*dt;
    if (game.keys.ArrowUp) p.pitch = clamp(p.pitch+1.5*dt, -0.95, 0.95); if (game.keys.ArrowDown) p.pitch = clamp(p.pitch-1.5*dt, -0.95, 0.95);
    // Swapped controls: Left Shift = Sneak/Crouch, Ctrl = Sprint!
    p.crouching = !!(game.keys.ShiftLeft || game.keys.ShiftRight);
    const sprinting = !p.crouching && !!(game.keys.ControlLeft || game.keys.ControlRight);
    const spd = p.crouching ? 7.4 : (sprinting ? 24.0 : 14.8);
    p.eyeH += ((p.crouching ? 1.02 : 1.72) - p.eyeH) * Math.min(1, dt*12);
    let mx=0, mz=0; const fx=-Math.sin(p.yaw), fz=-Math.cos(p.yaw), rx=Math.cos(p.yaw), rz=-Math.sin(p.yaw);
    if (game.keys.KeyW){mx+=fx;mz+=fz;} if (game.keys.KeyS){mx-=fx;mz-=fz;} if (game.keys.KeyD){mx+=rx;mz+=rz;} if (game.keys.KeyA){mx-=rx;mz-=rz;}
    const ml = Math.hypot(mx,mz); if (ml>0){p.x+=mx/ml*spd*dt; p.z+=mz/ml*spd*dt; if(p.onGround) p.bobT+=dt*(sprinting?14:(p.crouching?6:10));}
    // Smooth knockback velocity (used when Joe kicks you off the bed — zero sudden teleport!)
    if (p.vx) { p.x += p.vx * dt; p.vx *= Math.max(0, 1 - dt * 5.0); if (Math.abs(p.vx) < 0.2) p.vx = 0; }

    // Outside compound -> Auto-ID verification door! (z=60 south wall, spawn at z=88!)
    if (p.y < 6 && p.z < 71 && !game.hqGate.idChecked) {
      game.hqGate.idChecked = true;
      SFX.hack();
      addSpeechBubble(-5.5, 3.4, 65.5, "HQ SECURITY", "ID Verified — Agent Zero! Welcome inside C.L.A.U.D.E. HQ.", "default", 4.5);
    }
    if (game.hqGate.idChecked && game.hqGate.openFrac < 1) {
      game.hqGate.openFrac = Math.min(1, game.hqGate.openFrac + dt * 1.6);
    }

    // Determine exact floor height (outside z>60, underground y=0, stairs y=0->12, topside airbase y=12!)
    // FIX V9.3: NEVER snap players from Jail Wing (x < -8.2) or Dario's Office (x > 8.2) onto the stairs!
    let floorY = 0;
    const onStairs = (p.z < -22 && p.z > -50.5 && Math.abs(p.x) <= 8.2);
    if (p.z <= -50 && p.y >= 7.0) {
      floorY = 12;
      p.x = clamp(p.x, -105, 105);
      p.z = clamp(p.z, -252, -49.5);
      for (const [ox,oz,hx,hz] of [[82,-138,5.2,5.2],[-82,-148,7.2,7.2],[-82,-214,6.0,6.0],[34,-86,2.8,5.6]]) {
        const dx=p.x-ox, dz=p.z-oz;
        if (Math.abs(dx)<hx && Math.abs(dz)<hz) {
          if (hx-Math.abs(dx) < hz-Math.abs(dz)) p.x = ox + Math.sign(dx||1)*hx;
          else p.z = oz + Math.sign(dz||1)*hz;
        }
      }
      // Solid West & East corrugated steel walls of expanded Military Hangar 01 (x = +-56, z = -50..-170)
      if (p.z < -50 && p.z > -170) {
        if (Math.abs(p.x - (-56)) < 1.8) p.x = p.x < -56 ? -57.8 : -54.2;
        if (Math.abs(p.x - 56) < 1.8) p.x = p.x < 56 ? 54.2 : 57.8;
      }
    } else if (onStairs) {
      // Smoothly climb/descend inside the 16m-wide concrete stairwell (clamped clear of side walls ±8.2)
      floorY = clamp((-22 - p.z) / 28 * 12, 0, 12);
      p.x = clamp(p.x, -7.4, 7.4);
    } else {
      floorY = 0;
      p.x = clamp(p.x, -44.2, 55.5);
      p.z = clamp(p.z, -41.5, 96.0);
      // South compound outer wall (z=60): laser wall + sliding door open once ID verified!
      if (Math.abs(p.z - 60) < 1.1 && (Math.abs(p.x) > 7 || game.hqGate.openFrac < 0.7)) {
        p.z = (p.z > 60 ? 61.1 : 58.9);
      }
      // Solid furniture & stairwell outer wall collision (NO teleporting into stairs!)
      const hqSolids = [
        [-8.6, -36, 1.3, 14.2],     // Stairwell West solid outer concrete wall
        [ 8.6, -36, 1.3, 14.2],     // Stairwell East solid outer concrete wall
        [0, 4, 4.8, 4.8],           // Central Ops War Table
        [0, 40, 5.2, 1.4],          // Lobby reception counter
        [-28, 6, 1.8, 3.2],         // Jail guard desk
        [42, -23.0, 3.3, 1.15],     // Dario main walnut desk (wide walkway West & behind!)
        [44.8, -25.2, 0.95, 1.85],  // Dario L-return desk
        [52.5, -24.0, 1.6, 4.0],    // Dario visitor sofa
        [46.2, 0.5, 1.6, 3.9],      // Armory gunsmith workbench
        [36.5, -7.6, 1.6, 1.4], [36.5, 8.6, 1.6, 1.4], [48.5, -8.0, 1.6, 1.4],
        [27, 26, 2.7, 1.4], [39, 26, 2.7, 1.4], [27, 16, 2.7, 1.4], [39, 16, 2.7, 1.4],
        [39.0, 50.0, 1.5, 1.5],     // Bedroom armchair
        [44.5, 36.2, 3.0, 1.1],     // Bedroom bookcase
        [48.4, 39.9, 1.3, 1.3], [48.4, 48.1, 1.3, 1.3],
      ];
      for (const [ox,oz,hx,hz] of hqSolids) {
        const dx=p.x-ox, dz=p.z-oz;
        if (Math.abs(dx)<hx && Math.abs(dz)<hz) {
          if (hx-Math.abs(dx) < hz-Math.abs(dz)) p.x = ox + Math.sign(dx||1)*hx;
          else p.z = oz + Math.sign(dz||1)*hz;
        }
      }
      // Joe Biden's bed: allow jumping ON top of mattress (y > 0.35), smooth velocity kickback (NO teleport!)
      const onJoeBed = (p.x > 41.3 && p.x < 49.9 && p.z > 41.2 && p.z < 46.8);
      if (onJoeBed && p.y > 0.30) {
        floorY = 1.04;
        if (game.trophies.has("JOE BIDEN SAVED") && p.y <= 1.35 && game.joeKickCd <= 0) {
          game.joeAwakeTimer = 3.6; game.joeKickCd = 1.4; SFX.boing();
          p.vy = 8.4; p.vx = -16.5; p.onGround = false; // Smooth push off the bed!
          addSpeechBubble(46.2, 3.6, 44.0, "JOE BIDEN", "HEY JACK! NO JUMPING ON THE BED — GET OFF!!", "joe", 3.6);
        }
      } else if (onJoeBed) {
        // Side collision when walking straight into the bedframe on the floor
        const dxL = Math.abs(p.x - 41.3), dzT = Math.abs(p.z - 41.2), dzB = Math.abs(p.z - 46.8);
        if (dxL < dzT && dxL < dzB) p.x = 41.3;
        else if (dzT < dzB) p.z = 41.2;
        else p.z = 46.8;
      }
      // Jail security bulkhead divider wall (x=-22, doorway open z in [-6, +18])
      if (Math.abs(p.x - (-22)) < 1.1 && (p.z < -6 || p.z > 18)) {
        p.x = (p.x < -22 ? -23.1 : -20.9);
      }
      // CEO Dario Office enclosed walls (x=[30,57], z=[-42,-12], doorway open West side z in [-23,-15])
      if (Math.abs(p.x - 30) < 0.9 && p.z > -42 && p.z < -12 && (p.z < -23 || p.z > -15)) {
        p.x = (p.x < 30 ? 29.1 : 30.9);
      }
      if (Math.abs(p.z - (-12)) < 0.9 && p.x > 30 && p.x < 57.5) {
        p.z = (p.z < -12 ? -12.9 : -11.1);
      }
      // Armory Room enclosed steel walls (x=[30,57], z=[-10,11], doorway open West side z in [-4,5])
      if (Math.abs(p.x - 30) < 0.9 && p.z > -10 && p.z < 11 && (p.z < -4 || p.z > 5)) {
        p.x = (p.x < 30 ? 29.1 : 30.9);
      }
      if (Math.abs(p.z - (-10)) < 0.9 && p.x > 30 && p.x < 57.5) {
        p.z = (p.z < -10 ? -10.9 : -9.1);
      }
      if (Math.abs(p.z - 11) < 0.9 && p.x > 30 && p.x < 57.5) {
        p.z = (p.z < 11 ? 10.1 : 11.9);
      }
      // Bedroom enclosure walls (x=[34,54], z=[35,53], doorway open on West side z in [41,47])
      if (Math.abs(p.x - 34) < 0.85 && p.z > 35 && p.z < 53 && (p.z < 41 || p.z > 47)) {
        p.x = (p.x < 34 ? 33.15 : 34.85);
      }
      if (Math.abs(p.z - 35) < 0.85 && p.x > 34 && p.x < 55) p.z = (p.z < 35 ? 34.15 : 35.85);
      if (Math.abs(p.z - 53) < 0.85 && p.x > 34 && p.x < 55) p.z = (p.z < 53 ? 52.15 : 53.85);
    }

    // Real SPACE Jump + Gravity Physics in C.L.A.U.D.E. HQ!
    if (game.keys.Space && p.onGround) { p.vy = 10.8; p.onGround = false; p.crouching = false; SFX.jump(); }
    p.vy -= 26 * dt;
    p.y += p.vy * dt;
    if (p.y <= floorY) { p.y = floorY; p.vy = 0; p.onGround = true; }
    else if (p.y > floorY + 0.35) p.onGround = false;
    // Smoothly rise above underground ceiling when climbing inside stair shaft!
    const inShaft = (p.z < -21 && p.z > -52 && Math.abs(p.x) <= 9.5);
    if (!inShaft && p.y < 10 && p.y + p.eyeH > 10.4) { p.y = 10.4 - p.eyeH; if (p.vy > 0) p.vy = 0; }

    game.nearInteract = null;
    if (p.y < 4 && Math.hypot(p.x - 42, p.z - (-26)) < 7.2) game.nearInteract = { kind:"dario" };
    else if (p.y < 4 && Math.hypot(p.x - 46.2, p.z - 0.5) < 7.4) game.nearInteract = { kind:"armory" };
    else if (p.y < 4 && game.trophies.has("JOE BIDEN SAVED") && Math.hypot(p.x - 45.6, p.z - 44.0) < 7.2) game.nearInteract = { kind:"joe_bed" };
    else if (p.y > 9 && Math.hypot(p.x, p.z - (-98)) < 13.5) game.nearInteract = { kind:"plane" };
    else if (p.y < 4 && Math.hypot(p.x - (-12), p.z - 16) < 4.2) game.nearInteract = { kind:"elev_up" };
    else if (p.y > 9 && Math.hypot(p.x - (-14), p.z - (-58)) < 4.6) game.nearInteract = { kind:"elev_dn" };
    const prEl = document.getElementById("interactPrompt");
    if (game.nearInteract) {
      prEl.textContent = game.nearInteract.kind==="plane" ? `[E] BOARD GULFSTREAM JET → TAKE OFF TO ${LEVELS[game.selectedSector].title.toUpperCase()}!` :
                         (game.nearInteract.kind==="elev_up" ? "[E] ELEVATOR UP TO HANGAR 01 AIRBASE" :
                         (game.nearInteract.kind==="elev_dn" ? "[E] ELEVATOR DOWN TO SUB-LEVEL 4B HQ" :
                         (game.nearInteract.kind==="joe_bed" ? "[E] WAKE UP JOE BIDEN" :
                         (game.nearInteract.kind==="armory" ? "[E] OPEN ARMORY & GUNSMITH WORKBENCH" :
                         (game.metDario ? "[E] TALK TO CEO DARIO (SPEECH BUBBLE)" : "[E] MEET CEO DARIO AMODEI")))));
      prEl.classList.remove("hidden");
    } else prEl.classList.add("hidden");
  }

  function updateSkydive(dt) {
    const sd = game.skydive;
    sd.alt -= 14.5 * dt;
    const spd = 16.0;
    if (game.keys.KeyA || game.keys.ArrowLeft)  sd.x -= spd*dt;
    if (game.keys.KeyD || game.keys.ArrowRight) sd.x += spd*dt;
    if (game.keys.KeyW || game.keys.ArrowUp)    sd.z -= spd*dt;
    if (game.keys.KeyS || game.keys.ArrowDown)  sd.z += spd*dt;
    sd.x = clamp(sd.x, -14, 14); sd.z = clamp(sd.z, -14, 14);
    for (const h of sd.hoops) {
      if (!h.hit && Math.abs(sd.alt - h.y) < 3.6 && Math.hypot(sd.x - h.x, sd.z - h.z) < h.r) {
        h.hit = true; sd.hoopsHit++; SFX.ring(); game.credits += 75; game.score += 200;
        showToast(`◎ HOOP ${sd.hoopsHit}/3! (+₵75)`, 1.2);
      }
    }
    if (sd.alt <= 0) {
      const onGpuPile = Math.hypot(sd.x, sd.z) < 6.8;
      buildLevel(5);
      if (sd.hoopsHit === 3) { game.credits += 200; showToast("★ ACE SKYDIVER (3/3 HOOPS, +₵200)!", 2.8); }
      if (onGpuPile) {
        SFX.pickup();
        showComms("DARIO: \"SOFT LANDING straight into a pile of RTX-6090 GPUs! Nice jump, Agent — now sneak past the spies!\"", 6.8);
      } else {
        game.player.hp = Math.max(40, game.player.hp - 15);
        SFX.hurt();
        showToast("OUCH! MISSED THE GPU PILE (-15 HP)", 2.2);
      }
    }
  }

  // Solid Wall & Closed Blast Door Hit Checks (stops shooting through walls/doors!)
  function pointHitsBarrier(x, y, z, prevZ = z) {
    const lv = LEVELS[game.levelIdx];
    if (Math.abs(x) >= lv.halfW - 0.3 || Math.abs(z) >= lv.halfL - 0.3) return true;
    // Closed Blast Doors (cross or inside door thickness slab!)
    if (!game.door1Open && y < 8.6 && (Math.abs(z - lv.door1Z) < 0.85 || (prevZ > lv.door1Z && z <= lv.door1Z) || (prevZ < lv.door1Z && z >= lv.door1Z))) return true;
    if (!game.door2Open && y < 8.6 && (Math.abs(z - lv.door2Z) < 0.85 || (prevZ > lv.door2Z && z <= lv.door2Z) || (prevZ < lv.door2Z && z >= lv.door2Z))) return true;
    if (!game.door3Open && y < 8.6 && (Math.abs(z - lv.door3Z) < 0.85 || (prevZ > lv.door3Z && z <= lv.door3Z) || (prevZ < lv.door3Z && z >= lv.door3Z))) return true;
    // Solid architectural props (walls, racks, columns, desks, booths)
    for (const pr of game.props) {
      if (!pr.solid) continue;
      const hx = pr.w * 0.5 + 0.15, hy = pr.h * 0.5 + 0.1, hz = pr.d * 0.5 + 0.15;
      if (Math.abs(x - pr.x) < hx && Math.abs(y - pr.y) < hy && Math.abs(z - pr.z) < hz) return true;
    }
    return false;
  }
  function rayDistToBarrier(ox, oy, oz, dx, dy, dz, maxLen) {
    const step = 1.0;
    let pz = oz;
    for (let t = 1.0; t <= maxLen; t += step) {
      const rx = ox + dx * t, ry = oy + dy * t, rz = oz + dz * t;
      if (pointHitsBarrier(rx, ry, rz, pz)) return t;
      pz = rz;
    }
    return maxLen;
  }

  function updateProjectilesAndFx(dt, hW, hL) {
    const p=game.player, eyeY=game.mode==="sky"?p.y:p.y+p.eyeH*0.85;
    for(const pr of game.projectiles){
      const prevZ = pr.z;
      pr.life-=dt; if(pr.grenade) pr.vy-=22*dt; pr.x+=pr.vx*dt; pr.y+=pr.vy*dt; pr.z+=pr.vz*dt;
      if(pr.grenade&&pr.y<0.3&&game.mode==="playing"){if(!pr.bounced){pr.bounced=true;pr.y=0.3;pr.vy=Math.abs(pr.vy)*0.55;}else{pr.life=0;explodeGrenade(pr.x,pr.y,pr.z,pr.dmg,pr.facTag,pr.wId);continue;}}
      // Stop ALL bullets (player & enemy!) cleanly against closed Blast Doors & solid walls!
      if (game.mode === "playing" && pointHitsBarrier(pr.x, pr.y, pr.z, prevZ)) {
        spawnBurst(pr.x, pr.y, pr.z, pr.col, 4, 4);
        pr.life = 0; continue;
      }
      if(pr.fromPlayer){
        if(game.mode==="sky"){for(const dr of game.sky.drones) if(Math.hypot(pr.x-dr.x,pr.y-dr.y,pr.z-dr.z)<2.0){pr.grenade?explodeGrenade(pr.x,pr.y,pr.z,pr.dmg,pr.facTag,pr.wId):damageSkyDrone(dr,pr.dmg);pr.life=0;break;}}
        else {
          let hit=false;
          for(const ob of [...game.zone1Nodes,...game.zone2Nodes,...game.zone3Nodes]) if(!ob.done&&Math.hypot(pr.x-ob.x,pr.y-ob.y,pr.z-ob.z)<ob.r+0.7){hitObjective(ob);pr.life=0;hit=true;break;}
          if(!hit) for(const g of [...game.goons]) if(Math.hypot(pr.x-g.x,pr.y-(g.y+1.1),pr.z-g.z)<g.r+0.65){if(pr.grenade)explodeGrenade(pr.x,pr.y,pr.z,pr.dmg,pr.facTag,pr.wId);else{const s=calcSoftDamage(pr.wId??0,LEVELS[game.levelIdx],g.etype);damageGoon(g,s.effDmg,s.facTag);}pr.life=0;hit=true;break;}
          if(!hit&&game.boss&&game.door3Open&&Math.hypot(pr.x-game.boss.x,pr.y-(game.boss.y+(game.boss.mechActive?7.8:2.5)),pr.z-game.boss.z)<(game.boss.mechActive?6.8:2.75)){pr.grenade?explodeGrenade(pr.x,pr.y,pr.z,pr.dmg,pr.facTag,pr.wId):damageBoss(pr.dmg,pr.facTag);pr.life=0;hit=true;}
          if(!hit&&(Math.abs(pr.x)>hW||Math.abs(pr.z)>hL)){if(pr.grenade)explodeGrenade(pr.x,pr.y,pr.z,pr.dmg,pr.facTag,pr.wId);pr.life=0;}
        }
      } else if(Math.hypot(pr.x-p.x,pr.y-eyeY,pr.z-p.z)<(p.crouching?0.85:1.15)){hurtPlayer(pr.dmg);pr.life=0;}
    }
    game.projectiles=game.projectiles.filter(x=>x.life>0);
    for(const pk of game.pickups) if(Math.hypot(pk.x-p.x,pk.z-p.z)<2.2){
      SFX.pickup();
      if(pk.kind==="token"){p.tokens=Math.min(p.maxTokens,p.tokens+pk.val);showToast(`+${pk.val} TOKENS`,0.8);}
      else if(pk.kind==="ammo"){grantAmmoDrop(1.0);renderWeaponBar();showToast("+AMMO REFILLED!",1.0);}
      else if(pk.kind==="medkit"){p.medkits++;if(!game.packSlots[0])game.packSlots[0]="medkit";renderWeaponBar();showToast("+1 MEDKIT ([5]/[I])",1.0);}
      else if(pk.kind==="shield"){p.shields++;if(!game.packSlots[1])game.packSlots[1]="shield";renderWeaponBar();showToast("+1 SHIELD ([6]/[I])",1.0);}
      else if(pk.kind==="battery"){p.batteries++;showToast("+1 BATTERY ([I])",0.9);}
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
    if (g.type==="cyber_robot" && MODELS.zuck_android) {
      drawCustomModel("zuck_android", g.x, g.y, g.z, yaw, 1.24, f, Math.abs(Math.sin(g.phase*2.2))*0.06);
    } else if (g.type==="biped_bot"||g.type==="cyber_robot"||g.type==="optimus_bot"||g.type==="amazon_bot") {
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
      if (MODELS.jd_vance) drawCustomModel("jd_vance", g.x, g.y, g.z, yaw, 1.24, f, Math.abs(Math.sin(g.phase*2.2))*0.06);
      else drawBiped(g, yaw, f, "#1d3557", "#ecc8b0", { shirtV:true, tie:"#dc2626", beard:"#2b2019", hair:"#2b2019", visor:"#0f172a" });
    } else if (g.type==="stormy_daniels") {
      if (MODELS.stormy_daniels) drawCustomModel("stormy_daniels", g.x, g.y, g.z, yaw, 1.15, f, Math.abs(Math.sin(g.phase*2.4))*0.06);
      else { drawBiped(g, yaw, f, "#e11d48", "#f1c7ad", { hair:"#f3d16b", ponytail:true, pants:"#1f2937", tw:0.68 }); }
    } else if (g.type==="glam_woman") {
      const mKey = (g.variant % 2 === 0) ? "vip_white_blazer" : "vip_navy_blouse";
      if (MODELS[mKey]) drawCustomModel(mKey, g.x, g.y, g.z, yaw, 1.18, f, Math.abs(Math.sin(g.phase*2.4))*0.06);
      else {
        const dr=["#be123c","#6d28d9","#0f766e"][g.variant], hr=["#1f1816","#6b3e26","#d6ad52"][g.variant];
        drawBiped(g, yaw, f, dr, "#ecc5ae", { hair:hr, ponytail:true, tw:0.62, pants:dr });
      }
    } else if (g.type==="secret_spy") {
      if (MODELS.shadow_spy) drawCustomModel("shadow_spy", g.x, g.y, g.z, yaw, 1.24, f, Math.abs(Math.sin(g.phase*2.2))*0.06);
      else {
        drawBiped(g, yaw, f, "#334155", "#e9c4a8", { visor:"#0a0e14", pants:"#1e293b", tie:"#10b981" });
        drawPrim(PRIM.cyl, M4.trs(g.x, g.y+2.34, g.z, 0, yaw, 0, 0.94, 0.09, 0.94), "#111827", { flash:f });
      }
    } else if (g.type==="baby_bot") {
      drawPrim(PRIM.sphere, M4.trs(g.x, 0.54, g.z, 0, yaw, 0, 0.88, 0.86, 0.88), "#f8fafc", { flash:f }); // diaper!
      drawPrim(PRIM.box, M4.trs(g.x+sx*0.34, 0.72, g.z+cx*0.34, 0, yaw, 0, 0.48, 0.34, 0.16), g.variant%2?"#60a5fa":"#f472b6", { flash:f }); // bib
      drawPrim(PRIM.sphere, M4.trs(g.x, 1.24, g.z, 0, yaw, 0, 0.82, 0.82, 0.82), "#f2ccb2", { flash:f }); // oversized baby head!
      drawPrim(PRIM.sphere, M4.trs(g.x, 1.66, g.z, 0, yaw, 0, 0.20, 0.20, 0.20), "#594032", { flash:f }); // curly tuft
      drawPrim(PRIM.sphere, M4.trs(g.x+sx*0.42, 1.12, g.z+cx*0.42, 0, 0, 0, 0.24, 0.20, 0.18), "#38bdf8", { em:"#38bdf8", emStr:0.8, flash:f }); // pacifier
    } else if (g.type==="lizard_zuck") {
      if (MODELS.lizard_zuck) drawCustomModel("lizard_zuck", g.x, g.y, g.z, yaw, 1.18, f, Math.abs(Math.sin(g.phase*3.0))*0.10);
      else {
        const sw = Math.sin(g.phase*3)*0.4;
        drawPrim(PRIM.box, M4.trs(g.x, g.y+1.06, g.z, 0.12, yaw, 0, 0.86, 1.18, 0.62), "#16a34a", { flash:f });
        drawPrim(PRIM.sphere, M4.trs(g.x+sx*0.18, g.y+1.90, g.z+cx*0.18, 0, yaw, 0, 0.66, 0.56, 1.38), "#22c55e", { flash:f });
        drawPrim(PRIM.box, M4.trs(g.x-sx*0.85, g.y+0.55, g.z-cx*0.85, -0.35, yaw+sw*0.4, 0, 0.26, 0.26, 1.65), "#15803d", { flash:f });
      }
    } else if (g.type==="ufo_saucer") {
      drawPrim(PRIM.cyl, M4.trs(g.x, g.y, g.z, 0, game.time*2.2, 0, 3.6, 0.48, 3.6), "#94a3b8", { met:0.92, flash:f });
      drawPrim(PRIM.sphere, M4.trs(g.x, g.y+0.46, g.z, 0, 0, 0, 1.65, 0.96, 1.65), "#22d3ee", { em:"#22d3ee", emStr:0.9, flash:f });
      drawPrim(PRIM.torus, M4.trs(g.x, g.y-0.08, g.z, Math.PI/2, 0, game.time*3.2, 1.65, 1.65, 1.65), "#39ff14", { em:"#39ff14", emStr:1.0, flash:f });
      drawPrim(PRIM.cyl, M4.trs(g.x, g.y-3.0, g.z, 0, 0, 0, 1.8, 5.4, 1.8), "#39ff14", { em:"#39ff14", emStr:0.45, alpha:0.22, flash:f }); // translucent abduction beam!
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
    const yaw = Math.atan2(game.player.x-bx, game.player.z-bz);
    if (MODELS.joe_biden_pj) {
      const tilt = bd.saved ? bd.sleepTilt : 0;
      const liftY = bd.saved ? cy + Math.abs(Math.sin(tilt)) * 0.28 : cy;
      drawCustomModel("joe_biden_pj", bx, liftY, bz, bd.saved && tilt < -0.3 ? 0.3 : yaw, 1.24, 0, 0, tilt);
    } else {
      drawPrim(PRIM.box, M4.trs(bx, cy+0.95, bz, 0, yaw, 0, 0.72, 0.92, 0.44), "#1e3a5f");
      drawPrim(PRIM.sphere, M4.trs(bx, cy+1.66, bz, 0, yaw, 0, 0.52, 0.58, 0.52), "#ecc7b0");
    }
  }

  // Helper: Draw Sikorsky CH-53E Super Stallion with live spinning 7-blade main & 4-blade tail rotors!
  function drawCH53E(x, y, z, yaw, scale = 1.65, spin = true) {
    if (MODELS.ch53e_stallion) {
      drawCustomModel("ch53e_stallion", x, y, z, yaw, scale, 0, 0);
    } else {
      drawPrim(PRIM.box, M4.trs(x, y + 2.0*scale, z, 0, yaw, 0, 2.6*scale, 2.2*scale, 7.0*scale), "#93a3ae", { met:0.4 });
    }
    const CY = 1.78, s = scale;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const tSpin = spin ? game.time * 16.0 : 0.35;
    // Spinning 7-blade Main Rotor mounted atop the doghouse mast (local 0, CY+2.42, 0.45)
    const mwx = x + sy * (0.45 * s), mwz = z + cy * (0.45 * s), mwy = y + (CY + 2.42) * s;
    for (let bi = 0; bi < 7; bi++) {
      const ang = tSpin + bi * (Math.PI * 2 / 7);
      const bx = mwx + Math.sin(ang) * 2.9 * s, bz = mwz + Math.cos(ang) * 2.9 * s;
      drawPrim(PRIM.box, M4.trs(bx, mwy, bz, 0, ang, 0, 0.26*s, 0.06*s, 5.2*s), "#1f2429", { met:0.6 });
    }
    // Spinning 4-blade Tail Rotor on canted pylon (local -0.64, CY+2.78, -7.55)
    const lx = -0.64 * s, lz = -7.55 * s;
    const twx = x + cy * lx + sy * lz, twz = z - sy * lx + cy * lz, twy = y + (CY + 2.78) * s;
    for (let bi = 0; bi < 4; bi++) {
      const ang = tSpin * 1.9 + bi * (Math.PI * 0.5);
      drawPrim(PRIM.box, M4.trs(twx, twy, twz, ang, yaw, 0, 0.06*s, 0.16*s, 2.9*s), "#1f2429", { met:0.6 });
    }
  }

  function drawViewModel() {
    const p=game.player, wId=game.loadout[p.slotIdx];
    if (wId===undefined || wId>=WEAPON_DEFS.length || p.droppedInSlot[p.slotIdx] || p.scoped) return;
    const w=WEAPON_DEFS[wId], ec=ELEM_META[weaponMods[wId].elem].col;
    gl.clear(gl.DEPTH_BUFFER_BIT); const prev=curVP;
    curVP=M4.persp(0.95, canvas.width/Math.max(1,canvas.height), 0.05, 10);
    gl.uniform3f(L.uCam,0,0,0); gl.uniform1f(L.uFogD,0);
    const bx=Math.sin(p.bobT*0.5)*0.022, by=Math.abs(Math.cos(p.bobT*0.5))*0.018, rec=p.recoil*0.14, t=p.recoil*0.18, X=0.36+bx, Y=-0.32-by, Z=-0.68+rec;
    if (w.melee) {
      // Tactical Knife with smooth diagonal slash animation!
      const sw = p.knifeSwing;
      const kx = X - sw*0.26, ky = Y + 0.04 + sw*0.08, kz = Z + 0.12 - sw*0.14;
      drawPrim(PRIM.box, M4.trs(kx, ky, kz, 0.35 + sw*0.7, -0.35 - sw*0.9, 0.25, 0.055, 0.065, 0.22), "#1f2937", { met:0.4 }); // Grip
      drawPrim(PRIM.box, M4.trs(kx, ky+0.02, kz-0.11, 0.35 + sw*0.7, -0.35 - sw*0.9, 0.25, 0.11, 0.028, 0.03), "#fbbf24", { met:0.9 }); // Crossguard
      drawPrim(PRIM.box, M4.trs(kx-0.02, ky+0.03, kz-0.30, 0.35 + sw*0.7, -0.35 - sw*0.9, 0.25, 0.02, 0.065, 0.36), "#dce6f2", { met:0.94, em:ec, emStr:0.25 }); // Steel Blade
    } else if (w.id===3) {
      drawPrim(PRIM.box,M4.trs(X,Y,Z-0.16,t,0,0,0.09,0.10,1.08),"#0f172a",{met:0.88});
      drawPrim(PRIM.cyl,M4.trs(X,Y+0.095,Z-0.06,Math.PI/2+t,0,0,0.085,0.42,0.085),"#334155",{met:0.9});
      drawPrim(PRIM.box,M4.trs(X,Y+0.02,Z-0.46,t,0,0,0.032,0.032,0.62),ec,{em:ec,emStr:1.2});
    } else if (w.id===2) {
      drawPrim(PRIM.box,M4.trs(X,Y,Z-0.10,t,0,0,0.16,0.14,0.66),"#1e293b",{met:0.82});
      drawPrim(PRIM.box,M4.trs(X,Y-0.05,Z-0.28,t,0,0,0.10,0.08,0.28),"#7c4a21",{rough:0.55}); // Pump grip
      drawPrim(PRIM.box,M4.trs(X,Y+0.072,Z-0.15,t,0,0,0.05,0.028,0.52),ec,{em:ec,emStr:1.1});
    } else {
      drawPrim(PRIM.box,M4.trs(X,Y,Z-0.12,t,0,0,0.11,0.13,0.78),"#1e293b",{met:0.80});
      drawPrim(PRIM.box,M4.trs(X,Y+0.07,Z-0.18,t,0,0,0.05,0.028,0.60),ec,{em:ec,emStr:1.2});
    }
    if (p.muzzle>0 && !w.melee) drawPrim(PRIM.sphere,M4.trs(X,Y+0.04,Z-0.55,0,0,0,0.24,0.24,0.24),ec,{em:"#fff",emStr:1.8});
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
    const isWH = !isSky && game.mode==="playing" && lv.floorType==="whitehouse";
    const bg=isSky?[0.16,0.34,0.62]:(isWH?[0.48,0.66,0.90]:lv.sky), fog=isSky?[0.32,0.52,0.78]:(isWH?[0.68,0.78,0.92]:lv.fog);
    gl.clearColor(bg[0],bg[1],bg[2],1); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const sh=game.shakeT>0?Math.sin(game.time*48)*game.shakeT*0.18:0;
    const fov=p.scoped?0.32:(!p.crouching&&(game.keys.ControlLeft||game.keys.ControlRight)&&game.mode==="playing"?1.12:1.02);

    if (game.mode === "hq_hub" || game.mode === "dialogue") {
      const upTop = p.y > 6 && game.mode !== "dialogue";
      const bgH = upTop ? [0.18,0.25,0.40] : [0.09,0.14,0.22];
      const fogH = upTop ? [0.68,0.52,0.46] : [0.11,0.16,0.25];
      gl.clearColor(bgH[0],bgH[1],bgH[2],1); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      let cam=[p.x, p.y+p.eyeH+(p.onGround?Math.sin(p.bobT)*0.04:0), p.z], d=getAimDir();
      let lookTgt=[cam[0]+d[0], cam[1]+d[1], cam[2]+d[2]];
      if (game.mode === "dialogue") {
        // Smooth in-world focus zoom right across CEO Dario's executive desk!
        const b = game.darioCamBlend;
        const fc = [42.0, 2.65, -18.4], ft = [42.0, 2.25, -25.4];
        cam = [cam[0]+(fc[0]-cam[0])*b, cam[1]+(fc[1]-cam[1])*b, cam[2]+(fc[2]-cam[2])*b];
        lookTgt = [lookTgt[0]+(ft[0]-lookTgt[0])*b, lookTgt[1]+(ft[1]-lookTgt[1])*b, lookTgt[2]+(ft[2]-lookTgt[2])*b];
      }
      curVP=M4.mul(M4.persp(game.mode==="dialogue"?0.76:1.02,w/h,0.2,360),M4.lookAt(cam,lookTgt,[0,1,0]));
      gl.uniform3f(L.uCam,...cam); gl.uniform3f(L.uAmb,upTop?0.62:0.64,upTop?0.58:0.66,upTop?0.62:0.74); gl.uniform3f(L.uFog,...fogH); gl.uniform1f(L.uFogD,upTop?0.0028:0.0046);

      // =========================================================================
      // SUB-LEVEL 4B: MASSIVE FULLY ENCLOSED UNDERGROUND AGENCY (116 x 104, y=0)
      // =========================================================================
      drawPrim(PRIM.box,M4.trs(0,-0.5,8,0,0,0,118,1,106),"#fff",{tex:FLOOR_TEX.datacenter,uvS:18});
      // Bright solid concrete outer perimeter walls (h=11.4m, ZERO missing walls!)
      for(const [wx,wz,sx,sz] of [
        [-58,  8, 1.8,106],  // West outer wall
        [ 58,  8, 1.8,106],  // East outer wall
        [-33, 60,  52,1.8],  // South-West outer wall (left of laser gate doorway!)
        [ 33, 60,  52,1.8],  // South-East outer wall (right of laser gate doorway!)
        [-34,-44,  49,1.8],  // North-West wall (left of grand stairs)
        [ 34,-44,  49,1.8],  // North-East wall (right of grand stairs)
      ]) {
        drawPrim(PRIM.box,M4.trs(wx,5.7,wz,0,0,0,sx,11.4,sz),"#334861",{rough:0.72});
        // Crisp horizontal architectural trim bands so walls stand out brightly!
        drawPrim(PRIM.box,M4.trs(wx,0.4,wz,0,0,0,sx+0.15,0.8,sz+0.15),"#1e2c3d",{met:0.5});
        drawPrim(PRIM.box,M4.trs(wx,5.6,wz,0,0,0,sx+0.16,0.35,sz+0.16),"#38bdf8",{em:"#38bdf8",emStr:0.55});
        drawPrim(PRIM.box,M4.trs(wx,10.9,wz,0,0,0,sx+0.16,0.5,sz+0.16),"#94a3b8",{met:0.6});
      }
      // Overhead concrete header above open South entrance doorway (x in [-7, 7], y in [6.6, 11.4])
      drawPrim(PRIM.box,M4.trs(0,9.0,60,0,0,0,15.6,4.8,1.8),"#334861",{rough:0.72});
      drawPrim(PRIM.box,M4.trs(0,10.9,60,0,0,0,15.8,0.5,1.96),"#94a3b8",{met:0.6});
      // Vertical structural pilasters along South, East & North walls (framing the doorway cleanly!)
      for (const px of [-46,-32,-18,-8.0,8.0,24,38,52]) {
        drawPrim(PRIM.box,M4.trs(px,5.7,58.8,0,0,0,1.4,11.4,1.2),"#435a75",{met:0.45});
        if (Math.abs(px) > 12) drawPrim(PRIM.box,M4.trs(px,5.7,-42.8,0,0,0,1.4,11.4,1.2),"#435a75",{met:0.45});
      }
      for (const pz of [-32,-16,0,16,32,48]) {
        drawPrim(PRIM.box,M4.trs(56.8,5.7,pz,0,0,0,1.2,11.4,1.4),"#435a75",{met:0.45});
      }
      // FULLY ENCLOSED UNDERGROUND CEILING (y=11.4) with open stairwell shaft (x in [-10,10], z in [-44,-22])
      drawPrim(PRIM.box,M4.trs(-34,11.4,  8,0,0,0,49,0.8,106),"#2a3b50",{rough:0.8});
      drawPrim(PRIM.box,M4.trs( 34,11.4,  8,0,0,0,49,0.8,106),"#2a3b50",{rough:0.8});
      drawPrim(PRIM.box,M4.trs(  0,11.4, 19,0,0,0,21,0.8, 82),"#2a3b50",{rough:0.8});
      // Overhead glowing LED light panel strips across the ceiling!
      for (let lz = -34; lz <= 50; lz += 14) {
        for (const lx of [-34, 0, 34]) {
          if (lx === 0 && lz < -18) continue;
          drawPrim(PRIM.box,M4.trs(lx,10.92,lz,0,0,0,11.5,0.18,1.5),"#e0f2fe",{em:"#bae6fd",emStr:0.95});
        }
      }
      // Subtle inlaid floor guide lines (clean thin lines instead of chunky glowing slabs!)
      drawPrim(PRIM.box,M4.trs(  0,0.02, 14,0,0,0, 0.35,0.04,64),"#38bdf8",{em:"#38bdf8",emStr:0.45});
      drawPrim(PRIM.box,M4.trs(-18,0.02,  6,0,0,0,34,0.04, 0.32),"#fb7185",{em:"#fb7185",emStr:0.45});
      drawPrim(PRIM.box,M4.trs( 18,0.02,-19,0,0,0,26,0.04, 0.32),"#fbbf24",{em:"#fbbf24",emStr:0.45});
      drawPrim(PRIM.box,M4.trs( 18,0.02, 44,0,0,0,30,0.04, 0.32),"#60a5fa",{em:"#60a5fa",emStr:0.4});

      // OUTSIDE COMPOUND PLAZA (z=60..98) + LASER SECURITY GATE + AUTO-ID CHECK!
      drawPrim(PRIM.box,M4.trs(0,-0.5,80,0,0,0,118,1,42),"#2b313a",{rough:0.88});
      for (const lx of [-42,-28,-16,16,28,42]) {
        drawPrim(PRIM.cyl,M4.trs(lx,3.4,78,0,0,0,0.28,6.8,0.28),"#334155",{met:0.75});
        drawPrim(PRIM.box,M4.trs(lx,6.9,78,0,0,0,1.4,0.26,0.7),"#fef3c7",{em:"#fde68a",emStr:0.95});
      }
      // Clear unobstructed C.L.A.U.D.E. HQ exterior marquee centered right ABOVE the laser gate!
      drawPrim(PRIM.box,M4.trs(0,9.0,61.18,0,0,0,13.6,4.2,0.45),"#fff",{tex:SIGN_TEX.claude_exterior});
      drawPrim(PRIM.box,M4.trs(-11,1.7,66,0,0,0,3.8,3.4,3.8),"#334155",{met:0.65});
      drawPrim(PRIM.box,M4.trs(-11,2.2,66,0,0,0,4.0,1.2,2.4),"#0f172a",{met:0.85});
      if (MODELS.cfbi_agent) drawCustomModel("cfbi_agent", -5.5, 0, 65.5, 0, 1.24, 0, 0);
      // Side emitter pylons framing the laser security gate (x = +-7.3)
      for (const ex of [-7.3, 7.3]) {
        drawPrim(PRIM.box,M4.trs(ex,3.3,60.9,0,0,0,0.85,6.6,1.15),"#1e293b",{met:0.85});
        drawPrim(PRIM.box,M4.trs(ex,3.3,61.48,0,0,0,0.32,5.8,0.16),game.hqGate.idChecked?"#34d399":"#f43f5e",{em:game.hqGate.idChecked?"#34d399":"#f43f5e",emStr:1.5});
      }
      // Sliding steel doors + LASER SECURITY WALL (brightly visible right in front of spawn, turns off on ID scan!)
      const slide = game.hqGate.openFrac * 6.8;
      drawPrim(PRIM.box,M4.trs(-3.5-slide,3.2,59.85,0,0,0,7.0,6.4,0.5),"#1e2e40",{met:0.85});
      drawPrim(PRIM.box,M4.trs( 3.5+slide,3.2,59.85,0,0,0,7.0,6.4,0.5),"#1e2e40",{met:0.85});
      drawPrim(PRIM.box,M4.trs(0,6.7,60.9,0,0,0,15.6,0.5,0.6),game.hqGate.idChecked?"#34d399":"#f43f5e",{em:game.hqGate.idChecked?"#34d399":"#f43f5e",emStr:1.25});
      if (!game.hqGate.idChecked) {
        for (let lx = -5.6; lx <= 5.6; lx += 1.6) {
          drawPrim(PRIM.cyl,M4.trs(lx,3.25,61.05,0,0,0,0.18,6.5,0.18),"#ff1f4b",{em:"#ff1f4b",emStr:1.6});
        }
        for (const ly of [1.2, 2.6, 4.0, 5.4]) {
          drawPrim(PRIM.box,M4.trs(0,ly,61.05,0,0,0,14.2,0.18,0.18),"#ff1f4b",{em:"#ff1f4b",emStr:1.6});
        }
        drawPrim(PRIM.box,M4.trs(0,3.25,61.05,0,0,0,14.2,6.4,0.08),"#f43f5e",{em:"#f43f5e",emStr:0.55,alpha:0.24});
      }
      drawPrim(PRIM.box,M4.trs(26,1.1,76,0,0.4,0,2.8,1.5,5.8),"#12171e",{met:0.85});
      drawPrim(PRIM.box,M4.trs(26,2.1,75.4,0,0.4,0,2.5,0.9,3.2),"#0f172a",{met:0.9});
      // FANCY DECORATIVE MARBLE & WALNUT LOBBY RECEPTION DESK (monitors, lamp, orchid, brass trim!)
      drawPrim(PRIM.box,M4.trs(0,0.72,40,0,0,0,9.6,1.44,1.9),"#4a301e",{rough:0.45}); // Walnut front
      drawPrim(PRIM.box,M4.trs(0,1.48,40,0,0,0,10.0,0.18,2.2),"#ece7de",{rough:0.30}); // White marble top!
      drawPrim(PRIM.box,M4.trs(0,0.18,40.98,0,0,0,9.2,0.22,0.12),"#d4af37",{met:0.88}); // Brass plinth trim
      drawPrim(PRIM.box,M4.trs(0,0.88,40.98,0,0,0,8.2,0.12,0.08),"#fde68a",{em:"#fbbf24",emStr:0.9}); // Warm front glow
      for (const mx of [-2.2, 2.2]) {
        drawPrim(PRIM.box,M4.trs(mx,1.88,40.1,0,0,0,1.3,0.76,0.08),"#0f172a",{met:0.8});
        drawPrim(PRIM.box,M4.trs(mx,1.88,40.15,0,0,0,1.18,0.64,0.04),"#38bdf8",{em:"#38bdf8",emStr:0.65});
      }
      drawPrim(PRIM.cyl,M4.trs(0,1.82,40.0,0,0,0,0.45,0.52,0.45),"#f8fafc",{rough:0.35}); // Orchid pot
      drawPrim(PRIM.sphere,M4.trs(0,2.28,40.0,0,0,0,0.68,0.46,0.68),"#f472b6",{rough:0.6}); // Floral centerpiece!
      drawPrim(PRIM.cyl,M4.trs(-3.8,1.86,39.9,0,0,0,0.18,0.6,0.18),"#d4af37",{met:0.9}); // Brass desk lamp
      drawPrim(PRIM.cyl,M4.trs(-3.8,2.24,39.9,0,0,0,0.72,0.45,0.72),"#fef3c7",{em:"#fbbf24",emStr:1.1});
      // CLEAN FRAMED STEEL ARCHWAY at base of stairs (z=-21.2) — sign NEVER clips through stairs!
      for (const ax of [-8.8, 8.8]) drawPrim(PRIM.box,M4.trs(ax,5.6,-21.2,0,0,0,1.2,11.2,1.6),"#334155",{met:0.8});
      drawPrim(PRIM.box,M4.trs(0,10.6,-21.2,0,0,0,18.8,1.2,1.8),"#27384d",{met:0.8});
      drawPrim(PRIM.box,M4.trs(0,10.05,-20.3,0,0,0,17.2,0.26,0.22),"#38bdf8",{em:"#38bdf8",emStr:1.1});
      drawPrim(PRIM.box,M4.trs(0,8.2,-20.4,0,0,0,13.6,3.4,0.45),"#fff",{tex:SIGN_TEX.claude_hq});
      // Lobby benches & potted plants
      for (const bx of [-14, 14]) {
        drawPrim(PRIM.box,M4.trs(bx,0.45,46,0,0,0,5.2,0.9,1.8),"#334155",{rough:0.6});
        drawPrim(PRIM.box,M4.trs(bx,0.92,46,0,0,0,4.8,0.18,1.5),"#1d4ed8",{rough:0.75});
        drawPrim(PRIM.cyl,M4.trs(bx,0.65,36,0,0,0,1.5,1.3,1.5),"#475569",{rough:0.6});
        drawPrim(PRIM.sphere,M4.trs(bx,1.9,36,0,0,0,2.2,2.4,2.2),"#15803d",{rough:0.85});
      }

      // CENTRAL COMMAND OPS WAR ROOM & ELEVATOR (x in [-18,18], z in [-18,22])
      drawPrim(PRIM.cyl,M4.trs(0,0.55,4,0,0,0,9.2,1.1,9.2),"#1e2e40",{met:0.7});
      drawPrim(PRIM.torus,M4.trs(0,1.18,4,Math.PI/2,0,game.time*0.6,4.5,4.5,1.4),"#38bdf8",{em:"#38bdf8",emStr:0.9});
      drawPrim(PRIM.sphere,M4.trs(0,2.85+Math.sin(game.time*2)*0.12,4,0,game.time*0.5,0,2.4,2.4,2.4),"#0ea5e9",{em:"#38bdf8",emStr:0.65,alpha:0.45});
      drawPrim(PRIM.torus,M4.trs(0,2.85+Math.sin(game.time*2)*0.12,4,Math.PI/2-0.35,game.time*0.9,0,1.85,1.85,0.6),"#fbbf24",{em:"#fbbf24",emStr:1.0});
      // Elevator shaft frame (-12, 16)
      drawPrim(PRIM.box,M4.trs(-12,0.14,16,0,0,0,4.2,0.28,4.2),"#22d3ee",{em:"#22d3ee",emStr:0.9});
      drawPrim(PRIM.box,M4.trs(-12,5.6,16,0,0,0,0.45,11.2,0.45),"#38bdf8",{em:"#38bdf8",emStr:0.7});
      drawPrim(PRIM.box,M4.trs(-14.2,3.4,16,0,0,0,0.4,6.8,4.2),"#475569",{met:0.75});

      // =========================================================================
      // ZONE B: HIGH-SECURITY SINISTER 6 CONTAINMENT JAIL BLOCK (West Wing!)
      // Bulkhead divider wall at x=-22 (doorway open z in [-6, +18])
      // =========================================================================
      for (const [bz, bLen] of [[-25, 38], [39, 42]]) {
        drawPrim(PRIM.box,M4.trs(-22,5.7,bz,0,0,0,1.3,11.4,bLen),"#3b4e66",{met:0.45});
        drawPrim(PRIM.box,M4.trs(-22,5.6,bz,0,0,0,1.45,0.35,bLen),"#f43f5e",{em:"#f43f5e",emStr:0.65});
      }
      drawPrim(PRIM.box,M4.trs(-22,8.6,6,0,0,0,1.4,5.6,24.4),"#3b4e66",{met:0.45});
      drawPrim(PRIM.box,M4.trs(-22,5.85,6,0,0,0,1.55,0.45,24.6),"#f43f5e",{em:"#f43f5e",emStr:1.0});
      // Security Guard Desk inside jail entrance
      drawPrim(PRIM.box,M4.trs(-28,0.68,6,0,0,0,2.8,1.36,5.8),"#27384d",{met:0.65});
      drawPrim(PRIM.box,M4.trs(-28,1.65,6,0,0,0,0.2,0.9,2.2),"#38bdf8",{em:"#38bdf8",emStr:0.9});

      // 6 ULTRA-SECURE, FULLY ENCLOSED, DIVIDED JAIL CELLS (7.4m tall!)
      for (let i=0; i<6; i++) {
        const cx = -51.5, cz = 34 - i * 11.5, lvCell = LEVELS[i], caught = game.completed.has(i);
        const col = caught ? "#22d3ee" : "#f43f5e";
        const cellW = 10.6, cellD = 11.0, cellH = 7.4;
        // Bright concrete raised cell floor (top y=0.18) so RAM Altman's pins & feet pop cleanly!
        drawPrim(PRIM.box, M4.trs(cx, 0.09, cz, 0,0,0, cellD, 0.18, cellW), "#5b6b7f", { rough:0.68 });
        drawPrim(PRIM.box, M4.trs(-46.15, 0.22, cz, 0,0,0, 0.36, 0.44, cellW+0.6), "#334155", { met:0.65 }); // Front kick curb
        drawPrim(PRIM.box, M4.trs(-46.15, 0.20, cz, 0,0,0, 0.42, 0.08, cellW), col, { em:col, emStr:0.8 });
        // Solid concrete back wall + solid steel DIVIDING side walls (ZERO gaps between cells!)
        drawPrim(PRIM.box, M4.trs(-56.8, cellH*0.5, cz, 0,0,0, 0.8, cellH, cellW+1.2), "#3a4d64", { rough:0.7 });
        drawPrim(PRIM.box, M4.trs(cx, cellH*0.5, cz - cellW*0.5 - 0.45, 0,0,0, cellD+0.8, cellH, 0.9), "#2c3d52", { met:0.55 });
        if (i === 0) drawPrim(PRIM.box, M4.trs(cx, cellH*0.5, cz + cellW*0.5 + 0.45, 0,0,0, cellD+0.8, cellH, 0.9), "#2c3d52", { met:0.55 });
        // Cell heavy concrete ceiling + overhead glowing interior light panel + front bulkhead header!
        drawPrim(PRIM.box, M4.trs(cx, cellH + 0.35, cz, 0,0,0, cellD+1.0, 0.7, cellW+1.2), "#263547", { met:0.55 });
        drawPrim(PRIM.box, M4.trs(cx, cellH - 0.08, cz, 0,0,0, 5.5, 0.16, 2.2), "#e0f2fe", { em:caught?"#a5f3fc":"#fecdd3", emStr:0.95 });
        drawPrim(PRIM.box, M4.trs(-46.0, 6.7, cz, 0,0,0, 0.85, 1.5, cellW+1.2), "#2c3d52", { met:0.7 });
        drawPrim(PRIM.box, M4.trs(-45.55, 6.1, cz, 0,0,0, 0.18, 0.24, cellW), col, { em:col, emStr:1.15 });
        // Reinforced vertical steel corner jambs + external KEYPAD lock console + beacon!
        for (const pz of [cz - cellW*0.5, cz + cellW*0.5]) {
          drawPrim(PRIM.box, M4.trs(-46.0, cellH*0.5, pz, 0,0,0, 0.85, cellH, 0.75), "#334155", { met:0.8 });
        }
        drawPrim(PRIM.box, M4.trs(-45.4, 1.5, cz + cellW*0.5, 0,0,0, 0.28, 0.75, 0.48), "#1e293b", { met:0.8 });
        drawPrim(PRIM.box, M4.trs(-45.22, 1.62, cz + cellW*0.5, 0,0,0, 0.08, 0.32, 0.26), caught?"#34d399":"#f43f5e", { em:caught?"#34d399":"#f43f5e", emStr:1.4 });
        // Dense vertical + horizontal glowing LASER SECURITY BAR GRID!
        for (let b = -4; b <= 4; b++) {
          drawPrim(PRIM.cyl, M4.trs(-46.0, 3.2, cz + b*1.12, 0,0,0, 0.11, 5.8, 0.11), col, { em:col, emStr:1.25 });
        }
        for (const hy of [1.8, 3.6, 5.2]) {
          drawPrim(PRIM.box, M4.trs(-46.0, hy, cz, 0,0,0, 0.16, 0.14, cellW), col, { em:col, emStr:0.95 });
        }
        // Translucent reinforced force-field containment glass!
        drawPrim(PRIM.box, M4.trs(-46.0, 3.2, cz, 0,0,0, 0.08, 5.7, cellW-0.1), col, { em:col, emStr:0.55, alpha:0.15 });
        // Steel prison bunk & bench mounted to back wall
        drawPrim(PRIM.box, M4.trs(-54.6, 0.75, cz - 2.8, 0,0,0, 2.2, 0.22, 3.4), "#64748b", { met:0.7 });
        drawPrim(PRIM.box, M4.trs(-54.6, 0.92, cz - 2.8, 0,0,0, 2.0, 0.14, 3.2), "#94a3b8", { rough:0.8 });
        // Prisoners seated cleanly at y = 0.18 (top of concrete slab!)
        if (caught) {
          const mk = (i===3 && MODELS.elon_dead_bird) ? "elon_dead_bird" : lvCell.bossKey;
          drawCustomModel(mk, -50.6, 0.18, cz + (i===1?-1.1:0.2), Math.PI/2, i===2 && MODELS.zuck_mega_mech ? 1.15 : 1.38, 0, 0);
        }
        if (i === 1 && game.trophies.has("PALM BEACH PETE") && MODELS.palm_beach_pete) {
          drawCustomModel("palm_beach_pete", -49.8, 0.18, cz + 2.4, Math.PI/2 - 0.25, 1.18, 0, 0);
        }
      }

      // =========================================================================
      // ZONE D: EAST WING — ANALYST OFFICES, ARMORY VAULT & GLASS CEO OFFICE!
      // =========================================================================
      // Analyst cubicle cluster (slim monitor stands + keyboards — NO glowing cyan blocks!)
      for (const oz of [26, 16]) {
        for (const ox of [27, 39]) {
          drawPrim(PRIM.box, M4.trs(ox, 1.25, oz+3.6, 0,0,0, 9.2, 2.5, 0.35), "#415670", { rough:0.6 });
          drawPrim(PRIM.box, M4.trs(ox, 1.22, oz, 0,0,0, 4.8, 0.16, 2.0), "#5b4836", { rough:0.55 });
          drawPrim(PRIM.box, M4.trs(ox-2.1, 0.62, oz, 0,0,0, 0.18, 1.24, 1.8), "#2b3138", { met:0.8 });
          drawPrim(PRIM.box, M4.trs(ox+2.1, 0.62, oz, 0,0,0, 0.18, 1.24, 1.8), "#2b3138", { met:0.8 });
          for (const mx of [-0.95, 0.95]) {
            drawPrim(PRIM.box, M4.trs(ox+mx, 1.48, oz-0.45, 0,0,0, 0.12, 0.36, 0.12), "#1e293b", { met:0.8 }); // Stand
            drawPrim(PRIM.box, M4.trs(ox+mx, 1.84, oz-0.48, 0,0,0, 1.45, 0.82, 0.08), "#0f172a", { met:0.8 }); // Bezel
            drawPrim(PRIM.box, M4.trs(ox+mx, 1.84, oz-0.43, 0,0,0, 1.32, 0.70, 0.03), "#1e3a5f", { em:"#38bdf8", emStr:0.42 });
          }
          drawPrim(PRIM.box, M4.trs(ox, 1.34, oz+0.25, 0,0,0, 1.15, 0.06, 0.42), "#1f2937", { met:0.6 }); // Keyboard
          drawPrim(PRIM.box, M4.trs(ox, 0.55, oz+1.45, 0,0,0, 1.0, 1.1, 1.0), "#1e293b");
        }
      }
      // =========================================================================
      // FALLOUT 4-INSPIRED ENCLOSED TACTICAL ARMORY ROOM (x=30..57, z=-10..+11)
      // Corrugated steel walls, warm tan pegboard weapon panels, 3D gun silhouettes,
      // overhead track spotlights, dual heavy floor weapon stands & gunsmith bench!
      // =========================================================================
      drawPrim(PRIM.box,M4.trs(43.5,0.06,0.5,0,0,0,27,0.12,21),"#343a40",{rough:0.72}); // Industrial floor
      for (const px of [37, 45, 52]) drawPrim(PRIM.box,M4.trs(px,0.13,0.5,0,0,0,5.2,0.03,7.2),"#4b453d",{rough:0.88}); // Plywood floor mats
      // Solid enclosed corrugated steel walls (North z=-10, South z=11, East x=56.5, West x=30 w/ doorway z in [-4,5])
      for (const [wx,wz,sx,sz] of [
        [43.5,-10,27,0.9], [43.5,11,27,0.9], [56.5,0.5,0.9,21],
        [30,-7,0.9,6.2], [30,8,0.9,6.2],
      ]) {
        drawPrim(PRIM.box,M4.trs(wx,4.8,wz,0,0,0,sx,9.6,sz),"#3f4750",{met:0.65,rough:0.55});
        drawPrim(PRIM.box,M4.trs(wx,0.35,wz,0,0,0,sx+0.12,0.7,sz+0.12),"#252a30",{met:0.75}); // Steel kickplate
        drawPrim(PRIM.box,M4.trs(wx,9.3,wz,0,0,0,sx+0.12,0.55,sz+0.12),"#2b3138",{met:0.75}); // Steel beam
      }
      drawPrim(PRIM.box,M4.trs(30,7.9,0.5,0,0,0,1.0,3.4,9.6),"#3f4750",{met:0.65}); // Door header
      drawPrim(PRIM.box,M4.trs(29.45,6.35,0.5,0,0,0,0.16,0.28,9.0),"#fbbf24",{em:"#f59e0b",emStr:1.0}); // Armory lintel glow
      // Steel ceiling rafters + Overhead black track-light rail with 5 glowing warm spotlight cans!
      for (const rz of [-5.5, 0.5, 6.5]) drawPrim(PRIM.box,M4.trs(43.5,9.3,rz,0,0,0,26.5,0.45,0.65),"#22262b",{met:0.8});
      drawPrim(PRIM.box,M4.trs(51.8,8.55,0.5,0,0,0,0.35,0.22,16.5),"#11161c",{met:0.88});
      for (let si=-2; si<=2; si++) {
        drawPrim(PRIM.cyl,M4.trs(51.8,8.18,0.5+si*3.6,0,0,0.38,0.55,0.68,0.55),"#1c2026",{met:0.85});
        drawPrim(PRIM.sphere,M4.trs(52.05,7.92,0.5+si*3.6,0,0,0,0.36,0.26,0.36),"#fde68a",{em:"#fbbf24",emStr:1.35});
      }
      // 3 PAIRS (6) WARM TAN PEGBOARD WEAPON DISPLAY PANELS mounted along East steel wall!
      const mountGun = (gx, gy, gz, style, col) => {
        // Detailed multi-part 3D silhouette mounted flush onto pegboard!
        if (style === "sniper") {
          drawPrim(PRIM.box,M4.trs(gx,gy,gz-1.05,0,0,0,0.14,0.36,0.95),"#22262b",{met:0.6}); // Stock
          drawPrim(PRIM.box,M4.trs(gx,gy+0.05,gz-0.1,0,0,0,0.16,0.28,1.15),"#334155",{met:0.8}); // Receiver
          drawPrim(PRIM.box,M4.trs(gx,gy+0.08,gz+1.05,0,0,0,0.08,0.10,1.45),"#111827",{met:0.9}); // Long barrel
          drawPrim(PRIM.cyl,M4.trs(gx,gy+0.28,gz-0.05,Math.PI/2,0,0,0.14,0.95,0.14),"#0f172a",{met:0.9}); // Scope
          drawPrim(PRIM.box,M4.trs(gx,gy-0.22,gz-0.15,0,0,0,0.12,0.32,0.24),"#475569",{met:0.8}); // Mag
        } else if (style === "rifle") {
          drawPrim(PRIM.box,M4.trs(gx,gy,gz-0.85,0,0,0,0.14,0.30,0.72),"#2b3138",{met:0.6}); // Stock
          drawPrim(PRIM.box,M4.trs(gx,gy+0.04,gz-0.05,0,0,0,0.16,0.30,0.95),"#1f2937",{met:0.8}); // Body
          drawPrim(PRIM.box,M4.trs(gx,gy+0.08,gz+0.78,0,0,0,0.09,0.11,0.85),"#0f172a",{met:0.9}); // Barrel
          drawPrim(PRIM.box,M4.trs(gx,gy-0.26,gz+0.12,0.2,0,0,0.11,0.44,0.20),"#334155",{met:0.8}); // Curved mag
          drawPrim(PRIM.box,M4.trs(gx,gy+0.24,gz+0.02,0,0,0,0.09,0.14,0.28),col,{em:col,emStr:0.8}); // Optic
        } else if (style === "shotgun") {
          drawPrim(PRIM.box,M4.trs(gx,gy-0.04,gz-0.90,0.18,0,0,0.14,0.26,0.82),"#5c3a21",{rough:0.55}); // Wood stock
          drawPrim(PRIM.box,M4.trs(gx,gy+0.06,gz-0.05,0,0,0,0.17,0.26,0.98),"#1e293b",{met:0.85}); // Receiver
          drawPrim(PRIM.box,M4.trs(gx,gy+0.12,gz+0.88,0,0,0,0.11,0.13,1.15),"#0f172a",{met:0.9}); // Twin barrel
          drawPrim(PRIM.box,M4.trs(gx,gy-0.06,gz+0.36,0,0,0,0.16,0.16,0.52),"#7c4a21",{rough:0.55}); // Pump forend
        } else {
          // Tactical Knife / Sidearm display!
          drawPrim(PRIM.box,M4.trs(gx,gy,gz-0.55,0,0,0,0.12,0.20,0.62),"#1f2937",{rough:0.6}); // Grip
          drawPrim(PRIM.box,M4.trs(gx,gy,gz-0.20,0,0,0,0.14,0.46,0.08),"#d4af37",{met:0.9}); // Crossguard
          drawPrim(PRIM.box,M4.trs(gx,gy,gz+0.42,0,0,0,0.06,0.22,1.18),"#dce6f2",{met:0.95}); // Blade
        }
      };
      const boardSpec = [
        [-5.2, 5.6, "knife",   "#e2e8f0"], [-5.2, 2.7, "rifle",   "#fbbf24"],
        [ 0.5, 5.6, "sniper",  "#67e8f9"], [ 0.5, 2.7, "rifle",   "#fbbf24"],
        [ 6.2, 5.6, "shotgun", "#34d399"], [ 6.2, 2.7, "shotgun", "#34d399"],
      ];
      for (const [bz, by, bst, bcol] of boardSpec) {
        drawPrim(PRIM.box,M4.trs(55.78,by,bz,0,0,0,0.16,2.25,4.8),"#5c4a38",{rough:0.7}); // Riveted brown frame
        drawPrim(PRIM.box,M4.trs(55.66,by,bz,0,0,0,0.10,1.95,4.45),"#a98d68",{rough:0.85}); // Warm tan pegboard!
        mountGun(55.44, by, bz, bst, bcol);
      }
      // Two heavy dark-steel A-frame floor weapon stands flanking the entrance!
      for (const sz of [-5.8, 6.8]) {
        drawPrim(PRIM.box,M4.trs(39.0,0.14,sz,0,0,0,2.8,0.22,1.6),"#1e242b",{met:0.85}); // Base runners
        for (const ox of [-0.9, 0.9]) drawPrim(PRIM.box,M4.trs(39.0+ox,1.25,sz,0,0,0,0.20,2.2,0.24),"#272d34",{met:0.85});
        drawPrim(PRIM.box,M4.trs(39.0,2.15,sz,0,0,0,2.4,0.22,0.34),"#11161c",{met:0.9}); // Heavy weapon resting cradle
        drawPrim(PRIM.cyl,M4.trs(39.0,2.38,sz,0,0,Math.PI/2,0.26,3.2,0.26),"#3f4b52",{met:0.88}); // Heavy launcher barrel
        drawPrim(PRIM.box,M4.trs(39.0,2.42,sz+0.18,0,0,0,1.2,0.28,0.22),"#fbbf24",{em:"#f59e0b",emStr:0.75});
      }
      // Detailed Industrial Gunsmith Workbench + Vice + Toolbox + Upgrade Console!
      drawPrim(PRIM.box,M4.trs(46.2,1.42,0.5,0,0,0,2.4,0.18,7.4),"#6b4f34",{rough:0.65}); // Butcher-block top
      drawPrim(PRIM.box,M4.trs(46.2,0.42,0.5,0,0,0,2.1,0.14,7.0),"#2b3138",{met:0.8}); // Lower steel shelf
      for (const lx of [-1.05, 1.05]) for (const lz of [-3.4, 3.4]) drawPrim(PRIM.box,M4.trs(46.2+lx,0.72,0.5+lz,0,0,0,0.20,1.42,0.20),"#1e242b",{met:0.88});
      drawPrim(PRIM.box,M4.trs(46.2,1.62,0.5,0,0,0,1.6,0.16,2.2),"#fbbf24",{em:"#fbbf24",emStr:0.95}); // Glowing gunsmith pad
      drawPrim(PRIM.box,M4.trs(46.2,1.76,-2.4,0,0,0,1.2,0.52,1.6),"#b91c1c",{met:0.65}); // Red steel toolbox!
      drawPrim(PRIM.box,M4.trs(46.2,1.74, 2.8,0,0,0,0.65,0.48,0.75),"#334155",{met:0.85}); // Steel vice
      // Tactical ammo crates with metal corner straps & brass latches
      for (const [cx, cz, cc] of [[36.5,-7.6,"#4d596b"],[36.5,8.6,"#3f5443"],[48.5,-8.0,"#4a5343"]]) {
        drawPrim(PRIM.box,M4.trs(cx,0.65,cz,0,0,0,2.4,1.3,1.8),cc,{met:0.6});
        drawPrim(PRIM.box,M4.trs(cx,1.34,cz,0,0,0,2.52,0.16,1.92),"#1e293b",{met:0.8});
        drawPrim(PRIM.box,M4.trs(cx,0.65,cz+0.92,0,0,0,0.68,0.24,0.08),"#d4af37",{met:0.9});
      }

      // FULLY ENCLOSED LUXURY EXECUTIVE CORNER OFFICE: CEO DARIO AMODEI (x=30..57, z=-42..-12)
      drawPrim(PRIM.box, M4.trs(43.5, 0.06, -27, 0,0,0, 27, 0.12, 30), "#7a593a", { rough:0.62 }); // Warm hardwood!
      drawPrim(PRIM.box, M4.trs(42, 0.14, -25.5, 0,0,0, 14.5, 0.04, 13.5), "#1e3a5f", { rough:0.88 }); // Executive navy rug
      drawPrim(PRIM.box, M4.trs(42, 0.15, -25.5, 0,0,0, 13.5, 0.04, 12.5), "#274a75", { rough:0.88 });
      drawPrim(PRIM.box, M4.trs(42, 0.16, -25.5, 0,0,0, 11.8, 0.04, 10.8), "#1f3d63", { rough:0.88 });
      // Solid cream plaster walls enclosing ALL 4 SIDES (South z=-12, East x=56.5, North z=-41.5, West x=30 w/ doorway z in [-23,-15]!)
      drawPrim(PRIM.box, M4.trs(43.5, 5.5, -41.5, 0,0,0, 27, 11.0, 0.8), "#ded2c0", { rough:0.78 }); // North wall
      drawPrim(PRIM.box, M4.trs(43.5, 5.5, -12.0, 0,0,0, 27, 11.0, 0.8), "#ded2c0", { rough:0.78 }); // South wall!
      drawPrim(PRIM.box, M4.trs(56.5, 5.5, -26.8, 0,0,0, 0.8, 11.0, 30), "#ded2c0", { rough:0.78 }); // East wall!
      drawPrim(PRIM.box, M4.trs(30, 5.5, -13.6, 0,0,0, 0.8, 11.0, 3.6), "#ded2c0", { rough:0.78 }); // West wall south jamb
      drawPrim(PRIM.box, M4.trs(30, 5.5, -32.2, 0,0,0, 0.8, 11.0, 18.8), "#ded2c0", { rough:0.78 }); // West wall north segment (behind glass!)
      drawPrim(PRIM.box, M4.trs(30, 8.6, -19.0, 0,0,0, 0.9, 4.8, 8.8), "#ded2c0", { rough:0.78 }); // Door header above open entrance
      // Warm walnut baseboard molding along interior walls
      drawPrim(PRIM.box, M4.trs(43.5, 0.25, -12.5, 0,0,0, 26.6, 0.5, 0.25), "#4a301e", { rough:0.5 });
      drawPrim(PRIM.box, M4.trs(56.0, 0.25, -26.8, 0,0,0, 0.25, 0.5, 29.4), "#4a301e", { rough:0.5 });
      // VERTICAL WALNUT SLAT accent wall behind Dario!
      for (let sx = 32; sx <= 54; sx += 1.6) {
        drawPrim(PRIM.box, M4.trs(sx, 5.5, -40.8, 0,0,0, 0.55, 10.6, 0.35), "#5c3d24", { rough:0.55 });
      }
      // FRAMED "I MISS OPENAI" SWEATER SHADOWBOX + BRASS PLAQUE behind CEO Dario!
      drawPrim(PRIM.box, M4.trs(42, 5.9, -40.35, 0,0,0, 5.4, 5.4, 0.34), "#fff", { tex:SIGN_TEX.miss_openai });
      drawPrim(PRIM.box, M4.trs(42, 2.8, -39.9, 0,0,0, 7.6, 1.4, 1.1), "#4a301e", { rough:0.5 }); // Sideboard credenza underneath!
      // Sleek glass viewing window mullions on upper West partition
      drawPrim(PRIM.box, M4.trs(29.52, 4.0, -32.2, 0,0,0, 0.14, 4.4, 16.0), "#93c5fd", { em:"#38bdf8", emStr:0.22, alpha:0.18 });
      for (const mz of [-40, -35.5, -31, -26.5]) drawPrim(PRIM.box, M4.trs(29.48, 4.0, mz, 0,0,0, 0.28, 4.6, 0.32), "#334155", { met:0.85 });
      // Warm glowing ceiling chandelier bars above Dario's desk
      for (const lx of [38, 46]) drawPrim(PRIM.box, M4.trs(lx, 10.6, -26, 0,0,0, 1.2, 0.24, 9.5), "#fef3c7", { em:"#fde68a", emStr:1.0 });
      // SCULPTED L-SHAPED EXECUTIVE WALNUT DESK (monitor shifted left so it never blocks Dario!)
      drawPrim(PRIM.box, M4.trs(42, 1.38, -23.0, 0,0,0, 6.8, 0.22, 2.3), "#4a301e", { rough:0.42 });
      drawPrim(PRIM.box, M4.trs(42, 1.50, -23.0, 0,0,0, 6.4, 0.05, 1.9), "#1f2937", { rough:0.7 });
      drawPrim(PRIM.box, M4.trs(39.4, 0.68, -23.0, 0,0,0, 1.4, 1.36, 2.1), "#3a2415", { rough:0.48 });
      drawPrim(PRIM.box, M4.trs(44.6, 0.68, -23.0, 0,0,0, 1.4, 1.36, 2.1), "#3a2415", { rough:0.48 });
      drawPrim(PRIM.box, M4.trs(44.8, 1.38, -25.2, 0,0,0, 2.0, 0.22, 3.8), "#4a301e", { rough:0.42 });
      drawPrim(PRIM.box, M4.trs(42, 0.92, -22.0, 0,0,0, 4.2, 0.92, 0.25), "#5c3d24", { rough:0.45 });
      drawPrim(PRIM.box, M4.trs(39.7, 1.95, -22.9, 0,-0.35,0, 1.55, 0.90, 0.10), "#0f172a", { met:0.75 }); // Shifted left!
      drawPrim(PRIM.box, M4.trs(39.7, 1.95, -22.98, 0,-0.35,0, 1.38, 0.74, 0.04), "#38bdf8", { em:"#38bdf8", emStr:0.95 });
      drawPrim(PRIM.box, M4.trs(43.5, 1.62, -23.1, 0,0.2,0, 1.15, 0.08, 0.85), "#cbd5e1", { met:0.85 }); // Flat laptop
      drawPrim(PRIM.cyl, M4.trs(38.9, 1.78, -23.4, 0,0,0, 0.18, 0.55, 0.18), "#d4af37", { met:0.88 });
      drawPrim(PRIM.cyl, M4.trs(38.9, 2.18, -23.4, 0,0,0, 0.78, 0.50, 0.78), "#fde68a", { em:"#fbbf24", emStr:1.15 });
      drawPrim(PRIM.cyl, M4.trs(44.5, 1.62, -22.4, 0,0,0, 0.24, 0.30, 0.24), "#f8fafc", { rough:0.3 });
      // High-back leather CEO chair behind desk
      drawPrim(PRIM.box, M4.trs(42, 0.85, -26.8, 0,0,0, 1.6, 0.28, 1.5), "#261812", { rough:0.55 });
      drawPrim(PRIM.box, M4.trs(42, 1.85, -27.5, 0,0,0, 1.6, 1.9, 0.32), "#261812", { rough:0.55 });
      // Visitor leather sofa + glass coffee table on East wall + 2 lush potted plants + stocked bookcase!
      drawPrim(PRIM.box, M4.trs(52.5, 0.60, -24.0, 0,0,0, 2.4, 0.75, 7.6), "#4b2c20", { rough:0.6 });
      drawPrim(PRIM.box, M4.trs(53.4, 1.35, -24.0, 0,0,0, 0.7, 1.35, 7.6), "#3b2218", { rough:0.6 });
      drawPrim(PRIM.box, M4.trs(49.2, 0.52, -24.0, 0,0,0, 1.8, 0.14, 3.8), "#93c5fd", { em:"#38bdf8", emStr:0.25, alpha:0.42 });
      for (const [plx, plz] of [[33.5, -38.5], [53.0, -37.5]]) {
        drawPrim(PRIM.cyl, M4.trs(plx, 0.8, plz, 0,0,0, 1.6, 1.6, 1.6), "#d6d3d1", { rough:0.6 });
        drawPrim(PRIM.sphere, M4.trs(plx, 2.6, plz, 0,0,0, 2.5, 2.9, 2.5), "#166534", { rough:0.85 });
      }
      drawPrim(PRIM.box, M4.trs(36.0, 2.6, -40.2, 0,0,0, 5.2, 5.2, 1.1), "#3e2718", { rough:0.5 });
      for (let sh = 0; sh < 4; sh++) {
        drawPrim(PRIM.box, M4.trs(36.0, 0.9+sh*1.15, -39.7, 0,0,0, 4.6, 0.14, 0.8), "#5c3d24", { rough:0.5 });
        for (let bi = 0; bi < 7; bi++) {
          const bc = ["#dc2626","#2563eb","#16a34a","#d97706","#7c3aed","#e2e8f0","#0891b2"][(bi+sh*2)%7];
          drawPrim(PRIM.box, M4.trs(34.2+bi*0.62, 1.28+sh*1.15, -39.65, 0,0,0, 0.40, 0.62+(bi%2)*0.14, 0.55), bc, { rough:0.7 });
        }
      }
      drawCustomModel("dario_amodei", 42, 0.16, -25.4, Math.atan2((game.mode==="dialogue"?42:p.x)-42, (game.mode==="dialogue"?-18:p.z)-(-25.4)), 1.40, 0, 0);

      // =========================================================================
      // ZONE E: COZY ENCLOSED JOE BIDEN BEDROOM (x=34..56, z=35..53)!
      // Warm cream plaster walls, wood floor, woven rug, full bedframe, headboard,
      // pillows, tucked blue blanket, nightstands, glowing lamp & ice cream!
      // =========================================================================
      drawPrim(PRIM.box, M4.trs(45, 0.05, 44, 0,0,0, 22, 0.10, 18), "#7a583b", { rough:0.7 }); // Warm hardwood floor
      drawPrim(PRIM.box, M4.trs(44, 0.11, 44, 0,0,0, 13.5, 0.04, 11.5), "#26466d", { rough:0.9 }); // Cozy woven navy rug
      // Warm cream bedroom walls (height 6.0m) with doorway on West side (x=34, z in [41,47])
      for (const [wx,wz,sx,sz] of [
        [45, 35, 22, 0.8],   // North wall
        [45, 53, 22, 0.8],   // South wall
        [34, 38, 0.8, 6.4],  // West wall north half
        [34, 50, 0.8, 6.4],  // West wall south half
        [56.2, 44, 0.8, 18], // East inner wall
      ]) {
        drawPrim(PRIM.box, M4.trs(wx, 3.0, wz, 0,0,0, sx, 6.0, sz), "#d4c3aa", { rough:0.8 });
        drawPrim(PRIM.box, M4.trs(wx, 0.25, wz, 0,0,0, sx+0.12, 0.5, sz+0.12), "#5c4028", { rough:0.6 }); // Wood baseboard
      }
      drawPrim(PRIM.box, M4.trs(34, 5.1, 44, 0,0,0, 0.9, 1.8, 6.6), "#d4c3aa", { rough:0.8 }); // Door header
      // Bedroom framed painting (real painted sunset ocean landscape!) + cozy warm ceiling lamp
      drawPrim(PRIM.box, M4.trs(55.6, 3.8, 44, 0,0,0, 0.22, 2.5, 4.8), "#3e2718", { rough:0.48 });
      drawPrim(PRIM.box, M4.trs(55.44, 4.15, 44, 0,0,0, 0.12, 1.2, 4.2), "#f59e0b", { em:"#fbbf24", emStr:0.25 }); // Sunset sky
      drawPrim(PRIM.box, M4.trs(55.44, 3.35, 44, 0,0,0, 0.12, 0.85, 4.2), "#1d4ed8", { rough:0.5 }); // Ocean
      drawPrim(PRIM.sphere, M4.trs(55.38, 4.05, 44.6, 0,0,0, 0.18, 0.62, 0.62), "#fef08a", { em:"#fde047", emStr:0.9 }); // Sun!
      drawPrim(PRIM.cyl, M4.trs(44, 6.0, 44, 0,0,0, 2.8, 0.25, 2.8), "#fef3c7", { em:"#fde68a", emStr:1.0 });
      // Full Handcrafted Queen Bed (center x=45.6, z=44, headboard against x=49.8!)
      drawPrim(PRIM.box, M4.trs(45.6, 0.34, 44, 0,0,0, 8.2, 0.48, 5.6), "#4b3220", { rough:0.5 }); // Bedframe base
      drawPrim(PRIM.box, M4.trs(49.9, 1.55, 44, 0,0,0, 0.55, 3.1, 6.0), "#3e2718", { rough:0.45 }); // Tall dark walnut headboard
      drawPrim(PRIM.box, M4.trs(49.55, 1.75, 44, 0,0,0, 0.24, 1.9, 5.1), "#7c6855", { rough:0.75 }); // Tufted cushion insert
      drawPrim(PRIM.box, M4.trs(41.4, 0.80, 44, 0,0,0, 0.4, 1.6, 5.8), "#3e2718", { rough:0.45 }); // Footboard
      // Crisp white mattress (top surface y = 1.04 EXACT!)
      drawPrim(PRIM.box, M4.trs(45.6, 0.80, 44, 0,0,0, 7.6, 0.48, 5.2), "#f1f5f9", { rough:0.85 });
      // Cozy sky-blue folded blanket draped across the lower end of the bed!
      drawPrim(PRIM.box, M4.trs(43.2, 1.08, 44, 0,0,0, 2.8, 0.16, 5.36), "#60a5fa", { rough:0.85 });
      drawPrim(PRIM.box, M4.trs(44.55, 1.09, 44, 0,0,0, 0.55, 0.20, 5.36), "#dbeafe", { rough:0.88 }); // Folded sheet cuff
      // Two fluffy white pillows against the headboard
      for (const pz of [42.8, 45.2]) {
        drawPrim(PRIM.sphere, M4.trs(48.3, 1.24, pz, 0,0,0, 1.55, 0.46, 2.05), "#ffffff", { rough:0.9 });
      }
      // Two matching wooden nightstands flanking bed + glowing warm lamp + mini ice cream bowl!
      for (const nz of [39.9, 48.1]) {
        drawPrim(PRIM.box, M4.trs(48.4, 0.65, nz, 0,0,0, 1.9, 1.3, 1.9), "#4b3220", { rough:0.5 });
        drawPrim(PRIM.box, M4.trs(47.42, 0.96, nz, 0,0,0, 0.14, 0.34, 1.5), "#5c3d24", { rough:0.5 }); // Top drawer face
        drawPrim(PRIM.box, M4.trs(47.42, 0.48, nz, 0,0,0, 0.14, 0.34, 1.5), "#5c3d24", { rough:0.5 }); // Bottom drawer face
        drawPrim(PRIM.sphere, M4.trs(47.30, 0.96, nz, 0,0,0, 0.16, 0.16, 0.16), "#d4af37", { met:0.9 }); // Brass knob
        drawPrim(PRIM.sphere, M4.trs(47.30, 0.48, nz, 0,0,0, 0.16, 0.16, 0.16), "#d4af37", { met:0.9 });
      }
      // Lamp on north nightstand (z=39.9)
      drawPrim(PRIM.cyl, M4.trs(48.4, 1.55, 39.9, 0,0,0, 0.28, 0.55, 0.28), "#d4af37", { met:0.8 });
      drawPrim(PRIM.cyl, M4.trs(48.4, 2.15, 39.9, 0,0,0, 1.05, 0.85, 1.05), "#fde68a", { em:"#fbbf24", emStr:1.1 });
      // Spare ice cream bowl on south nightstand (z=48.1)
      drawPrim(PRIM.cyl, M4.trs(48.4, 1.44, 48.1, 0,0,0, 0.65, 0.28, 0.65), "#e0f2fe", { rough:0.35 });
      drawPrim(PRIM.sphere, M4.trs(48.4, 1.66, 48.1, 0,0,0, 0.42, 0.36, 0.42), "#6ee7b7", { rough:0.7 }); // Mint chip scoop!
      // Detailed Cozy Armchair (seat cushion, armrests, wood legs, angled backrest!)
      drawPrim(PRIM.box, M4.trs(39.0, 0.52, 50.0, 0,0,0, 2.1, 0.48, 2.0), "#335c67", { rough:0.85 });
      drawPrim(PRIM.box, M4.trs(39.0, 0.82, 50.0, 0,0,0, 1.85, 0.24, 1.75), "#457b88", { rough:0.88 });
      drawPrim(PRIM.box, M4.trs(39.0, 1.28, 50.9, 0,0,0, 2.2, 1.35, 0.52), "#264653", { rough:0.85 });
      for (const sx of [-1.05, 1.05]) drawPrim(PRIM.box, M4.trs(39.0+sx, 0.88, 50.0, 0,0,0, 0.38, 0.68, 2.05), "#264653", { rough:0.85 });
      for (const lx of [-0.9, 0.9]) for (const lz of [-0.8, 0.8]) drawPrim(PRIM.cyl, M4.trs(39.0+lx, 0.16, 50.0+lz, 0,0,0, 0.18, 0.32, 0.18), "#3e2718", { rough:0.5 });
      // DETAILED CARVED WALNUT BOOKCASE (NO plain brown box anymore!)
      drawPrim(PRIM.box, M4.trs(44.5, 2.25, 35.85, 0,0,0, 5.4, 4.5, 0.26), "#2c1c12", { rough:0.55 }); // Dark recessed back panel
      drawPrim(PRIM.box, M4.trs(41.8, 2.25, 36.25, 0,0,0, 0.38, 4.5, 1.1), "#5c3d24", { rough:0.48 }); // Left carved stile
      drawPrim(PRIM.box, M4.trs(47.2, 2.25, 36.25, 0,0,0, 0.38, 4.5, 1.1), "#5c3d24", { rough:0.48 }); // Right carved stile
      drawPrim(PRIM.box, M4.trs(44.5, 4.62, 36.32, 0,0,0, 6.0, 0.32, 1.3), "#4a301e", { rough:0.45 }); // Crown molding
      drawPrim(PRIM.box, M4.trs(44.5, 0.18, 36.30, 0,0,0, 5.8, 0.36, 1.24), "#4a301e", { rough:0.48 }); // Plinth base
      for (let sh = 0; sh < 4; sh++) {
        const sy = 0.65 + sh * 0.98;
        drawPrim(PRIM.box, M4.trs(44.5, sy, 36.25, 0,0,0, 5.1, 0.14, 0.98), "#6e492c", { rough:0.5 });
        for (let bi = 0; bi < 7; bi++) {
          if (sh === 2 && bi === 5) { // Cute golden globe on shelf 3!
            drawPrim(PRIM.sphere, M4.trs(42.55+bi*0.64, sy+0.36, 36.28, 0,0,0, 0.44, 0.44, 0.44), "#2563eb", { met:0.35 });
            drawPrim(PRIM.cyl, M4.trs(42.55+bi*0.64, sy+0.12, 36.28, 0,0,0, 0.24, 0.14, 0.24), "#d4af37", { met:0.9 });
            continue;
          }
          const bc = ["#b91c1c","#1d4ed8","#15803d","#b45309","#6d28d9","#f1f5f9","#0f766e"][(bi+sh*3)%7];
          const bh = 0.50 + ((bi*3+sh)%3)*0.11;
          drawPrim(PRIM.box, M4.trs(42.55+bi*0.64, sy+0.07+bh*0.5, 36.26, 0,0,0, 0.34, bh, 0.58), bc, { rough:0.68 });
        }
      }
      // Ground Joe Biden FLUSH on mattress — sits upright when woken by [E] or bed-jump!
      if (game.trophies.has("JOE BIDEN SAVED") && MODELS.joe_biden_pj) {
        if (game.joeAwakeTimer > 0) {
          drawCustomModel("joe_biden_pj", 46.2, 1.04, 44.0, Math.atan2(p.x-46.2, p.z-44.0), 1.22, 0, 0, 0);
        } else {
          drawCustomModel("joe_biden_pj", 46.2, 1.32, 44.0, -Math.PI/2, 1.22, 0, 0, -Math.PI/2);
        }
      }

      // SOLDIERS & SECURITY GUARDS ON PATROL (Underground + Hangar!)
      if (MODELS.cfbi_agent) {
        const gpat = Math.sin(game.time * 0.85) * 20;
        drawCustomModel("cfbi_agent", -36, 0, gpat + 4, Math.PI*(Math.cos(game.time*0.85)>0?0:1), 1.22, 0, 0);
        drawCustomModel("cfbi_agent", -8.5, 0, 33, 0, 1.22, 0, 0);
        drawCustomModel("cfbi_agent",  8.5, 0, 33, 0, 1.22, 0, 0);
        drawCustomModel("cfbi_agent",  24,  0, -24, -Math.PI*0.5, 1.22, 0, 0);
        drawCustomModel("cfbi_agent", -16, 12, -74, 0, 1.25, 0, 0);
        drawCustomModel("cfbi_agent",  16, 12, -74, 0, 1.25, 0, 0);
      }

      // GRAND WALKABLE STAIRCASE (z = -22 -> -50, y = 0 -> 12, width 16m!)
      for (let st=0; st<22; st++) {
        const sy = (st + 0.5) * (12 / 22), sz = -22 - (st + 0.5) * (28 / 22);
        drawPrim(PRIM.box, M4.trs(0, sy - 0.35, sz, 0,0,0, 16.4, 0.7, 1.45), "#334155", { met:0.7 });
        drawPrim(PRIM.box, M4.trs(-8.0, sy + 0.1, sz, 0,0,0, 0.3, 0.18, 1.45), "#38bdf8", { em:"#38bdf8", emStr:1.05 });
        drawPrim(PRIM.box, M4.trs( 8.0, sy + 0.1, sz, 0,0,0, 0.3, 0.18, 1.45), "#38bdf8", { em:"#38bdf8", emStr:1.05 });
      }
      // Staircase side safety walls
      drawPrim(PRIM.box, M4.trs(-8.6, 6.0, -36, 0,0,0, 0.8, 12, 28), "#2c3f57", { met:0.5 });
      drawPrim(PRIM.box, M4.trs( 8.6, 6.0, -36, 0,0,0, 0.8, 12, 28), "#2c3f57", { met:0.5 });

      // =========================================================================
      // EXPANDED MILITARY HANGAR 01 (112m x 120m!) & EXTENDED RUNWAY TARMAC (220m x 208m!)
      // Inspired by industrial military aircraft hangar photo: bright brushed concrete
      // floor with yellow parking boxes, corrugated steel walls w/ red safety stripes,
      // exposed dark steel I-beam roof trusses, pendant bay lights & huge blast doors!
      // =========================================================================
      drawPrim(PRIM.box, M4.trs(0, 11.5, -154, 0,0,0, 224, 1.0, 212), "#fff", { tex:FLOOR_TEX.hangar, uvS:22 });
      // Distant smooth atmospheric sunset horizon & soft glowing sun way far out (z=-380)
      drawPrim(PRIM.box, M4.trs(0, 115, -390, 0,0,0, 960, 190, 2), "#7a95b3", { em:"#6a89ab", emStr:0.32 });
      drawPrim(PRIM.box, M4.trs(0, 38,  -385, 0,0,0, 960, 56, 2),  "#e8b48e", { em:"#e6a577", emStr:0.50 });
      drawPrim(PRIM.box, M4.trs(0, 16,  -382, 0,0,0, 960, 26, 2),  "#f28e5a", { em:"#ed7f48", emStr:0.60 });
      drawPrim(PRIM.cyl, M4.trs(-64, 44, -376, Math.PI/2, 0, 0, 44, 1.0, 44), "#ffe7b5", { em:"#ffc97a", emStr:0.55, alpha:0.25 });
      drawPrim(PRIM.cyl, M4.trs(-64, 44, -375, Math.PI/2, 0, 0, 26, 1.0, 26), "#fff3cf", { em:"#ffd285", emStr:0.85, alpha:0.45 });
      drawPrim(PRIM.cyl, M4.trs(-64, 44, -374, Math.PI/2, 0, 0, 15, 1.0, 15), "#fffdf2", { em:"#ffe7aa", emStr:1.25 });
      for (const [mx, mr, mh] of [[-230,98,44],[-105,92,38],[48,108,42],[200,96,50]]) {
        drawPrim(PRIM.sphere, M4.trs(mx, 10, -360, 0,0,0, mr*1.8, mh*2, 55), "#262b38", { rough:0.95 });
      }
      // Tall Area 51 Chain-Link / Mesh Security Fence enclosing extended airbase (x=+-108, z=-256..-48)!
      for (let fx=-108; fx<=108; fx+=18) {
        drawPrim(PRIM.cyl, M4.trs(fx, 18.0, -256, 0,0,0, 0.38, 12.0, 0.38), "#94a3b8", { met:0.8 });
        drawPrim(PRIM.box, M4.trs(fx+9, 17.5, -256, 0,0,0, 18.0, 9.6, 0.08), "#cbd5e1", { alpha:0.16 });
      }
      drawPrim(PRIM.box, M4.trs(0, 22.8, -256, 0,0,0, 218, 0.4, 0.4), "#94a3b8", { met:0.85 });
      for (const sideX of [-108, 108]) {
        for (let fz=-256; fz<=-50; fz+=18) {
          drawPrim(PRIM.cyl, M4.trs(sideX, 18.0, fz, 0,0,0, 0.38, 12.0, 0.38), "#94a3b8", { met:0.8 });
          drawPrim(PRIM.box, M4.trs(sideX, 17.5, fz+9, 0,0,0, 0.08, 9.6, 18.0), "#cbd5e1", { alpha:0.16 });
        }
        drawPrim(PRIM.box, M4.trs(sideX, 22.8, -153, 0,0,0, 0.4, 0.4, 208), "#94a3b8", { met:0.85 });
      }
      // 4 Area 51 Corner Guard Watchtowers!
      for (const [wx, wz] of [[-102,-248],[102,-248],[-102,-58],[102,-58]]) {
        drawPrim(PRIM.box, M4.trs(wx, 21.0, wz, 0,0,0, 4.2, 18.0, 4.2), "#3a4552", { met:0.65 });
        drawPrim(PRIM.box, M4.trs(wx, 31.2, wz, 0,0,0, 6.4, 3.2, 6.4), "#1e293b", { met:0.8 });
        drawPrim(PRIM.box, M4.trs(wx, 31.4, wz, 0,0,0, 6.6, 1.4, 6.6), "#fde68a", { em:"#fbbf24", emStr:0.45 });
      }
      // Elevator pad topside
      drawPrim(PRIM.box, M4.trs(-14, 12.14, -58, 0,0,0, 4.2, 0.28, 4.2), "#fbbf24", { em:"#fbbf24", emStr:0.95 });

      // Corrugated steel side walls (x=+-56, z=-50..-170) with vertical RED fire-safety stripes!
      for (const sx of [-56, 56]) {
        drawPrim(PRIM.box, M4.trs(sx, 23.0, -110, 0,0,0, 1.6, 22.0, 120), "#cfd6df", { met:0.45, rough:0.55 });
        drawPrim(PRIM.box, M4.trs(sx + (sx<0?0.9:-0.9), 13.0, -110, 0,0,0, 0.25, 2.0, 120), "#475569", { met:0.7 });
        for (const sz of [-72, -108, -144]) {
          drawPrim(PRIM.box, M4.trs(sx + (sx<0?0.92:-0.92), 23.0, sz, 0,0,0, 0.2, 21.8, 2.2), "#b91c1c", { rough:0.6 }); // Red fire stripe!
          drawPrim(PRIM.box, M4.trs(sx + (sx<0?1.02:-1.02), 14.5, sz+4.5, 0,0,0, 0.25, 5.0, 2.4), "#e2e8f0", { met:0.6 }); // Crew door
          drawPrim(PRIM.box, M4.trs(sx + (sx<0?1.12:-1.12), 17.5, sz+4.5, 0,0,0, 0.14, 0.5, 1.3), "#22c55e", { em:"#22c55e", emStr:1.1 }); // Exit sign!
        }
      }
      // Enclosed bright corrugated steel roof deck above entire hangar (x=-56..+56, z=-50..-170)!
      drawPrim(PRIM.box, M4.trs(0, 34.4, -110, 0,0,0, 114, 1.2, 122), "#dde3ea", { met:0.5, rough:0.55 });
      // 7 Dark Steel I-Beam Roof Trusses + hanging industrial pendant bay lights!
      for (const hz of [-54, -73, -92, -111, -130, -149, -168]) {
        drawPrim(PRIM.box, M4.trs(-54.8, 23.0, hz, 0,0,0, 2.2, 22, 2.2), "#1e293b", { met:0.85 });
        drawPrim(PRIM.box, M4.trs( 54.8, 23.0, hz, 0,0,0, 2.2, 22, 2.2), "#1e293b", { met:0.85 });
        drawPrim(PRIM.box, M4.trs(0, 33.0, hz, 0,0,0, 112, 1.8, 2.2), "#1b2430", { met:0.88 });
        for (const lx of [-38, -19, 0, 19, 38]) {
          drawPrim(PRIM.cyl, M4.trs(lx, 31.6, hz, 0,0,0, 0.25, 1.6, 0.25), "#334155", { met:0.8 });
          drawPrim(PRIM.cyl, M4.trs(lx, 30.7, hz, 0,0,0, 2.1, 0.75, 2.1), "#e2e8f0", { met:0.75 });
          drawPrim(PRIM.sphere, M4.trs(lx, 30.25, hz, 0,0,0, 1.5, 0.5, 1.5), "#ffffff", { em:"#f0f9ff", emStr:1.55 }); // Glowing bay lamp!
        }
      }
      // Huge Open Multi-Panel Sliding Hangar Blast Doors framing the North Exit (z=-170)!
      for (const dx of [-42, 42]) {
        drawPrim(PRIM.box, M4.trs(dx, 22.8, -170, 0,0,0, 28, 21.6, 1.8), "#b6c0cc", { met:0.72, rough:0.48 });
        drawPrim(PRIM.box, M4.trs(dx, 13.0, -169.0, 0,0,0, 27.6, 1.6, 0.22), "#f59e0b", { rough:0.55 }); // Hazard base stripe
      }
      drawPrim(PRIM.box, M4.trs(0, 37.8, -53.2, 0,0,0, 26, 9.0, 0.7), "#fff", { tex:SIGN_TEX.hangar_01 });
      // Flight Departure Ops Board mounted cleanly on West hangar wall!
      drawPrim(PRIM.box, M4.trs(-54.8, 20.5, -84, 0, Math.PI/2, 0, 22.0, 8.8, 0.4), "#fff", { tex:SIGN_TEX.departure_board });
      // Military hangar props: red tool chests, spare turbofan, cargo pallets & yellow bollards!
      drawPrim(PRIM.box, M4.trs(-42, 13.2, -74, 0,0,0, 3.6, 2.4, 5.8), "#b91c1c", { met:0.65 });
      drawPrim(PRIM.cyl, M4.trs(-40, 14.0, -104, Math.PI/2, 0, 0, 3.6, 5.6, 3.6), "#cbd5e1", { met:0.88 });
      drawPrim(PRIM.box, M4.trs(44, 13.4, -124, 0,0,0, 5.2, 2.8, 8.0), "#64748b", { met:0.55 });
      drawPrim(PRIM.box, M4.trs(44, 14.9, -124, 0,0,0, 5.4, 0.3, 8.2), "#eab308", { rough:0.55 });
      for (const bx of [-27, 27]) for (const bz of [-166, -152]) drawPrim(PRIM.cyl, M4.trs(bx, 12.9, bz, 0,0,0, 0.55, 1.8, 0.55), "#facc15", { rough:0.5 });
      // Safety stairwell railings on Hangar deck beside open ramp (x=+-9, z=-50..-34)
      for (const rx of [-9.2, 9.2]) drawPrim(PRIM.box, M4.trs(rx, 13.0, -48, 0,0,0, 0.3, 2.0, 8.0), "#fbbf24", { em:"#fbbf24", emStr:0.5 });
      // Bold painted yellow center parking box + runway lights leading straight out past blast doors!
      for (const rz of [-82, -118]) drawPrim(PRIM.box, M4.trs(0, 12.06, rz, 0,0,0, 26, 0.08, 0.7), "#facc15", { rough:0.5 });
      for (const rx of [-13, 13]) drawPrim(PRIM.box, M4.trs(rx, 12.06, -100, 0,0,0, 0.7, 0.08, 36), "#facc15", { rough:0.5 });
      for (let rz=-64; rz>=-248; rz-=11) {
        drawPrim(PRIM.box, M4.trs(-14, 12.10, rz, 0,0,0, 0.7, 0.18, 2.4), "#38bdf8", { em:"#38bdf8", emStr:1.25 });
        drawPrim(PRIM.box, M4.trs( 14, 12.10, rz, 0,0,0, 0.7, 0.18, 2.4), "#38bdf8", { em:"#38bdf8", emStr:1.25 });
        if (rz < -120) drawPrim(PRIM.box, M4.trs(0, 12.06, rz, 0,0,0, 0.8, 0.10, 4.2), "#fbbf24", { em:"#fbbf24", emStr:0.8 });
      }
      // Hero Parked Gulfstream G650 Luxury Private Jet centered inside Military Hangar 01!
      if (MODELS.luxury_jet) {
        drawCustomModel("luxury_jet", 0, 12.0, -100, Math.PI, 2.35, 0, 0);
        drawPrim(PRIM.torus, M4.trs(0, 12.16, -98, Math.PI/2, 0, game.time*1.5, 10.6, 10.6, 0.9), "#fbbf24", { em:"#fbbf24", emStr:0.85 });
        drawCustomModel("luxury_jet", -72, 12.0, -196, Math.PI - 0.55, 2.05, 0, 0);
      } else {
        drawPrim(PRIM.box, M4.trs(0, 14.0, -100, 0,0,0, 2.8, 1.5, 9.6), "#cbd5e1", { met:0.9 });
      }
      // Sikorsky CH-53E Super Stallion — CLEAR open helipad out on the extended tarmac (64, 12, -206)!
      if (game.completed.has(5)) {
        drawPrim(PRIM.torus, M4.trs(64, 12.15, -206, Math.PI/2, 0, 0, 13.5, 13.5, 1.0), "#76e63c", { em:"#76e63c", emStr:0.9 });
        drawCH53E(64, 12.0, -206, -0.45, 1.85, true);
      }
      // Air Traffic Control Tower (42m tall!) + Dual Radomes + Fuel Truck clear of Hangar 01
      drawPrim(PRIM.box, M4.trs(82, 30, -138, 0,0,0, 7.6, 36, 7.6), "#3a4c61", { met:0.5 });
      drawPrim(PRIM.cyl, M4.trs(82, 49.5, -138, 0,0,0, 14.5, 5.2, 14.5), "#38bdf8", { em:"#38bdf8", emStr:0.65 });
      drawPrim(PRIM.cyl, M4.trs(82, 52.8, -138, 0,0,0, 16.0, 1.6, 16.0), "#1e293b", { met:0.8 });
      drawPrim(PRIM.box, M4.trs(82, 56.2, -138, 0, game.time*1.6, 0, 9.2, 1.0, 0.7), "#fbbf24", { em:"#fbbf24", emStr:1.1 });
      drawPrim(PRIM.sphere, M4.trs(82, 58.6, -138, 0,0,0, 2.0, 2.0, 2.0), "#f43f5e", { em:"#f43f5e", emStr:Math.sin(game.time*5)>0?1.6:0.2 });
      drawPrim(PRIM.sphere, M4.trs(-82, 17, -214, 0,0,0, 11.5, 11.5, 11.5), "#e2e8f0", { rough:0.62 });
      drawPrim(PRIM.sphere, M4.trs(-82, 15.2, -148, 0,0,0, 8.2, 8.2, 8.2), "#cbd5e1", { rough:0.65 });
      drawPrim(PRIM.cyl, M4.trs(34, 13.8, -88, Math.PI/2, 0, 0, 2.2, 6.2, 2.2), "#e2e8f0", { met:0.7 });
      drawPrim(PRIM.box, M4.trs(34, 13.6, -83.8, 0,0,0, 2.4, 2.2, 2.4), "#f59e0b", { rough:0.5 });

      updateHUD();
      return;
    }

    // CINEMATIC JET TAKEOFF & SUNSET CRUISE CUTSCENE before Sky Transit mini-game!
    if (game.mode === "jet_takeoff") {
      const tk = game.takeoff, u = clamp(tk.t / tk.duration, 0, 1);
      gl.clearColor(0.56, 0.68, 0.82, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      let jx = 0, jy = 12, jz = -100, pitch = 0, cam = [20, 17, -86], tgt = [0, 14, -108];
      if (u < 0.56) {
        // Phase 1: Runway acceleration & liftoff past Area 51 fence!
        const k = u / 0.56;
        jz = -100 - k * k * 145;
        jy = 12 + Math.max(0, (k - 0.35) / 0.65) ** 1.6 * 42;
        pitch = Math.max(0, (k - 0.3) * 0.42);
        cam = [24, 18 + (jy - 12)*0.3, -72 - k * 75];
        tgt = [0, jy + 3, jz - 8];
      } else {
        // Phase 2: Gorgeous sunset side-profile cruise above clouds!
        const k = (u - 0.56) / 0.44;
        jz = -230 - k * 90; jy = 62 + k * 8; pitch = 0.08;
        cam = [22, jy + 1.5, jz + 10];
        tgt = [0, jy + 1.0, jz];
        document.getElementById("skyHud").textContent = "✈ AIRBORNE — TAKING CONTROL IN 1s…";
      }
      curVP = M4.mul(M4.persp(0.92, w/h, 0.2, 520), M4.lookAt(cam, tgt, [0,1,0]));
      gl.uniform3f(L.uCam, ...cam); gl.uniform3f(L.uAmb, 0.64, 0.58, 0.56); gl.uniform3f(L.uFog, 0.88, 0.72, 0.58); gl.uniform1f(L.uFogD, 0.0022);
      // Runway & sunset sky horizon
      drawPrim(PRIM.box, M4.trs(0, 11.5, -140, 0,0,0, 220, 1, 280), "#27303c", { rough:0.8 });
      drawPrim(PRIM.box, M4.trs(0, 90, -420, 0,0,0, 900, 160, 2), "#8ea9c4", { em:"#7798ba", emStr:0.45 });
      drawPrim(PRIM.box, M4.trs(0, 28, -415, 0,0,0, 900, 58, 2), "#f4bc90", { em:"#f3bc8a", emStr:0.65 });
      drawPrim(PRIM.cyl, M4.trs(-50, 46, -408, Math.PI/2, 0, 0, 36, 1, 36), "#fff3cf", { em:"#ffd285", emStr:0.95 });
      if (MODELS.luxury_jet) drawCustomModel("luxury_jet", jx, jy, jz, Math.PI, 2.3, 0, 0, pitch, u>0.56?0.12:0);
      return;
    }

    if (game.mode === "skydive") {
      const sd = game.skydive;
      gl.clearColor(0.08,0.12,0.24,1); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      const cam = [sd.x, sd.alt + 4, sd.z + 10];
      curVP = M4.mul(M4.persp(1.12, w/h, 0.2, 260), M4.lookAt(cam, [sd.x, Math.max(0, sd.alt - 24), sd.z], [0,1,0]));
      gl.uniform3f(L.uCam,...cam); gl.uniform3f(L.uAmb,0.52,0.56,0.68); gl.uniform3f(L.uFog,0.12,0.16,0.30); gl.uniform1f(L.uFogD,0.0055);
      // City ground far below
      drawPrim(PRIM.box, M4.trs(0,-0.5,0,0,0,0,90,1,90),"#fff",{tex:FLOOR_TEX.taiwan,uvS:10});
      // Giant glowing emerald PILE OF RTX-6090 GPUs at target landing spot (0,0,0)!
      drawPrim(PRIM.torus, M4.trs(0, 0.3, 0, Math.PI/2, 0, game.time*2.2, 6.8, 6.8, 1.5), "#76e63c", { em:"#76e63c", emStr:1.25 });
      for (let i=0; i<16; i++) {
        const a = (i/16)*Math.PI*2, r = (i<8?2.6:4.6);
        drawPrim(PRIM.box, M4.trs(Math.cos(a)*r, (i<8?1.4:0.6), Math.sin(a)*r, 0, a, 0.15, 2.8, 0.7, 1.4), "#1c222b", { em:"#76e63c", emStr:0.55 });
      }
      // 3 Golden Hoops to fly through!
      for (const h of sd.hoops) if (!h.hit) {
        drawPrim(PRIM.torus, M4.trs(h.x, h.y, h.z, Math.PI/2, 0, game.time*2.5, h.r, h.r, 1.4), "#fbbf24", { em:"#fbbf24", emStr:1.5 });
      }
      // Passing streaks/clouds
      for (let i=0; i<12; i++) drawPrim(PRIM.sphere, M4.trs(Math.sin(i*2.1)*22, ((sd.alt+i*11)%130), Math.cos(i*1.7)*22, 0,0,0, 7,1.4,4), "#dbeafe", { rough:0.9 });
      updateHUD();
      return;
    }

    if (isSky) {
      // Golden-hour sunset sky inspired by the Gulfstream G650 reference photo!
      gl.clearColor(0.56,0.68,0.82,1); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      const bank = game.sky.bank || 0;
      const cam=[p.x,p.y+sh,p.z];
      const upVec=[Math.sin(bank), Math.cos(bank), 0];
      curVP=M4.mul(M4.persp(fov,w/h,0.2,360),M4.lookAt(cam,[p.x,p.y-0.5,-55],upVec));
      gl.uniform3f(L.uCam,...cam); gl.uniform3f(L.uAmb,0.64,0.58,0.56); gl.uniform3f(L.uFog,0.88,0.72,0.58); gl.uniform1f(L.uFogD,0.0028);

      // Layered sunset horizon gradient dome far ahead (zenith blue -> peach -> warm amber)
      drawPrim(PRIM.box,M4.trs(0, 72,-220,0,0,0,540,95,2),"#8ea9c4",{em:"#7798ba",emStr:0.45});
      drawPrim(PRIM.box,M4.trs(0, 22,-216,0,0,0,540,46,2),"#f6d4b2",{em:"#f3bc8a",emStr:0.65});
      drawPrim(PRIM.box,M4.trs(0, -8,-212,0,0,0,540,34,2),"#f29b66",{em:"#ee874f",emStr:0.75});
      drawPrim(PRIM.sphere,M4.trs(-48, 4,-204,0,0,0,36,36,12),"#fff4d6",{em:"#ffd184",emStr:1.35});

      // Distant forested mountain ridges gliding far beneath the flight path!
      drawPrim(PRIM.box,M4.trs(0,-40,-100,0,0,0,460,4,340),"#1d2d35",{rough:0.95});
      for (let mi=-4; mi<=4; mi++) {
        const mx = mi*44 + Math.sin(game.time*0.08+mi)*10;
        const mz = -165 - Math.abs(mi)*6;
        const mh = 26 + ((mi*17)%16+16)%16;
        drawPrim(PRIM.sphere,M4.trs(mx,-26,mz,0,0,0,62,mh*2,38),"#1f303a",{rough:0.95});
      }
      // Sunlit multi-puff volumetric cloud clusters!
      for(const c of game.sky.clouds) {
        drawPrim(PRIM.sphere,M4.trs(c.x, c.y, c.z, 0,0,0, c.s*2.1, c.s*0.72, c.s*1.2),"#f8e5d4",{rough:0.9,em:"#f5be95",emStr:0.20});
        drawPrim(PRIM.sphere,M4.trs(c.x-c.s*0.7, c.y-c.s*0.18, c.z+c.s*0.2, 0,0,0, c.s*1.4, c.s*0.58, c.s*1.0),"#dce2eb",{rough:0.92});
        drawPrim(PRIM.sphere,M4.trs(c.x+c.s*0.75, c.y+c.s*0.10, c.z-c.s*0.2, 0,0,0, c.s*1.3, c.s*0.62, c.s*0.95),"#fff1e3",{rough:0.9});
      }
      // Speed-line wind streaks rushing past!
      for(const st of game.sky.streaks) {
        drawPrim(PRIM.box,M4.trs(st.x,st.y,st.z,0,0,0,0.08,0.08,st.len),"#fff5e4",{em:"#fde68a",emStr:0.85,alpha:0.45});
      }
      // Multi-layer glowing Boost Gates (gold outer + cyan spinning inner chevron ring!)
      for(const r of game.sky.rings) if(!r.hit) {
        drawPrim(PRIM.torus,M4.trs(r.x,r.y,r.z,0,0,game.time*1.6,3.4,3.4,3.4),"#fbbf24",{em:"#fbbf24",emStr:1.2});
        drawPrim(PRIM.torus,M4.trs(r.x,r.y,r.z,0,0,-game.time*3.2,2.55,2.55,1.6),"#38bdf8",{em:"#38bdf8",emStr:1.15,alpha:0.65});
      }
      // Sleek AI Interceptor Fighter Drones (swept wings + visor + twin glowing thrusters!)
      for(const dr of game.sky.drones){
        const fl=dr.flash>0?0.85:0, rxTilt=Math.sin(game.time*4+dr.sway)*0.22;
        drawPrim(PRIM.box,M4.trs(dr.x,dr.y,dr.z,0,0,rxTilt,1.15,0.45,2.5),"#1b2636",{met:0.88,flash:fl});
        drawPrim(PRIM.box,M4.trs(dr.x,dr.y,dr.z-0.1,0,0,rxTilt,4.0,0.14,1.05),"#2c3e54",{met:0.88,flash:fl});
        drawPrim(PRIM.box,M4.trs(dr.x,dr.y+0.26,dr.z+0.55,0,0,rxTilt,0.62,0.28,0.95),"#f43f5e",{em:"#f43f5e",emStr:1.3,flash:fl});
        drawPrim(PRIM.sphere,M4.trs(dr.x-0.55,dr.y,dr.z-1.25,0,0,0,0.34,0.34,0.65),"#38bdf8",{em:"#38bdf8",emStr:1.35});
        drawPrim(PRIM.sphere,M4.trs(dr.x+0.55,dr.y,dr.z-1.25,0,0,0,0.34,0.34,0.65),"#38bdf8",{em:"#38bdf8",emStr:1.35});
      }
      // First-Person Luxury Gulfstream Jet Wingtips & Sleek Glare-Shield Framing!
      const jx = p.x, jy = p.y;
      drawPrim(PRIM.box,M4.trs(jx, jy-2.2, -3.8, 0,0,bank*1.8, 5.2, 0.35, 1.4),"#0f1b2b",{met:0.75});
      drawPrim(PRIM.box,M4.trs(jx-3.6, jy-1.35, -5.2, 0.08, -0.32, bank*2.0+0.06, 4.6, 0.14, 1.6),"#dce3eb",{met:0.78});
      drawPrim(PRIM.box,M4.trs(jx+3.6, jy-1.35, -5.2, 0.08,  0.32, bank*2.0-0.06, 4.6, 0.14, 1.6),"#dce3eb",{met:0.78});
      drawPrim(PRIM.box,M4.trs(jx-5.8, jy-0.85, -5.8, 0, -0.32, bank*2.0+0.25, 0.18, 1.25, 0.65),"#e8edf2",{met:0.78});
      drawPrim(PRIM.box,M4.trs(jx+5.8, jy-0.85, -5.8, 0,  0.32, bank*2.0-0.25, 0.18, 1.25, 0.65),"#e8edf2",{met:0.78});
      drawPrim(PRIM.sphere,M4.trs(jx-5.9, jy-0.25, -5.8, 0,0,0, 0.18,0.18,0.18),"#ff3b4d",{em:"#ff3b4d",emStr:1.5});
      drawPrim(PRIM.sphere,M4.trs(jx+5.9, jy-0.25, -5.8, 0,0,0, 0.18,0.18,0.18),"#22e56b",{em:"#22e56b",emStr:1.5});
    } else {
      let cam=[p.x+sh, p.y+p.eyeH+(p.onGround?Math.sin(p.bobT)*0.055:0), p.z], d=getAimDir();
      let lookTgt = [cam[0]+d[0], cam[1]+d[1], cam[2]+d[2]];
      if (game.mode === "zuck_transform" && game.boss) {
        const zc = game.zuckCine, u = clamp(zc.t / zc.duration, 0, 1), b = game.boss;
        // Sweep across front hemisphere so camera stays cleanly INSIDE the Cyber-Dome arena!
        const orbAng = Math.sin(u * Math.PI * 1.35) * 0.92;
        const dist = 16 + u * 22;
        cam = [clamp(b.x + Math.sin(orbAng) * dist, -lv.halfW+4, lv.halfW-4), 4.2 + u * 10.5, clamp(b.z + Math.cos(orbAng) * dist, -lv.halfL+4, lv.door3Z-4)];
        lookTgt = [b.x, zc.swapped ? 3.5 + u * 6.5 : 3.2, b.z];
      }
      curVP=M4.mul(M4.persp(game.mode==="zuck_transform"?0.92:fov,w/h,0.2,420),M4.lookAt(cam,lookTgt,[0,1,0]));
      gl.uniform3f(L.uCam,...cam); gl.uniform3f(L.uAmb,...lv.ambient); gl.uniform3f(L.uFog,...fog); gl.uniform1f(L.uFogD,lv.fogDensity);
      const W=lv.halfW, Ln=lv.halfL;
      drawPrim(PRIM.box,M4.trs(0,-0.5,0,0,0,0,W*2,1.0,Ln*2),"#fff",{tex:FLOOR_TEX[lv.floorType],uvS:10});
      const wh=6.8;
      for(const [wx,wz,sx,sz] of [[0,-Ln,W*2,1.2],[0,Ln,W*2,1.2],[-W,0,1.2,Ln*2],[W,0,1.2,Ln*2]]){
        drawPrim(PRIM.box,M4.trs(wx,wh*0.5,wz,0,0,0,sx,wh,sz),lv.wallColor,{rough:0.72});
        drawPrim(PRIM.box,M4.trs(wx,wh+0.15,wz,0,0,0,sx+0.1,0.3,sz+0.1),lv.accentColor,{em:lv.accentColor,emStr:0.75});
      }
      // White House Sector 2 uses realistic wrought-iron gate (z=74) & open glass doors (z=12) instead of dark blast slabs!
      if (lv.floorType === "whitehouse") {
        if (!game.door1Open) {
          for (let bx = -11; bx <= 11; bx += 2.2) drawPrim(PRIM.cyl, M4.trs(bx, 2.2, lv.door1Z, 0,0,0, 0.18, 4.4, 0.18), "#111827", { met:0.85 });
          drawPrim(PRIM.box, M4.trs(0, 4.4, lv.door1Z, 0,0,0, 24, 0.35, 0.35), "#fbbf24", { em:"#fbbf24", emStr:0.9 });
        }
        if (!game.door2Open) {
          drawPrim(PRIM.box, M4.trs(0, 3.6, lv.door2Z, 0,0,0, 14, 7.2, 0.35), "#bae6fd", { em:"#38bdf8", emStr:0.45, alpha:0.25 });
          drawPrim(PRIM.box, M4.trs(0, 7.2, lv.door2Z, 0,0,0, 14.6, 0.45, 0.5), "#fbbf24", { em:"#fbbf24", emStr:0.85 });
        }
      } else {
        if(!game.door1Open){drawPrim(PRIM.box,M4.trs(0,4.0,lv.door1Z,0,0,0,W*2-1,8,1.2),"#1c2532",{met:0.85});drawPrim(PRIM.box,M4.trs(0,4.0,lv.door1Z+0.65,0,0,0,W*1.6,0.45,0.2),"#38bdf8",{em:"#38bdf8",emStr:1.2});}
        if(!game.door2Open){drawPrim(PRIM.box,M4.trs(0,4.0,lv.door2Z,0,0,0,W*2-1,8,1.2),"#1c2532",{met:0.85});drawPrim(PRIM.box,M4.trs(0,4.0,lv.door2Z+0.65,0,0,0,W*1.6,0.45,0.2),"#fbbf24",{em:"#fbbf24",emStr:1.2});}
      }
      if (!game.door3Open) {
        if (lv.floorType === "whitehouse") {
          // Grand White & Gold Oval Office Double Doors (NO sci-fi dark slab!)
          drawPrim(PRIM.box,M4.trs(0,4.2,lv.door3Z,0,0,0,18,8.4,1.0),"#f5f1e8",{rough:0.5});
          drawPrim(PRIM.box,M4.trs(-3.5,4.0,lv.door3Z+0.55,0,0,0,5.2,7.2,0.18),"#e5b842",{met:0.85});
          drawPrim(PRIM.box,M4.trs( 3.5,4.0,lv.door3Z+0.55,0,0,0,5.2,7.2,0.18),"#e5b842",{met:0.85});
          drawPrim(PRIM.box,M4.trs(0,4.2,lv.door3Z+0.58,0,0,0,0.4,8.0,0.22),"#5c3a21",{rough:0.5});
        } else {
          drawPrim(PRIM.box,M4.trs(0,4.0,lv.door3Z,0,0,0,W*2-1,8,1.2),"#1c2532",{met:0.85});
          drawPrim(PRIM.box,M4.trs(0,4.0,lv.door3Z+0.65,0,0,0,W*1.6,0.45,0.2),"#f43f5e",{em:"#f43f5e",emStr:1.2});
        }
      }
      for(const pr of game.props){const m=pr.kind==="cyl"?PRIM.cyl:(pr.kind==="sphere"?PRIM.sphere:(pr.kind==="torus"?PRIM.torus:PRIM.box));drawPrim(m,M4.trs(pr.x,pr.y,pr.z,pr.kind==="torus"?Math.PI/2:0,pr.spin?game.time*0.7:0,0,pr.w,pr.h,pr.d),pr.col,{tex:pr.tex,met:pr.met||0.2,rough:pr.rough??0.55,em:pr.em,emStr:pr.emStr||0.85,alpha:pr.alpha??1.0});}
      for(const af of game.ambientFlyers){const x=Math.cos(af.ang)*af.r,z=Math.sin(af.ang)*af.r-14,yaw=-af.ang;if(af.kind==="tesla"){drawPrim(PRIM.box,M4.trs(x,af.y,z,0,yaw,0,2.0,0.68,4.0),"#e2e8f0",{met:0.9});drawPrim(PRIM.box,M4.trs(x,af.y-0.42,z,0,yaw,0,1.4,0.16,2.2),"#22d3ee",{em:"#22d3ee",emStr:1.1});}else{drawPrim(PRIM.cyl,M4.trs(x,af.y,z,0,game.time*2,0,4.4,0.5,4.4),"#94a3b8",{met:0.9});drawPrim(PRIM.sphere,M4.trs(x,af.y+0.55,z,0,0,0,1.9,1.0,1.9),"#22d3ee",{em:"#22d3ee",emStr:0.9});}}
      for(const ob of [...game.zone1Nodes,...game.zone2Nodes,...game.zone3Nodes]) if(!ob.done){const bob=Math.sin(game.time*4+ob.x)*0.2;drawPrim(PRIM.sphere,M4.trs(ob.x,ob.y+bob,ob.z,0,0,0,ob.r*1.1,ob.r*1.1,ob.r*1.1),ob.col,{em:ob.col,emStr:1.3});drawPrim(PRIM.torus,M4.trs(ob.x,ob.y+bob,ob.z,0,game.time*2.2,0,ob.r*0.95,ob.r*0.95,ob.r*0.95),"#fff",{em:ob.col,emStr:1.0});}
      if(game.biden) drawBidenChandelier();
    // PALACE-GRADE WHITE HOUSE INTERIOR (Cross Hall, West/East Wings, Oval Office!)
    if (lv.floorType === "whitehouse") {
      // Enclosed bright cream-ivory coffered ceiling over Zones 3 & 4 (NO outdoor blue sky inside!)
      drawPrim(PRIM.box, M4.trs(0, 11.4, -64, 0,0,0, lv.halfW*2, 0.8, 152), "#efeae0", { rough:0.8 });
      for (let gz = -112; gz <= 4; gz += 24) {
        // Tiered crystal-and-gold chandeliers hanging from the Cross Hall ceiling!
        drawPrim(PRIM.cyl, M4.trs(0, 10.6, gz, 0,0,0, 0.16, 1.4, 0.16), "#d4af37", { met:0.9 });
        drawPrim(PRIM.torus, M4.trs(0, 9.7, gz, Math.PI/2, 0, 0, 2.2, 2.2, 0.7), "#fbbf24", { met:0.9, em:"#fef08a", emStr:0.85 });
        drawPrim(PRIM.torus, M4.trs(0, 9.2, gz, Math.PI/2, 0, 0, 1.3, 1.3, 0.5), "#fef9c3", { em:"#fde68a", emStr:1.1 });
      }
      // Gold border stripes flanking the royal crimson Cross Hall carpet!
      drawPrim(PRIM.box, M4.trs(-4.65, 0.05, -56, 0,0,0, 0.35, 0.08, 138), "#d4af37", { met:0.85 });
      drawPrim(PRIM.box, M4.trs( 4.65, 0.05, -56, 0,0,0, 0.35, 0.08, 138), "#d4af37", { met:0.85 });
      // Gilt framed Presidential portraits & red velvet gilt benches along Cross Hall walls!
      for (const [px, pz, pc] of [[-21.2, -38, "#2c3e50"], [-21.2, -48, "#4a2c1a"], [21.2, -38, "#1d3557"], [21.2, -48, "#5c341d"]]) {
        drawPrim(PRIM.box, M4.trs(px, 4.4, pz, 0,0,0, 0.25, 3.8, 2.8), "#d4af37", { met:0.88 });
        drawPrim(PRIM.box, M4.trs(px+(px<0?0.1: -0.1), 4.4, pz, 0,0,0, 0.14, 3.1, 2.1), pc, { rough:0.65 });
        drawPrim(PRIM.box, M4.trs(px+(px<0?1.2:-1.2), 0.72, pz, 0,0,0, 1.2, 0.75, 2.8), "#9f1239", { rough:0.75 });
      }
      // Tall white & gold draped windows + American/Presidential flags behind the Oval Office Resolute Desk!
      for (const wx of [-12, 0, 12]) {
        drawPrim(PRIM.box, M4.trs(wx, 5.6, -136.4, 0,0,0, 5.4, 8.2, 0.35), "#bae6fd", { em:"#e0f2fe", emStr:0.55 });
        for (const dx of [-3.1, 3.1]) drawPrim(PRIM.box, M4.trs(wx+dx, 5.6, -136.0, 0,0,0, 1.3, 8.6, 0.55), "#c59b27", { rough:0.7 });
      }
      // Flanking cream Oval Office sofas + wooden coffee table + orange floral centerpiece!
      for (const sx of [-9.5, 9.5]) {
        drawPrim(PRIM.box, M4.trs(sx, 0.72, -104, 0,0,0, 2.4, 0.85, 7.2), "#ede6d6", { rough:0.85 });
        drawPrim(PRIM.box, M4.trs(sx+(sx<0?-1.0:1.0), 1.4, -104, 0,0,0, 0.65, 1.4, 7.2), "#dfd6c2", { rough:0.85 });
      }
      drawPrim(PRIM.box, M4.trs(0, 0.62, -104, 0,0,0, 3.4, 0.85, 5.2), "#5c341d", { rough:0.45 });
      drawPrim(PRIM.sphere, M4.trs(0, 1.25, -104, 0,0,0, 1.3, 0.9, 1.3), "#fb923c", { rough:0.7 }); // Floral centerpiece!
      // Light-Blue Queens' / Lincoln Canopy Guest Alcove in East Wing corner!
      drawPrim(PRIM.box, M4.trs(62, 0.08, -42, 0,0,0, 16, 0.12, 16), "#e8eef5", { rough:0.8 });
      drawPrim(PRIM.box, M4.trs(64, 0.75, -44, 0,0,0, 6.2, 1.1, 4.8), "#f8fafc", { rough:0.85 }); // Mattress
      drawPrim(PRIM.box, M4.trs(62.2, 1.18, -44, 0,0,0, 2.4, 0.2, 5.0), "#93c5fd", { rough:0.85 }); // Pale blue quilt
      drawPrim(PRIM.box, M4.trs(67.2, 4.2, -44, 0,0,0, 0.5, 8.2, 5.6), "#bae6fd", { rough:0.8 }); // Canopy drape!
    }
    // Fancy Cream & Gold French-Door VIP Sunroom (replacing dark flat box!)
      if (game.peteQuest) {
        const pq = game.peteQuest;
        if (!pq.hasKey) {
          drawPrim(PRIM.torus, M4.trs(pq.keyX, 1.15+Math.sin(game.time*4)*0.2, pq.keyZ, 0, game.time*3, 0, 0.72, 0.72, 0.72), "#fbbf24", { em:"#fbbf24", emStr:1.5 });
        }
        if (!pq.unlocked) {
          drawPrim(PRIM.box, M4.trs(pq.roomX, 3.0, pq.roomZ+5.0, 0,0,0, 10.6, 6.0, 0.55), "#f5f1e8", { rough:0.5 }); // Cream French door frame
          drawPrim(PRIM.box, M4.trs(pq.roomX-2.3, 3.0, pq.roomZ+5.25, 0,0,0, 3.8, 4.8, 0.16), "#bae6fd", { em:"#e0f2fe", emStr:0.35, alpha:0.55 });
          drawPrim(PRIM.box, M4.trs(pq.roomX+2.3, 3.0, pq.roomZ+5.25, 0,0,0, 3.8, 4.8, 0.16), "#bae6fd", { em:"#e0f2fe", emStr:0.35, alpha:0.55 });
          drawPrim(PRIM.box, M4.trs(pq.roomX, 6.1, pq.roomZ+5.15, 0,0,0, 11.2, 0.55, 0.75), "#d4af37", { met:0.88 }); // Gold lintel!
        }
        if (!pq.escorted && MODELS.palm_beach_pete) {
          drawCustomModel("palm_beach_pete", pq.roomX, 0.15, pq.roomZ, Math.atan2(p.x-pq.roomX, p.z-pq.roomZ), 1.24, 0, 0);
        }
        if (pq.cfbiSpawned && !pq.escorted && MODELS.cfbi_agent) {
          const slide = Math.max(0, 1.0 - (pq.raidTimer - 1.4) * 1.4) * 5.0;
          drawCustomModel("cfbi_agent", pq.roomX-2.0, 0.15, pq.roomZ+2.2+slide, Math.PI, 1.24, 0, 0);
          drawCustomModel("cfbi_agent", pq.roomX+2.0, 0.15, pq.roomZ+2.2+slide, Math.PI, 1.24, 0, 0);
        }
      }
      if(game.boss){
        const b=game.boss;
        if(b.enraged) drawPrim(PRIM.torus,M4.trs(b.x,0.25,b.z,Math.PI/2,0,game.time*3,b.mechActive?6.8:2.9,b.mechActive?6.8:2.9,2.9),b.color,{em:b.color,emStr:1.3});
        if(b.shieldAura>0) drawPrim(PRIM.sphere,M4.trs(b.x,b.y+3.2,b.z,0,game.time,0,7.2,7.8,7.2),"#39ff14",{em:"#39ff14",emStr:1.05,alpha:0.22});
        if(game.mode==="zuck_transform") {
          // Rising swirling cyan & gold energy rings + vertical plasma pillar!
          const u = clamp(game.zuckCine.t / game.zuckCine.duration, 0, 1);
          drawPrim(PRIM.cyl, M4.trs(b.x, 12, b.z, 0,0,0, 4.2 + (1-u)*2.5, 28, 4.2 + (1-u)*2.5), "#22d3ee", { em:"#22d3ee", emStr:1.3, alpha:0.24 });
          for (let ri=0; ri<4; ri++) {
            const ry = ((game.time * 9 + ri * 4.5) % 18) + 0.5;
            const rr = 5.2 + Math.sin(game.time * 6 + ri) * 1.4;
            drawPrim(PRIM.torus, M4.trs(b.x, ry, b.z, Math.PI/2, 0, game.time*4+ri, rr, rr, 1.4), ri%2===0?"#22d3ee":"#fbbf24", { em:ri%2===0?"#22d3ee":"#fbbf24", emStr:1.5 });
          }
        }
        drawCustomModel(b.key,b.x,b.y,b.z,b.yaw,b.scale,b.flash>0?0.75:0,game.mode==="zuck_transform"?0:Math.sin(game.time*2.5)*0.05);
      }
      for (const hz of game.hazards) {
        const k = clamp(hz.t / hz.dur, 0, 1);
        drawPrim(PRIM.torus, M4.trs(hz.x, 0.16, hz.z, Math.PI/2, 0, game.time*3, hz.r, hz.r, 1.1), hz.col, { em:hz.col, emStr:1.3 });
        drawPrim(PRIM.sphere, M4.trs(hz.x, (1-k)*34 + 0.6, hz.z, 0,0,0, 2.0, 2.0, 2.0), hz.col, { em:"#f97316", emStr:1.4 });
      }
      if(game.deathStatue) drawCustomModel(game.deathStatue.key,game.deathStatue.x,0,game.deathStatue.z,game.deathStatue.yaw,game.deathStatue.scale,0,0);
      // Sikorsky CH-53E Super Stallion escape helicopter on Sector 6 Floor 101 Rooftop!
      if (game.heliEscape && game.heliEscape.active) {
        const hx=game.heliEscape.x, hz=game.heliEscape.z;
        drawPrim(PRIM.torus, M4.trs(hx, 0.16, hz, Math.PI/2, 0, 0, 7.6, 7.6, 1.0), "#76e63c", { em:"#76e63c", emStr:1.1 });
        drawCH53E(hx, 0.0, hz, Math.PI*0.2, 1.75, true);
      }
      for(const sw of game.shockwaves) drawPrim(PRIM.torus,M4.trs(sw.x,0.32,sw.z,Math.PI/2,0,0,sw.r,sw.r,2.6),sw.col,{em:sw.col,emStr:1.2});
      for(const g of game.goons) {
        drawGoon(g);
        // Glowing red/amber stealth detection ring around patrolling Shadow Spies in Taiwan!
        if (lv.stealthTaiwan && g.type==="secret_spy" && !game.door2Open && !game.stealthBroken && g.z > lv.door2Z) {
          const dr = game.player.crouching ? 5.2 : 11.2;
          const rc = game.player.crouching ? "#fbbf24" : "#f43f5e";
          drawPrim(PRIM.torus, M4.trs(g.x, 0.14, g.z, Math.PI/2, 0, game.time*1.2, dr, dr, 0.9), rc, { em:rc, emStr:0.95 });
        }
      }
      for(const pk of game.pickups){const y=pk.y+Math.sin(game.time*4+pk.x)*0.15,c=pk.kind==="token"?"#38bdf8":(pk.kind==="medkit"?"#10b981":(pk.kind==="ammo"?"#f59e0b":(pk.kind==="shield"?"#a855f7":(pk.kind==="battery"?"#fbbf24":pk.col))));drawPrim(pk.kind==="token"?PRIM.sphere:PRIM.box,M4.trs(pk.x,y,pk.z,0,game.time*2,0,pk.kind==="ammo"?0.85:0.65,0.48,pk.kind==="ammo"?0.62:0.65),c,{em:c,emStr:1.0});}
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
      const obs=!game.door1Open?game.zone1Nodes:(!game.door2Open?game.zone2Nodes:(!game.door3Open?game.zone3Nodes:[]));
      for(const ob of obs)if(!ob.done){const[x,y]=toR(ob.x,ob.z);rctx.fillStyle="#fbbf24";rctx.beginPath();rctx.arc(x,y,4.5,0,Math.PI*2);rctx.fill();}
      for(const g of game.goons){const[x,y]=toR(g.x,g.z);rctx.fillStyle="#fb7185";rctx.beginPath();rctx.arc(x,y,2.8,0,Math.PI*2);rctx.fill();}
      if(game.boss){const[x,y]=toR(game.boss.x,game.boss.z);rctx.fillStyle="#39ff14";rctx.beginPath();rctx.arc(x,y,5.5,0,Math.PI*2);rctx.fill();}
    }
    rctx.fillStyle="#34d399"; rctx.beginPath(); rctx.moveTo(cx,cy-6); rctx.lineTo(cx-4,cy+4); rctx.lineTo(cx+4,cy+4); rctx.closePath(); rctx.fill();
  }

  function updateHUD() {
    if (game.mode!=="playing" && game.mode!=="sky" && game.mode!=="skydive" && game.mode!=="hq_hub" && game.mode!=="dialogue" && game.mode!=="zuck_transform") return;
    const p=game.player, lv=LEVELS[game.levelIdx];
    const zLabel = game.mode==="hq_hub" ? (p.z > 60 && p.y < 6 ? "EXTERIOR SECURITY GATE" : (p.y > 9 ? "HANGAR 01 AIRBASE" : `SUB-LEVEL 4B (${game.completed.size}/6 CAPTURED)`)) :
                   (game.mode==="skydive" ? `ALTITUDE ${Math.max(0,Math.round(game.skydive.alt))}m • HOOPS ${game.skydive.hoopsHit}/3` :
                   (game.mode==="sky" ? "AIRSPACE • TAKEOFF & INTERCEPT" : (lv.zones && game.currentZoneIdx>=0 ? lv.zones[game.currentZoneIdx].name : "ZONE 1")));
    document.getElementById("zoneText").textContent = zLabel;
    const activeNodes = !game.door1Open ? game.zone1Nodes : (!game.door2Open ? game.zone2Nodes : (!game.door3Open ? game.zone3Nodes : []));
    const nextNode = activeNodes.find(n=>!n.done);
    const distStr = nextNode ? ` → ${Math.round(Math.hypot(nextNode.x-p.x,nextNode.z-p.z))}m` : (game.boss && game.door3Open ? ` → ${Math.round(Math.hypot(game.boss.x-p.x,game.boss.z-p.z))}m` : "");
    const objStr = game.mode==="hq_hub" ? (!game.metDario ? `Meet CEO Dario in East Office → ${Math.round(Math.hypot(42-p.x,-26-p.z))}m` : "Next: Armory [E] → Stairs to Hangar 01 → Fight Sinister 6!") :
      (game.mode==="skydive" ? "Steer [WASD] through 3 hoops → GPU Pile!" :
      (game.mode==="sky" ? (game.sky.nextMode==="deploy" ? `Flying to ${LEVELS[game.sky.destLevel].title}…` : "Return to HQ & Jail!") :
      (game.heliEscape && game.heliEscape.active ? "STEAL JENSEN'S HELICOPTER [E]!" :
      (!game.door1Open ? `Breach Door #1 (${game.zone1Nodes.filter(n=>n.done).length}/2)${distStr}` :
       (!game.door2Open ? `Breach Door #2 (${game.zone2Nodes.filter(n=>n.done).length}/2)${distStr}` :
       (!game.door3Open ? `${lv.sideQuestBiden?'Free Joe Biden':'Breach Door #3'} (${game.zone3Nodes.filter(n=>n.done).length}/3)${distStr}` : `Defeat ${lv.bossName}!${distStr}`))))));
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
    if (game.mode==="skydive") document.getElementById("skyHud").textContent = `🪂 SKYDIVE ALT: ${Math.max(0,Math.round(game.skydive.alt))}m · HOOPS: ${game.skydive.hoopsHit}/3 · AIM FOR GREEN GPU PILE!`;

    // Crisp Floating Enemy Labels + HQ Jail Cell Nameplates!
    const glLayer = document.getElementById("goonLabelLayer"); glLayer.innerHTML = "";
    if (game.mode === "hq_hub" || game.mode === "dialogue") {
      const hqTags = game.mode === "dialogue" ? [] : [
        { x:42, y:3.8, z:-25.4, maxD:90, name:"CEO DARIO AMODEI", sub:game.metDario?"[E] TALK TO DARIO":"[E] MEET FOR BRIEFING!", col:game.metDario?"#38bdf8":"#fbbf24" },
        { x:42, y:3.3, z:2.0, maxD:58, name:"ARMORY & GUNSMITH", sub:"[E] UPGRADE KNIFE & 3 GUNS", col:"#fbbf24" },
        { x:-12, y:3.4, z:16, maxD:46, name:"ELEVATOR", sub:"[E] UP TO HANGAR 01", col:"#22d3ee" },
        { x:-28, y:3.2, z:6, maxD:40, name:"CONTAINMENT JAIL", sub:`${game.completed.size}/6 CAPTURED`, col:"#fb7185" },
      ];
      if (!game.hqGate.idChecked && p.y < 6 && game.mode !== "dialogue") hqTags.push({ x:-5.5, y:3.3, z:65.5, maxD:52, name:"SECURITY GATE", sub:"Walk forward for ID scan", col:"#34d399" });
      // ONLY show topside airbase tags when the player is actually topside (p.y > 6)!
      if (p.y > 6 && game.mode !== "dialogue") {
        hqTags.push({ x:0, y:18.6, z:-100, maxD:160, name:"GULFSTREAM G650 JET", sub:`[E] TAKE OFF → ${LEVELS[game.selectedSector].code}`, col:"#fbbf24" });
        hqTags.push({ x:82, y:56.0, z:-138, maxD:210, name:"CONTROL TOWER", sub:"AIRSPACE RADAR ONLINE", col:"#38bdf8" });
        if (game.completed.has(5)) hqTags.push({ x:64, y:19.0, z:-206, maxD:180, name:"CH-53E SUPER STALLION", sub:"UNLOCKED FROM MR. AFFAIRS ✓", col:"#76e63c" });
      }
      // Distance-culled individual jail cell nameplates (d < 26m) so labels NEVER pile up!
      if (p.y < 6 && game.mode !== "dialogue") {
        for (let i=0; i<6; i++) {
          const caught = game.completed.has(i), cz = 34 - i*11.5;
          hqTags.push({ x:-46.0, y:5.2, z:cz, maxD:26, name:LEVELS[i].bossName, sub:caught?"LOCKED UP ✓":"AT LARGE — WANTED", col:caught?"#34d399":"#fb7185" });
        }
        if (game.trophies.has("JOE BIDEN SAVED")) {
          hqTags.push({ x:46.2, y:3.1, z:44.0, maxD:34, name:"JOE BIDEN", sub:game.joeAwakeTimer>0?"AWAKE!":"Zzz… ([E] Wake · Don't Jump!)", col:"#93c5fd" });
        } else {
          hqTags.push({ x:44.0, y:3.2, z:44.0, maxD:32, name:"GUEST BEDROOM", sub:"RESERVED FOR JOE BIDEN", col:"#cbd5e1" });
        }
        if (game.trophies.has("PALM BEACH PETE")) hqTags.push({ x:-46.0, y:3.4, z:34 - 1*11.5 + 2.4, maxD:22, name:"PALM BEACH PETE", sub:"\"Just a chill dude from Florida!\"", col:"#fbbf24" });
      }
      for (const t of hqTags) {
        if (Math.hypot(t.x - p.x, t.z - p.z) > (t.maxD || 50)) continue;
        const s = M4.project(curVP, t.x, t.y, t.z, window.innerWidth, window.innerHeight); if (!s) continue;
        const tag = document.createElement("div"); tag.className="g-tag";
        tag.style.left=`${s[0]}px`; tag.style.top=`${s[1]}px`;
        tag.innerHTML=`<div class="g-tag-name">${t.name}</div><div class="g-tag-type" style="color:${t.col}">${t.sub}</div>`;
        glLayer.appendChild(tag);
      }
    }
    // White House Palm Beach Pete VIP Sunroom & Golden Key markers so players never miss it!
    if (game.mode === "playing" && game.peteQuest && !game.peteQuest.escorted && game.door2Open) {
      const pq = game.peteQuest;
      const pts = [];
      if (!pq.hasKey) pts.push({ x:pq.keyX, y:2.2, z:pq.keyZ, name:"🔑 PALM BEACH KEY", sub:"Walk over to grab!", col:"#fbbf24" });
      if (!pq.unlocked) pts.push({ x:pq.roomX, y:5.9, z:pq.roomZ+5.0, name:"🌴 VIP SUNROOM", sub:pq.hasKey?"[E] UNLOCK DOOR!":"Find Golden Key first!", col:"#fde047" });
      for (const pt of pts) {
        const s = M4.project(curVP, pt.x, pt.y, pt.z, window.innerWidth, window.innerHeight); if (!s) continue;
        const tag = document.createElement("div"); tag.className="g-tag";
        tag.style.left=`${s[0]}px`; tag.style.top=`${s[1]}px`;
        tag.innerHTML=`<div class="g-tag-name">${pt.name}</div><div class="g-tag-type" style="color:${pt.col}">${pt.sub}</div>`;
        glLayer.appendChild(tag);
      }
    }
    // Render 3D-Anchored Floating Speech Bubbles (Dario, Sinister 6 Bosses, Joe Biden, Pete!)
    const sbLayer = document.getElementById("speechBubbleLayer");
    if (sbLayer) {
      sbLayer.innerHTML = "";
      for (const bb of game.bubbles) {
        const s = M4.project(curVP, bb.x, bb.y, bb.z, window.innerWidth, window.innerHeight);
        if (!s) continue;
        const bx = clamp(s[0], 150, window.innerWidth - 150);
        const by = clamp(s[1], 110, window.innerHeight - 130);
        const div = document.createElement("div");
        div.className = "speech-bubble" + (bb.kind==="boss"?" sb-boss":(bb.kind==="joe"?" sb-joe":(bb.kind==="dario"?" sb-dario":"")));
        div.style.left = `${bx}px`; div.style.top = `${by}px`;
        div.style.opacity = String(clamp(bb.t / 0.6, 0, 1));
        div.innerHTML = `<div class="sb-speaker">${bb.speaker}</div><div>${bb.text}</div>`;
        sbLayer.appendChild(div);
      }
    }
    if (game.mode==="playing" && !p.scoped) {
      for (const g of game.goons) {
        const d = Math.hypot(g.x-p.x, g.z-p.z); if (d > 58) continue;
        const s = M4.project(curVP, g.x, g.y + (g.fly>0?1.3:2.85), g.z, window.innerWidth, window.innerHeight);
        if (!s) continue;
        const pct = clamp(g.hp/g.maxHp*100, 0, 100);
        const tm = TYPE_META[g.etype] || TYPE_META.BIO;
        const tag = document.createElement("div"); tag.className="g-tag";
        tag.style.left=`${s[0]}px`; tag.style.top=`${s[1]}px`;
        tag.innerHTML=`<div class="g-tag-name">${g.label}</div><div class="g-tag-type" style="color:${tm.col}">[${tm.tag}]</div><div class="g-tag-bar"><div class="g-tag-fill" style="width:${pct}%"></div></div>`;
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

  const PACK_META = {
    medkit:  { label: "MEDKIT",  short: "MEDKIT", col: "#34d399", cnt: () => game.player.medkits },
    ammo:    { label: "AMMO PK", short: "AMMO",   col: "#f59e0b", cnt: () => game.player.ammoPacks },
    battery: { label: "BATTERY", short: "BATT",   col: "#38bdf8", cnt: () => game.player.batteries },
    shield:  { label: "SHIELD",  short: "SHIELD", col: "#a855f7", cnt: () => game.player.shields },
  };
  function usePackItem(kind) {
    const p = game.player;
    if (kind==="medkit" && p.medkits>0) { p.medkits--; p.hp=Math.min(p.maxHp,p.hp+60); SFX.pickup(); showToast("+60 HP (MEDKIT)", 1.0); }
    else if (kind==="ammo" && p.ammoPacks>0) { p.ammoPacks--; grantAmmoDrop(1.2); SFX.reload(); showToast("+RESERVE AMMO ALL GUNS!", 1.2); }
    else if (kind==="battery" && p.batteries>0) { p.batteries--; p.tokens=Math.min(p.maxTokens,p.tokens+260); SFX.pickup(); showToast("+260 TOKENS!", 1.0); }
    else if (kind==="shield" && p.shields>0) { p.shields--; p.shieldTimer=6; SFX.ring(); showToast("SHIELD ACTIVE (6s)", 1.2); }
    else { showToast(`NO ${kind.toUpperCase()} LEFT!`, 0.9); return false; }
    saveProgress(); renderWeaponBar(); return true;
  }

  function renderWeaponBar() {
    const bar = document.getElementById("weaponBar"); bar.innerHTML = "";
    const p = game.player;
    // Slots [1]–[4]: Knife + 3 Guns
    for (let si = 0; si < 4; si++) {
      const wId = game.loadout[si], st = getWeaponStats(wId);
      const d = document.createElement("div");
      d.className = "w-slot" + (p.slotIdx===si?" active":"") + (p.droppedInSlot[si]?" dropped":"");
      const metaStr = st.w.melee ? "∞ MELEE" : `${p.mag[wId]}/${p.reserve[wId]}`;
      d.innerHTML = `<div class="w-key">[${si+1}] ${st.mod.elem}</div><div class="w-name">${st.w.short}</div><div class="w-meta">${metaStr}</div>`;
      bar.appendChild(d);
    }
    // Slots [5]–[6]: Empty for loot / assigned consumables!
    for (let pi = 0; pi < 2; pi++) {
      const kind = game.packSlots[pi];
      const d = document.createElement("div");
      if (!kind) {
        d.className = "w-slot empty";
        d.innerHTML = `<div class="w-key">[${5+pi}]</div><div class="w-name" style="color:var(--muted)">EMPTY</div><div class="w-meta">[I] Pack</div>`;
      } else {
        const pm = PACK_META[kind];
        d.className = "w-slot";
        d.innerHTML = `<div class="w-key" style="color:${pm.col}">[${5+pi}] PACK</div><div class="w-name">${pm.short}</div><div class="w-meta">×${pm.cnt()}</div>`;
      }
      bar.appendChild(d);
    }
  }

  function startDarioFocus() {
    game.mode = "dialogue"; game.metDario = true; game.darioSlide = 0; game.darioCamBlend = 0;
    unlockPointer();
    document.getElementById("interactPrompt").classList.add("hidden");
    document.getElementById("weaponBar").classList.add("hidden");
    document.getElementById("controlsHint").classList.add("hidden");
    document.getElementById("darioFocusControls").classList.remove("hidden");
    document.getElementById("darioProg").textContent = `1 / ${DARIO_OFFICE_LINES.length}`;
    document.getElementById("btnDarioNext").textContent = "Next ▸";
    addSpeechBubble(42.0, 4.18, -25.4, "CEO DARIO AMODEI", DARIO_OFFICE_LINES[0], "dario", 999);
    saveProgress();
  }
  function advanceDarioDialogue() {
    if (game.darioSlide >= DARIO_OFFICE_LINES.length - 1) {
      closeDarioFocus();
      showToast("NEXT STEP: VISIT THE ARMORY NEXT DOOR [E], THEN HANGAR 01!", 4.2);
      return;
    }
    game.darioSlide++;
    document.getElementById("darioProg").textContent = `${game.darioSlide+1} / ${DARIO_OFFICE_LINES.length}`;
    document.getElementById("btnDarioNext").textContent = (game.darioSlide >= DARIO_OFFICE_LINES.length - 1) ? "Next: Armory ▸" : "Next ▸";
    addSpeechBubble(42.0, 4.18, -25.4, "CEO DARIO AMODEI", DARIO_OFFICE_LINES[game.darioSlide], "dario", 999);
    SFX.hit();
  }
  function closeDarioFocus() {
    game.bubbles = game.bubbles.filter(b => b.kind !== "dario");
    document.getElementById("darioFocusControls").classList.add("hidden");
    document.getElementById("weaponBar").classList.remove("hidden");
    document.getElementById("controlsHint").classList.remove("hidden");
    game.mode = "hq_hub"; lockPointer();
  }

  function openInventory() {
    if (game.mode!=="playing" && game.mode!=="sky" && game.mode!=="hq_hub") return;
    game.prevMode=game.mode; game.mode="inv"; game.player.scoped=false;
    document.getElementById("scopeOverlay").classList.add("hidden"); unlockPointer();
    const wDiv=document.getElementById("invWeapons"); wDiv.innerHTML="";
    for (let si=0; si<4; si++) {
      const wId = game.loadout[si], st = getWeaponStats(wId), eq = game.player.slotIdx===si, drop = game.player.droppedInSlot[si];
      const ammoStr = st.w.melee ? "∞ MELEE" : `${game.player.mag[wId]} / ${game.player.reserve[wId]} ammo`;
      const r=document.createElement("div"); r.className="inv-row"+(eq?" eq":"");
      r.innerHTML=`<div><div style="font-weight:800;color:${drop?'#64748b':st.w.color}">[${si+1}] ${st.w.name} (${st.mod.elem})${drop?' (Dropped)':''}</div><div style="font-size:11px;color:var(--muted)">Lv${st.mod.barrel}/${st.mod.core} · ${st.effDmg} DMG · ${ammoStr}</div></div>`;
      if (!drop) { const b=document.createElement("button"); b.className="btn btn-sm "+(eq?"btn-primary":"btn-secondary"); b.textContent=eq?"ACTIVE":"EQUIP"; b.addEventListener("click",()=>{game.player.slotIdx=si;renderWeaponBar();openInventory();}); r.appendChild(b); }
      wDiv.appendChild(r);
    }
    for (let pi=0; pi<2; pi++) {
      const kind = game.packSlots[pi];
      const r=document.createElement("div"); r.className="inv-row";
      if (!kind) {
        r.innerHTML=`<div><div style="font-weight:800;color:var(--muted)">[${5+pi}] Empty Slot</div><div style="font-size:10.5px;color:var(--muted)">Assign any item from the right panel →</div></div>`;
      } else {
        const pm = PACK_META[kind];
        r.innerHTML=`<div><div style="font-weight:800;color:${pm.col}">[${5+pi}] ${pm.label} (×${pm.cnt()})</div><div style="font-size:10.5px;color:var(--muted)">Press [${5+pi}] during battle to use!</div></div>`;
        const b=document.createElement("button"); b.className="btn btn-sm btn-secondary"; b.textContent="CLEAR"; b.addEventListener("click",()=>{game.packSlots[pi]=null;renderWeaponBar();openInventory();}); r.appendChild(b);
      }
      wDiv.appendChild(r);
    }
    document.getElementById("invMedCnt").textContent=String(game.player.medkits);
    document.getElementById("invBatCnt").textContent=String(game.player.batteries);
    document.getElementById("invShdCnt").textContent=String(game.player.shields);
    // Keep Joe Biden & Palm Beach Pete HIDDEN from Trophy list until discovered so they stay a surprise!
    const tr=document.getElementById("invTrophies"); tr.innerHTML="";
    for(const name of LEVELS.map(l=>l.bossName)){const sp=document.createElement("span"),u=game.trophies.has(name);sp.className="trophy-pill"+(u?" unlocked":"");sp.textContent=(u?"★ ":"○ ")+name;tr.appendChild(sp);}
    document.getElementById("invModal").classList.remove("hidden");
  }
  function closeInventory() { document.getElementById("invModal").classList.add("hidden"); game.mode=game.prevMode||"playing"; lockPointer(); }
  function openEndModal(tag,title,body,isWin) {
    game.mode="end"; game.player.scoped=false; document.getElementById("scopeOverlay").classList.add("hidden"); unlockPointer();
    document.getElementById("endTag").textContent=tag; document.getElementById("endTitle").textContent=title; document.getElementById("endBody").textContent=body;
    document.getElementById("endStats").textContent=`₵ ${game.credits} • SCORE ${game.score} • KO ${game.kills} • TROPHIES ${game.trophies.size}/7`;
    const bs=document.getElementById("endButtons"); bs.innerHTML="";
    const b1=document.createElement("button"); b1.className="btn btn-primary"; b1.textContent=isWin?"🏢 View Jail Room":"↻ Retry Sector";
    b1.addEventListener("click",()=>{if(isWin)enterHqHub();else{buildLevel(game.levelIdx);lockPointer();}});
    const b2=document.createElement("button"); b2.className="btn btn-secondary"; b2.textContent="← HQ Armory"; b2.addEventListener("click",()=>openArmory());
    bs.appendChild(b1); bs.appendChild(b2); document.getElementById("endModal").classList.remove("hidden");
  }
  function hideModals() { for(const id of ["titleScreen","briefingScreen","armoryModal","invModal","endModal","darioFocusControls"]) document.getElementById(id).classList.add("hidden"); }
  function togglePause() {
    if(game.mode==="playing"||game.mode==="sky"||game.mode==="skydive"||game.mode==="hq_hub"){game.prevMode=game.mode;game.mode="paused";unlockPointer();document.getElementById("endTag").textContent="PAUSED";document.getElementById("endTitle").textContent="ON HOLD";document.getElementById("endBody").textContent="Return to HQ Armory anytime to swap your 3-gun loadout & upgrade mods.";document.getElementById("endStats").textContent=`₵ ${game.credits} • SCORE ${game.score} • HP ${Math.ceil(game.player.hp)}`;const bs=document.getElementById("endButtons");bs.innerHTML="";const br=document.createElement("button");br.className="btn btn-primary";br.textContent="▶ Resume";br.addEventListener("click",()=>{document.getElementById("endModal").classList.add("hidden");game.mode=game.prevMode;lockPointer();});const bh=document.createElement("button");bh.className="btn btn-gold";bh.textContent="⚙ HQ Armory";bh.addEventListener("click",()=>openArmory());bs.appendChild(br);bs.appendChild(bh);document.getElementById("endModal").classList.remove("hidden");}
    else if(game.mode==="paused"){document.getElementById("endModal").classList.add("hidden");game.mode=game.prevMode||"playing";lockPointer();}
  }

  // Input
  const lockPointer = () => { try { const pr = canvas.requestPointerLock && canvas.requestPointerLock(); if (pr && typeof pr.catch === "function") pr.catch(()=>{}); } catch(_){} };
  const unlockPointer = () => { try { document.pointerLockElement && document.exitPointerLock(); } catch(_){} };
  document.addEventListener("pointerlockchange", () => { game.pointerLocked = document.pointerLockElement === canvas; });
  canvas.addEventListener("contextmenu", e=>e.preventDefault());
  canvas.addEventListener("mousedown", e => {
    if(game.mode!=="playing"&&game.mode!=="sky"&&game.mode!=="hq_hub")return; SFX.init();
    if(e.button===2){if(game.mode!=="hq_hub")toggleScope();return;} if(e.button!==0)return;
    game.mouseDown=(game.mode!=="hq_hub"); game.draggingLook=true; game.lastMouse=[e.clientX,e.clientY]; if(!game.pointerLocked)lockPointer(); if(game.mode!=="hq_hub")fireWeapon();
  });
  window.addEventListener("mouseup", ()=>{game.mouseDown=false;game.draggingLook=false;});
  window.addEventListener("mousemove", e => {
    if(game.mode!=="playing"&&game.mode!=="sky"&&game.mode!=="hq_hub")return; let dx=0,dy=0;
    if(game.pointerLocked){dx=e.movementX;dy=e.movementY;} else if(game.draggingLook){dx=e.clientX-game.lastMouse[0];dy=e.clientY-game.lastMouse[1];game.lastMouse=[e.clientX,e.clientY];} else return;
    const s=game.player.scoped?0.00095:0.0024;
    if(game.mode==="sky"){game.sky.px=clamp(game.sky.px+dx*0.024,-12,12);game.sky.py=clamp(game.sky.py-dy*0.022,-5.5,6.5);}
    else{game.player.yaw-=dx*s;game.player.pitch=clamp(game.player.pitch-dy*s,-1.15,1.15);}
  });
  window.addEventListener("wheel", e => {
    if(game.mode!=="playing"&&game.mode!=="sky")return; const dir=Math.sign(e.deltaY);
    for(let k=1;k<=game.loadout.length;k++){const ni=(game.player.slotIdx+dir*k+game.loadout.length)%game.loadout.length;if(!game.player.droppedInSlot[ni]){game.player.slotIdx=ni;game.player.scoped=false;document.getElementById("scopeOverlay").classList.add("hidden");document.getElementById("crosshairWrap").classList.remove("hidden");renderWeaponBar();break;}}
  }, { passive: true });
  const tryLockKeys = () => {
    try {
      if (navigator.keyboard && navigator.keyboard.lock) {
        navigator.keyboard.lock(["KeyW","KeyA","KeyS","KeyD","ControlLeft","ControlRight","ShiftLeft","ShiftRight","Space"]).catch(()=>{});
      }
    } catch(_) {}
  };
  const toggleFullscreen = () => {
    try {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().then(() => { tryLockKeys(); lockPointer(); }).catch(()=>{});
      } else {
        document.exitFullscreen().catch(()=>{});
      }
    } catch(_) {}
  };
  document.addEventListener("fullscreenchange", () => {
    const b = document.getElementById("btnFullscreen");
    if (document.fullscreenElement) {
      tryLockKeys();
      if (b) b.textContent = "⛶ Exit FS";
      showToast("FULLSCREEN LOCK ON — Ctrl+W won't close tab!", 2.2);
    } else {
      if (navigator.keyboard && navigator.keyboard.unlock) try { navigator.keyboard.unlock(); } catch(_) {}
      if (b) b.textContent = "⛶ Fullscreen";
    }
  });
  window.addEventListener("beforeunload", e => {
    if (["playing","hq_hub","sky","skydive","inv"].includes(game.mode)) {
      e.preventDefault();
      e.returnValue = "Leave C.L.A.U.D.E. mission?";
      return e.returnValue;
    }
  });

  window.addEventListener("keydown", e => {
    game.keys[e.code]=true;
    if(["Space","ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.code) || ((e.ctrlKey || e.metaKey) && ["KeyW","KeyA","KeyS","KeyD","KeyR","KeyQ"].includes(e.code))) e.preventDefault();
    // Press SPACE or ENTER to advance CEO Dario's speech bubble conversation!
    if (game.mode === "dialogue" && (e.code === "Space" || e.code === "Enter")) { advanceDarioDialogue(); return; }
    if(["Digit1","Digit2","Digit3","Digit4"].includes(e.code)){const si=Number(e.code.slice(5))-1;if(si<game.loadout.length&&!game.player.droppedInSlot[si]){game.player.slotIdx=si;game.player.reloading=false;game.player.scoped=false;document.getElementById("scopeOverlay").classList.add("hidden");document.getElementById("crosshairWrap").classList.toggle("hidden",game.mode!=="playing"&&game.mode!=="sky");renderWeaponBar();}}
    else if(e.code==="Digit5"||e.code==="Digit6"){const pi=Number(e.code.slice(5))-5;const kind=game.packSlots[pi];if(kind)usePackItem(kind);else showToast(`SLOT [${5+pi}] EMPTY — ASSIGN IN [E] INV`,1.2);}
    else if(e.code==="KeyF") toggleScope();
    else if(e.code==="KeyI"||e.code==="Tab"){
      e.preventDefault();
      if(game.mode==="inv") closeInventory();
      else if(game.mode==="playing"||game.mode==="sky"||game.mode==="hq_hub") openInventory();
    }
    else if(e.code==="Escape"){
      if(game.mode==="inv") closeInventory();
      else if(game.mode==="armory"){document.getElementById("armoryModal").classList.add("hidden");game.mode="hq_hub";document.getElementById("hud").classList.remove("hidden");document.getElementById("weaponBar").classList.remove("hidden");document.getElementById("controlsHint").classList.remove("hidden");document.getElementById("crosshairWrap").classList.remove("hidden");lockPointer();}
      else if(game.mode==="dialogue") closeDarioFocus();
      else if(game.mode==="playing"||game.mode==="sky"||game.mode==="hq_hub") togglePause();
    }
    else if(e.code==="KeyE"){
      if(game.mode==="dialogue") closeDarioFocus();
      else if(game.mode==="hq_hub"&&game.nearInteract){
        if(game.nearInteract.kind==="plane") startJetTakeoff(game.selectedSector);
        else if(game.nearInteract.kind==="elev_up"){game.player.x=-14;game.player.y=12;game.player.z=-58;game.player.vy=0;game.player.onGround=true;showToast("▲ HANGAR 01 — AREA 51 AIRBASE & TOWER",1.8);}
        else if(game.nearInteract.kind==="elev_dn"){game.player.x=-12;game.player.y=0;game.player.z=16;game.player.vy=0;game.player.onGround=true;showToast("▼ SUB-LEVEL 4B — UNDERGROUND AGENCY",1.8);}
        else if(game.nearInteract.kind==="joe_bed"){
          game.joeAwakeTimer = 5.2; SFX.pickup();
          const q = JOE_BED_QUOTES[game.joeQuoteIdx % JOE_BED_QUOTES.length]; game.joeQuoteIdx++;
          addSpeechBubble(46.2, 3.6, 44.0, "JOE BIDEN", q, "joe", 5.0);
        }
        else if(game.nearInteract.kind==="armory") openArmory();
        else if(game.nearInteract.kind==="dario") startDarioFocus();
      } else if(game.mode==="playing"&&game.nearInteract){
        if(game.nearInteract.kind==="heli"){
          SFX.fanfare(); enterHqHub();
          showToast("★ CH-53E STOLEN! HERO OF C.L.A.U.D.E.!", 4.2);
          showComms("DARIO: \"You stole Jensen's CH-53E Super Stallion AND locked up the Sinister 6! Check Hangar 01!\"", 8.5);
        } else if(game.nearInteract.kind==="pete_door"){
          if(game.peteQuest.hasKey){
            game.peteQuest.unlocked=true; SFX.fanfare(); game.credits+=260; game.trophies.add("PALM BEACH PETE"); saveProgress();
            showToast("OH NO! \"HI, I'M PALM BEACH PETE!\"", 3.4);
            addSpeechBubble(game.peteQuest.roomX, 3.5, game.peteQuest.roomZ, "PALM BEACH PETE", "Oh no! Hi, my name is Palm Beach Pete — I'm just a chill dude from Florida!", "default", 5.8);
          } else showToast("🔒 FIND THE GOLDEN KEY IN THE WEST WING!", 1.8);
        } else if(game.nearInteract.kind==="pulley"){for(const ob of game.zone3Nodes)hitObjective(ob);}
        else hitObjective(game.nearInteract);
      }
    }
    else if(e.code==="KeyQ") dropActiveWeapon();
    else if(e.code==="KeyR"){
      if(game.mode==="playing"||game.mode==="sky"){
        const wId=game.player.slotIdx;
        if(!WEAPON_DEFS[wId]?.melee && game.player.mag[wId]<WEAPON_DEFS[wId].magSize && game.player.reserve[wId]>0) startReload(wId);
        else {game.player.tokens=Math.min(game.player.maxTokens,game.player.tokens+35);showToast("TOKEN CACHE FLUSHED (+35)",0.8);}
      }
    }
    else if(e.code==="KeyM"){const m=SFX.toggleMute();document.getElementById("btnToggleMuteTitle").textContent=m?"🔇":"🔊";showToast(m?"AUDIO MUTED":"AUDIO ON",0.9);}
    else if(e.code==="KeyP") togglePause();
  });
  window.addEventListener("keyup", e=>{game.keys[e.code]=false;});

  // HQ Armory Tabs
  function switchArmoryTab(which) {
    for (const [btnId, panelId, key] of [
      ["tabGunsmith", "armoryTabGunsmith", "gunsmith"],
      ["tabDossiers", "armoryTabDossiers", "dossiers"],
      ["tabMatrix",   "armoryTabMatrix",   "matrix"],
    ]) {
      document.getElementById(btnId).classList.toggle("active", which === key);
      document.getElementById(panelId).classList.toggle("hidden", which !== key);
    }
    SFX.hit();
  }
  document.getElementById("tabGunsmith").addEventListener("click", () => switchArmoryTab("gunsmith"));
  document.getElementById("tabDossiers").addEventListener("click", () => switchArmoryTab("dossiers"));
  document.getElementById("tabMatrix").addEventListener("click",   () => switchArmoryTab("matrix"));

  // Buttons
  document.getElementById("btnNextSlide").addEventListener("click", () => {
    SFX.init(); const full=BRIEFING_SLIDES[game.slideIdx].text;
    if(game.typeChars<full.length){game.typeChars=full.length;document.getElementById("dialogueText").textContent=full;return;}
    if(game.slideIdx<BRIEFING_SLIDES.length-1){game.slideIdx++;game.typeChars=0;updateBriefingUI();} else openArmory(0);
  });
  document.getElementById("btnStartPlay").addEventListener("click", ()=>{SFX.init();enterHqHub();lockPointer();});
  // Subtle interactive 3D tilt on the uncropped collector's poster on the Title Screen!
  const posterWrap = document.getElementById("titlePosterCard");
  if (posterWrap) {
    document.getElementById("titleScreen").addEventListener("mousemove", e => {
      if (game.mode !== "title") return;
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      posterWrap.style.transform = `perspective(1200px) rotateY(${(-nx * 5.5).toFixed(2)}deg) rotateX(${(ny * 4.0).toFixed(2)}deg)`;
    });
    document.getElementById("titleScreen").addEventListener("mouseleave", () => {
      posterWrap.style.transform = "perspective(1200px) rotateY(-4deg) rotateX(1deg)";
    });
  }
  document.getElementById("btnTitleArmory").addEventListener("click", ()=>{SFX.init();openArmory(0);});
  document.getElementById("btnTitleLore").addEventListener("click", ()=>{SFX.init();game.metDario=true;startBriefing();});
  document.getElementById("btnTitleSky").addEventListener("click", ()=>{SFX.init();startSkyTransit("armory");lockPointer();});
  document.getElementById("btnToggleMuteStart").addEventListener("click", e=>{SFX.init();const m=SFX.toggleMute();e.currentTarget.textContent=m?"🔇":"🔊";document.getElementById("btnToggleMuteTitle").textContent=m?"🔇":"🔊";});
  const btnFs = document.getElementById("btnFullscreen");
  if (btnFs) btnFs.addEventListener("click", toggleFullscreen);
  const btnFsTitle = document.getElementById("btnTitleFs");
  if (btnFsTitle) btnFsTitle.addEventListener("click", toggleFullscreen);
  document.getElementById("btnSkipToHq").addEventListener("click", ()=>{SFX.init();openArmory(0);});
  document.getElementById("btnWalkHqTitle").addEventListener("click", ()=>{SFX.init();enterHqHub();lockPointer();});
  document.getElementById("btnCloseArmory").addEventListener("click", ()=>{SFX.init();game.mode="hq_hub";document.getElementById("armoryModal").classList.add("hidden");document.getElementById("hud").classList.remove("hidden");document.getElementById("weaponBar").classList.remove("hidden");document.getElementById("controlsHint").classList.remove("hidden");document.getElementById("crosshairWrap").classList.remove("hidden");lockPointer();});
  document.getElementById("btnPlaySky").addEventListener("click", ()=>{SFX.init();startSkyTransit("armory");lockPointer();});
  document.getElementById("btnToggleMuteTitle").addEventListener("click", e=>{SFX.init();const m=SFX.toggleMute();e.currentTarget.textContent=m?"🔇":"🔊";document.getElementById("btnToggleMuteStart").textContent=m?"🔇":"🔊";});
  document.getElementById("btnBuyMed").addEventListener("click", ()=>{if(game.credits>=90){game.credits-=90;game.player.medkits++;SFX.upgrade();saveProgress();renderArmory();}});
  document.getElementById("btnBuyBat").addEventListener("click", ()=>{if(game.credits>=80){game.credits-=80;game.player.batteries++;SFX.upgrade();saveProgress();renderArmory();}});
  document.getElementById("btnResetSave").addEventListener("click", ()=>{if(confirm("Reset all saved bosses, trophies & upgrades?"))resetProgress();});
  document.getElementById("btnCloseInv").addEventListener("click", closeInventory);
  document.getElementById("btnUseMed").addEventListener("click", ()=>{usePackItem("medkit");openInventory();});
  document.getElementById("btnUseBat").addEventListener("click", ()=>{usePackItem("battery");openInventory();});
  document.getElementById("btnUseShield").addEventListener("click", ()=>{usePackItem("shield");openInventory();});
  for (const [id, pi, kind] of [
    ["btnSlotMed5",0,"medkit"],["btnSlotMed6",1,"medkit"],
    ["btnSlotBat5",0,"battery"],["btnSlotBat6",1,"battery"],
    ["btnSlotShd5",0,"shield"],["btnSlotShd6",1,"shield"],
  ]) {
    document.getElementById(id).addEventListener("click", ()=>{game.packSlots[pi]=kind;SFX.hit();saveProgress();renderWeaponBar();openInventory();});
  }
  document.getElementById("btnDarioNext").addEventListener("click", advanceDarioDialogue);
  document.getElementById("btnDarioArmory").addEventListener("click", ()=>{closeDarioFocus();openArmory();});
  document.getElementById("btnDarioClose").addEventListener("click", closeDarioFocus);

  loadModels();
  const hadSave = loadProgress();
  if (hadSave) showToast(`💾 LOADED SAVE (${game.completed.size}/6 BOSSES CAPTURED)`, 2.5);
  showTitleScreen();
  let lastT = performance.now();
  function loop(now) { const dt=Math.min(0.05,(now-lastT)*0.001); lastT=now; update(dt); render(); requestAnimationFrame(loop); }
  requestAnimationFrame(loop);
})();
