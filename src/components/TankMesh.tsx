import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { clamp, rand } from '../game/types';
import type { Tank } from '../game/types';

const _q = new THREE.Quaternion();

/* ---------- shared procedural textures ---------- */

let CAMO: THREE.CanvasTexture | null = null;
function camoTex(): THREE.CanvasTexture {
  if (CAMO) return CAMO;
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#b2b2b2';
  ctx.fillRect(0, 0, S, S);
  const tones = ['#9e9e9e', '#c2c2c2', '#8f8f8f', '#ababab'];
  for (let i = 0; i < 42; i++) {
    ctx.fillStyle = tones[i % tones.length];
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.ellipse(Math.random() * S, Math.random() * S, 14 + Math.random() * 40, 10 + Math.random() * 30, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = i % 2 ? '#666' : '#d5d5d5';
    ctx.globalAlpha = 0.12;
    ctx.fillRect(Math.random() * S, Math.random() * S, 1.5, 1.5);
  }
  CAMO = new THREE.CanvasTexture(cv);
  CAMO.wrapS = CAMO.wrapT = THREE.RepeatWrapping;
  CAMO.colorSpace = THREE.SRGBColorSpace;
  return CAMO;
}

let TREAD: THREE.CanvasTexture | null = null;
function treadTex(): THREE.CanvasTexture {
  if (TREAD) return TREAD;
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#211e19';
  ctx.fillRect(0, 0, S, S);
  // track links
  for (let y = 0; y < S; y += 10) {
    ctx.fillStyle = '#2e2a23';
    ctx.fillRect(0, y, S, 6);
    ctx.fillStyle = '#191611';
    ctx.fillRect(0, y + 7, S, 3);
  }
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = i % 2 ? '#3a352c' : '#14120e';
    ctx.globalAlpha = 0.25;
    ctx.fillRect(Math.random() * S, Math.random() * S, 2, 2);
  }
  TREAD = new THREE.CanvasTexture(cv);
  TREAD.wrapS = TREAD.wrapT = THREE.RepeatWrapping;
  TREAD.colorSpace = THREE.SRGBColorSpace;
  return TREAD;
}

/* ---------- shared geometries ---------- */

let WHEEL_GEO: THREE.CylinderGeometry | null = null;
function wheelGeo() {
  if (!WHEEL_GEO) {
    WHEEL_GEO = new THREE.CylinderGeometry(0.42, 0.42, 0.6, 16);
    WHEEL_GEO.rotateZ(Math.PI / 2); // axis -> X so rotation.x spins it
  }
  return WHEEL_GEO;
}
let HUB_GEO: THREE.CylinderGeometry | null = null;
function hubGeo() {
  if (!HUB_GEO) {
    HUB_GEO = new THREE.CylinderGeometry(0.19, 0.19, 0.66, 10);
    HUB_GEO.rotateZ(Math.PI / 2);
  }
  return HUB_GEO;
}

/** sloped-armor hull: side profile extruded across the width */
function makeHullGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-1.75, 0.35);  // rear belly
  s.lineTo(1.8, 0.35);    // belly front
  s.lineTo(1.98, 0.78);   // lower glacis
  s.lineTo(0.78, 1.35);   // upper glacis slope
  s.lineTo(-1.1, 1.35);   // deck
  s.lineTo(-1.85, 0.92);  // rear plate slope
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1.86, bevelEnabled: false });
  g.rotateY(-Math.PI / 2); // shape-x -> tank z, extrusion -> tank x
  g.translate(0.93, 0, 0); // center across width
  return g;
}

/* ---------- component ---------- */

interface Props {
  tank: Tank;
  hullColor: string;
  turretColor: string;
  shielded?: () => boolean;
}

const WHEEL_Z = [-1.48, -0.74, 0, 0.74, 1.48];
const END_Z = [-1.86, 1.86];

