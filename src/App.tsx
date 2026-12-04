import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Input } from './game/types';
import { VEHICLE_TIERS } from './game/types';
import { createWorld, playerTank, startGame, startWave } from './game/world';
import { applyUpgrade, rollUpgrades } from './game/upgrades';
import { skinById } from './game/skins';
import { storedAchievements } from './game/achievements';
import { SoundEngine } from './game/audio';
import { touchState } from './game/touch';
import { GameCanvas } from './components/GameCanvas';
import { HUD } from './components/HUD';
import { TouchControls } from './components/TouchControls';
import type { HudState } from './components/HUD';

/** touch device: twin-stick overlay instead of keyboard/mouse */
const IS_TOUCH =
  typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
touchState.enabled = IS_TOUCH;

/** file:// / privacy-mode safe storage (localStorage may throw) */
const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  },
};

function readHud(world: ReturnType<typeof createWorld>, input: Input): HudState {
  const p = playerTank(world);
  const enemiesAlive = world.tanks.filter((t) => !t.isPlayer).length;
  return {
    phase: world.phase,
    hp: p ? p.hp : 0,
    maxHp: p ? p.maxHp : 100,
    score: world.score,
    best: world.best,
    wave: world.wave,
    kills: world.kills,
    enemiesLeft: enemiesAlive + world.spawnQueue,
    waveBanner: world.waveBanner,
    upgrades: world.upgrades,
    levels: world.upgradeLevels,
    choices: world.upgradeChoices,
    rerolled: world.rerolled,
    buffs: {
      rapid: Math.max(0, world.buffs.rapid - world.time),
      damage: Math.max(0, world.buffs.damage - world.time),
      shield: Math.max(0, world.buffs.shield - world.time),
    },
    spotted: world.spottedT > 0,
    aimMode: input.aimMode,
    mods: {
      track: p ? Math.max(0, p.trackT - world.time) : 0,
      gun: p ? Math.max(0, p.gunT - world.time) : 0,
    },
    announce: { text: world.announce.text, t: world.announce.t },
    toasts: world.toasts.map((t) => ({ id: t.id, icon: t.icon, name: t.name, t: t.t })),
    achievements: storedAchievements(),
    weather: world.weather,
    base: {
      active: world.base.active,
      progress: world.base.progress,
      inside: !!p && world.base.active && Math.hypot(p.pos.x - world.base.x, p.pos.z - world.base.z) < 6,
      contested:
        world.base.active &&
        world.tanks.some(
          (t) => !t.isPlayer && t.spawnT >= 1 && Math.hypot(t.pos.x - world.base.x, t.pos.z - world.base.z) < 6,
        ),
    },
    vehicle: VEHICLE_TIERS[world.vehTier].name,
    hits: world.hitMarks.map((h) => ({
      id: h.id,
      deg: ((h.ang - (p ? p.hullRot : 0)) * 180) / Math.PI,
      t: h.t,
    })),
  };
}

export default function App() {
  const worldRef = useRef(createWorld(Number(storage.get('tank-best') ?? 0)));
  const soundRef = useRef<SoundEngine | null>(null);
  const inputRef = useRef<Input>({ throttle: 0, steer: 0, fire: false, aim: new THREE.Vector3(), aimMode: false });
  const [hud, setHud] = useState<HudState>(() => readHud(worldRef.current, inputRef.current));
  const [muted, setMuted] = useState(false);
  const [skin, setSkin] = useState(() => skinById(storage.get('tank-skin')));
  const [, setEntityVersion] = useState(0);

  if (!soundRef.current) soundRef.current = new SoundEngine();

  // sync HUD + entity list at low frequency
  useEffect(() => {
    let lastHud = '';
    let lastEnt = '';
    let seenToasts = new Set<number>();
    const id = window.setInterval(() => {
      const w = worldRef.current;
      const next = readHud(w, inputRef.current);
      // play the fanfare when a fresh achievement toast appears
      const currentToastIds = new Set(next.toasts.map((t) => t.id));
      if (currentToastIds.size === 0) {
        seenToasts = new Set();
      } else {
        for (const t of next.toasts) {
          if (!seenToasts.has(t.id)) {
            seenToasts.add(t.id);
            soundRef.current!.achievement();
          }
        }
        seenToasts = currentToastIds;
      }
      const sig = JSON.stringify(next);
      if (sig !== lastHud) {
        lastHud = sig;
        setHud(next);
        if (next.phase === 'gameover') {
          storage.set('tank-best', String(next.best));
        }
      }
      const ent = `${w.tanks.length}:${w.bullets.length}:${w.explosions.length}:${w.pickups.length}:${w.floats.length}`;
      if (ent !== lastEnt) {
        lastEnt = ent;
        setEntityVersion((v) => v + 1);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  const handleStart = () => {
    const w = worldRef.current;
    startGame(w);
    soundRef.current!.wave(); // user gesture: creates/resumes AudioContext
    lastReset();
  };

  const lastReset = () => {
    const w = worldRef.current;
    setHud(readHud(w, inputRef.current));
    setEntityVersion((v) => v + 1);
  };

  const handleMute = () => {
    const m = !muted;
    setMuted(m);
    soundRef.current!.setMuted(m);
  };

  const handlePick = (id: string) => {
    const w = worldRef.current;
    if (w.phase !== 'wavebreak') return;
    if (applyUpgrade(w, id)) {
      startWave(w, w.wave + 1);
      w.phase = 'playing';
      soundRef.current!.powerup();
      lastReset();
    }
  };

  const handleReroll = () => {
    const w = worldRef.current;
    if (w.phase !== 'wavebreak' || w.rerolled) return;
    w.upgradeChoices = rollUpgrades(w);
    w.rerolled = true;
    soundRef.current!.pickup();
    lastReset();
  };

  const handleSkin = (id: string) => {
    storage.set('tank-skin', id);
    setSkin(skinById(id));
  };

  // number-key shortcuts for the upgrade shop + pause toggle
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const w = worldRef.current;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (w.phase === 'playing') w.phase = 'paused';
        else if (w.phase === 'paused') w.phase = 'playing';
        lastReset();
        return;
      }
      if (w.phase !== 'wavebreak') return;
      const idx = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
      if (idx >= 0 && w.upgradeChoices[idx]) handlePick(w.upgradeChoices[idx].id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="fixed inset-0 cursor-none overflow-hidden bg-[#b9cbd8]">
      <GameCanvas world={worldRef.current} input={inputRef} sound={soundRef.current!} skin={skin} />
      <HUD
        hud={hud}
        muted={muted}
        skin={skin.id}
        world={worldRef.current}
        input={inputRef}
        onToggleMute={handleMute}
        onStart={handleStart}
        onPick={handlePick}
        onReroll={handleReroll}
        onSkin={handleSkin}
      />
      {IS_TOUCH && hud.phase === 'playing' && <TouchControls />}
    </div>
  );
}
