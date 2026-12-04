import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Sky } from '@react-three/drei';
import { ARENA, clamp } from '../game/types';
import type { WeatherKind } from '../game/types';

/** night sky dome: static stars + a soft light pool following the player */
function NightExtras({ world }: { world: World }) {
  const stars = useMemo(() => {
    const N = 260;
    const arr = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * 0.9 + 0.1; // elevation
      const r = 190;
      arr[i * 3] = Math.cos(a) * Math.cos(e) * r;
      arr[i * 3 + 1] = Math.sin(e) * r;
      arr[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    return g;
  }, []);
  const light = useRef<THREE.PointLight>(null);
  useFrame(() => {
    const p = playerTank(world);
    if (light.current && p) light.current.position.set(p.pos.x, 7, p.pos.z);
  });
  return (
    <>
      <points geometry={stars}>
        <pointsMaterial color="#cfe0ff" size={1.6} sizeAttenuation={false} transparent opacity={0.85} depthWrite={false} />
      </points>
      <pointLight ref={light} intensity={26} distance={34} decay={2} color="#aac4ff" />
    </>
  );
}

const WEATHER_CFG: Record<
  WeatherKind,
  {
    fog: [string, number, number];
    bg: string;
    sky: { sunPosition: [number, number, number]; turbidity: number; rayleigh: number };
    hemi: [string, string, number];
    sun: { color: string; intensity: number; position: [number, number, number] };
  }
> = {
  clear: {
    fog: ['#c3c9c4', 60, 205],
    bg: '#c3ccc9',
    sky: { sunPosition: [62, 30, 42], turbidity: 5.6, rayleigh: 1.5 },
    hemi: ['#e4ecd8', '#5c6344', 0.95],
    sun: { color: '#ffe2b0', intensity: 1.8, position: [58, 70, 38] },
  },
  night: {
    fog: ['#101722', 34, 150],
    bg: '#0c1220',
    sky: { sunPosition: [40, 5, 30], turbidity: 3, rayleigh: 2.6 },
    hemi: ['#26354f', '#0e120a', 0.55],
    sun: { color: '#a8c0e8', intensity: 0.55, position: [-40, 60, -20] },
  },
  rain: {
    fog: ['#98a2a4', 26, 125],
    bg: '#8f9a9c',
    sky: { sunPosition: [50, 20, 30], turbidity: 8, rayleigh: 0.8 },
    hemi: ['#b9c3c3', '#48523e', 0.75],
    sun: { color: '#d3dcda', intensity: 0.9, position: [50, 70, 30] },
  },
  fog: {
    fog: ['#c7cbc5', 16, 80],
    bg: '#c2c6c0',
    sky: { sunPosition: [55, 22, 35], turbidity: 10, rayleigh: 0.4 },
    hemi: ['#d6d9d2', '#5c6344', 0.9],
    sun: { color: '#ece8d8', intensity: 1.1, position: [55, 70, 35] },
  },
};
import type { Tank, World, Input } from '../game/types';
import { updateWorld } from '../game/sim';
import { playerTank } from '../game/world';
import { SoundEngine } from '../game/audio';
import { touchState } from '../game/touch';
import type { Skin } from '../game/skins';
import { Arena } from './Arena';
import { TankMesh } from './TankMesh';
import { AimMarker, Bullets, Explosions, FloatTexts, Particles, Pickups } from './Effects';
import { TreadMarks } from './TreadMarks';
import { RainFX } from './RainFX';
import { BaseFlag } from './BaseFlag';

/* ---------- simulation runner + camera rig (inside Canvas) ---------- */

function SimRunner({
  world,
  input,
  sound,
}: {
  world: World;
  input: React.MutableRefObject<Input>;
  sound: SoundEngine;
}) {
  const keys = useRef<Set<string>>(new Set());
  const mouseDown = useRef(false);
  const rmb = useRef(false);
  const { camera, pointer } = useThree();

  const camPos = useRef(new THREE.Vector3(24, 13, 0));
  const camLook = useRef(new THREE.Vector3(0, 1.5, 0));
  const lastPlayerPos = useRef(new THREE.Vector3(0, 0, 0));
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const aimPoint = useMemo(() => new THREE.Vector3(), []);
  const desired = useMemo(() => new THREE.Vector3(), []);
  const lookAt = useMemo(() => new THREE.Vector3(), []);

  // keyboard + mouse input
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      keys.current.add(e.code);
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const md = (e: MouseEvent) => {
      if (e.button === 0) mouseDown.current = true;
      if (e.button === 2) rmb.current = true;
    };
    const mu = (e: MouseEvent) => {
      if (e.button === 0) mouseDown.current = false;
      if (e.button === 2) rmb.current = false;
    };
    const ctx = (e: Event) => e.preventDefault();
    const blur = () => { keys.current.clear(); mouseDown.current = false; rmb.current = false; input.current.aimMode = false; };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('mousedown', md);
    window.addEventListener('mouseup', mu);
    window.addEventListener('blur', blur);
    window.addEventListener('contextmenu', ctx);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('mousedown', md);
      window.removeEventListener('mouseup', mu);
      window.removeEventListener('blur', blur);
      window.removeEventListener('contextmenu', ctx);
    };
  }, [input]);

  // physics / game logic — runs before visual sync (negative priority)
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const k = keys.current;
    const inp = input.current;
    inp.throttle = clamp(
      (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) + (k.has('KeyS') || k.has('ArrowDown') ? -1 : 0) + touchState.throttle,
      -1, 1,
    );
    inp.steer = clamp(
      (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + (k.has('KeyD') || k.has('ArrowRight') ? -1 : 0) + touchState.steer,
      -1, 1,
    );
    inp.fire = mouseDown.current || k.has('Space') || touchState.fire;
    inp.aimMode = rmb.current || (touchState.sniper && world.phase === 'playing');

    const pTank = playerTank(world);
    if (pTank && touchState.aimStick && world.phase === 'playing') {
      // touch aim: right stick steers the turret relative to the hull
      const ang = pTank.hullRot + Math.atan2(touchState.aimStick.x, -touchState.aimStick.y);
      if (!inp.aim) inp.aim = new THREE.Vector3();
      inp.aim.set(pTank.pos.x + Math.sin(ang) * 26, 0, pTank.pos.z + Math.cos(ang) * 26);
    } else {
      // mouse ray -> ground plane
      raycaster.setFromCamera(pointer, camera);
      if (raycaster.ray.intersectPlane(plane, aimPoint)) {
        if (!inp.aim) inp.aim = new THREE.Vector3();
        inp.aim.copy(aimPoint);
      }
    }

    if (world.phase !== 'paused') updateWorld(world, inp, dt, sound);

    const p = playerTank(world);
    if (p) lastPlayerPos.current.copy(p.pos);
  }, -10);

  // camera rig (WoT-style low chase cam + RMB sniper zoom)
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const p = playerTank(world);
    const cam = camera as THREE.PerspectiveCamera;
    let fovTarget = 55;

    if (world.phase === 'menu') {
      const a = world.time * 0.18;
      desired.set(Math.sin(a) * 24, 9.5, Math.cos(a) * 24);
      lookAt.set(0, 1.6, 0);
      if (p) p.turretRot = world.time * 0.4; // idle flourish
    } else if (p && input.current.aimMode) {
      // sniper view: ride just above the gun, look down the sights
      const tx = Math.sin(p.turretRot);
      const tz = Math.cos(p.turretRot);
      desired.set(p.pos.x + tx * 0.6, 2.75, p.pos.z + tz * 0.6);
      if (input.current.aim) {
        lookAt.copy(input.current.aim);
        lookAt.y = Math.max(lookAt.y, 0.9);
      } else {
        lookAt.set(p.pos.x + tx * 60, 1.4, p.pos.z + tz * 60);
      }
      fovTarget = 27;
    } else {
      const base = p ? p.pos : lastPlayerPos.current;
      const rot = p ? p.hullRot : world.time * 0.15;
      const fx = Math.sin(rot);
      const fz = Math.cos(rot);
      if (p) {
        // low WoT chase cam
        desired.set(base.x - fx * 10.2, 5.3, base.z - fz * 10.2);
        lookAt.set(base.x + fx * 7.5, 1.55, base.z + fz * 7.5);
      } else {
        // game over: slow orbit around the wreck site
        const a = world.time * 0.3;
        desired.set(base.x + Math.sin(a) * 16, 10, base.z + Math.cos(a) * 16);
        lookAt.set(base.x, 1, base.z);
      }
      desired.x = THREE.MathUtils.clamp(desired.x, -ARENA - 8, ARENA + 8);
      desired.z = THREE.MathUtils.clamp(desired.z, -ARENA - 8, ARENA + 8);
    }

    const sniping = p && input.current.aimMode && world.phase !== 'menu';
    const t = 1 - Math.exp(-(sniping ? 14 : 4.2) * dt);
    camPos.current.lerp(desired, t);
    camLook.current.lerp(lookAt, 1 - Math.exp(-(sniping ? 14 : 6) * dt));

    cam.position.copy(camPos.current);
    if (world.shake > 0.003) {
      const s = world.shake * 0.35;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s * 0.6;
      cam.position.z += (Math.random() - 0.5) * s;
    }
    cam.lookAt(camLook.current);

    // smooth zoom
    if (Math.abs(cam.fov - fovTarget) > 0.1) {
      cam.fov += (fovTarget - cam.fov) * (1 - Math.exp(-9 * dt));
      cam.updateProjectionMatrix();
    }
  });
  return null;
}

