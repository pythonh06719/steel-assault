import { useRef, useState } from 'react';
import { touchState } from '../game/touch';

/** one virtual joystick (pointer-capture based) */
function Stick({
  className,
  onMove,
  label,
}: {
  className: string;
  onMove: (v: { x: number; y: number } | null) => void;
  label: string;
}) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const pid = useRef<number | null>(null);
  const baseRef = useRef<HTMLDivElement>(null);

  const update = (e: React.PointerEvent) => {
    const el = baseRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    setKnob({ x: dx, y: dy });
    onMove({ x: dx, y: dy });
  };
  const release = () => {
    pid.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(null);
  };

  return (
    <div
      ref={baseRef}
      className={`pointer-events-auto absolute h-32 w-32 rounded-full border-2 border-white/25 bg-black/30 backdrop-blur-sm ${className}`}
      style={{ touchAction: 'none' }}
      onPointerDown={(e) => {
        pid.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        update(e);
      }}
      onPointerMove={(e) => {
        if (pid.current === e.pointerId) update(e);
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <div
        className="absolute left-1/2 top-1/2 h-14 w-14 rounded-full border border-white/40 bg-white/25"
        style={{ transform: `translate(calc(-50% + ${knob.x * 36}px), calc(-50% + ${knob.y * 36}px))` }}
      />
      <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 text-[10px] tracking-[0.25em] text-white/60">
        {label}
      </div>
    </div>
  );
}

/** mobile touch overlay: twin sticks + fire / sniper / pause buttons */
export function TouchControls() {
  const [sniper, setSniper] = useState(false);
  return (
    <div className="absolute inset-0 z-20 select-none" style={{ pointerEvents: 'none' }}>
      {/* left stick: drive */}
      <Stick
        className="bottom-10 left-6"
        label="移动"
        onMove={(v) => {
          touchState.throttle = v ? -v.y : 0;
          touchState.steer = v ? -v.x : 0; // game convention: left = +1
        }}
      />
      {/* right stick: turret aim */}
      <Stick
        className="bottom-10 right-6"
        label="瞄准"
        onMove={(v) => {
          touchState.aimStick = v && (Math.abs(v.x) > 0.15 || Math.abs(v.y) > 0.15) ? v : null;
        }}
      />

      {/* fire button */}
      <button
        className="pointer-events-auto absolute bottom-40 right-10 h-20 w-20 rounded-full border-2 border-red-400/70 bg-red-600/50 text-lg font-black tracking-widest text-red-100 active:bg-red-500/70"
        style={{ touchAction: 'none' }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          touchState.fire = true;
        }}
        onPointerUp={() => { touchState.fire = false; }}
        onPointerCancel={() => { touchState.fire = false; }}
      >
        开火
      </button>

      {/* sniper toggle */}
      <button
        className={`pointer-events-auto absolute bottom-64 right-12 h-12 w-12 rounded-full border text-xl ${
          sniper
            ? 'border-emerald-300/80 bg-emerald-600/50 text-emerald-100'
            : 'border-white/30 bg-black/40 text-white/70'
        }`}
        onClick={() => {
          const next = !sniper;
          setSniper(next);
          touchState.sniper = next;
        }}
      >
        🔭
      </button>

      {/* pause */}
      <button
        className="pointer-events-auto absolute right-4 top-20 h-10 w-10 rounded border border-white/30 bg-black/40 text-white/80"
        onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }))}
      >
        ⏸
      </button>
    </div>
  );
}
