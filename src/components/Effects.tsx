import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { rand } from '../game/types';
import type { Bullet, Explosion, FloatText, Input, Particle, Pickup, PickupKind } from '../game/types';

/* ---------------- bullets ---------------- */

function BulletMesh({ b }: { b: Bullet }) {
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!g.current) return;
    g.current.visible = b.active;
    if (b.active) {
      g.current.position.copy(b.pos);
      g.current.rotation.y = Math.atan2(b.vel.x, b.vel.z);
      // heavy shells (damage upgrades / crits / 狂暴) render bigger
      const s = b.fromPlayer ? 1 + Math.min(1.6, (b.dmg - 1) * 0.22) : 1;
      g.current.scale.setScalar(s);
    }
  });
  const color = b.fromPlayer ? '#ffd34d' : '#ff7a4d';
  return (
    <group ref={g} visible={false}>
      <mesh>
        <sphereGeometry args={[0.17, 8, 8]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <mesh position={[0, 0, -0.75]}>
        <boxGeometry args={[0.07, 0.07, 1.4]} />
        <meshBasicMaterial color={color} transparent opacity={0.5} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <pointLight color={color} intensity={3.5} distance={7} decay={2} />
    </group>
  );
}

export function Bullets({ bullets }: { bullets: Bullet[] }) {
  return (
    <>
      {bullets.map((b) => (
        <BulletMesh key={b.id} b={b} />
      ))}
    </>
  );
}

/* ---------------- explosions ---------------- */

const PARTICLES = 14;