/* ---------- enemy color by toughness ---------- */

/** WoT-flavored enemy paints by unit kind */
function enemyColors(t: Tank): { hullColor: string; turretColor: string } {
  if (t.boss) return { hullColor: '#33373c', turretColor: '#292d31' };
  switch (t.kind) {
    case 'light': return { hullColor: '#7d8062', turretColor: '#6c6f54' }; // faded green scout
    case 'heavy': return { hullColor: '#46484a', turretColor: '#3a3c3e' }; // dark steel
    case 'arty': return { hullColor: '#6e5b45', turretColor: '#5d4c3a' };  // earth brown
    default:
      if (t.maxHp >= 3) return { hullColor: '#5c5646', turretColor: '#504a3c' };
      return { hullColor: '#6b6a58', turretColor: '#5d5c4c' };
  }
}

/* ---------- main canvas ---------- */

export function GameCanvas({
  world,
  input,
  sound,
  skin,
}: {
  world: World;
  input: React.MutableRefObject<Input>;
  sound: SoundEngine;
  skin: Skin;
}) {
  const wc = WEATHER_CFG[world.weather] ?? WEATHER_CFG.clear;
  return (
    <Canvas
      shadows
      dpr={[1, 1.75]}
      camera={{ fov: 55, near: 0.1, far: 400, position: [24, 13, 0] }}
      gl={{ antialias: true }}
      onCreated={({ gl, camera }) => {
        gl.setClearColor(wc.bg);
        camera.lookAt(0, 0, 0);
      }}
    >
      <color attach="background" args={[wc.bg]} />
      <fog attach="fog" args={wc.fog} />
      {world.weather !== 'night' && (
        <Sky key={world.weather} distance={450000} sunPosition={wc.sky.sunPosition} turbidity={wc.sky.turbidity} rayleigh={wc.sky.rayleigh} />
      )}
      {world.weather === 'night' && <NightExtras world={world} />}

      <hemisphereLight args={wc.hemi} />
      <directionalLight
        position={wc.sun.position}
        intensity={wc.sun.intensity}
        color={wc.sun.color}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-75}
        shadow-camera-right={75}
        shadow-camera-top={75}
        shadow-camera-bottom={-75}
        shadow-camera-far={220}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-35, 45, -45]} intensity={0.3} color="#c8d8e8" />

      <Arena obstacles={world.obstacles} />
      {world.weather === 'rain' && <RainFX />}

      {world.tanks.map((t) =>
        t.isPlayer ? (
          <TankMesh
            key={t.id}
            tank={t}
            hullColor={skin.hull}
            turretColor={skin.turret}
            shielded={() => world.time < world.buffs.shield}
          />
        ) : (
          <TankMesh key={t.id} tank={t} {...enemyColors(t)} />
        ),
      )}

      <Bullets bullets={world.bullets} />
      <Explosions explosions={world.explosions} />
      <Pickups pickups={world.pickups} />
      <FloatTexts floats={world.floats} />
      <Particles particles={world.particles} />
      <TreadMarks world={world} />
      <BaseFlag world={world} />
      <AimMarker
        input={input}
        color={skin.accent}
        visible={() => world.phase === 'playing' || world.phase === 'wavebreak'}
      />

      <SimRunner world={world} input={input} sound={sound} />
    </Canvas>
  );
}
