import * as THREE from 'three';
import {
  ARENA, PLAYER_HP, PLAYER_SPEED, VEHICLE_TIERS,
  rand, pointInRect, defaultUpgrades,
} from './types';
import type { Obstacle, PickupKind, Tank, TankKind, WeatherKind, World } from './types';
import { unlock } from './achievements';

let obstacleSeed = 7;
function srand() {
  // deterministic-ish layout per restart (varies per call sequence)
  obstacleSeed = (obstacleSeed * 16807) % 2147483647;
  return obstacleSeed / 2147483647;
}

function makeObstacles(): Obstacle[] {
  const list: Obstacle[] = [];
  obstacleSeed = 7 + Math.floor(Math.random() * 1000);
  const tryPlace = (kind: Obstacle['kind'], count: number) => {
    let placed = 0;
    let guard = 0;
    while (placed < count && guard++ < 200) {
      const x = (srand() * 2 - 1) * (ARENA - 8);
      const z = (srand() * 2 - 1) * (ARENA - 8);
      if (Math.hypot(x, z) < 10) continue; // keep center clear
      let w = 2, d = 2, h = 2;
      if (kind === 'crate') { w = 1.6 + srand() * 1.2; d = 1.6 + srand() * 1.2; h = 2 + srand() * 1.4; }
      if (kind === 'wall') { const horiz = srand() > 0.5; w = horiz ? 4 + srand() * 2.5 : 1; d = horiz ? 1 : 4 + srand() * 2.5; h = 2.6 + srand() * 0.8; }
      if (kind === 'rock') { w = 1.8 + srand() * 1.6; d = 1.8 + srand() * 1.6; h = 1.6 + srand() * 1.6; }
      if (kind === 'barn') { w = 3.4; d = 2.6; h = 3.4; }
      if (kind === 'hay') { w = 1.7; d = 1.7; h = 2.4; }
      const cand: Obstacle = { x, z, w, d, h, kind, rot: 0 };
      // don't overlap existing obstacles
      if (list.some((o) => pointInRect(x, z, o, Math.max(w, d) + 3))) continue;
      list.push(cand);
      placed++;
    }
  };
  tryPlace('wall', 5);
  tryPlace('crate', 6);
  tryPlace('rock', 5);
  tryPlace('barn', 3);
  tryPlace('hay', 4);
  return list;
}

function makeTank(id: number, isPlayer: boolean, x: number, z: number, wave: number, kind: TankKind = 'medium'): Tank {
  const baseHp = isPlayer ? PLAYER_HP : 1 + Math.floor((wave - 1) / 2); // enemy hp grows every 2 waves
  const baseSpeed = isPlayer ? PLAYER_SPEED : Math.min(6.5 + wave * 0.35, 11);
  const baseFire = Math.max(1.3, 2.6 - wave * 0.12);
  // per-kind stat line
  let hp = baseHp;
  let speed = baseSpeed;
  let fireInterval = baseFire;
  let dmg = 12;
  let scale = 1;
  if (!isPlayer) {
    if (kind === 'light') {
      hp = 1;
      speed = Math.min(9 + wave * 0.4, 14);
      fireInterval = Math.max(1.0, 2.0 - wave * 0.08);
      dmg = 8;
      scale = 0.85;
    } else if (kind === 'heavy') {
      hp = baseHp * 2 + 1;
      speed = baseSpeed * 0.55;
      fireInterval = baseFire * 1.35;
      dmg = 16;
      scale = 1.25;
    } else if (kind === 'arty') {
      hp = 1 + Math.floor((wave - 1) / 3);
      speed = baseSpeed * 0.8;
      fireInterval = 4;
      dmg = 18;
    }
  }
  return {
    id,
    isPlayer,
    kind,
    dmg,
    pos: new THREE.Vector3(x, 0, z),
    hullRot: isPlayer ? 0 : Math.atan2(-x, -z),
    turretRot: isPlayer ? 0 : Math.atan2(-x, -z),
    hp,
    maxHp: hp,
    speed,
    cooldown: isPlayer ? 0 : rand(0.5, 2),
    recoil: 0,
    flash: 0,
    hitFlash: 0,
    spawnT: isPlayer ? 1 : 0,
    strafeDir: Math.random() > 0.5 ? 1 : -1,
    fireTimer: rand(1, 2.5),
    fireInterval,
    boss: false,
    scale,
    trackT: 0,
    gunT: 0,
    chargeT: 0,
    charging: 0,
    burstT: 0,
    chargeHitT: 0,
    summonT: 0,
    smokeCastT: 0,
    smokeUntil: 0,
    group: null,
  };
}

