import * as THREE from 'three';

export type Phase = 'menu' | 'playing' | 'wavebreak' | 'gameover' | 'paused';

export interface Obstacle {
  x: number;
  z: number;
  w: number; // half width
  d: number; // half depth
  h: number;
  kind: 'crate' | 'wall' | 'rock' | 'barn' | 'hay';
  rot: number;
}

export type TankKind = 'light' | 'medium' | 'heavy' | 'arty';

export interface Tank {
  id: number;
  isPlayer: boolean;
  kind: TankKind;
  dmg: number; // shell damage dealt by this tank
  pos: THREE.Vector3;
  hullRot: number;
  turretRot: number;
  hp: number;
  maxHp: number;
  speed: number;
  cooldown: number;
  recoil: number;
  flash: number;    // muzzle flash timer
  hitFlash: number; // damaged indicator timer
  spawnT: number;   // spawn-in animation 0..1
  // enemy AI
  strafeDir: number;
  fireTimer: number;
  fireInterval: number;
  // boss
  boss: boolean;
  scale: number;
  // module damage (world.time repair timestamps, 0 = intact)
  trackT: number; // tracks damaged: speed sharply reduced until this time
  gunT: number;   // gun damaged: reload slowed until this time
  // boss skills
  chargeT: number;    // next charge allowed at (world.time)
  charging: number;   // >0 while charging; ends at this timestamp
  burstT: number;     // next radial burst allowed at
  chargeHitT: number; // last ram contact damage timestamp
  summonT: number;    // next minion-summon allowed at
  smokeCastT: number; // next smoke-screen cast allowed at
  smokeUntil: number; // >0: boss hidden in smoke until this timestamp
  // mesh refs (imperative)
  group: THREE.Group | null;
}

export interface Bullet {
  id: number;
  active: boolean;
  fromPlayer: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  dmg: number;
}

/* ---------- upgrades ---------- */

export interface Upgrades {
  damage: number;         // player bullet damage
  cooldownMul: number;    // <1 = faster firing
  speedMul: number;
  turnMul: number;
  aimMul: number;         // turret tracking speed
  shells: number;         // bullets per volley
  bulletSpeedMul: number;
  armorReduce: number;    // flat damage reduction when hit
  regen: number;          // bonus repair at wave start
  scoreMul: number;       // score gain multiplier
  pickupRadius: number;   // pickup collect distance
  buffDurMul: number;     // pickup buff duration multiplier
  splash: number;         // splash damage to nearby enemies on hit
  critChance: number;     // 0..1, crit = 3x damage
  enemyBulletSpeedMul: number; // <1 slows enemy shells
  shieldProc: number;     // emergency shield levels (0 = disabled)
  enemyPenMul: number;    // <1 reduces enemy penetration chance against the player
  streakWin: number;      // bonus seconds added to the kill-streak window
}

export function defaultUpgrades(): Upgrades {
  return {
    damage: 1,
    cooldownMul: 1,
    speedMul: 1,
    turnMul: 1,
    aimMul: 1,
    shells: 1,
    bulletSpeedMul: 1,
    armorReduce: 0,
    regen: 0,
    scoreMul: 1,
    pickupRadius: 2.4,
    buffDurMul: 1,
    splash: 0,
    critChance: 0,
    enemyBulletSpeedMul: 1,
    shieldProc: 0,
    enemyPenMul: 1,
    streakWin: 0,
  };
}

/* ---------- battlefield pickups ---------- */

export type PickupKind = 'repair' | 'rapid' | 'damage' | 'shield' | 'score' | 'airstrike';

export interface Pickup {
  id: number;
  kind: PickupKind;
  pos: THREE.Vector3;
  age: number; // seconds since spawn (drives bob/spin/blink)
}

/** active pickup buffs — values are world.time expiry timestamps */
export interface Buffs {
  rapid: number;
  damage: number;
  shield: number;
}

/* ---------- floating combat text ---------- */

export interface FloatText {
  id: number;
  active: boolean;
  pos: THREE.Vector3;
  text: string;
  color: string;
  t: number;
  max: number;
}

export interface UpgradeDef {
  id: string;
  name: string;
  icon: string;
  max: number;
  desc: (u: Upgrades) => string;
  canOffer: (w: World) => boolean;
  apply: (w: World) => void;
}

export type WeatherKind = 'clear' | 'night' | 'rain' | 'fog';

/** player vehicle growth line (unlock by total kills in a run) */
export const VEHICLE_TIERS = [
  { kills: 0, name: '轻型战车', scale: 0.92, speedMul: 1.12, hpAdd: 0 },
  { kills: 8, name: '中型战车', scale: 1.05, speedMul: 1.0, hpAdd: 25 },
  { kills: 18, name: '重型战车', scale: 1.18, speedMul: 0.92, hpAdd: 60 },
  { kills: 30, name: '钢铁巨兽', scale: 1.32, speedMul: 0.85, hpAdd: 110 },
] as const;

