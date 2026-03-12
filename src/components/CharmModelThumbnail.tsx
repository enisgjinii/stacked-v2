import { Suspense, useEffect, useMemo } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { Box3, Vector3 } from 'three';
import { prepareCharmModel } from './charmModelUtils';

interface CharmModelThumbnailProps {
  modelUrl: string;
}

const KTX2_TRANSCODER_PATH = 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/basis/';

function useConfiguredGLTF(modelUrl: string) {
  const gl = useThree((state) => state.gl);
  const ktx2Loader = useMemo(() => new KTX2Loader().setTranscoderPath(KTX2_TRANSCODER_PATH), []);

  useEffect(() => {
    ktx2Loader.detectSupport(gl);

    return () => {
      ktx2Loader.dispose();
    };
  }, [gl, ktx2Loader]);

  return useGLTF(modelUrl, undefined, undefined, (loader) => {
    // GLTFLoader exposes setKTX2Loader at runtime.
    (loader as unknown as { setKTX2Loader: (instance: KTX2Loader) => void }).setKTX2Loader(ktx2Loader);
  });
}

function ThumbnailModel({ modelUrl }: CharmModelThumbnailProps) {
  const { scene } = useConfiguredGLTF(modelUrl);

  const preparedModel = useMemo(() => prepareCharmModel(scene), [scene]);

  const { scale, position } = useMemo(() => {
    const box = new Box3().setFromCenterAndSize(
      preparedModel.contentCenter.clone(),
      preparedModel.contentSize.clone()
    );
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
      <primitive object={preparedModel.model} dispose={null} />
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
