import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { ARENA } from '../game/types';
import type { World } from '../game/types';

/**
 * Tank tread decals: a ground-overlay canvas that records track marks
 * behind every moving tank and slowly fades them out.
 */
const SIZE = 1024; // canvas px
const SPAN = ARENA * 2 + 8; // world units covered
const K = SIZE / SPAN;
const OFF = SPAN / 2;

export function TreadMarks({ world }: { world: World }) {
  const data = useMemo(() => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = SIZE;
    const ctx = cv.getContext('2d')!;
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    return { cv, ctx, tex };
  }, []);

  const last = useRef(new Map<number, { x: number; z: number }>());
  const drawAcc = useRef(0);
  const fadeAcc = useRef(0);

  useFrame((_, dt) => {
    const { ctx, tex } = data;
    let dirty = false;

    drawAcc.current += dt;
    if (drawAcc.current >= 0.12) {
      drawAcc.current = 0;
      for (const t of world.tanks) {
        if (t.spawnT < 1) continue;
        const prev = last.current.get(t.id);
        const cur = { x: t.pos.x, z: t.pos.z };
        if (!prev) {
          last.current.set(t.id, cur);
          continue;
        }
        if (Math.hypot(cur.x - prev.x, cur.z - prev.z) > 0.3) {
          // two parallel track strips, offset sideways from the hull axis
          const fx = Math.sin(t.hullRot);
          const fz = Math.cos(t.hullRot);
          const half = 0.95 * t.scale;
          ctx.strokeStyle = 'rgba(43, 36, 27, 0.34)';
          ctx.lineWidth = 0.48 * t.scale * K;
          ctx.lineCap = 'round';
          for (const s of [-1, 1]) {
            const ox = -fz * half * s;
            const oz = fx * half * s;
            ctx.beginPath();
            ctx.moveTo((prev.x + ox + OFF) * K, (prev.z + oz + OFF) * K);
            ctx.lineTo((cur.x + ox + OFF) * K, (cur.z + oz + OFF) * K);
            ctx.stroke();
          }
          last.current.set(t.id, cur);
          dirty = true;
        }
      }
      // forget dead tanks
      for (const id of [...last.current.keys()]) {
        if (!world.tanks.some((t) => t.id === id)) last.current.delete(id);
      }
    }

    // gradual fade-out
    fadeAcc.current += dt;
    if (fadeAcc.current >= 1.6) {
      fadeAcc.current = 0;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.globalCompositeOperation = 'source-over';
      dirty = true;
    }

    if (dirty) tex.needsUpdate = true;
  });

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} renderOrder={1}>
      <planeGeometry args={[SPAN, SPAN]} />
      <meshBasicMaterial map={data.tex} transparent depthWrite={false} />
    </mesh>
  );
}
