import * as THREE from 'three';
import {
  ARENA, BULLET_LIFE, ENEMY_BULLET_SPEED,
  PLAYER_BULLET_SPEED, PLAYER_COOLDOWN, PLAYER_TURN, TANK_RADIUS,
  angleLerp, circleHitsRect, clamp, rand, segmentHitsRect,
} from './types';
import type { Bullet, Explosion, FloatText, Input, Particle, PickupKind, Tank, World } from './types';
import { VEHICLE_TIERS } from './types';
import { playerTank, spawnEnemy, spawnPickup, summonAlly } from './world';
import { rollUpgrades } from './upgrades';
import { unlock } from './achievements';
import { SoundEngine } from './audio';

const _v = new THREE.Vector3();
// scratch bullet reused for boss ram contact damage (bypasses pen roll via isSplash)
const _ram: Bullet = {
  id: -1, active: false, fromPlayer: false,
  pos: new THREE.Vector3(), vel: new THREE.Vector3(0, 0, 1), life: 1, dmg: 18,
};
// scratch bullet reused for the airstrike pickup (fromPlayer, bypasses pen roll)
const _air: Bullet = {
  id: -2, active: false, fromPlayer: true,
  pos: new THREE.Vector3(), vel: new THREE.Vector3(0, 0, 1), life: 1, dmg: 4,
};

function tryMove(w: World, t: Tank, dx: number, dz: number) {
  const r = TANK_RADIUS;
  const attempt = (nx: number, nz: number) => {
    if (Math.abs(nx) > ARENA - r - 0.6 || Math.abs(nz) > ARENA - r - 0.6) return false;
    return !w.obstacles.some((o) => circleHitsRect(nx, nz, r, o));
  };
  const nx = t.pos.x + dx;
  const nz = t.pos.z + dz;
  if (attempt(nx, nz)) { t.pos.x = nx; t.pos.z = nz; return true; }
  if (attempt(nx, t.pos.z)) { t.pos.x = nx; return true; }
  if (attempt(t.pos.x, nz)) { t.pos.z = nz; return true; }
  return false;
}

function getExplosion(w: World): Explosion {
  let e = w.explosions.find((x) => !x.active);
  if (!e) {
    if (w.explosions.length >= 18) {
      e = w.explosions.reduce((a, b) => (a.t / a.max > b.t / b.max ? a : b));
    } else {
      e = { id: w.nextId++, active: false, pos: new THREE.Vector3(), t: 0, max: 1, big: false };
      w.explosions.push(e);
    }
  }
  return e;
}

/* ---------- floating combat text ---------- */

function getFloat(w: World): FloatText {
  let f = w.floats.find((x) => !x.active);
  if (!f) {
    if (w.floats.length >= 14) {
      f = w.floats.reduce((a, b) => (a.t / a.max > b.t / b.max ? a : b));
    } else {
      f = { id: w.nextId++, active: false, pos: new THREE.Vector3(), text: '', color: '#fff', t: 0, max: 0.9 };
      w.floats.push(f);
    }
  }
  return f;
}

export function spawnFloat(w: World, pos: THREE.Vector3, text: string, color: string) {
  const f = getFloat(w);
  f.active = true;
  f.pos.copy(pos);
  f.text = text;
  f.color = color;
  f.t = 0;
  f.max = 1.0;
}

/* ---------- ambient particles ---------- */

function getParticle(w: World): Particle {
  let p = w.particles.find((x) => !x.active);
  if (!p) {
    if (w.particles.length >= 90) {
      p = w.particles.reduce((a, b) => (a.t / a.max > b.t / b.max ? a : b));
    } else {
      p = {
        id: w.nextId++, active: false, kind: 'dust',
        pos: new THREE.Vector3(), vel: new THREE.Vector3(), t: 0, max: 1, size: 1,
      };
      w.particles.push(p);
    }
  }
  return p;
}

export function spawnParticle(
  w: World, kind: Particle['kind'], pos: THREE.Vector3, vel: THREE.Vector3, max: number, size: number,
) {
  const p = getParticle(w);
  p.active = true;
  p.kind = kind;
  p.pos.copy(pos);
  p.vel.copy(vel);
  p.t = 0;
  p.max = max;
  p.size = size;
}

const _pv = new THREE.Vector3();

