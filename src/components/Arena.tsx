import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { ARENA, WALL_H, rand } from '../game/types';
import type { Obstacle } from '../game/types';

/* ---------- procedural grass texture ---------- */

function makeGrassTexture(): THREE.CanvasTexture {
  const S = 1024;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#64854a';
  ctx.fillRect(0, 0, S, S);
  // grass splotches
  const greens = ['#5c7c42', '#6d8f52', '#577a3e', '#72914f', '#698a4b'];
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = greens[i % greens.length];
    ctx.globalAlpha = 0.22 + Math.random() * 0.3;
    ctx.beginPath();
    ctx.arc(Math.random() * S, Math.random() * S, 3 + Math.random() * 22, 0, Math.PI * 2);
    ctx.fill();
  }
  // dirt patches
  const dirts = ['#7d6f4e', '#857656', '#6f6247'];
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = dirts[i % dirts.length];
    ctx.globalAlpha = 0.1 + Math.random() * 0.16;
    ctx.beginPath();
    ctx.arc(Math.random() * S, Math.random() * S, 8 + Math.random() * 34, 0, Math.PI * 2);
    ctx.fill();
  }
  // dirt roads (cross through midfield)
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = '#847456';
  ctx.fillRect(0, S * 0.47, S, S * 0.055);
  ctx.globalAlpha = 0.32;
  ctx.fillRect(S * 0.465, 0, S * 0.065, S);
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------- vegetation ---------- */

