import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { rand } from '../game/types';

/** instanced rain streaks falling over the arena (rain weather only) */
export function RainFX() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const N = 600;
  const drops = useMemo(
    () => Array.from({ length: N }, () => ({ x: rand(-60, 60), y: rand(0, 38), z: rand(-60, 60) })),
    [],
  );
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((_, dt) => {
    const m = ref.current;
    if (!m) return;
    for (let i = 0; i < N; i++) {
      const d = drops[i];
      d.y -= 34 * dt;
      if (d.y < 0) {
        d.y = 38;
        d.x = rand(-60, 60);
        d.z = rand(-60, 60);
      }
      dummy.position.set(d.x, d.y, d.z);
      dummy.rotation.set(0.12, 0, 0.06);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, N]} frustumCulled={false}>
      <boxGeometry args={[0.03, 0.7, 0.03]} />
      <meshBasicMaterial color="#b9c9d5" transparent opacity={0.42} depthWrite={false} />
    </instancedMesh>
  );
}