/** capturable base flag state */
export interface BaseFlag {
  active: boolean;
  x: number;
  z: number;
  progress: number; // 0..1
}

/** one pending bomb in a staggered airstrike */
export interface Strike {
  at: number;
  tankId: number;
}

export interface Explosion {
  id: number;
  active: boolean;
  pos: THREE.Vector3;
  t: number;
  max: number;
  big: boolean;
}

/** lightweight ambient particle (dust / smoke / spark) */
export interface Particle {
  id: number;
  active: boolean;
  kind: 'dust' | 'smoke' | 'spark';
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  t: number;
  max: number;
  size: number;
}

export interface World {
  phase: Phase;
  tanks: Tank[];
  bullets: Bullet[];
  explosions: Explosion[];
  obstacles: Obstacle[];
  score: number;
  wave: number;
  kills: number;
  spawnQueue: number;
  spawnTimer: number;
  shake: number;
  time: number;
  nextId: number;
  waveBanner: number; // timer for "wave N" banner
  best: number;
  upgrades: Upgrades;
  upgradeLevels: Record<string, number>;
  upgradeChoices: UpgradeDef[];
  rerolled: boolean;
  pickups: Pickup[];
  buffs: Buffs;
  pickupTimer: number;
  shieldProcWave: number; // wave number in which emergency shield last fired
  floats: FloatText[];
  spottedT: number; // >0 while an enemy has line of sight on the player
  hitMarks: HitMark[];
  // kill streak
  streak: number;
  streakT: number; // streak window expiry (world.time)
  announce: { text: string; t: number }; // big center banner (连杀 etc.)
  // achievements
  unlocked: string[]; // achievement ids unlocked this run
  toasts: { id: number; icon: string; name: string; t: number }[];
  bounceCount: number; // enemy shells bounced off the player (achievement)
  // ambient particles
  particles: Particle[];
  // weather
  weather: WeatherKind;
  // base-capture mode
  base: BaseFlag;
  // staggered airstrike queue (perf: rolling barrage instead of one-frame burst)
  strikes: Strike[];
  // vehicle growth tier (index into VEHICLE_TIERS)
  vehTier: number;
}

export interface Input {
  throttle: number; // -1..1
  steer: number;    // -1..1
  fire: boolean;
  aim: THREE.Vector3 | null;
  aimMode: boolean; // right-mouse sniper view
}

/** incoming-hit direction marker for the HUD arc */
export interface HitMark {
  id: number;
  ang: number; // world-space angle from player toward attacker
  t: number;   // age
}

// ---------- constants ----------
export const ARENA = 56;          // half size of playable field
export const WALL_H = 3;
export const PLAYER_HP = 100;
export const PLAYER_SPEED = 13;
export const PLAYER_TURN = 2.4;   // rad/s
export const PLAYER_COOLDOWN = 0.38;
export const PLAYER_BULLET_SPEED = 60;
export const ENEMY_BULLET_SPEED = 34;
export const TANK_RADIUS = 1.7;
export const BULLET_LIFE = 3.0;

// ---------- helpers ----------
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** shortest-arc angle lerp */
export function angleLerp(a: number, b: number, t: number) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * clamp(t, 0, 1);
}

/** circle vs axis-aligned rect (obstacles are axis aligned; rot is cosmetic) */
export function circleHitsRect(cx: number, cz: number, r: number, o: Obstacle) {
  const nx = clamp(cx, o.x - o.w, o.x + o.w);
  const nz = clamp(cz, o.z - o.d, o.z + o.d);
  const dx = cx - nx;
  const dz = cz - nz;
  return dx * dx + dz * dz < r * r;
}

/** 2D segment vs rect intersection (for line of sight) */
export function segmentHitsRect(
  x1: number, z1: number, x2: number, z2: number, o: Obstacle,
) {
  // slab method
  const dx = x2 - x1;
  const dz = z2 - z1;
  let tmin = 0;
  let tmax = 1;
  const minX = o.x - o.w, maxX = o.x + o.w;
  const minZ = o.z - o.d, maxZ = o.z + o.d;
  if (Math.abs(dx) < 1e-9) {
    if (x1 < minX || x1 > maxX) return false;
  } else {
    let t1 = (minX - x1) / dx;
    let t2 = (maxX - x1) / dx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  if (Math.abs(dz) < 1e-9) {
    if (z1 < minZ || z1 > maxZ) return false;
  } else {
    let t1 = (minZ - z1) / dz;
    let t2 = (maxZ - z1) / dz;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  return true;
}

export function pointInRect(x: number, z: number, o: Obstacle, pad = 0) {
  return Math.abs(x - o.x) < o.w + pad && Math.abs(z - o.z) < o.d + pad;
}