export function createWorld(best = 0): World {
  const w: World = {
    phase: 'menu',
    tanks: [],
    bullets: [],
    explosions: [],
    obstacles: makeObstacles(),
    score: 0,
    wave: 0,
    kills: 0,
    spawnQueue: 0,
    spawnTimer: 0,
    shake: 0,
    time: 0,
    nextId: 1,
    waveBanner: 0,
    best,
    upgrades: defaultUpgrades(),
    upgradeLevels: {},
    upgradeChoices: [],
    rerolled: false,
    pickups: [],
    buffs: { rapid: 0, damage: 0, shield: 0 },
    pickupTimer: 6,
    shieldProcWave: 0,
    floats: [],
    spottedT: 0,
    hitMarks: [],
    streak: 0,
    streakT: 0,
    announce: { text: '', t: 0 },
    unlocked: [],
    toasts: [],
    bounceCount: 0,
    particles: [],
    weather: 'clear',
    base: { active: false, x: 0, z: 0, progress: 0 },
    strikes: [],
    vehTier: 0,
  };
  const player = makeTank(w.nextId++, true, 0, 0, 0);
  player.scale = VEHICLE_TIERS[0].scale;
  w.tanks.push(player);
  return w;
}

export function startGame(w: World) {
  const best = Math.max(w.best, w.score);
  const fresh = createWorld(best);
  Object.assign(w, fresh);
  w.phase = 'playing';
  startWave(w, 1);
}

/** weather rotates each wave; wave 1 is always clear */
function rollWeather(n: number): WeatherKind {
  if (n <= 1) return 'clear';
  const r = Math.random();
  return r < 0.42 ? 'clear' : r < 0.62 ? 'night' : r < 0.82 ? 'rain' : 'fog';
}

/** place the capturable base flag on a clear spot (waves 2+) */
function placeBase(w: World) {
  if (w.wave < 2) {
    w.base.active = false;
    return;
  }
  for (let i = 0; i < 40; i++) {
    const x = rand(-ARENA * 0.55, ARENA * 0.55);
    const z = rand(-ARENA * 0.55, ARENA * 0.55);
    if (Math.hypot(x, z) < 10) continue;
    if (w.obstacles.some((o) => Math.abs(x - o.x) < o.w + 7 && Math.abs(z - o.z) < o.d + 7)) continue;
    w.base.active = true;
    w.base.x = x;
    w.base.z = z;
    w.base.progress = 0;
    return;
  }
  w.base.active = false;
}

export function startWave(w: World, n: number) {
  w.wave = n;
  w.waveBanner = 2.2;
  w.spawnQueue = n % 5 === 0 ? 3 + Math.floor(n / 2) : Math.min(3 + n, 14);
  w.spawnTimer = 0.5;
  w.weather = rollWeather(n);
  placeBase(w);
  // boss waves: every 5th wave fields a heavy boss tank
  if (n % 5 === 0) spawnBoss(w);
  if (n >= 5) unlock(w, 'wave5');
  if (n >= 10) unlock(w, 'wave10');
  // repair between waves (base + 纳米修复 upgrade); modules fully repaired too
  const p = w.tanks.find((t) => t.isPlayer);
  if (p) {
    p.hp = Math.min(p.maxHp, p.hp + 15 + w.upgrades.regen);
    p.trackT = 0;
    p.gunT = 0;
  }
  // airdrop a supply pickup near midfield
  spawnPickup(w);
}

/** enemy type mix by wave: mediums early, then lights, heavies, artillery join */
function rollEnemyKind(wave: number): TankKind {
  const r = Math.random();
  if (wave < 3) return 'medium';
  if (wave < 5) return r < 0.7 ? 'medium' : 'light';
  if (wave < 7) return r < 0.5 ? 'medium' : r < 0.82 ? 'light' : 'heavy';
  return r < 0.35 ? 'medium' : r < 0.6 ? 'light' : r < 0.84 ? 'heavy' : 'arty';
}

