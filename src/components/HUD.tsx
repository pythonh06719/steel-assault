import { useEffect, useRef } from 'react';
import { PLAYER_COOLDOWN, clamp } from '../game/types';
import type { Input, UpgradeDef, Upgrades, WeatherKind, World } from '../game/types';
import { playerTank } from '../game/world';
import { UPGRADE_POOL } from '../game/upgrades';
import { ACHIEVEMENTS } from '../game/achievements';
import { SKINS } from '../game/skins';
import { Minimap } from './Minimap';

const WEATHER_LABEL: Record<WeatherKind, string> = {
  clear: '☀️ 晴',
  night: '🌙 夜战',
  rain: '🌧️ 降雨',
  fog: '🌫️ 浓雾',
};

/** touch device: show twin-stick controls instead of the keyboard hint */
const IS_TOUCH =
  typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);

export interface HudHit {
  id: number;
  deg: number;
  t: number;
}

export interface HudState {
  phase: World['phase'];
  hp: number;
  maxHp: number;
  score: number;
  best: number;
  wave: number;
  kills: number;
  enemiesLeft: number;
  waveBanner: number;
  upgrades: Upgrades;
  levels: Record<string, number>;
  choices: UpgradeDef[];
  rerolled: boolean;
  buffs: { rapid: number; damage: number; shield: number }; // remaining seconds
  spotted: boolean;
  aimMode: boolean;
  mods: { track: number; gun: number }; // module damage remaining seconds (0 = intact)
  announce: { text: string; t: number }; // kill-streak banner
  toasts: { id: number; icon: string; name: string; t: number }[]; // achievement unlock toasts
  achievements: string[]; // all unlocked achievement ids (persisted)
  weather: WeatherKind;
  base: { active: boolean; progress: number; inside: boolean; contested: boolean };
  vehicle: string; // current chassis tier name
  hits: HudHit[];
}

interface Props {
  hud: HudState;
  muted: boolean;
  skin: string;
  world: World;
  input: React.MutableRefObject<Input>;
  onToggleMute: () => void;
  onStart: () => void;
  onPick: (id: string) => void;
  onReroll: () => void;
  onSkin: (id: string) => void;
}

/* ---------------- WoT-style mouse reticle ---------------- */

