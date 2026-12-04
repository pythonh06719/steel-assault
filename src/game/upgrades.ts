import type { UpgradeDef, World } from './types';
import { playerTank } from './world';

export const UPGRADE_POOL: UpgradeDef[] = [
  {
    id: 'damage',
    name: '穿甲弹',
    icon: '💥',
    max: 4,
    desc: (u) => `炮弹伤害 +1（当前 ${u.damage}）`,
    canOffer: () => true,
    apply: (w) => { w.upgrades.damage += 1; },
  },
  {
    id: 'reload',
    name: '急速装填',
    icon: '⚡',
    max: 4,
    desc: (u) => `射击间隔 −20%（当前 ${Math.round(u.cooldownMul * 100)}%）`,
    canOffer: () => true,
    apply: (w) => { w.upgrades.cooldownMul *= 0.8; },
  },
  {
    id: 'twin',
    name: '双联装炮管',
    icon: '⚔️',
    max: 2,
    desc: (u) => `每次齐射 +1 发（当前 ${u.shells} 发）`,
    canOffer: () => true,
    apply: (w) => { w.upgrades.shells += 1; },
  },
  {
    id: 'engine',
    name: '超速引擎',
    icon: '🚀',
    max: 3,
    desc: () => '移动速度 +18%，转向速度 +10%',
    canOffer: () => true,
    apply: (w) => { w.upgrades.speedMul *= 1.18; w.upgrades.turnMul *= 1.1; },
  },
  {
    id: 'firecontrol',
    name: '精准火控',
    icon: '🎯',
    max: 3,
    desc: () => '炮弹初速 +25%，炮塔转速 +30%',
    canOffer: () => true,
    apply: (w) => { w.upgrades.bulletSpeedMul *= 1.25; w.upgrades.aimMul *= 1.3; },
  },
  {
    id: 'armor',
    name: '强化装甲',
    icon: '🛡️',
    max: 5,
    desc: () => '装甲上限 +25，并立即修复 25',
    canOffer: () => true,
    apply: (w) => {
      const p = playerTank(w);
      if (p) {
        p.maxHp += 25;
        p.hp = Math.min(p.maxHp, p.hp + 25);
      }
    },
  },
  {
    id: 'reactive',
    name: '反应装甲',
    icon: '🧱',
    max: 3,
    desc: (u) => `每次受击伤害 −3（当前 −${u.armorReduce}）`,
    canOffer: () => true,
    apply: (w) => { w.upgrades.armorReduce += 3; },
  },
  {
    id: 'repair',
    name: '战场大修',
    icon: '🔧',
    max: 99,
    desc: () => '立即恢复 50% 最大装甲',
    canOffer: (w) => {
      const p = playerTank(w);
      return !!p && p.hp < p.maxHp * 0.9;
    },
    apply: (w) => {
      const p = playerTank(w);
      if (p) p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.5);
    },
  },
  {
    id: 'regen',
    name: '纳米修复',
    icon: '🧬',
    max: 3,
    desc: (u) => `每波开始时额外修复 +12（当前共 ${15 + u.regen}）`,
    canOffer: () => true,
    apply: (w) => { w.upgrades.regen += 12; },
  },
  {
    id: 'bounty',
    name: '赏金猎人',
    icon: '💰',
    max: 3,
    desc: (u) => `所有得分 +25%（当前 ×${u.scoreMul.toFixed(2)}）`,
    canOffer: () => true,
    apply: (w) => { w.upgrades.scoreMul *= 1.25; },
  },
  {
    id: 'magnet',
    name: '磁力线圈',
    icon: '🧲',
    max: 3,
    desc: (u) => `道具拾取半径 +1.6（当前 ${u.pickupRadius.toFixed(1)}m）`,
    canOffer: () => true,
    apply: (w) => { w.upgrades.pickupRadius += 1.6; },
  },
  {
    id: 'battery',
    name: '能量电池',
    icon: '🔋',
    max: 2,
    desc: (u) => `道具增益时长 +50%（当前 ×${u.buffDurMul.toFixed(1)}）`,
    canOffer: () => true,
    apply: (w) => { w.upgrades.buffDurMul += 0.5; },
  },
  {
    id: 'frag',
    name: '破片弹头',
    icon: '🧨',
    max: 3,
    desc: (u) => `命中后溅射周围敌军 ${u.splash + 1} 点伤害`,
    canOffer: () => true,
    apply: (w) => { w.upgrades.splash += 1; },
  },
  {
    id: 'crit',
    name: '弱点洞悉',
    icon: '🎲',
    max: 3,
    desc: (u) => `暴击率 +12%（当前 ${Math.round(u.critChance * 100)}%，3 倍伤害）`,
    canOffer: () => true,
    apply: (w) => { w.upgrades.critChance += 0.12; },
  },
  {
    id: 'jammer',
    name: '干扰电波',
    icon: '📡',
    max: 2,
    desc: (u) => `敌方弹速 −15%（当前 ×${u.enemyBulletSpeedMul.toFixed(2)}）`,
    canOffer: () => true,
    apply: (w) => { w.upgrades.enemyBulletSpeedMul *= 0.85; },
  },
  {
    id: 'eshield',
    name: '应急护盾',
    icon: '🛟',
    max: 2,
    desc: () => '每波一次：装甲低于 25% 时自动生成短暂护盾',
    canOffer: () => true,
    apply: (w) => { w.upgrades.shieldProc += 1; },
  },
  {
    id: 'composite',
    name: '复合装甲',
    icon: '🪖',
    max: 3,
    desc: (u) => `敌方炮弹穿透率 −15%（当前 ×${u.enemyPenMul.toFixed(2)}）`,
    canOffer: () => true,
    apply: (w) => { w.upgrades.enemyPenMul *= 0.85; },
  },
  {
    id: 'killer',
    name: '连环杀手',
    icon: '☠️',
    max: 2,
    desc: (u) => `连杀窗口 +1.5s（当前 ${(3 + u.streakWin).toFixed(1)}s）`,
    canOffer: () => true,
    apply: (w) => { w.upgrades.streakWin += 1.5; },
  },
];

/** roll n distinct upgrade choices for the intermission shop */
export function rollUpgrades(w: World, n = 3): UpgradeDef[] {
  const pool = UPGRADE_POOL.filter(
    (d) => (w.upgradeLevels[d.id] ?? 0) < d.max && d.canOffer(w),
  );
  const picks: UpgradeDef[] = [];
  while (picks.length < n && pool.length > 0) {
    const i = Math.floor(Math.random() * pool.length);
    picks.push(pool.splice(i, 1)[0]);
  }
  return picks;
}

/** apply a chosen upgrade; returns false if the choice is invalid */
export function applyUpgrade(w: World, id: string): boolean {
  const d = w.upgradeChoices.find((x) => x.id === id);
  if (!d) return false;
  d.apply(w);
  w.upgradeLevels[d.id] = (w.upgradeLevels[d.id] ?? 0) + 1;
  w.upgradeChoices = [];
  return true;
}