/** bright hit sparks flying off the impact point */
export function spawnSparks(w: World, pos: THREE.Vector3, n: number) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2);
    _pv.set(Math.sin(a) * rand(2, 6), rand(2, 6), Math.cos(a) * rand(2, 6));
    spawnParticle(w, 'spark', pos, _pv, rand(0.3, 0.55), rand(0.5, 0.9));
  }
}

/** muzzle smoke puff after a shot */
function spawnMuzzleSmoke(w: World, pos: THREE.Vector3, dir: THREE.Vector3) {
  for (let i = 0; i < 2; i++) {
    _pv.set(dir.x * rand(1, 2.5) + rand(-0.5, 0.5), rand(0.8, 1.6), dir.z * rand(1, 2.5) + rand(-0.5, 0.5));
    spawnParticle(w, 'smoke', pos, _pv, rand(0.6, 1.0), rand(1.0, 1.6));
  }
}

/** dust kicked up behind a moving tank */
function spawnTrackDust(w: World, t: Tank) {
  _pv.set(t.pos.x - Math.sin(t.hullRot) * 1.8, 0.35, t.pos.z - Math.cos(t.hullRot) * 1.8);
  const vel = new THREE.Vector3(rand(-0.6, 0.6), rand(0.5, 1.1), rand(-0.6, 0.6));
  spawnParticle(w, 'dust', _pv, vel, rand(0.7, 1.2), rand(1.0, 1.8));
}

export function explode(w: World, pos: THREE.Vector3, big: boolean) {
  const e = getExplosion(w);
  e.active = true;
  e.pos.copy(pos);
  e.t = 0;
  e.max = big ? 1.1 : 0.55;
  e.big = big;
}

function fireBullet(w: World, t: Tank, fromPlayer: boolean, spread: number, sound: SoundEngine, silent = false) {
  const a = t.turretRot + spread;
  const dir = _v.set(Math.sin(a), 0, Math.cos(a));
  let b = w.bullets.find((x) => !x.active);
  if (!b) {
    if (w.bullets.length >= 48) {
      b = w.bullets.reduce((p, c) => (p.life < c.life ? p : c));
    } else {
      b = { id: w.nextId++, active: false, fromPlayer, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, dmg: 1 };
      w.bullets.push(b);
    }
  }
  b.active = true;
  b.fromPlayer = fromPlayer;
  b.pos.copy(t.pos).addScaledVector(dir, 4.0 * t.scale);
  b.pos.y = 1.8 * t.scale;
  b.vel.copy(dir).multiplyScalar(
    fromPlayer
      ? PLAYER_BULLET_SPEED * w.upgrades.bulletSpeedMul
      : ENEMY_BULLET_SPEED * (t.kind === 'arty' ? 1.35 : 1) * w.upgrades.enemyBulletSpeedMul,
  );
  b.life = BULLET_LIFE;
  if (fromPlayer) {
    const u = w.upgrades;
    let dmg = u.damage;
    if (w.time < w.buffs.damage) dmg *= 2;               // 狂暴 buff
    if (Math.random() < u.critChance) dmg *= 3;          // 弱点洞悉 crit
    b.dmg = dmg;
  } else {
    b.dmg = t.dmg;                                       // per-kind shell damage
  }
  t.recoil = 0.55;
  t.flash = 0.09;
  spawnMuzzleSmoke(w, b.pos, dir);
  if (fromPlayer) {
    const rapid = w.time < w.buffs.rapid ? 0.5 : 1;      // 急速 buff
    const gunMul = w.time < t.gunT ? 1.6 : 1;            // 火炮受损 penalty
    t.cooldown = PLAYER_COOLDOWN * w.upgrades.cooldownMul * rapid * gunMul;
    w.shake = Math.min(w.shake + 0.12, 0.5);
    if (!silent) sound.shoot();
  } else if (!silent) {
    sound.enemyShoot();
  }
}

function hasLOS(w: World, a: THREE.Vector3, b: THREE.Vector3) {
  return !w.obstacles.some((o) => segmentHitsRect(a.x, a.z, b.x, b.z, o));
}