function Reticle({
  world,
  phase,
  spotted,
  accent,
}: {
  world: World;
  phase: World['phase'];
  spotted: boolean;
  accent: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const arc = useRef<SVGCircleElement>(null);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (wrap.current) {
        wrap.current.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%,-50%)`;
      }
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, []);

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const p = playerTank(world);
      if (arc.current && p) {
        const u = world.upgrades;
        const max = PLAYER_COOLDOWN * u.cooldownMul * (world.time < world.buffs.rapid ? 0.5 : 1) * (world.time < p.gunT ? 1.6 : 1);
        const frac = clamp(p.cooldown / Math.max(max, 0.01), 0, 1);
        const C = 2 * Math.PI * 30;
        arc.current.style.strokeDasharray = `${C}`;
        arc.current.style.strokeDashoffset = `${C * frac}`;
        arc.current.style.stroke = frac > 0.01 ? '#f0b429' : accent;
      }
      if (wrap.current) {
        wrap.current.style.visibility =
          phase === 'playing' || phase === 'wavebreak' ? 'visible' : 'hidden';
      }
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [world, phase, accent]);

  return (
    <div ref={wrap} className="pointer-events-none fixed left-0 top-0 z-30">
      <svg width="72" height="72" viewBox="-36 -36 72 72">
        <circle r="25" fill="none" stroke={accent} strokeWidth="1.5" opacity="0.85" />
        {[0, 90, 180, 270].map((a) => (
          <line
            key={a}
            x1="0" y1="-25" x2="0" y2="-31"
            stroke={accent} strokeWidth="1.8" opacity="0.85"
            transform={`rotate(${a})`}
          />
        ))}
        <circle r="1.8" fill={accent} />
        <circle ref={arc} r="30" fill="none" strokeWidth="3.2" transform="rotate(-90)" strokeLinecap="round" />
      </svg>
      <div
        className="absolute -top-10 left-1/2 -translate-x-1/2 text-2xl transition-opacity duration-150"
        style={{ opacity: spotted ? 1 : 0, textShadow: '0 0 12px rgba(255,220,80,0.9)' }}
      >
        💡
      </div>
    </div>
  );
}

/* ---------------- incoming damage direction arcs ---------------- */

function HitArcs({ hits }: { hits: HudHit[] }) {
  if (hits.length === 0) return null;
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2 z-20">
      {hits.map((h) => (
        <div
          key={h.id}
          className="absolute"
          style={{
            transform: `translate(-110px, -110px) rotate(${h.deg}deg)`,
            opacity: Math.max(0, 1 - h.t / 1.4),
          }}
        >
          <svg width="220" height="220" viewBox="-110 -110 220 220">
            <path
              d="M -47 -67 A 82 82 0 0 1 47 -67"
              stroke="rgba(239,68,68,0.8)"
              strokeWidth="15"
              fill="none"
              strokeLinecap="round"
            />
          </svg>
        </div>
      ))}
    </div>
  );
}

/* ---------------- armor panel (bottom-left, WoT style) ---------------- */

function ArmorPanel({ hud }: { hud: HudState }) {
  const r = Math.max(hud.hp / hud.maxHp, 0);
  const color = r > 0.55 ? '#7ee787' : r > 0.28 ? '#f0b429' : '#f87171';
  return (
    <div className="rounded-sm border border-stone-400/25 bg-black/60 px-4 py-3 backdrop-blur-[2px]">
      <div className="flex items-end gap-4">
        <div className="leading-none">
          <div className="mb-1 text-[10px] tracking-[0.3em] text-stone-300/75">装甲耐久</div>
          <div className="text-4xl font-black tabular-nums" style={{ color }}>
            {Math.max(0, Math.ceil(hud.hp))}
          </div>
        </div>
        <div className="mb-0.5 w-48">
          <div className="mb-1 text-[9px] tracking-[0.25em] text-amber-200/70">{hud.vehicle}</div>
          <div className="h-2.5 border border-stone-500/40 bg-stone-900">
            <div className="h-full transition-all duration-200" style={{ width: `${r * 100}%`, background: color }} />
          </div>
          <div className="mt-1 flex justify-between text-[9px] tracking-[0.2em] text-stone-400/80">
            <span>HULL INTEGRITY</span>
            <span className="tabular-nums">{Math.max(0, Math.ceil(hud.hp))} / {hud.maxHp}</span>
          </div>
        </div>
      </div>
      {/* module damage indicators (WoT style) */}
      <div className="mt-2 flex gap-2 text-[10px] tracking-widest">
        <div
          className={`flex items-center gap-1.5 rounded-sm border px-2 py-1 ${
            hud.mods.track > 0
              ? 'animate-pulse border-amber-400/70 bg-amber-950/70 text-amber-300'
              : 'border-stone-600/40 text-stone-500'
          }`}
        >
          <span>⚙</span>
          <span>履带</span>
          <span className="tabular-nums">{hud.mods.track > 0 ? `修复 ${hud.mods.track.toFixed(1)}s` : '完好'}</span>
        </div>
        <div
          className={`flex items-center gap-1.5 rounded-sm border px-2 py-1 ${
            hud.mods.gun > 0
              ? 'animate-pulse border-orange-400/70 bg-orange-950/70 text-orange-300'
              : 'border-stone-600/40 text-stone-500'
          }`}
        >
          <span>✛</span>
          <span>火炮</span>
          <span className="tabular-nums">{hud.mods.gun > 0 ? `修复 ${hud.mods.gun.toFixed(1)}s` : '完好'}</span>
        </div>
      </div>
    </div>
  );
}

/* ---------------- intermission upgrade shop ---------------- */

function UpgradePanel({ hud, onPick, onReroll }: { hud: HudState; onPick: (id: string) => void; onReroll: () => void }) {
  return (
    <div className="pointer-events-auto absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-b from-black/60 via-black/40 to-black/60">
      <div className="text-xs tracking-[0.55em] text-amber-300/90">WAVE {hud.wave} CLEARED · 补给空投抵达</div>
      <h2 className="mt-2 text-4xl font-black tracking-[0.25em] text-amber-100 drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
        第 {hud.wave} 波已肃清
      </h2>
      <p className="mb-7 mt-2 text-xs tracking-[0.3em] text-amber-200/75">
        选择一项战场强化（点击卡片或按 1 / 2 / 3）
      </p>

      <div className="flex gap-5">
        {hud.choices.map((c, i) => {
          const lv = hud.levels[c.id] ?? 0;
          return (
            <button
              key={c.id}
              onClick={() => onPick(c.id)}
              className="group w-60 rounded-lg border-2 border-amber-200/25 bg-gradient-to-b from-stone-900/95 to-black/95 p-5 text-left transition-all duration-150 hover:-translate-y-2 hover:border-amber-300/80 hover:shadow-[0_10px_36px_rgba(255,170,50,0.28)]"
            >
              <div className="flex items-start justify-between">
                <span className="text-4xl drop-shadow">{c.icon}</span>
                <span className="rounded border border-amber-200/30 px-1.5 py-0.5 text-[10px] tracking-widest text-amber-200/60 group-hover:border-amber-300/60 group-hover:text-amber-200">
                  按 {i + 1}
                </span>
              </div>
              <div className="mt-3 text-lg font-black tracking-[0.2em] text-amber-100">{c.name}</div>
              <div className="mt-1.5 min-h-10 text-xs leading-5 text-amber-200/75">{c.desc(hud.upgrades)}</div>
              <div className="mt-3 flex items-center gap-1">
                {c.max <= 10 ? (
                  Array.from({ length: c.max }).map((_, k) => (
                    <span
                      key={k}
                      className={`h-1.5 w-5 skew-x-[-18deg] ${k < lv ? 'bg-amber-400' : 'bg-stone-700'}`}
                    />
                  ))
                ) : (
                  <span className="text-[10px] tracking-widest text-amber-200/60">可重复选择</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-6 flex items-center gap-4">
        <button
          onClick={onReroll}
          disabled={hud.rerolled}
          className={`rounded border px-5 py-2 text-xs tracking-[0.3em] transition-all ${
            hud.rerolled
              ? 'cursor-not-allowed border-stone-600/50 text-stone-500'
              : 'border-amber-300/50 bg-black/50 text-amber-100/90 hover:bg-amber-900/40 hover:border-amber-300'
          }`}
        >
          🎲 换一批{hud.rerolled ? '（已使用）' : '（免费）'}
        </button>
        <span className="text-xs tracking-[0.3em] text-red-200/70">
          {(hud.wave + 1) % 5 === 0 ? '⚠ 侦测到重型首领战车信号…' : `警报：第 ${hud.wave + 1} 波敌军正在集结…`}
        </span>
      </div>
    </div>
  );
}

/* ---------------- main HUD ---------------- */

export function HUD({ hud, muted, skin, world, onToggleMute, onStart, onPick, onReroll, onSkin }: Props) {
  const inGame = hud.phase === 'playing' || hud.phase === 'wavebreak' || hud.phase === 'paused';
  const owned = UPGRADE_POOL.filter((d) => (hud.levels[d.id] ?? 0) > 0);
  const skinAccent = SKINS.find((s) => s.id === skin)?.accent ?? '#d8e25a';
  const activeBuffs = [
    { icon: '⚡', name: '急速', t: hud.buffs.rapid, color: 'text-yellow-300 border-yellow-400/40' },
    { icon: '🔥', name: '狂暴', t: hud.buffs.damage, color: 'text-red-300 border-red-400/40' },
    { icon: '🛡️', name: '护盾', t: hud.buffs.shield, color: 'text-cyan-300 border-cyan-400/40' },
  ].filter((b) => b.t > 0);

  return (
    <div className="pointer-events-none absolute inset-0 select-none font-sans">
      {/* WoT reticle + damage arcs */}
      <Reticle world={world} phase={hud.phase} spotted={hud.spotted} accent={skinAccent} />
      {hud.phase === 'playing' && <HitArcs hits={hud.hits} />}

      {/* sniper scope vignette */}
      {hud.aimMode && hud.phase === 'playing' && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, transparent 24%, rgba(0,0,0,0.45) 58%, rgba(0,0,0,0.88) 100%)',
          }}
        />
      )}

      {/* bottom-left: armor panel + buffs */}
      {inGame && (
        <div className="absolute bottom-4 left-4 flex flex-col gap-2">
          {activeBuffs.length > 0 && (
            <div className="flex gap-1.5">
              {activeBuffs.map((b) => (
                <span
                  key={b.name}
                  className={`rounded border bg-black/55 px-2 py-0.5 text-[11px] tracking-widest tabular-nums ${b.color}`}
                >
                  {b.icon} {b.name} {b.t.toFixed(0)}s
                </span>
              ))}
            </div>
          )}
          <ArmorPanel hud={hud} />
          {owned.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {owned.map((d) => (
                <div
                  key={d.id}
                  title={d.name}
                  className="flex items-center gap-1 rounded border border-amber-200/25 bg-black/45 px-2 py-1 text-xs text-amber-100/85"
                >
                  <span>{d.icon}</span>
                  <span className="tabular-nums text-amber-300">×{hud.levels[d.id]}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* top-center: battle header */}
      {inGame && (
        <div className="absolute left-1/2 top-4 -translate-x-1/2 rounded-sm border border-stone-400/25 bg-black/55 px-6 py-2 text-center backdrop-blur-[2px]">
          <div className="text-[9px] tracking-[0.4em] text-stone-300/70">
            防守战 · DEFENSE · {WEATHER_LABEL[hud.weather]}
          </div>
          <div className="text-xl font-black tracking-[0.3em] text-stone-100">第 {hud.wave} 波</div>
          <div className="mt-0.5 text-[11px] tracking-[0.2em] text-stone-300/85">
            {hud.phase === 'wavebreak' ? '整备中' : `敌方坦克 ${hud.enemiesLeft}`}
          </div>
        </div>
      )}

      {/* base-capture progress (when standing in the circle) */}
      {inGame && hud.base.active && hud.base.inside && (
        <div className="absolute bottom-40 left-1/2 w-56 -translate-x-1/2 rounded-sm border border-emerald-300/40 bg-black/65 px-4 py-2 text-center backdrop-blur-[2px]">
          <div className="text-[11px] tracking-[0.25em] text-emerald-200">
            {hud.base.contested ? '⚠ 基地争夺中！' : `占领基地 ${Math.round(hud.base.progress * 100)}%`}
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-stone-800">
            <div
              className={`h-full transition-[width] duration-150 ${hud.base.contested ? 'bg-amber-400' : 'bg-emerald-400'}`}
              style={{ width: `${Math.round(hud.base.progress * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* top-right: score */}
      {inGame && (
        <div className="absolute right-5 top-4 rounded-sm border border-stone-400/25 bg-black/55 px-4 py-2 text-right backdrop-blur-[2px]">
          <div className="text-[9px] tracking-[0.3em] text-stone-300/70">战绩 SCORE</div>
          <div className="text-2xl font-black tabular-nums text-stone-100">{hud.score}</div>
          <div className="text-[10px] tracking-widest text-stone-300/75">击毁 {hud.kills} · 最高 {hud.best}</div>
        </div>
      )}

      {/* bottom-right: minimap + mute */}
      {inGame && (
        <div className="absolute bottom-4 right-4 flex flex-col items-end gap-2">
          <Minimap world={world} accent={skinAccent} />
          <button
            onClick={onToggleMute}
            className="pointer-events-auto rounded border border-stone-400/30 bg-black/55 px-3 py-1.5 text-xs tracking-widest text-stone-200/85 hover:bg-black/75"
          >
            {muted ? '🔇 音效关' : '🔊 音效开'}
          </button>
        </div>
      )}

      {/* wave banner */}
      {hud.phase === 'playing' && hud.waveBanner > 0 && (
        <div className="absolute left-1/2 top-[26%] -translate-x-1/2 text-center">
          <div
            className="text-5xl font-black tracking-[0.35em] text-red-100 drop-shadow-[0_0_18px_rgba(255,60,30,0.65)]"
            style={{ opacity: Math.min(1, hud.waveBanner) }}
          >
            {hud.wave % 5 === 0 ? '⚠ 首领战车来袭 ⚠' : `第 ${hud.wave} 波来袭`}
          </div>
        </div>
      )}

      {/* kill-streak announcement */}
      {hud.announce.t > 0 && (
        <div className="absolute left-1/2 top-[17%] -translate-x-1/2 text-center">
          <div
            className="text-4xl font-black tracking-[0.3em] text-amber-300 drop-shadow-[0_0_18px_rgba(255,180,40,0.75)]"
            style={{ opacity: Math.min(1, hud.announce.t) }}
          >
            {hud.announce.text}
          </div>
        </div>
      )}

      {/* achievement unlock toasts */}
      {inGame && hud.toasts.length > 0 && (
        <div className="absolute left-1/2 top-24 flex -translate-x-1/2 flex-col items-center gap-2">
          {hud.toasts.map((t) => (
            <div
              key={t.id}
              className="flex items-center gap-3 rounded border border-amber-300/50 bg-black/75 px-4 py-2 shadow-[0_0_20px_rgba(255,180,60,0.25)]"
              style={{ opacity: t.t < 2.4 ? 1 : Math.max(0, (3.2 - t.t) / 0.8) }}
            >
              <span className="text-2xl">{t.icon}</span>
              <div>
                <div className="text-[9px] tracking-[0.35em] text-amber-300/85">成就解锁</div>
                <div className="text-sm font-black tracking-[0.25em] text-amber-100">{t.name}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* controls hint */}
      {inGame && !hud.aimMode && !IS_TOUCH && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded bg-black/45 px-4 py-1.5 text-[11px] tracking-[0.18em] text-stone-200/80">
          W/S 前进·后退　A/D 转向　鼠标 瞄准　左键 开火　右键 狙击镜　Esc 暂停
        </div>
      )}

      {/* paused overlay */}
      {hud.phase === 'paused' && (
        <div className="pointer-events-auto absolute inset-0 flex flex-col items-center justify-center bg-black/60">
          <div className="text-5xl font-black tracking-[0.4em] text-stone-100">已暂停</div>
          <div className="mt-3 text-sm tracking-[0.3em] text-stone-300/75">PAUSED</div>
          <div className="mt-8 rounded border border-stone-400/30 bg-black/50 px-6 py-3 text-sm tracking-[0.25em] text-stone-100/85">
            按 Esc 或 P 继续战斗
          </div>
        </div>
      )}

      {/* upgrade intermission */}
      {hud.phase === 'wavebreak' && hud.choices.length > 0 && (
        <UpgradePanel hud={hud} onPick={onPick} onReroll={onReroll} />
      )}

      {/* menu overlay */}
      {hud.phase === 'menu' && (
        <div className="pointer-events-auto absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-b from-black/55 via-black/30 to-black/60">
          <div className="mb-2 text-sm tracking-[0.6em] text-stone-300/90">STEEL ASSAULT</div>
          <h1 className="mb-3 text-6xl font-black tracking-[0.2em] text-stone-100 drop-shadow-[0_4px_16px_rgba(0,0,0,0.7)]">
            3D 坦克对战
          </h1>
          <p className="mb-8 text-sm tracking-[0.25em] text-stone-300/80">驾驶你的坦克，在草原战场上抵御一波波敌军装甲</p>

          <div className="mb-6 grid grid-cols-2 gap-x-10 gap-y-2 rounded-lg border border-stone-400/20 bg-black/50 px-8 py-5 text-sm text-stone-100/90">
            <div className="tracking-widest text-amber-300/80">W / S</div><div>前进 · 后退</div>
            <div className="tracking-widest text-amber-300/80">A / D</div><div>车体转向</div>
            <div className="tracking-widest text-amber-300/80">鼠标</div><div>炮塔瞄准</div>
            <div className="tracking-widest text-amber-300/80">左键</div><div>开火</div>
            <div className="tracking-widest text-amber-300/80">右键</div><div>狙击瞄准镜</div>
            <div className="tracking-widest text-amber-300/80">Esc</div><div>暂停</div>
          </div>

          {/* skin selector */}
          <div className="mb-7 flex flex-col items-center">
            <div className="mb-2.5 text-[11px] tracking-[0.4em] text-stone-300/75">选择涂装</div>
            <div className="flex gap-3">
              {SKINS.map((s) => (
                <button
                  key={s.id}
                  onClick={() => onSkin(s.id)}
                  title={s.name}
                  className={`flex h-11 w-11 items-center justify-center rounded-full border-2 transition-all ${
                    skin === s.id
                      ? 'scale-110 border-amber-300 shadow-[0_0_14px_rgba(255,190,70,0.5)]'
                      : 'border-white/20 hover:scale-105 hover:border-white/50'
                  }`}
                  style={{ background: `linear-gradient(135deg, ${s.hull} 50%, ${s.turret} 50%)` }}
                >
                  {skin === s.id && <span className="text-sm drop-shadow">✓</span>}
                </button>
              ))}
            </div>
            <div className="mt-2 text-xs tracking-[0.25em] text-stone-100/85">
              {SKINS.find((s) => s.id === skin)?.name}
            </div>
          </div>

          <button
            onClick={onStart}
            className="group relative rounded-sm border-2 border-amber-300/70 bg-red-800/80 px-14 py-4 text-xl font-black tracking-[0.4em] text-amber-100 shadow-[0_0_24px_rgba(255,120,40,0.35)] transition-all hover:scale-105 hover:bg-red-700"
          >
            开始战斗
          </button>
          {hud.best > 0 && (
            <div className="mt-5 text-xs tracking-[0.3em] text-stone-300/70">历史最高分 {hud.best}</div>
          )}

          {/* achievements shelf */}
          <div className="mt-5 flex items-center gap-2.5">
            {ACHIEVEMENTS.map((a) => {
              const got = hud.achievements.includes(a.id);
              return (
                <span
                  key={a.id}
                  title={`${a.name}：${a.desc}`}
                  className={`text-xl transition-all ${got ? 'drop-shadow-[0_0_8px_rgba(255,190,80,0.6)]' : 'opacity-25 grayscale'}`}
                >
                  {a.icon}
                </span>
              );
            })}
          </div>
          <div className="mt-1.5 text-[10px] tracking-[0.3em] text-stone-400/70">
            成就 {hud.achievements.length} / {ACHIEVEMENTS.length}
          </div>
        </div>
      )}

      {/* game over overlay */}
      {hud.phase === 'gameover' && (
        <div className="pointer-events-auto absolute inset-0 flex flex-col items-center justify-center bg-black/60">
          <h2 className="mb-2 text-6xl font-black tracking-[0.3em] text-red-400 drop-shadow-[0_0_24px_rgba(255,40,20,0.55)]">
            坦克被击毁
          </h2>
          <p className="mb-7 text-sm tracking-[0.35em] text-stone-300/80">MISSION FAILED</p>

          <div className="mb-8 flex gap-10 rounded-lg border border-stone-400/20 bg-black/55 px-10 py-5 text-center">
            <div>
              <div className="text-3xl font-black text-stone-100">{hud.score}</div>
              <div className="mt-1 text-[11px] tracking-[0.25em] text-stone-300/75">最终得分</div>
            </div>
            <div>
              <div className="text-3xl font-black text-stone-100">{hud.wave}</div>
              <div className="mt-1 text-[11px] tracking-[0.25em] text-stone-300/75">坚守波次</div>
            </div>
            <div>
              <div className="text-3xl font-black text-stone-100">{hud.kills}</div>
              <div className="mt-1 text-[11px] tracking-[0.25em] text-stone-300/75">击毁敌军</div>
            </div>
            <div>
              <div className="text-3xl font-black text-stone-100">{hud.best}</div>
              <div className="mt-1 text-[11px] tracking-[0.25em] text-stone-300/75">最高纪录</div>
            </div>
          </div>

          {/* build summary */}
          {owned.length > 0 && (
            <div className="mb-8 flex items-center gap-2">
              <span className="text-[11px] tracking-[0.3em] text-stone-300/70">本局强化</span>
              {owned.map((d) => (
                <span
                  key={d.id}
                  title={`${d.name} ×${hud.levels[d.id]}`}
                  className="rounded border border-stone-400/25 bg-black/50 px-2 py-1 text-xs text-stone-100/85"
                >
                  {d.icon} <span className="tabular-nums text-amber-300">×{hud.levels[d.id]}</span>
                </span>
              ))}
            </div>
          )}

          <button
            onClick={onStart}
            className="rounded-sm border-2 border-amber-300/70 bg-red-800/80 px-14 py-4 text-xl font-black tracking-[0.4em] text-amber-100 transition-all hover:scale-105 hover:bg-red-700"
          >
            重新出击
          </button>
        </div>
      )}
    </div>
  );
}
