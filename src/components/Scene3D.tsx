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

const DEFAULT_MODEL_ROTATION: [number, number, number] = [-0.16, -0.78, 0.06];
const DEFAULT_CAMERA_POSITION: [number, number, number] = [0.35, 0.55, 4.2];

function ConfiguratorModel({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  const model = useMemo(() => {
    const cloned = scene.clone(true);
    const meshes: Array<{ mesh: Mesh; order: number; originalName: string }> = [];
    let traversalOrder = 0;

    cloned.traverse((object) => {
      const mesh = object as Mesh;
      if (mesh.isMesh) {
        meshes.push({ mesh, order: traversalOrder, originalName: mesh.name || '' });
        traversalOrder += 1;
      }
    });

    const sortedMeshes = [...meshes].sort((left, right) => {
      const leftMatch = left.originalName.match(/mesh_(\d+)/i);
      const rightMatch = right.originalName.match(/mesh_(\d+)/i);

      if (leftMatch && rightMatch) {
        return Number(leftMatch[1]) - Number(rightMatch[1]);
      }

      if (leftMatch) {
        return -1;
      }

      if (rightMatch) {
        return 1;
      }

      return left.order - right.order;
    });

    const meshIndexed = sortedMeshes
      .map(entry => ({ entry, match: entry.originalName.match(/mesh_(\d+)/i) }))
      .filter(item => item.match !== null)
      .map(item => ({
        entry: item.entry,
        index: Number(item.match![1]),
      }))
      .sort((left, right) => left.index - right.index || left.entry.order - right.entry.order);

    const bandSet = new Set<Mesh>();

    if (meshIndexed.length >= 3) {
      meshIndexed.slice(0, 3).forEach((item, index) => {
        bandSet.add(item.entry.mesh);
        item.entry.mesh.name = `whoop_band_${index}`;
      });
    } else {
      sortedMeshes.slice(0, 3).forEach((entry, index) => {
        bandSet.add(entry.mesh);
        entry.mesh.name = `whoop_band_${index}`;
      });
    }

    sortedMeshes.forEach((entry) => {
      entry.mesh.userData.partRole = bandSet.has(entry.mesh) ? 'whoop-band' : 'attachment';
    });

    cloned.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) {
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
    <group scale={scale} position={centeredPosition} rotation={DEFAULT_MODEL_ROTATION}>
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
        camera={{ position: DEFAULT_CAMERA_POSITION, fov: 42 }}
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
          enableZoom
          zoomSpeed={0.9}
          minDistance={2.2}
          maxDistance={7.5}
          enableDamping
          dampingFactor={0.08}
          target={[0, 0, 0]}
          minPolarAngle={0.7}
          maxPolarAngle={2.2}
        />
      </Canvas>

    </div>
  );
}