function damageTank(w: World, t: Tank, dmg: number, b: Bullet, sound: SoundEngine, isSplash = false) {
  // energy shield: full immunity while active
  if (t.isPlayer && w.time < w.buffs.shield) {
    b.active = false;
    explode(w, b.pos, false);
    sound.hit();
    return;
  }

  // --- armor penetration: hit zone from bullet heading vs hull facing ---
  let zone: 'front' | 'side' | 'rear' = 'side';
  if (!isSplash) {
    // boss smoke screen: shells get lost in the cloud
    if (t.boss && w.time < t.smokeUntil && Math.random() < 0.55) {
      b.active = false;
      spawnParticle(w, 'smoke', b.pos, new THREE.Vector3(rand(-0.5, 0.5), 1.2, rand(-0.5, 0.5)), 0.8, 1.5);
      return;
    }
    const fx = Math.sin(t.hullRot);
    const fz = Math.cos(t.hullRot);
    const vl = Math.hypot(b.vel.x, b.vel.z) || 1;
    const dot = (b.vel.x * fx + b.vel.z * fz) / vl; // -1 = front hit .. +1 = rear hit
    if (dot < -0.5) zone = 'front';
    else if (dot > 0.5) zone = 'rear';
    let penChance = 0.75 + (zone === 'rear' ? 0.15 : zone === 'front' ? -0.2 : 0);
    if (t.boss) penChance -= 0.15; // boss heavy armor
    if (t.isPlayer) penChance *= w.upgrades.enemyPenMul; // 复合装甲
    penChance = clamp(penChance, 0.1, 0.95);
    if (Math.random() > penChance) {
      // ricochet — shell bounces off, no damage
      b.active = false;
      explode(w, b.pos, false);
      spawnFloat(w, t.pos, '跳弹！', '#93c5fd');
      spawnSparks(w, b.pos, 6);
      sound.ricochet();
      if (t.isPlayer) {
        w.bounceCount++;
        if (w.bounceCount >= 5) unlock(w, 'bounce5');
      }
      return;
    }
    dmg = Math.max(1, Math.round(dmg * (zone === 'rear' ? 1.5 : zone === 'front' ? 0.7 : 1)));
  }

  if (t.isPlayer) dmg = Math.max(4, dmg - w.upgrades.armorReduce);
  t.hp -= dmg;
  t.hitFlash = 0.18;
  b.active = false;

  // module damage on penetration: 12% tracks / 8% gun
  if (!isSplash && t.hp > 0) {
    const roll = Math.random();
    if (roll < 0.12 && w.time >= t.trackT) {
      t.trackT = w.time + 4;
      spawnFloat(w, t.pos, '履带受损！', '#fbbf24');
      sound.moduleHit();
    } else if (roll < 0.2 && w.time >= t.gunT) {
      t.gunT = w.time + 5;
      spawnFloat(w, t.pos, '火炮受损！', '#fb923c');
      sound.moduleHit();
    }
  }

  // 应急护盾: once per wave when armor drops below 25%
  if (
    t.isPlayer && t.hp > 0 && t.hp <= t.maxHp * 0.25 &&
    w.upgrades.shieldProc > 0 && w.shieldProcWave !== w.wave
  ) {
    w.shieldProcWave = w.wave;
    w.buffs.shield = w.time + 2 + w.upgrades.shieldProc * 1.5;
    sound.powerup();
  }

  if (t.hp <= 0) {
    explode(w, t.pos, true);
    w.shake = Math.min(w.shake + (t.isPlayer ? 1.2 : 0.55), 1.4);
    sound.explosion(true);
    if (t.isPlayer) {
      w.phase = 'gameover';
      w.best = Math.max(w.best, w.score);
      sound.gameover();
    } else {
      w.kills++;
      // kill streak: chain within the window for announcements + bonus score
      w.streak = w.time < w.streakT ? w.streak + 1 : 1;
      w.streakT = w.time + 3 + w.upgrades.streakWin;
      if (w.streak >= 2) {
        const names = ['', '', '双杀！', '三连杀！', '四连杀！', '五连杀！', '六连杀！', '七连杀！', '八连杀！', '九连杀！', '十连杀！'];
        w.announce = { text: names[Math.min(w.streak, 10)], t: 1.4 };
        w.score += Math.round(w.streak * 25 * w.upgrades.scoreMul);
        sound.streak(w.streak);
      }
      if (w.streak >= 5) unlock(w, 'streak5');
      unlock(w, 'firstblood');
      if (w.kills >= 10) unlock(w, 'tenkills');
      if (t.boss) unlock(w, 'bosskiller');
      // vehicle growth line: new chassis at kill milestones
      while (w.vehTier + 1 < VEHICLE_TIERS.length && w.kills >= VEHICLE_TIERS[w.vehTier + 1].kills) {
        w.vehTier++;
        const tier = VEHICLE_TIERS[w.vehTier];
        const p = playerTank(w);
        if (p) {
          p.scale = tier.scale;
          p.maxHp += tier.hpAdd;
          p.hp = Math.min(p.maxHp, p.hp + tier.hpAdd);
        }
        w.announce = { text: `战车升级：${tier.name}！`, t: 1.6 };
        sound.achievement();
        if (w.vehTier === VEHICLE_TIERS.length - 1) unlock(w, 'steelbeast');
      }
      const gain = t.boss
        ? Math.round((400 + w.wave * 60) * w.upgrades.scoreMul)
        : Math.round((100 + (w.wave - 1) * 25) * w.upgrades.scoreMul);
      w.score += gain;
      spawnFloat(w, t.pos, `+${gain}`, t.boss ? '#fbbf24' : '#ffd34d');
      // drop supplies: boss always drops two, normal enemies 30%
      if (t.boss) {
        spawnPickup(w, undefined, { x: t.pos.x + 2, z: t.pos.z });
        spawnPickup(w, undefined, { x: t.pos.x - 2, z: t.pos.z - 2 });
      } else if (Math.random() < 0.3) {
        spawnPickup(w, undefined, { x: t.pos.x, z: t.pos.z });
      }
    }
    const i = w.tanks.indexOf(t);
    if (i >= 0) w.tanks.splice(i, 1);
  } else {
    explode(w, b.pos, false);
    sound.hit();
    spawnSparks(w, b.pos, 4);
    const rearHit = zone === 'rear' && !isSplash;
    spawnFloat(
      w, t.pos,
      t.isPlayer ? `-${dmg}` : rearHit ? `重创 ${dmg}` : `${dmg}`,
      t.isPlayer ? '#f87171' : rearHit ? '#fdba74' : '#fde68a',
    );
    if (t.isPlayer) {
      // record attack direction for the HUD damage arc
      w.hitMarks.push({
        id: w.nextId++,
        ang: Math.atan2(b.pos.x - t.pos.x, b.pos.z - t.pos.z),
        t: 0,
      });
      if (w.hitMarks.length > 4) w.hitMarks.shift();
      w.shake = Math.min(w.shake + 0.45, 1.2);
      sound.playerHit();
    }
  }

  // 破片弹头: splash damage to other enemies near the impact
  if (!isSplash && b.fromPlayer && w.upgrades.splash > 0) {
    for (const other of [...w.tanks]) {
      if (other.isPlayer || other === t || other.spawnT < 0.5) continue;
      const d = Math.hypot(other.pos.x - b.pos.x, other.pos.z - b.pos.z);
      if (d < 4.5) damageTank(w, other, w.upgrades.splash, b, sound, true);
    }
  }
}