export function TankMesh({ tank, hullColor, turretColor, shielded }: Props) {
  const group = useRef<THREE.Group>(null);
  const turret = useRef<THREE.Group>(null);
  const barrel = useRef<THREE.Group>(null);
  const flash = useRef<THREE.Group>(null);
  const hpBar = useRef<THREE.Group>(null);
  const hpFg = useRef<THREE.Mesh>(null);
  const shield = useRef<THREE.Mesh>(null);
  const wheels = useRef<THREE.Group[]>([]);
  const lastPos = useRef(new THREE.Vector3());
  const spin = useRef(0);

  const mats = useMemo(() => ({
    hull: new THREE.MeshStandardMaterial({ color: hullColor, map: camoTex(), roughness: 0.78, metalness: 0.32 }),
    turret: new THREE.MeshStandardMaterial({ color: turretColor, map: camoTex(), roughness: 0.74, metalness: 0.36 }),
    track: new THREE.MeshStandardMaterial({ color: '#cfcfcf', map: treadTex(), roughness: 0.94, metalness: 0.15 }),
    tire: new THREE.MeshStandardMaterial({ color: '#1d1a15', roughness: 0.95, metalness: 0.05 }),
    hub: new THREE.MeshStandardMaterial({ color: '#4a463c', roughness: 0.6, metalness: 0.5 }),
    steel: new THREE.MeshStandardMaterial({ color: '#35332f', roughness: 0.5, metalness: 0.6 }),
    barrel: new THREE.MeshStandardMaterial({ color: '#2e2c27', roughness: 0.45, metalness: 0.6 }),
  }), [hullColor, turretColor]);

  const hullGeo = useMemo(makeHullGeometry, []);

  useFrame((state, dt) => {
    const g = group.current;
    if (!g) return;
    g.position.set(tank.pos.x, -2.8 * (1 - tank.spawnT) * tank.scale, tank.pos.z);
    g.rotation.y = tank.hullRot;
    g.scale.setScalar(tank.scale);

    if (turret.current) turret.current.rotation.y = tank.turretRot - tank.hullRot;
    if (barrel.current) barrel.current.position.z = 1.05 - tank.recoil * 0.55;

    // wheels spin with actual travel distance
    const lp = lastPos.current;
    const dx = tank.pos.x - lp.x;
    const dz = tank.pos.z - lp.z;
    lp.copy(tank.pos);
    const fwd = Math.sin(tank.hullRot) * dx + Math.cos(tank.hullRot) * dz;
    spin.current += fwd / 0.42;
    for (const w of wheels.current) w.rotation.x = spin.current;

    if (flash.current) {
      const on = tank.flash > 0;
      flash.current.visible = on;
      if (on) {
        flash.current.scale.setScalar(rand(0.75, 1.25));
        flash.current.rotation.z = rand(0, Math.PI);
      }
    }

    const em = tank.hitFlash > 0 ? 0xcc3333 : 0x000000;
    mats.hull.emissive.setHex(em);
    mats.turret.emissive.setHex(em);

    if (shield.current && shielded) {
      const on = shielded();
      shield.current.visible = on;
      if (on) {
        shield.current.rotation.y = state.clock.elapsedTime * 0.8;
        const m = shield.current.material as THREE.MeshBasicMaterial;
        m.opacity = 0.16 + Math.sin(state.clock.elapsedTime * 4) * 0.05;
      }
    }

    if (hpBar.current) {
      g.getWorldQuaternion(_q);
      hpBar.current.quaternion.copy(_q.invert().multiply(state.camera.quaternion));
      if (hpFg.current) {
        const r = clamp(tank.hp / tank.maxHp, 0, 1);
        hpFg.current.scale.x = Math.max(r, 0.001);
        hpFg.current.position.x = -0.9 * (1 - r);
      }
    }
    void dt;
  });

  return (
    <group ref={group}>
      {/* ===== tracks ===== */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 1.28, 0, 0]}>
          <mesh material={mats.track} position={[0, 0.42, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.58, 0.62, 3.85]} />
          </mesh>
          {/* road wheels */}
          {WHEEL_Z.map((z) => (
            <group
              key={z}
              position={[0, 0.42, z]}
              ref={(wg) => {
                if (wg && !wheels.current.includes(wg)) wheels.current.push(wg);
              }}
            >
              <mesh material={mats.tire} geometry={wheelGeo()} />
              <mesh material={mats.hub} geometry={hubGeo()} />
            </group>
          ))}
          {/* idler / sprocket */}
          {END_Z.map((z) => (
            <group
              key={z}
              position={[0, 0.46, z]}
              scale={0.72}
              ref={(wg) => {
                if (wg && !wheels.current.includes(wg)) wheels.current.push(wg);
              }}
            >
              <mesh material={mats.tire} geometry={wheelGeo()} />
              <mesh material={mats.hub} geometry={hubGeo()} />
            </group>
          ))}
          {/* side skirts (3 segments) */}
          {[-1.28, 0, 1.28].map((z) => (
            <mesh key={z} material={mats.hull} position={[0, 0.92, z]}>
              <boxGeometry args={[0.06, 0.42, 1.24]} />
            </mesh>
          ))}
        </group>
      ))}

      {/* ===== hull ===== */}
      <mesh material={mats.hull} geometry={hullGeo} castShadow receiveShadow />
      {/* rear fuel drums */}
      {[-0.48, 0.48].map((x) => (
        <mesh key={x} material={mats.hull} position={[x, 1.16, -1.58]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.2, 0.2, 0.72, 10]} />
        </mesh>
      ))}
      {/* tow cable */}
      <mesh material={mats.steel} position={[1.12, 0.98, -0.35]} rotation={[0, Math.PI / 2, 0.7]}>
        <torusGeometry args={[0.4, 0.045, 6, 14, Math.PI * 1.15]} />
      </mesh>
      {/* headlights */}
      {[-0.8, 0.8].map((x) => (
        <group key={x} position={[x, 1.28, 1.28]} rotation={[0.42, 0, 0]}>
          <mesh material={mats.steel}>
            <boxGeometry args={[0.2, 0.14, 0.1]} />
          </mesh>
          <mesh position={[0, 0, 0.06]}>
            <boxGeometry args={[0.13, 0.08, 0.02]} />
            <meshStandardMaterial color="#fff3c0" emissive="#ffedb5" emissiveIntensity={1.1} />
          </mesh>
        </group>
      ))}
      {/* deck details */}
      <mesh material={mats.steel} position={[0, 1.36, -0.9]}>
        <boxGeometry args={[1.1, 0.04, 0.5]} />
      </mesh>
      {[-0.45, 0.45].map((x) => (
        <mesh key={x} material={mats.track} position={[x, 1.38, 0.35]}>
          <boxGeometry args={[0.5, 0.06, 0.3]} />
        </mesh>
      ))}
      {/* hull MG ball */}
      <mesh material={mats.steel} position={[0.58, 1.33, 0.62]}>
        <sphereGeometry args={[0.1, 10, 8]} />
      </mesh>
      <mesh material={mats.steel} position={[0.58, 1.33, 0.85]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.028, 0.028, 0.4, 6]} />
      </mesh>

      {/* ===== turret ===== */}
      <group ref={turret} position={[0, 1.4, -0.1]}>
        <mesh material={mats.turret} position={[0, 0.06, 0]}>
          <cylinderGeometry args={[1.02, 1.02, 0.22, 14]} />
        </mesh>
        <mesh material={mats.turret} position={[0, 0.46, 0]} castShadow>
          <cylinderGeometry args={[0.78, 1.02, 0.62, 10]} />
        </mesh>
        <mesh material={mats.turret} position={[0, 0.77, 0]} scale={[1, 0.45, 1]}>
          <sphereGeometry args={[0.78, 14, 10]} />
        </mesh>
        {/* mantlet */}
        <mesh material={mats.turret} position={[0, 0.44, 0.9]} castShadow>
          <boxGeometry args={[0.72, 0.42, 0.36]} />
        </mesh>
        {/* barrel assembly */}
        <group ref={barrel} position={[0, 0.44, 1.05]}>
          <mesh material={mats.barrel} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 1.28]}>
            <cylinderGeometry args={[0.085, 0.1, 2.55, 10]} />
          </mesh>
          <mesh material={mats.barrel} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 1.85]}>
            <cylinderGeometry args={[0.13, 0.13, 0.42, 10]} />
          </mesh>
          <mesh material={mats.barrel} position={[0, 0, 2.62]}>
            <boxGeometry args={[0.24, 0.2, 0.42]} />
          </mesh>
          {/* muzzle flash */}
          <group ref={flash} position={[0, 0, 2.9]} visible={false}>
            <mesh>
              <sphereGeometry args={[0.34, 8, 8]} />
              <meshBasicMaterial color="#ffcf6e" transparent opacity={0.95} blending={THREE.AdditiveBlending} depthWrite={false} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <coneGeometry args={[0.22, 0.9, 8]} />
              <meshBasicMaterial color="#ff9a3c" transparent opacity={0.85} blending={THREE.AdditiveBlending} depthWrite={false} />
            </mesh>
            <pointLight color="#ffb14e" intensity={14} distance={12} decay={2} />
          </group>
        </group>
        {/* cupola + MG + antenna */}
        <mesh material={mats.turret} position={[-0.38, 1.0, -0.25]}>
          <cylinderGeometry args={[0.28, 0.3, 0.16, 10]} />
        </mesh>
        <mesh material={mats.steel} position={[-0.38, 1.1, -0.25]}>
          <cylinderGeometry args={[0.3, 0.3, 0.05, 10]} />
        </mesh>
        <group position={[0.42, 1.0, 0.05]}>
          <mesh material={mats.steel}>
            <boxGeometry args={[0.12, 0.12, 0.22]} />
          </mesh>
          <mesh material={mats.steel} position={[0, 0.04, 0.35]} rotation={[Math.PI / 2 - 0.12, 0, 0]}>
            <cylinderGeometry args={[0.03, 0.03, 0.6, 6]} />
          </mesh>
        </group>
        <mesh material={mats.steel} position={[-0.55, 1.35, -0.55]} rotation={[0.09, 0, 0.07]}>
          <cylinderGeometry args={[0.014, 0.01, 1.5, 5]} />
        </mesh>
        {/* rear stowage basket */}
        <group position={[0, 0.3, -1.12]}>
          <mesh material={mats.steel}>
            <boxGeometry args={[1.1, 0.05, 0.5]} />
          </mesh>
          {[[-0.53, -0.22], [0.53, -0.22], [-0.53, 0.22], [0.53, 0.22]].map(([x, z], i) => (
            <mesh key={i} material={mats.steel} position={[x, 0.16, z]}>
              <boxGeometry args={[0.04, 0.28, 0.04]} />
            </mesh>
          ))}
          <mesh material={mats.steel} position={[0, 0.3, -0.23]}>
            <boxGeometry args={[1.1, 0.04, 0.04]} />
          </mesh>
          {[-0.55, 0.55].map((x) => (
            <mesh key={x} material={mats.steel} position={[x, 0.3, 0]}>
              <boxGeometry args={[0.04, 0.04, 0.5]} />
            </mesh>
          ))}
        </group>
        {/* spare track link on turret side */}
        <mesh material={mats.track} position={[-0.86, 0.42, 0.2]} rotation={[0, 0, 0.1]}>
          <boxGeometry args={[0.08, 0.36, 0.5]} />
        </mesh>
      </group>

      {/* energy shield bubble */}
      {tank.isPlayer && (
        <mesh ref={shield} position={[0, 1.5, 0]} visible={false}>
          <sphereGeometry args={[3.6, 20, 14]} />
          <meshBasicMaterial color="#22d3ee" transparent opacity={0.16} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* enemy health bar */}
      {!tank.isPlayer && (
        <group ref={hpBar} position={[0, 3.35, 0]}>
          <mesh>
            <planeGeometry args={[1.9, 0.2]} />
            <meshBasicMaterial color="#3a0d08" transparent opacity={0.85} depthWrite={false} />
          </mesh>
          <mesh ref={hpFg} position={[0, 0, 0.01]}>
            <planeGeometry args={[1.8, 0.12]} />
            <meshBasicMaterial color="#e5482e" depthWrite={false} />
          </mesh>
        </group>
      )}
    </group>
  );
}
