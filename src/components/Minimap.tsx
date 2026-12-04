import { useEffect, useRef } from 'react';
import { ARENA } from '../game/types';
import type { World } from '../game/types';

const SIZE = 148;
const RANGE = ARENA + 5; // world half-extent covered by the map

const PICKUP_COLORS: Record<string, string> = {
  repair: '#4ade80',
  rapid: '#facc15',
  damage: '#ef4444',
  shield: '#22d3ee',
  score: '#fbbf24',
  airstrike: '#67e8f9',
};

/** enemy dot color/size by unit kind */
const ENEMY_STYLE: Record<string, { color: string; r: number }> = {
  light: { color: '#fb923c', r: 2.6 },
  medium: { color: '#ef4444', r: 3.4 },
  heavy: { color: '#b91c1c', r: 4.4 },
  arty: { color: '#c084fc', r: 3.2 },
};

export function Minimap({ world, accent }: { world: World; accent: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      const cv = ref.current;
      if (!cv) return;
      const ctx = cv.getContext('2d');
      if (!ctx) return;

      const k = SIZE / (RANGE * 2);
      const px = (x: number) => (x + RANGE) * k;
      const pz = (z: number) => (z + RANGE) * k;

      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.fillStyle = 'rgba(18, 12, 6, 0.78)';
      ctx.fillRect(0, 0, SIZE, SIZE);

      // border walls
      ctx.strokeStyle = 'rgba(214, 178, 120, 0.5)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, SIZE - 2, SIZE - 2);

      // obstacles
      ctx.fillStyle = 'rgba(150, 140, 122, 0.75)';
      for (const o of world.obstacles) {
        ctx.fillRect(px(o.x - o.w), pz(o.z - o.d), Math.max(2, o.w * 2 * k), Math.max(2, o.d * 2 * k));
      }

      // base flag
      if (world.base.active) {
        const bx = px(world.base.x);
        const bz = pz(world.base.z);
        ctx.strokeStyle = world.base.progress > 0.01 ? '#4ade80' : '#e2e8f0';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(bx, bz, 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.fillRect(bx - 0.75, bz - 7, 1.5, 7);
        ctx.beginPath();
        ctx.moveTo(bx, bz - 7);
        ctx.lineTo(bx + 5, bz - 5.5);
        ctx.lineTo(bx, bz - 4);
        ctx.closePath();
        ctx.fill();
      }

      // pickups
      for (const p of world.pickups) {
        ctx.fillStyle = PICKUP_COLORS[p.kind] ?? '#fff';
        ctx.beginPath();
        ctx.arc(px(p.pos.x), pz(p.pos.z), 3, 0, Math.PI * 2);
        ctx.fill();
      }

      // enemies
      for (const t of world.tanks) {
        if (t.isPlayer) continue;
        const st = t.boss ? { color: '#c026d3', r: 5.5 } : ENEMY_STYLE[t.kind] ?? ENEMY_STYLE.medium;
        ctx.fillStyle = st.color;
        ctx.beginPath();
        ctx.arc(px(t.pos.x), pz(t.pos.z), st.r, 0, Math.PI * 2);
        ctx.fill();
        if (t.boss) {
          ctx.strokeStyle = '#f0abfc';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(px(t.pos.x), pz(t.pos.z), 8, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // player (arrow pointing along hull)
      const pl = world.tanks.find((t) => t.isPlayer);
      if (pl) {
        const x = px(pl.pos.x);
        const y = pz(pl.pos.z);
        const a = Math.atan2(Math.sin(pl.hullRot), Math.cos(pl.hullRot)); // yaw
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(-a + Math.PI); // canvas y-flip: hull fwd maps up
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.lineTo(4.4, 4.6);
        ctx.lineTo(-4.4, 4.6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [world, accent]);

  return (
    <canvas
      ref={ref}
      width={SIZE}
      height={SIZE}
      className="rounded-md border border-amber-200/25 shadow-[0_2px_12px_rgba(0,0,0,0.5)]"
    />
  );
}