function updatePlayer(w: World, t: Tank, input: Input, dt: number, sound: SoundEngine) {
  const u = w.upgrades;
  // tank-style controls: throttle + steer
  t.hullRot += input.steer * PLAYER_TURN * u.turnMul * dt * (input.throttle < -0.1 ? -1 : 1);
  const trackMul = w.time < t.trackT ? 0.45 : 1;         // 履带受损: crawls
  const tierMul = VEHICLE_TIERS[w.vehTier].speedMul;     // chassis tier
  const spd = t.speed * u.speedMul * tierMul * input.throttle * (input.throttle < 0 ? 0.6 : 1) * trackMul;
  if (Math.abs(spd) > 0.01) {
    const dx = Math.sin(t.hullRot) * spd * dt;
    const dz = Math.cos(t.hullRot) * spd * dt;
    tryMove(w, t, dx, dz);
    if ((w.time % 0.12) < dt) spawnTrackDust(w, t); // kicked-up dust
  }
  // turret follows mouse aim
  if (input.aim) {
    const target = Math.atan2(input.aim.x - t.pos.x, input.aim.z - t.pos.z);
    t.turretRot = angleLerp(t.turretRot, target, 12 * u.aimMul * dt);
  }
  // volley fire (shells fan out slightly)
  if (w.phase === 'playing' && input.fire && t.cooldown <= 0) {
    for (let i = 0; i < u.shells; i++) {
      const fan = (i - (u.shells - 1) / 2) * 0.055;
      fireBullet(w, t, true, fan + rand(-0.012, 0.012), sound, i > 0);
    }
  }
}