function PineTree({ x, z, s, reg }: { x: number; z: number; s: number; reg?: (g: THREE.Group | null) => void }) {
  return (
    <group position={[x, 0, z]} scale={s}>
      <mesh position={[0, 1.7, 0]} castShadow>
        <cylinderGeometry args={[0.24, 0.36, 3.4, 7]} />
        <meshStandardMaterial color="#5a4632" roughness={0.95} />
      </mesh>
      <group ref={reg} position={[0, 2.8, 0]}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[0, 0.8 + i * 1.55, 0]} castShadow>
            <coneGeometry args={[2.3 - i * 0.55, 2.8, 8]} />
            <meshStandardMaterial color="#3a5731" roughness={0.9} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function LeafTree({ x, z, s, reg }: { x: number; z: number; s: number; reg?: (g: THREE.Group | null) => void }) {
  return (
    <group position={[x, 0, z]} scale={s}>
      <mesh position={[0, 1.9, 0]} castShadow>
        <cylinderGeometry args={[0.28, 0.4, 3.8, 7]} />
        <meshStandardMaterial color="#5f4c36" roughness={0.95} />
      </mesh>
      <group ref={reg} position={[0, 3.2, 0]}>
        <mesh position={[0, 1.8, 0]} castShadow>
          <icosahedronGeometry args={[2.6, 0]} />
          <meshStandardMaterial color="#4a6b38" roughness={0.9} flatShading />
        </mesh>
        <mesh position={[1.4, 0.7, 0.6]} castShadow>
          <icosahedronGeometry args={[1.6, 0]} />
          <meshStandardMaterial color="#54763f" roughness={0.9} flatShading />
        </mesh>
      </group>
    </group>
  );
}

/* ---------- obstacles ---------- */

function Barn({ o }: { o: Obstacle }) {
  return (
    <group position={[o.x, 0, o.z]}>
      <mesh position={[0, 1.55, 0]} castShadow receiveShadow>
        <boxGeometry args={[o.w * 2, 3.1, o.d * 2]} />
        <meshStandardMaterial color="#6e5138" roughness={0.9} />
      </mesh>
      {/* gable roof */}
      <mesh position={[0, 3.75, -1.32]} rotation={[0.66, 0, 0]} castShadow>
        <boxGeometry args={[o.w * 2 + 0.7, 0.18, 3.3]} />
        <meshStandardMaterial color="#46342a" roughness={0.95} />
      </mesh>
      <mesh position={[0, 3.75, 1.32]} rotation={[-0.66, 0, 0]} castShadow>
        <boxGeometry args={[o.w * 2 + 0.7, 0.18, 3.3]} />
        <meshStandardMaterial color="#46342a" roughness={0.95} />
      </mesh>
      {/* door + cross brace */}
      <mesh position={[0, 1.15, o.d + 0.03]}>
        <boxGeometry args={[1.5, 2.3, 0.08]} />
        <meshStandardMaterial color="#3d2c1e" roughness={0.95} />
      </mesh>
      <mesh position={[0, 1.15, o.d + 0.08]} rotation={[0, 0, 0.5]}>
        <boxGeometry args={[0.14, 2.5, 0.05]} />
        <meshStandardMaterial color="#8a6c4c" roughness={0.95} />
      </mesh>
      <mesh position={[0, 1.15, o.d + 0.08]} rotation={[0, 0, -0.5]}>
        <boxGeometry args={[0.14, 2.5, 0.05]} />
        <meshStandardMaterial color="#8a6c4c" roughness={0.95} />
      </mesh>
    </group>
  );
}

function ObstacleMesh({ o }: { o: Obstacle }) {
  if (o.kind === 'rock') {
    return (
      <mesh position={[o.x, o.h * 0.45, o.z]} rotation={[0.3, o.x * 1.7, 0.15]} castShadow receiveShadow>
        <dodecahedronGeometry args={[Math.max(o.w, o.d) * 0.95, 0]} />
        <meshStandardMaterial color="#7d7f7a" roughness={0.95} flatShading />
      </mesh>
    );
  }
  if (o.kind === 'wall') {
    return (
      <group position={[o.x, 0, o.z]}>
        <mesh position={[0, o.h / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[o.w * 2, o.h, o.d * 2]} />
          <meshStandardMaterial color="#8a877e" roughness={0.95} />
        </mesh>
        <mesh position={[0, o.h + 0.1, 0]} castShadow>
          <boxGeometry args={[o.w * 2 + 0.25, 0.22, o.d * 2 + 0.25]} />
          <meshStandardMaterial color="#6d6a61" roughness={0.95} />
        </mesh>
      </group>
    );
  }
  if (o.kind === 'barn') return <Barn o={o} />;
  if (o.kind === 'hay') {
    return (
      <group position={[o.x, 0, o.z]}>
        <mesh position={[0, o.h / 2, 0]} castShadow receiveShadow>
          <coneGeometry args={[o.w, o.h, 9]} />
          <meshStandardMaterial color="#b3a052" roughness={0.95} />
        </mesh>
        <mesh position={[0, o.h * 0.42, 0]}>
          <torusGeometry args={[o.w * 0.72, 0.07, 6, 12]} />
          <meshStandardMaterial color="#7d6f3c" roughness={0.95} />
        </mesh>
      </group>
    );
  }
  // crate (supply crates)
  return (
    <group position={[o.x, 0, o.z]}>
      <mesh position={[0, o.h / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[o.w * 2, o.h, o.d * 2]} />
        <meshStandardMaterial color="#7d6440" roughness={0.9} />
      </mesh>
      <mesh position={[0, o.h / 2, 0]} scale={[1.02, 0.12, 1.02]}>
        <boxGeometry args={[o.w * 2, o.h, o.d * 2]} />
        <meshStandardMaterial color="#5d4a2e" roughness={0.9} />
      </mesh>
    </group>
  );
}

/* ---------- wildflower dots on the meadow ---------- */

function Flowers({ obstacles }: { obstacles: Obstacle[] }) {
  const mesh = useMemo(() => {
    const N = 210;
    const geo = new THREE.OctahedronGeometry(0.17, 0);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.65 });
    const m = new THREE.InstancedMesh(geo, mat, N);
    const dummy = new THREE.Object3D();
    const palette = ['#f5f0e6', '#f7df72', '#f0a8c0', '#cfe3ff', '#ffd9a0'];
    let placed = 0;
    let guard = 0;
    while (placed < N && guard++ < 900) {
      const x = rand(-ARENA + 2, ARENA - 2);
      const z = rand(-ARENA + 2, ARENA - 2);
      if (obstacles.some((o) => Math.abs(x - o.x) < o.w + 1.6 && Math.abs(z - o.z) < o.d + 1.6)) continue;
      dummy.position.set(x, 0.14, z);
      dummy.scale.setScalar(rand(0.55, 1.35));
      dummy.updateMatrix();
      m.setMatrixAt(placed, dummy.matrix);
      m.setColorAt(placed, new THREE.Color(palette[placed % palette.length]));
      placed++;
    }
    m.count = placed;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    return m;
  }, [obstacles]);
  return <primitive object={mesh} />;
}

/* ---------- arena ---------- */

export function Arena({ obstacles }: { obstacles: Obstacle[] }) {
  const grass = useMemo(makeGrassTexture, []);
  // swaying tree crowns (wind)
  const crowns = useRef<(THREE.Group | null)[]>([]);
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const arr = crowns.current;
    for (let i = 0; i < arr.length; i++) {
      const c = arr[i];
      if (!c) continue;
      c.rotation.z = Math.sin(t * 1.15 + i * 1.7) * 0.023;
      c.rotation.x = Math.cos(t * 0.85 + i * 2.1) * 0.017;
    }
  });

  const trees = useMemo(() => {
    const list: { x: number; z: number; s: number; leaf: boolean }[] = [];
    let guard = 0;
    while (list.length < 24 && guard++ < 300) {
      const x = rand(-ARENA + 5, ARENA - 5);
      const z = rand(-ARENA + 5, ARENA - 5);
      if (Math.hypot(x, z) < 12) continue;
      const blocked = obstacles.some((o) =>
        Math.abs(x - o.x) < o.w + 4 && Math.abs(z - o.z) < o.d + 4,
      );
      if (blocked) continue;
      list.push({ x, z, s: rand(0.8, 1.35), leaf: Math.random() > 0.55 });
    }
    return list;
  }, [obstacles]);

  const treeline = useMemo(() => {
    const list: { x: number; z: number; s: number }[] = [];
    for (let i = 0; i < 42; i++) {
      const a = (i / 42) * Math.PI * 2 + rand(-0.06, 0.06);
      const dist = ARENA + rand(14, 46);
      list.push({ x: Math.sin(a) * dist, z: Math.cos(a) * dist, s: rand(1.4, 2.6) });
    }
    return list;
  }, []);

  const hills = useMemo(() => {
    const list: { x: number; z: number; s: number }[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + rand(-0.2, 0.2);
      const dist = ARENA + rand(60, 120);
      list.push({ x: Math.sin(a) * dist, z: Math.cos(a) * dist, s: rand(16, 34) });
    }
    return list;
  }, []);

  const clouds = useMemo(() => {
    const list: { x: number; y: number; z: number; s: number }[] = [];
    for (let i = 0; i < 9; i++) {
      const a = rand(0, Math.PI * 2);
      const dist = rand(40, 150);
      list.push({
        x: Math.sin(a) * dist,
        y: rand(55, 85),
        z: Math.cos(a) * dist,
        s: rand(8, 16),
      });
    }
    return list;
  }, []);

  const walls: { pos: [number, number, number]; size: [number, number, number] }[] = [
    { pos: [0, WALL_H / 2, -ARENA - 1], size: [ARENA * 2 + 4, WALL_H, 2] },
    { pos: [0, WALL_H / 2, ARENA + 1], size: [ARENA * 2 + 4, WALL_H, 2] },
    { pos: [-ARENA - 1, WALL_H / 2, 0], size: [2, WALL_H, ARENA * 2 + 4] },
    { pos: [ARENA + 1, WALL_H / 2, 0], size: [2, WALL_H, ARENA * 2 + 4] },
  ];

  return (
    <>
      {/* grassland */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]} receiveShadow>
        <planeGeometry args={[460, 460]} />
        <meshStandardMaterial map={grass} roughness={1} />
      </mesh>

      {/* boundary stone walls */}
      {walls.map((w, i) => (
        <mesh key={i} position={w.pos} castShadow receiveShadow>
          <boxGeometry args={w.size} />
          <meshStandardMaterial color="#84816f" roughness={0.95} />
        </mesh>
      ))}
      {[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([sx, sz]) => (
        <group key={`${sx}${sz}`} position={[sx * (ARENA + 1), 0, sz * (ARENA + 1)]}>
          <mesh position={[0, 3.4, 0]} castShadow>
            <cylinderGeometry args={[1.4, 1.8, 6.8, 8]} />
            <meshStandardMaterial color="#78756a" roughness={0.95} />
          </mesh>
          <mesh position={[0, 7.1, 0]} castShadow>
            <coneGeometry args={[2.6, 2.2, 4]} />
            <meshStandardMaterial color="#5a574c" roughness={0.95} />
          </mesh>
        </group>
      ))}

      {/* obstacles */}
      {obstacles.map((o, i) => (
        <ObstacleMesh key={i} o={o} />
      ))}

      {/* field trees (crowns sway in the wind) */}
      {trees.map((t, i) =>
        t.leaf ? (
          <LeafTree key={i} {...t} reg={(g) => { crowns.current[i] = g; }} />
        ) : (
          <PineTree key={i} {...t} reg={(g) => { crowns.current[i] = g; }} />
        ),
      )}
      {/* wildflowers */}
      <Flowers obstacles={obstacles} />
      {/* distant tree line */}
      {treeline.map((t, i) => (
        <PineTree key={i} x={t.x} z={t.z} s={t.s} />
      ))}
      {/* rolling hills */}
      {hills.map((h, i) => (
        <mesh key={i} position={[h.x, -2, h.z]} scale={[h.s, h.s * 0.22, h.s * 0.85]}>
          <sphereGeometry args={[1, 12, 8]} />
          <meshStandardMaterial color="#5d7c46" roughness={1} />
        </mesh>
      ))}
      {/* clouds */}
      {clouds.map((c, i) => (
        <group key={i} position={[c.x, c.y, c.z]} scale={c.s}>
          <mesh scale={[1, 0.42, 0.7]}>
            <sphereGeometry args={[1, 10, 8]} />
            <meshStandardMaterial color="#f4f7f9" transparent opacity={0.82} roughness={1} />
          </mesh>
          <mesh position={[0.55, -0.08, 0.2]} scale={[0.6, 0.34, 0.5]}>
            <sphereGeometry args={[1, 10, 8]} />
            <meshStandardMaterial color="#eef2f5" transparent opacity={0.75} roughness={1} />
          </mesh>
        </group>
      ))}
    </>
  );
}