export function spawnEnemy(w: World) {
  // spawn at a random edge point away from player
  const p = w.tanks.find((t) => t.isPlayer);
  let x = 0, z = 0;
  for (let i = 0; i < 30; i++) {
    const side = Math.floor(Math.random() * 4);
    const t = rand(-ARENA + 6, ARENA - 6);
    const m = ARENA - 5;
    if (side === 0) { x = t; z = -m; }
    if (side === 1) { x = t; z = m; }
    if (side === 2) { x = -m; z = t; }
    if (side === 3) { x = m; z = t; }
    const clearOfObstacles = !w.obstacles.some((o) => pointInRect(x, z, o, 3));
    const farFromPlayer = !p || Math.hypot(x - p.pos.x, z - p.pos.z) > 26;
    if (clearOfObstacles && farFromPlayer) break;
  }
  const tank = makeTank(w.nextId++, false, x, z, w.wave, rollEnemyKind(w.wave));
  w.tanks.push(tank);
}

/** heavy boss tank: big, tough, slow, fires a 3-shell fan */
export function spawnBoss(w: World) {
  let x = 0;
  let z = 0;
  const p = playerTank(w);
  for (let i = 0; i < 30; i++) {
    const side = Math.floor(Math.random() * 4);
    const t = rand(-ARENA + 8, ARENA - 8);
    const m = ARENA - 6;
    if (side === 0) { x = t; z = -m; }
    if (side === 1) { x = t; z = m; }
    if (side === 2) { x = -m; z = t; }
    if (side === 3) { x = m; z = t; }
    const clear = !w.obstacles.some((o) => pointInRect(x, z, o, 4));
    const far = !p || Math.hypot(x - p.pos.x, z - p.pos.z) > 30;
    if (clear && far) break;
  }
  const boss = makeTank(w.nextId++, false, x, z, w.wave, 'heavy');
  boss.boss = true;
  boss.kind = 'heavy';
  boss.dmg = 12;
  boss.scale = 1.6;
  boss.maxHp = boss.hp = 6 + w.wave;
  boss.speed = 4.4;
  boss.fireInterval = 2.5;
  boss.chargeT = w.time + 4;  // first charge after 4s
  boss.burstT = w.time + 7;   // first radial burst after 7s
  boss.summonT = w.time + 9;  // first minion summon after 9s
  boss.smokeCastT = w.time + 6; // first smoke screen after 6s
  w.tanks.push(boss);
}

/** boss skill: summon a light escort tank at its flank */
export function summonAlly(w: World, boss: Tank, i: number) {
  const a = boss.hullRot + (i === 0 ? 2.2 : -2.2);
  const x = Math.max(-ARENA + 3, Math.min(ARENA - 3, boss.pos.x + Math.sin(a) * 6));
  const z = Math.max(-ARENA + 3, Math.min(ARENA - 3, boss.pos.z + Math.cos(a) * 6));
  const t = makeTank(w.nextId++, false, x, z, w.wave, 'light');
  w.tanks.push(t);
}

export function playerTank(w: World): Tank | undefined {
  return w.tanks.find((t) => t.isPlayer);
}

/* ---------- battlefield pickups ---------- */

const PICKUP_TABLE: { kind: PickupKind; weight: number }[] = [
  { kind: 'repair', weight: 28 },
  { kind: 'rapid', weight: 15 },
  { kind: 'damage', weight: 15 },
  { kind: 'shield', weight: 15 },
  { kind: 'score', weight: 20 },
  { kind: 'airstrike', weight: 8 },
];

export function rollPickupKind(w: World): PickupKind {
  const p = playerTank(w);
  const hurt = p && p.hp < p.maxHp * 0.5;
  const total = PICKUP_TABLE.reduce((s, e) => s + e.weight, 0) + (hurt ? 18 : 0);
  let r = Math.random() * total;
  for (const e of PICKUP_TABLE) {
    r -= e.weight + (hurt && e.kind === 'repair' ? 18 : 0);
    if (r <= 0) return e.kind;
  }
  return 'repair';
}

export function spawnPickup(w: World, kind?: PickupKind, at?: { x: number; z: number }) {
  if (w.pickups.length >= 4) return;
  let x = 0;
  let z = 0;
  if (at) {
    x = at.x;
    z = at.z;
  } else {
    const p = playerTank(w);
    for (let i = 0; i < 25; i++) {
      x = rand(-ARENA + 6, ARENA - 6);
      z = rand(-ARENA + 6, ARENA - 6);
      const clear = !w.obstacles.some((o) => pointInRect(x, z, o, 2.5));
      const nearPlayer = p && Math.hypot(x - p.pos.x, z - p.pos.z) < 8;
      if (clear && !nearPlayer) break;
    }
  }
  w.pickups.push({
    id: w.nextId++,
    kind: kind ?? rollPickupKind(w),
    pos: new THREE.Vector3(x, 0, z),
    age: 0,
  });
}