function updateEnemy(w: World, t: Tank, p: Tank, dt: number, sound: SoundEngine) {
  const dx = p.pos.x - t.pos.x;
  const dz = p.pos.z - t.pos.z;
  const dist = Math.hypot(dx, dz);
  const trackMul = w.time < t.trackT ? (t.boss ? 0.35 : 0.15) : 1; // 履带受损

  // ---- boss skills ----
  if (t.boss && w.time < t.charging) {
    // 狂暴冲锋: rush straight at the player, ram on contact, no firing
    const ang = Math.atan2(dx, dz);
    t.hullRot = angleLerp(t.hullRot, ang, 5 * dt);
    t.turretRot = angleLerp(t.turretRot, ang, 3 * dt);
    const spd = t.speed * 3 * trackMul;
    tryMove(w, t, Math.sin(t.hullRot) * spd * dt, Math.cos(t.hullRot) * spd * dt);
    if (dist < TANK_RADIUS * (t.scale + 1) + 0.4 && w.time - t.chargeHitT > 1.0) {
      t.chargeHitT = w.time;
      _ram.pos.copy(t.pos);
      _ram.active = true;
      damageTank(w, p, 18, _ram, sound, true);
    }
    return;
  }
  if (t.boss && w.time >= t.chargeT && dist > 9 && dist < 42 && t.spawnT >= 1) {
    t.charging = w.time + 1.3;
    t.chargeT = w.time + rand(7, 10);
    spawnFloat(w, t.pos, '冲锋！', '#ef4444');
    sound.bossCharge();
  }
  if (t.boss && w.time >= t.burstT && dist < 48 && t.spawnT >= 1) {
    // 全弹齐射: ring of 12 shells
    t.burstT = w.time + rand(11, 14);
    spawnFloat(w, t.pos, '全弹齐射！', '#f87171');
    sound.bossBurst();
    for (let i = 0; i < 12; i++) {
      fireBullet(w, t, false, -t.turretRot + (i / 12) * Math.PI * 2, sound, i > 0);
    }
  }
  if (t.boss && t.spawnT >= 1) {
    // 召唤援军: two light escorts roll in
    const foes = w.tanks.reduce((n, x) => n + (x.isPlayer ? 0 : 1), 0);
    if (w.time >= t.summonT && foes < 12) {
      t.summonT = w.time + rand(14, 18);
      spawnFloat(w, t.pos, '召唤援军！', '#fb7185');
      sound.summon();
      summonAlly(w, t, 0);
      summonAlly(w, t, 1);
    }
    // 烟雾弹: vanish into a smoke screen that swallows incoming shells
    if (w.time >= t.smokeCastT && dist < 42) {
      t.smokeCastT = w.time + rand(16, 20);
      t.smokeUntil = w.time + 4.5;
      spawnFloat(w, t.pos, '烟雾弹！', '#a8a29e');
      sound.smokePop();
      for (let i = 0; i < 12; i++) {
        const a = rand(0, Math.PI * 2);
        _pv.set(t.pos.x + Math.sin(a) * rand(0.5, 2.5), rand(0.4, 1.6), t.pos.z + Math.cos(a) * rand(0.5, 2.5));
        const vel = new THREE.Vector3(rand(-0.4, 0.4), rand(0.3, 0.9), rand(-0.4, 0.4));
        spawnParticle(w, 'smoke', _pv, vel, rand(2.5, 4), rand(2.2, 3.4));
      }
    }
    // smoke keeps billowing while the screen is up
    if (w.time < t.smokeUntil && (w.time % 0.18) < dt) {
      _pv.set(t.pos.x + rand(-1.5, 1.5), rand(0.5, 1.8), t.pos.z + rand(-1.5, 1.5));
      const vel = new THREE.Vector3(rand(-0.3, 0.3), rand(0.3, 0.8), rand(-0.3, 0.3));
      spawnParticle(w, 'smoke', _pv, vel, rand(1.5, 2.5), rand(2.0, 3.0));
    }
  }

  // pick a desired direction (artillery keeps longer range)
  const keepMin = t.kind === 'arty' ? 26 : 13;
  const keepMax = t.kind === 'arty' ? 40 : 26;
  let want: number;
  if (dist > keepMax) want = Math.atan2(dx, dz);
  else if (dist < keepMin) want = Math.atan2(-dx, -dz);
  else want = Math.atan2(dx, dz) + (Math.PI / 2) * t.strafeDir;

  // occasionally change strafe direction
  if (Math.random() < dt * 0.25) t.strafeDir *= -1;

  // probe for obstacle avoidance
  const probe = (ang: number) => {
    const px = t.pos.x + Math.sin(ang) * 3.2;
    const pz = t.pos.z + Math.cos(ang) * 3.2;
    if (Math.abs(px) > ARENA - 3 || Math.abs(pz) > ARENA - 3) return false;
    return !w.obstacles.some((o) => circleHitsRect(px, pz, TANK_RADIUS + 0.4, o));
  };
  let moveAng: number | null = null;
  for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6]) {
    if (probe(want + off)) { moveAng = want + off; break; }
  }
  if (moveAng !== null) {
    t.hullRot = angleLerp(t.hullRot, moveAng, 3.2 * dt);
    const spd = t.speed * (dist < 15 ? 0.75 : 1) * trackMul;
    tryMove(w, t, Math.sin(t.hullRot) * spd * dt, Math.cos(t.hullRot) * spd * dt);
    if (spd > 0.5 && (w.time % 0.15) < dt) spawnTrackDust(w, t);
  }

  // turret tracks player (with a bit of lag)
  const aimAng = Math.atan2(dx, dz);
  t.turretRot = angleLerp(t.turretRot, aimAng, (2.2 + w.wave * 0.15) * dt);

  // "sixth sense": enemy close by with line of sight lights the player up
  if (dist < 38 && hasLOS(w, t.pos, p.pos)) w.spottedT = 0.6;

  // fire when ready, in range, with clear line of sight and roughly aimed
  const fireRange = t.kind === 'arty' ? 62 : 46;
  t.fireTimer -= dt;
  if (t.fireTimer <= 0 && dist < fireRange && t.spawnT >= 1) {
    let d = (aimAng - t.turretRot) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    if (Math.abs(d) < 0.12 && hasLOS(w, t.pos, p.pos)) {
      const spread = rand(-1, 1) * Math.max(0.02, 0.09 - w.wave * 0.005);
      if (t.boss) {
        // boss fires a 3-shell fan
        for (let i = -1; i <= 1; i++) {
          fireBullet(w, t, false, spread + i * 0.09, sound, i !== 0);
        }
      } else {
        fireBullet(w, t, false, spread, sound);
      }
      t.fireTimer = t.fireInterval * rand(0.85, 1.25) * (w.time < t.gunT ? 1.8 : 1);
    } else {
      t.fireTimer = 0.25; // re-check soon
    }
  }
}

