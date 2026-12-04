import type { World } from './types';

export interface AchievementDef {
  id: string;
  icon: string;
  name: string;
  desc: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'firstblood', icon: '🎖️', name: '首开杀戒', desc: '击毁第一辆敌军坦克' },
  { id: 'tenkills', icon: '🔟', name: '十连斩', desc: '单局击毁 10 辆坦克' },
  { id: 'streak5', icon: '👑', name: '五连绝世', desc: '达成 5 连杀' },
  { id: 'bosskiller', icon: '🏹', name: '猎手', desc: '击毁一辆首领战车' },
  { id: 'bounce5', icon: '🧲', name: '魔法装甲', desc: '单局让敌方炮弹 5 次跳弹' },
  { id: 'airstrike', icon: '🛩️', name: '空中支援', desc: '呼叫一次空袭' },
  { id: 'wave5', icon: '🎗️', name: '老兵', desc: '抵达第 5 波' },
  { id: 'wave10', icon: '🏆', name: '钢铁传奇', desc: '抵达第 10 波' },
  { id: 'occupier', icon: '🚩', name: '占领者', desc: '占领一座基地' },
  { id: 'steelbeast', icon: '🦾', name: '钢铁巨兽', desc: '战车升级至最高阶' },
];

const STORE_KEY = 'tank-achievements';

export function storedAchievements(): string[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const arr: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? (arr as string[]) : [];
  } catch {
    return [];
  }
}

/** unlock an achievement: toast + persist (no-op if already unlocked this run) */
export function unlock(w: World, id: string) {
  if (w.unlocked.includes(id)) return;
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  if (!def) return;
  w.unlocked.push(id);
  w.toasts.push({ id: w.nextId++, icon: def.icon, name: def.name, t: 0 });
  try {
    const arr = storedAchievements();
    if (!arr.includes(id)) {
      arr.push(id);
      localStorage.setItem(STORE_KEY, JSON.stringify(arr));
    }
  } catch {
    /* file:// / privacy mode */
  }
}
