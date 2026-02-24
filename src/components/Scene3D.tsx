import { Suspense, useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { ContactShadows, Environment, OrbitControls, useGLTF } from '@react-three/drei';
import { Box3, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Vector3 } from 'three';
import type { SlotCharm } from '../types/database';

interface Scene3DProps {
  slots: SlotCharm[];
  onSlotClick: (position: number) => void;
  selectedSlot: number | null;
}

const STACKED_MODEL_URL = '/models/shapr3d-export-feb-23-2026.glb';

const FALLBACK_MODEL_URL = '/models/basketball-final-1.glb';

function ConfiguratorModel({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  const model = useMemo(() => {
    const cloned = scene.clone(true);
    const allowedMeshNames = new Set(['mesh_0', 'mesh_1', 'mesh_2']);
    const meshes: Mesh[] = [];

    cloned.traverse((object) => {
      const mesh = object as Mesh;
      if (mesh.isMesh) {
        meshes.push(mesh);
      }
    });

    const allowedMatches = meshes.filter(mesh => allowedMeshNames.has(mesh.name.toLowerCase())).length;

    cloned.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) {
        return;
      }

      if (allowedMatches > 0) {
        mesh.visible = allowedMeshNames.has(mesh.name.toLowerCase());
      }

      if (!mesh.visible) {
        return;
      }

      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const material = mesh.material;
      if (Array.isArray(material)) {
        material.forEach((entry) => {
          if (entry instanceof MeshStandardMaterial || entry instanceof MeshPhysicalMaterial) {
            entry.envMapIntensity = 1.4;
            entry.roughness = Math.max(0.18, entry.roughness * 0.9);
            entry.metalness = Math.min(0.95, entry.metalness + 0.08);
            entry.needsUpdate = true;
          }
        });
        return;
      }

      if (material instanceof MeshStandardMaterial || material instanceof MeshPhysicalMaterial) {
        material.envMapIntensity = 1.4;
        material.roughness = Math.max(0.18, material.roughness * 0.9);
        material.metalness = Math.min(0.95, material.metalness + 0.08);
        material.needsUpdate = true;
      }
    });

    return cloned;
  }, [scene]);
  const { scale, centeredPosition } = useMemo(() => {
    const box = new Box3().setFromObject(model);
    const size = box.getSize(new Vector3());
    const center = box.getCenter(new Vector3());
    const maxDimension = Math.max(size.x, size.y, size.z) || 1;
    const targetSize = 2.6;
    const fitScale = targetSize / maxDimension;

    return {
      scale: fitScale,
      centeredPosition: [-center.x * fitScale, -center.y * fitScale, -center.z * fitScale] as [number, number, number],
    };
  }, [model]);

  return (
    <group scale={scale} position={centeredPosition}>
      <primitive object={model} dispose={null} />
    </group>
  );
}

useGLTF.preload(STACKED_MODEL_URL);
useGLTF.preload(FALLBACK_MODEL_URL);

export function Scene3D({ slots, onSlotClick, selectedSlot }: Scene3DProps) {
  void onSlotClick;
  void selectedSlot;
  const modelUrl = slots.some(slot => slot.charm !== null) ? STACKED_MODEL_URL : FALLBACK_MODEL_URL;

  return (
    <div className="relative w-full h-full bg-[#f7f7f7]">
      <Canvas
        dpr={[1, 2]}
        shadows
        gl={{ antialias: true }}
        camera={{ position: [0, 0.25, 4], fov: 42 }}
        onCreated={({ gl }) => {
          gl.physicallyCorrectLights = true;
          gl.toneMappingExposure = 1.08;
        }}
      >
        <color attach="background" args={['#f7f7f7']} />
        <ambientLight intensity={0.22} />
        <hemisphereLight args={['#ffffff', '#cfcfcf', 0.42]} />
        <spotLight
          position={[4.8, 8.5, 5.5]}
          angle={0.42}
          penumbra={0.7}
          intensity={52}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-bias={-0.0001}
        />
        <directionalLight intensity={1.2} position={[-3.5, 3.8, -4]} />
        <Environment preset="studio" intensity={0.9} />

        <Suspense fallback={null}>
          <ConfiguratorModel url={modelUrl} />
          <ContactShadows
            opacity={0.3}
            blur={2.3}
            far={5.4}
            resolution={1024}
            scale={8}
            color="#000000"
            position={[0, -1.2, 0]}
          />
        </Suspense>

        <OrbitControls
          enablePan={false}
          enableZoom={false}
          enableDamping
          dampingFactor={0.08}
          minPolarAngle={0.7}
          maxPolarAngle={2.2}
        />
      </Canvas>

    </div>
  );
}