/** apply a collected pickup */
function applyPickup(w: World, kind: PickupKind, sound: SoundEngine) {
  const p = playerTank(w);
  const dur = w.upgrades.buffDurMul;
  const at = p ? p.pos : undefined;
  switch (kind) {
    case 'repair':
      if (p) {
        p.hp = Math.min(p.maxHp, p.hp + 30);
        if (at) spawnFloat(w, at, '+30 装甲', '#4ade80');
      }
      break;
    case 'rapid':
      w.buffs.rapid = w.time + 8 * dur;
      if (at) spawnFloat(w, at, '急速装填！', '#facc15');
      break;
    case 'damage':
      w.buffs.damage = w.time + 8 * dur;
      if (at) spawnFloat(w, at, '狂暴！', '#ef4444');
      break;
    case 'shield':
      w.buffs.shield = w.time + 6 * dur;
      if (at) spawnFloat(w, at, '能量护盾！', '#22d3ee');
      break;
    case 'score': {
      const gain = Math.round(150 * w.upgrades.scoreMul);
      w.score += gain;
      if (at) spawnFloat(w, at, `+${gain}`, '#fbbf24');
      break;
    }
    case 'airstrike': {
      // 空袭支援: rolling barrage — queue one bomb per enemy, staggered for perf
      if (at) spawnFloat(w, at, '空袭支援！', '#67e8f9');
      unlock(w, 'airstrike');
      sound.airstrike();
      w.shake = Math.min(w.shake + 0.7, 1.4);
      let i = 0;
      for (const e of w.tanks) {
        if (e.isPlayer) continue;
        w.strikes.push({ at: w.time + 0.2 + i * 0.13, tankId: e.id });
        i++;
      }
      break;
    }
  }
  sound.pickup();
}

