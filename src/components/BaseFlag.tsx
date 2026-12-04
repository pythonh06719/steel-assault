import { useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { World } from '../game/types';

/** capturable base flag: capture ring + progress arc + waving flag */
export function BaseFlag({ world }: { world: World }) {
  const ringRef = useRef<THREE.Mesh>(null);
  const flagRef = useRef<THREE.Mesh>(null);
  const b = world.base;

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (ringRef.current) {
      const s = 1 + Math.sin(t * 2.5) * 0.04;
      ringRef.current.scale.set(s, s, 1);
    }
    if (flagRef.current) flagRef.current.rotation.y = Math.sin(t * 3) * 0.18;
  });

  if (!b.active) return null;
  const prog = b.progress;
  const color = prog > 0.66 ? '#4ade80' : prog > 0.2 ? '#facc15' : '#f1f5f9';

  return (
    <group position={[b.x, 0, b.z]}>
      {/* capture circle */}
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[5.4, 6, 48]} />
        <meshBasicMaterial color={color} transparent opacity={0.55} depthWrite={false} />
      </mesh>
      {/* capture progress arc */}
      {prog > 0.01 && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.045, 0]}>
          <ringGeometry args={[4.55, 5.15, 48, 1, 0, prog * Math.PI * 2]} />
          <meshBasicMaterial color="#4ade80" transparent opacity={0.9} depthWrite={false} />
        </mesh>
      )}
      {/* pole + flag */}
      <mesh position={[0, 2.2, 0]} castShadow>
        <cylinderGeometry args={[0.08, 0.1, 4.4, 6]} />
        <meshStandardMaterial color="#8a8578" roughness={0.7} />
      </mesh>
      <mesh ref={flagRef} position={[0.82, 3.65, 0]} castShadow>
        <boxGeometry args={[1.5, 0.9, 0.06]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.3} />
      </mesh>
      <pointLight position={[0, 3.2, 0]} intensity={7} distance={13} color={color} />
    </group>
  );
}