function ExplosionMesh({ e }: { e: Explosion }) {
  const group = useRef<THREE.Group>(null);
  const core = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const light = useRef<THREE.PointLight>(null);
  const parts = useRef<THREE.Mesh[]>([]);
  const wasActive = useRef(false);

  const dirs = useMemo(
    () => Array.from({ length: PARTICLES }, () => new THREE.Vector3()),
    [],
  );

  const mats = useMemo(() => ({
    core: new THREE.MeshBasicMaterial({ color: '#ffb14e', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    hot: new THREE.MeshBasicMaterial({ color: '#ffe9b0', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    ring: new THREE.MeshBasicMaterial({ color: '#ffcf8a', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    smoke: new THREE.MeshBasicMaterial({ color: '#4a3b2c', transparent: true, depthWrite: false }),
  }), []);

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    g.visible = e.active;
    if (!e.active) {
      wasActive.current = false;
      return;
    }
    if (!wasActive.current) {
      // (re)seed particle directions on activation
      wasActive.current = true;
      for (const d of dirs) {
        const a = rand(0, Math.PI * 2);
        const up = rand(0.15, 1);
        d.set(Math.sin(a), up, Math.cos(a)).normalize().multiplyScalar(rand(0.5, 1));
      }
      g.position.copy(e.pos);
    }
    const p = Math.min(e.t / e.max, 1);
    const scale = e.big ? 1.7 : 1;

    if (core.current) {
      const s = (0.6 + p * 2.6) * scale;
      core.current.scale.setScalar(s);
      mats.core.opacity = (1 - p) * 0.95;
      mats.hot.opacity = Math.max(0, 1 - p * 2.2);
    }
    if (ring.current) {
      const s = (0.5 + p * 8.5) * scale;
      ring.current.scale.set(s, s, s);
      mats.ring.opacity = Math.max(0, (1 - p) * 0.55);
    }
    if (light.current) {
      light.current.intensity = (1 - p) * (e.big ? 70 : 26);
    }
    parts.current.forEach((m, i) => {
      if (!m) return;
      const d = dirs[i];
      const dist = p * (e.big ? 8 : 4.5);
      m.position.set(d.x * dist, d.y * dist * 0.9 + p * 1.2, d.z * dist);
      const s = (1 - p) * (e.big ? 0.5 : 0.32) + 0.05;
      m.scale.setScalar(s);
    });
    mats.smoke.opacity = (1 - p) * 0.9;
  });

  return (
    <group ref={group} visible={false}>
      <mesh ref={core} material={mats.core}>
        <sphereGeometry args={[1, 16, 16]} />
      </mesh>
      <mesh material={mats.hot}>
        <sphereGeometry args={[0.7, 12, 12]} />
      </mesh>
      <mesh ref={ring} material={mats.ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.15, 0]}>
        <ringGeometry args={[0.75, 1, 32]} />
      </mesh>
      {dirs.map((_, i) => (
        <mesh
          key={i}
          material={mats.smoke}
          ref={(m) => { if (m) parts.current[i] = m; }}
        >
          <boxGeometry args={[1, 1, 1]} />
        </mesh>
      ))}
      {e.big && <pointLight ref={light} color="#ff9a3c" distance={22} decay={2} />}
    </group>
  );
}

export function Explosions({ explosions }: { explosions: Explosion[] }) {
  return (
    <>
      {explosions.map((e) => (
        <ExplosionMesh key={e.id} e={e} />
      ))}
    </>
  );
}

/* ---------------- battlefield pickups ---------------- */

const PICKUP_STYLE: Record<PickupKind, { color: string; emoji: string }> = {
  repair: { color: '#4ade80', emoji: '🔧' },
  rapid: { color: '#facc15', emoji: '⚡' },
  damage: { color: '#ef4444', emoji: '🔥' },
  shield: { color: '#22d3ee', emoji: '🛡️' },
  score: { color: '#fbbf24', emoji: '⭐' },
  airstrike: { color: '#67e8f9', emoji: '🛩️' },
};

function PickupMesh({ pk }: { pk: Pickup }) {
  const g = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const style = PICKUP_STYLE[pk.kind];

  const geo = useMemo(() => {
    switch (pk.kind) {
      case 'repair': return new THREE.BoxGeometry(0.66, 0.66, 0.66);
      case 'rapid': return new THREE.OctahedronGeometry(0.55);
      case 'damage': return new THREE.TetrahedronGeometry(0.68);
      case 'shield': return new THREE.IcosahedronGeometry(0.56);
      case 'score': return new THREE.DodecahedronGeometry(0.55);
      case 'airstrike': return new THREE.ConeGeometry(0.5, 0.9, 4);
    }
  }, [pk.kind]);

  useFrame(() => {
    if (!g.current) return;
    // blink when about to expire
    g.current.visible = pk.age < 21 || Math.floor(pk.age * 5) % 2 === 0;
    g.current.position.set(pk.pos.x, 0, pk.pos.z);
    if (spin.current) {
      spin.current.position.y = 1.5 + Math.sin(pk.age * 3) * 0.18;
      spin.current.rotation.y = pk.age * 2.2;
    }
  });

  return (
    <group ref={g}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
        <ringGeometry args={[1.0, 1.3, 24]} />
        <meshBasicMaterial color={style.color} transparent opacity={0.7} depthWrite={false} />
      </mesh>
      <group ref={spin} position={[0, 1.5, 0]}>
        <mesh geometry={geo} castShadow>
          <meshStandardMaterial
            color={style.color}
            emissive={style.color}
            emissiveIntensity={0.55}
            roughness={0.3}
            metalness={0.4}
          />
        </mesh>
      </group>
      <pointLight color={style.color} intensity={6} distance={9} decay={2} position={[0, 1.7, 0]} />
      <Html center position={[0, 2.7, 0]} zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
        <div style={{ fontSize: 24, textShadow: '0 2px 8px rgba(0,0,0,0.65)' }}>{style.emoji}</div>
      </Html>
    </group>
  );
}

export function Pickups({ pickups }: { pickups: Pickup[] }) {
  return (
    <>
      {pickups.map((p) => (
        <PickupMesh key={p.id} pk={p} />
      ))}
    </>
  );
}

/* ---------------- floating combat text ---------------- */

function FloatTextMesh({ f }: { f: FloatText }) {
  const g = useRef<THREE.Group>(null);
  const div = useRef<HTMLDivElement>(null);
  useFrame(() => {
    if (!g.current) return;
    g.current.visible = f.active;
    if (!f.active) return;
    const p = Math.min(f.t / f.max, 1);
    g.current.position.set(f.pos.x, 2.4 + f.t * 2.2, f.pos.z);
    if (div.current) {
      div.current.style.opacity = String(p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85);
      div.current.style.transform = `scale(${1 + (1 - p) * 0.15})`;
    }
  });
  return (
    <group ref={g} visible={false}>
      <Html center zIndexRange={[6, 0]} style={{ pointerEvents: 'none' }}>
        <div
          ref={div}
          style={{
            fontSize: 20,
            fontWeight: 900,
            letterSpacing: '0.08em',
            color: f.color,
            textShadow: '0 2px 6px rgba(0,0,0,0.75)',
            whiteSpace: 'nowrap',
          }}
        >
          {f.text}
        </div>
      </Html>
    </group>
  );
}

export function FloatTexts({ floats }: { floats: FloatText[] }) {
  return (
    <>
      {floats.map((f) => (
        <FloatTextMesh key={f.id} f={f} />
      ))}
    </>
  );
}

/* ---------------- ambient particles (dust / smoke / sparks) ---------------- */

const PARTICLE_STYLE: Record<Particle['kind'], { color: string; additive: boolean }> = {
  dust: { color: '#b3a37f', additive: false },
  smoke: { color: '#6e6a60', additive: false },
  spark: { color: '#ffd76a', additive: true },
};

const particleTex = (() => {
  let tex: THREE.CanvasTexture | null = null;
  return () => {
    if (tex) return tex;
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const ctx = cv.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    tex = new THREE.CanvasTexture(cv);
    return tex;
  };
})();

function ParticleSprite({ p }: { p: Particle }) {
  const ref = useRef<THREE.Sprite>(null);
  const style = PARTICLE_STYLE[p.kind];
  const mat = useMemo(
    () =>
      new THREE.SpriteMaterial({
        map: particleTex(),
        color: style.color,
        transparent: true,
        depthWrite: false,
        blending: style.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      }),
    [style],
  );
  useFrame(() => {
    const s = ref.current;
    if (!s) return;
    s.visible = p.active;
    if (!p.active) return;
    const prog = Math.min(p.t / p.max, 1);
    s.position.copy(p.pos);
    s.scale.setScalar(p.size * (p.kind === 'spark' ? 1 - prog * 0.7 : 0.6 + prog * 1.7));
    mat.opacity = p.kind === 'spark' ? 1 - prog : (1 - prog) * 0.5;
  });
  return <sprite ref={ref} material={mat} visible={false} />;
}

export function Particles({ particles }: { particles: Particle[] }) {
  return (
    <>
      {particles.map((p) => (
        <ParticleSprite key={p.id} p={p} />
      ))}
    </>
  );
}

/* ---------------- aim marker ---------------- */

export function AimMarker({ input, visible, color = '#ffd34d' }: { input: React.MutableRefObject<Input>; visible: () => boolean; color?: string }) {
  const g = useRef<THREE.Group>(null);
  const inner = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    if (!g.current) return;
    const ok = visible() && input.current.aim;
    g.current.visible = !!ok;
    if (!ok || !input.current.aim) return;
    g.current.position.set(input.current.aim.x, 0.06, input.current.aim.z);
    g.current.rotation.y = state.clock.elapsedTime * 1.4;
    const s = 1 + Math.sin(state.clock.elapsedTime * 6) * 0.08;
    g.current.scale.setScalar(s);
    if (inner.current) inner.current.rotation.y = -state.clock.elapsedTime * 2.2;
  });
  return (
    <group ref={g} visible={false}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.55, 0.72, 24]} />
        <meshBasicMaterial color={color} transparent opacity={0.9} depthWrite={false} />
      </mesh>
      <mesh ref={inner} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.16, 0.3, 4]} />
        <meshBasicMaterial color={color} transparent opacity={0.9} depthWrite={false} />
      </mesh>
    </group>
  );
}
