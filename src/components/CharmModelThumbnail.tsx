import { Suspense, useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { Box3, Mesh, MeshStandardMaterial, Vector3 } from 'three';

interface CharmModelThumbnailProps {
  modelUrl: string;
}

function ThumbnailModel({ modelUrl }: CharmModelThumbnailProps) {
  const { scene } = useGLTF(modelUrl);

  const preparedModel = useMemo(() => {
    const clone = scene.clone(true);

    clone.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) {
        return;
      }

      mesh.castShadow = true;
      mesh.receiveShadow = true;

      if (mesh.material instanceof MeshStandardMaterial) {
        mesh.material.roughness = Math.max(0.26, mesh.material.roughness * 0.9);
        mesh.material.metalness = Math.min(0.72, mesh.material.metalness + 0.06);
        mesh.material.needsUpdate = true;
      }
    });

    return clone;
  }, [scene]);

  const { scale, position } = useMemo(() => {
    const box = new Box3().setFromObject(preparedModel);
    const center = box.getCenter(new Vector3());
    const size = box.getSize(new Vector3());
    const maxDimension = Math.max(size.x, size.y, size.z) || 1;
    const fitScale = 1.65 / maxDimension;

    return {
      scale: fitScale,
      position: [-center.x * fitScale, -center.y * fitScale, -center.z * fitScale] as [number, number, number],
    };
  }, [preparedModel]);

  return (
    <group scale={scale} position={position} rotation={[0.18, 0.48, 0]}>
      <primitive object={preparedModel} dispose={null} />
    </group>
  );
}

export function CharmModelThumbnail({ modelUrl }: CharmModelThumbnailProps) {
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 1]}
      camera={{ position: [0, 0, 2.8], fov: 36 }}
      gl={{ antialias: false, alpha: true, powerPreference: 'low-power' }}
      onCreated={({ gl }) => {
        gl.useLegacyLights = false;
      }}
    >
      <ambientLight intensity={0.85} />
      <directionalLight position={[1.9, 2.8, 1.6]} intensity={1.7} />
      <directionalLight position={[-1.8, -1.2, -1.4]} intensity={0.6} />
      <Suspense fallback={null}>
        <ThumbnailModel modelUrl={modelUrl} />
      </Suspense>
    </Canvas>
  );
}