export function updateWorld(w: World, input: Input, dt: number, sound: SoundEngine) {
  w.time += dt;
  w.shake *= Math.exp(-3.2 * dt);
  if (w.waveBanner > 0) w.waveBanner -= dt;
  if (w.spottedT > 0) w.spottedT -= dt;
  for (let i = w.hitMarks.length - 1; i >= 0; i--) {
    w.hitMarks[i].t += dt;
    if (w.hitMarks[i].t > 1.4) w.hitMarks.splice(i, 1);
  }
  if (w.announce.t > 0) w.announce.t -= dt;
  for (let i = w.toasts.length - 1; i >= 0; i--) {
    w.toasts[i].t += dt;
    if (w.toasts[i].t > 3.2) w.toasts.splice(i, 1);
  }

  const active = w.phase === 'playing' || w.phase === 'wavebreak';

  // common timers
  for (const t of w.tanks) {
    if (t.cooldown > 0) t.cooldown -= dt;
    if (t.flash > 0) t.flash -= dt;
    if (t.hitFlash > 0) t.hitFlash -= dt;
    t.recoil *= Math.exp(-9 * dt);
    if (t.spawnT < 1) t.spawnT = Math.min(1, t.spawnT + dt * 1.4);
  }

  const p = playerTank(w);

  if (active && p) {
    updatePlayer(w, p, input, dt, sound);
    // enemies
    for (const t of [...w.tanks]) {
      if (!t.isPlayer) updateEnemy(w, t, p, dt, sound);
    }
    // tank-vs-tank separation
    for (let i = 0; i < w.tanks.length; i++) {
      for (let j = i + 1; j < w.tanks.length; j++) {
        const a = w.tanks[i], b = w.tanks[j];
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz);
        const min = TANK_RADIUS * (a.scale + b.scale);
        if (d > 0.001 && d < min) {
          const push = (min - d) / 2;
          const ux = dx / d, uz = dz / d;
          tryMove(w, a, -ux * push, -uz * push);
          tryMove(w, b, ux * push, uz * push);
        }
      }
    }
  }

  // bullets
  for (const b of w.bullets) {
    if (!b.active) continue;
    b.life -= dt;
    if (b.life <= 0) { b.active = false; continue; }
    b.pos.addScaledVector(b.vel, dt);
    // arena bounds
    if (Math.abs(b.pos.x) > ARENA + 1 || Math.abs(b.pos.z) > ARENA + 1) {
      explode(w, b.pos, false);
      b.active = false;
      continue;
    }
    // obstacles
    if (w.obstacles.some((o) => circleHitsRect(b.pos.x, b.pos.z, 0.25, o))) {
      explode(w, b.pos, false);
      b.active = false;
      continue;
    }
    // tanks
    for (const t of [...w.tanks]) {
      if (t.isPlayer === b.fromPlayer) continue;
      if (t.spawnT < 0.5) continue;
      const ddx = t.pos.x - b.pos.x;
      const ddz = t.pos.z - b.pos.z;
      const rr = TANK_RADIUS * t.scale;
      if (ddx * ddx + ddz * ddz < rr * rr) {
        damageTank(w, t, b.dmg, b, sound);
        break;
      }
    }
  }

  // explosions age
  for (const e of w.explosions) {
    if (!e.active) continue;
    e.t += dt;
    if (e.t >= e.max) e.active = false;
  }

  // ambient particles age / integrate
  for (const pt of w.particles) {
    if (!pt.active) continue;
    pt.t += dt;
    if (pt.t >= pt.max) { pt.active = false; continue; }
    pt.pos.addScaledVector(pt.vel, dt);
    if (pt.kind === 'spark') {
      pt.vel.y -= 14 * dt;
      if (pt.pos.y < 0.05) pt.active = false;
    } else {
      pt.vel.multiplyScalar(Math.max(0, 1 - 1.6 * dt)); // drag
    }
  }

  // staggered airstrike bombs (one at a time — avoids a light/particle spike)
  for (let i = w.strikes.length - 1; i >= 0; i--) {
    const s = w.strikes[i];
    if (w.time < s.at) continue;
    w.strikes.splice(i, 1);
    const e = w.tanks.find((x) => x.id === s.tankId);
    if (!e || e.isPlayer) continue;
    explode(w, e.pos, true);
    _air.pos.set(e.pos.x, 1.5, e.pos.z);
    _air.active = true;
    damageTank(w, e, 4, _air, sound, true);
  }

  // base-capture mode: hold the flag circle to capture
  if (w.phase === 'playing' && w.base.active) {
    const R = 6;
    const p = playerTank(w);
    const pIn = !!p && Math.hypot(p.pos.x - w.base.x, p.pos.z - w.base.z) < R;
    const eIn = w.tanks.some(
      (t) => !t.isPlayer && t.spawnT >= 1 && Math.hypot(t.pos.x - w.base.x, t.pos.z - w.base.z) < R,
    );
    if (pIn && !eIn) {
      w.base.progress += dt / 6; // 6s to capture
      if (w.base.progress >= 1) {
        w.base.active = false;
        const gain = Math.round(250 * w.upgrades.scoreMul);
        w.score += gain;
        if (p) p.hp = Math.min(p.maxHp, p.hp + 20);
        spawnPickup(w, undefined, new THREE.Vector3(w.base.x + 3.5, 0, w.base.z));
        spawnPickup(w, undefined, new THREE.Vector3(w.base.x - 3.5, 0, w.base.z));
        if (p) spawnFloat(w, p.pos, `+${gain}`, '#4ade80');
        w.announce = { text: '基地已占领！', t: 1.4 };
        sound.achievement();
        unlock(w, 'occupier');
      }
    } else if (eIn && !pIn) {
      w.base.progress = Math.max(0, w.base.progress - dt / 8); // enemies erode progress
    }
  }

  // floating texts age
  for (const f of w.floats) {
    if (!f.active) continue;
    f.t += dt;
    if (f.t >= f.max) f.active = false;
  }

  // pickups: spawn drip + aging + collection
  if (w.phase === 'playing') {
    w.pickupTimer -= dt;
    if (w.pickupTimer <= 0) {
      spawnPickup(w);
      w.pickupTimer = rand(7, 12);
    }
  }
  for (let i = w.pickups.length - 1; i >= 0; i--) {
    const pk = w.pickups[i];
    pk.age += dt;
    if (pk.age > 24) {
      w.pickups.splice(i, 1);
      continue;
    }
    const pl = playerTank(w);
    if (active && pl && pl.spawnT >= 1) {
      const d = Math.hypot(pl.pos.x - pk.pos.x, pl.pos.z - pk.pos.z);
      if (d < w.upgrades.pickupRadius) {
        applyPickup(w, pk.kind, sound);
        w.pickups.splice(i, 1);
      }
    }
  }

  // wave flow
  if (w.phase === 'playing') {
    const enemiesLeft = w.tanks.filter((t) => !t.isPlayer).length;
    if (w.spawnQueue > 0) {
      w.spawnTimer -= dt;
      if (w.spawnTimer <= 0 && enemiesLeft < 10) {
        spawnEnemy(w);
        w.spawnQueue--;
        w.spawnTimer = 1.1;
      }
    } else if (enemiesLeft === 0) {
      // wave cleared -> intermission upgrade shop (waits for player pick)
      w.phase = 'wavebreak';
      w.score += Math.round(50 * w.wave * w.upgrades.scoreMul);
      w.upgradeChoices = rollUpgrades(w);
      w.rerolled = false;
    }
  }

  // clamp aim point inside arena for stability
  if (input.aim) {
    input.aim.x = clamp(input.aim.x, -ARENA, ARENA);
    input.aim.z = clamp(input.aim.z, -ARENA, ARENA);
  }
}
