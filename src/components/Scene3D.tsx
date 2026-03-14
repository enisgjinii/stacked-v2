import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, OrbitControls, useGLTF } from '@react-three/drei';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import {
  Box3,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Quaternion,
  Spherical,
  Vector3,
} from 'three';
import type { SlotCharm } from '../types/database';
import { buildQuaternion, prepareCharmModel } from './charmModelUtils';

interface Scene3DProps {
  slots: SlotCharm[];
  onSlotClick: (position: number) => void;
  selectedSlot: number | null;
  cameraFocusSlot?: number | null;
  bandModelUrl?: string;
  mobileOptimized?: boolean;
  fullView?: boolean;
  autoRotate?: boolean;
  autoRotateDirection?: 1 | -1;
  resetViewVersion?: number;
  zoomInVersion?: number;
  zoomOutVersion?: number;
  frontViewVersion?: number;
  backViewVersion?: number;
}

interface BraceletSlotConfig {
  id: string;
  index: number;
  position: [number, number, number];
  normalOffset: number;
  planeSize: number;
  quaternion: Quaternion;
}
const DEFAULT_MODEL_URL = '/models/Whoop%20With%20Clasps%202.glb';
const DEFAULT_MODEL_ROTATION: [number, number, number] = [0.0, -0.3, 0.0];
const DEFAULT_CAMERA_POSITION: [number, number, number] = [0, 0.05, 4.4];
const MOBILE_FULL_VIEW_CAMERA_POSITION: [number, number, number] = [0, 0.06, 3.9];
const DEFAULT_TARGET_MOUNT_WIDTH = 0.0242;
const KTX2_TRANSCODER_PATH = 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/basis/';
const WHOOP_WITH_CLASPS_NAME_FRAGMENT = 'whoop with clasps';
const HIDDEN_BAND_MESH_NAMES = new Set(['mesh_1']);
const CHERRY_MODEL_URL_FRAGMENT = 'cherry';
const CHERRY_ID_FRAGMENT = 'cherry';
const CHERRY_NAME_FRAGMENT = 'cherry';
const TENNIS_RACKET_ID_FRAGMENT = 'tennis-racket';
const TENNIS_RACKET_NAME_FRAGMENT = 'tennis racket';
const TENNIS_RACKET_MODEL_FRAGMENT = 'tennis%20racket';
const SPECIAL_CHARM_ANGLE_DEG = -45;
const WORLD_BASIS = {
  xAxis: new Vector3(1, 0, 0),
  yAxis: new Vector3(0, 1, 0),
  zAxis: new Vector3(0, 0, 1),
};

function normalizeModelUrl(url: string) {
  try {
    return decodeURIComponent(url).toLowerCase();
  } catch {
    return url.toLowerCase();
  }
}

function isCherryModelUrl(url: string) {
  return normalizeModelUrl(url).includes(CHERRY_MODEL_URL_FRAGMENT);
}

function isCherrySlotCharm(charm: SlotCharm['charm']) {
  if (!charm) {
    return false;
  }

  const id = (charm.id ?? '').toLowerCase();
  const name = (charm.name ?? '').toLowerCase();

  return id.includes(CHERRY_ID_FRAGMENT)
    || name.includes(CHERRY_NAME_FRAGMENT)
    || isCherryModelUrl(charm.model_url ?? '');
}

function isTennisRacketSlotCharm(charm: SlotCharm['charm']) {
  if (!charm) {
    return false;
  }

  const id = (charm.id ?? '').toLowerCase();
  const name = (charm.name ?? '').toLowerCase();
  const modelUrl = normalizeModelUrl(charm.model_url ?? '');

  return id.includes(TENNIS_RACKET_ID_FRAGMENT)
    || name.includes(TENNIS_RACKET_NAME_FRAGMENT)
    || modelUrl.includes(TENNIS_RACKET_MODEL_FRAGMENT);
}

function readSpecialCharmAngleDeg(charm: SlotCharm['charm']) {
  if (isCherrySlotCharm(charm) || isTennisRacketSlotCharm(charm)) {
    return SPECIAL_CHARM_ANGLE_DEG;
  }

  return 0;
}
function createSlotQuaternion(position: [number, number, number]) {
  const outward = new Vector3(0, position[1], position[2]);
  if (outward.lengthSq() <= 1e-8) {
    outward.set(0, 1, 0);
  } else {
    outward.normalize();
  }

  const xAxis = new Vector3(1, 0, 0);
  const yAxis = outward.clone().cross(xAxis).normalize();
  const zAxis = xAxis.clone().cross(yAxis).normalize();

  const quaternion = buildQuaternion(WORLD_BASIS, { xAxis, yAxis, zAxis });

  if (position[2] < 0) {
    quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI));
  }

  return quaternion;
}

const BRACELET_SLOTS: BraceletSlotConfig[] = [
  { id: 'slot-1', index: 0, position: [0, 0.0204, 0.0248], normalOffset: 0.0004, planeSize: 0.026, quaternion: createSlotQuaternion([0, 0.0204, 0.0248]) },
  { id: 'slot-2', index: 1, position: [0, 0.0090, 0.0306], normalOffset: 0.0004, planeSize: 0.026, quaternion: createSlotQuaternion([0, 0.0090, 0.0306]) },
  { id: 'slot-3', index: 2, position: [0, -0.0028, 0.0314], normalOffset: 0.0004, planeSize: 0.026, quaternion: createSlotQuaternion([0, -0.0028, 0.0314]) },
  { id: 'slot-4', index: 3, position: [0, 0.0203, -0.0258], normalOffset: 0.0004, planeSize: 0.026, quaternion: createSlotQuaternion([0, 0.0203, -0.0258]) },
  { id: 'slot-5', index: 4, position: [0, 0.0090, -0.0309], normalOffset: 0.0004, planeSize: 0.026, quaternion: createSlotQuaternion([0, 0.0090, -0.0309]) },
  { id: 'slot-6', index: 5, position: [0, -0.0028, -0.0314], normalOffset: 0.0004, planeSize: 0.026, quaternion: createSlotQuaternion([0, -0.0028, -0.0314]) },
];

function enhanceModelMaterial(mesh: Mesh) {
  const { material } = mesh;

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
}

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

function CharmMount({
  modelUrl,
  debugAngleDeg = 0,
}: {
  modelUrl: string;
  debugAngleDeg?: number;
}) {
  const { scene } = useConfiguredGLTF(modelUrl);

  const { model, baseQuaternion, offset, scale } = useMemo(() => {
    const prepared = prepareCharmModel(scene);

    const mountLength = Math.max(prepared.mountSize.x, prepared.mountSize.y, prepared.mountSize.z) || 1;
    const baseScale = DEFAULT_TARGET_MOUNT_WIDTH / mountLength;
    const debugAngleQuaternion = new Quaternion().setFromAxisAngle(
      WORLD_BASIS.xAxis,
      (debugAngleDeg * Math.PI) / 180
    );

    return {
      model: prepared.model,
      baseQuaternion: buildQuaternion(prepared.mountBasis, WORLD_BASIS).multiply(debugAngleQuaternion),
      offset: [
        -prepared.mountCenter.x * baseScale,
        -prepared.mountCenter.y * baseScale,
        -prepared.mountCenter.z * baseScale,
      ] as [number, number, number],
      scale: baseScale,
    };
  }, [debugAngleDeg, scene]);

  return (
    <group quaternion={baseQuaternion}>
      <group position={offset} scale={scale}>
        <primitive object={model} dispose={null} />
      </group>
    </group>
  );
}

function EmptySlotMarker() {
  return null;
}

function AnimatedCharmMount({
  modelUrl,
  slot,
  debugAngleDeg = 0,
}: {
  modelUrl: string;
  slot: BraceletSlotConfig;
  debugAngleDeg?: number;
}) {
  const mountRef = useRef<THREE.Group>(null);
  const animationProgress = useRef(0);

  useFrame((_, delta) => {
    const mount = mountRef.current;
    if (!mount) {
      return;
    }

    animationProgress.current = Math.min(1, animationProgress.current + delta * 4.8);
    const eased = 1 - ((1 - animationProgress.current) ** 3);
    const travel = (1 - eased) * 0.013;
    const scale = 0.78 + (0.22 * eased);

    mount.position.set(0, 0, slot.normalOffset + travel);
    mount.scale.setScalar(scale);
  });

  return (
    <group ref={mountRef}>
      <CharmMount modelUrl={modelUrl} debugAngleDeg={debugAngleDeg} />
    </group>
  );
}

function BraceletSlotObject({
  slot,
  modelUrl,
  active,
  onSelectSlot,
  debugAngleDeg = 0,
}: {
  slot: BraceletSlotConfig;
  modelUrl: string | null;
  active: boolean;
  onSelectSlot: (position: number) => void;
  debugAngleDeg?: number;
}) {
  return (
    <group position={slot.position} quaternion={slot.quaternion}>
      <group
        position={[0, 0, slot.normalOffset]}
        visible={!modelUrl}
      >
        <mesh
          onClick={(event) => {
            event.stopPropagation();
            onSelectSlot(slot.index);
          }}
          onPointerOver={() => {
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            document.body.style.cursor = 'auto';
          }}
        >
          <cylinderGeometry args={[0.0062, 0.0062, 0.0032, 24]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <EmptySlotMarker active={active} />
      </group>

      {modelUrl ? (
        <mesh position={[0, 0, slot.normalOffset]} visible={false} onClick={(event) => {
          event.stopPropagation();
          onSelectSlot(slot.index);
        }}>
          <sphereGeometry args={[0.006, 16, 16]} />
          <meshBasicMaterial transparent opacity={0} />
        </mesh>
      ) : null}

      {modelUrl ? (
        <AnimatedCharmMount
          key={modelUrl}
          modelUrl={modelUrl}
          slot={slot}
          debugAngleDeg={debugAngleDeg}
        />
      ) : null}
    </group>
  );
}

function ConfiguratorModel({
  slots,
  selectedSlot,
  onSlotClick,
  bandModelUrl,
}: {
  slots: SlotCharm[];
  selectedSlot: number | null;
  onSlotClick: (position: number) => void;
  bandModelUrl: string;
}) {
  const { scene } = useConfiguredGLTF(bandModelUrl);
  const normalizedBandModelUrl = normalizeModelUrl(bandModelUrl);
  const hideMesh1ForWhoopWithClasps = normalizedBandModelUrl.includes(WHOOP_WITH_CLASPS_NAME_FRAGMENT);

  const { model, scale, centeredPosition } = useMemo(() => {
    const cloned = scene.clone(true);

    cloned.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) {
        return;
      }

      if (hideMesh1ForWhoopWithClasps && HIDDEN_BAND_MESH_NAMES.has(mesh.name.toLowerCase())) {
        mesh.visible = false;
        return;
      }

      mesh.castShadow = true;
      mesh.receiveShadow = true;
      enhanceModelMaterial(mesh);
    });

    const box = new Box3().setFromObject(cloned);
    const size = box.getSize(new Vector3());
    const center = box.getCenter(new Vector3());
    const maxDimension = Math.max(size.x, size.y, size.z) || 1;
    const fitScale = 2.6 / maxDimension;

    return {
      model: cloned,
      scale: fitScale,
      centeredPosition: [-center.x * fitScale, -center.y * fitScale, -center.z * fitScale] as [number, number, number],
    };
  }, [hideMesh1ForWhoopWithClasps, scene]);

  return (
    <group scale={scale} position={centeredPosition} rotation={DEFAULT_MODEL_ROTATION}>
      <primitive object={model} dispose={null} />

      {BRACELET_SLOTS.map((slotConfig) => {
        const slotCharm = slots.find((slot) => slot.position === slotConfig.index)?.charm ?? null;

        return (
          <Suspense key={slotConfig.id} fallback={null}>
            <BraceletSlotObject
              slot={slotConfig}
              modelUrl={slotCharm?.model_url ?? null}
              active={selectedSlot === slotConfig.index}
              onSelectSlot={onSlotClick}
              debugAngleDeg={readSpecialCharmAngleDeg(slotCharm)}
            />
          </Suspense>
        );
      })}
    </group>
  );
}

function CameraController({
  selectedSlotIndex,
  manualControlVersion = 0,
}: {
  selectedSlotIndex: number;
  manualControlVersion?: number;
}) {
  const camera = useThree((s) => s.camera);
  const isAnimating = useRef(false);
  const targetTheta = useRef(0);

  useEffect(() => {
    const slot = BRACELET_SLOTS.find((s) => s.index === selectedSlotIndex);
    if (!slot) return;

    targetTheta.current = slot.position[2] >= 0 ? 0 : Math.PI;
    isAnimating.current = true;
  }, [selectedSlotIndex]);

  useEffect(() => {
    if (manualControlVersion === 0) {
      return;
    }

    isAnimating.current = false;
  }, [manualControlVersion]);

  useFrame((_, delta) => {
    if (!isAnimating.current) return;

    const spherical = new Spherical().setFromVector3(camera.position);

    let diff = targetTheta.current - spherical.theta;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;

    if (Math.abs(diff) < 0.01) {
      isAnimating.current = false;
      return;
    }

    spherical.theta += diff * (1 - Math.exp(-5 * delta));
    camera.position.setFromSpherical(spherical);
  }, -1);

  return null;
}

function ViewerCommandController({
  resetCameraPosition = DEFAULT_CAMERA_POSITION,
  resetViewVersion = 0,
  zoomInVersion = 0,
  zoomOutVersion = 0,
  frontViewVersion = 0,
  backViewVersion = 0,
  manualControlVersion = 0,
}: {
  resetCameraPosition?: [number, number, number];
  resetViewVersion?: number;
  zoomInVersion?: number;
  zoomOutVersion?: number;
  frontViewVersion?: number;
  backViewVersion?: number;
  manualControlVersion?: number;
}) {
  const camera = useThree((s) => s.camera);
  const targetTheta = useRef<number | null>(null);
  const targetPhi = useRef<number | null>(null);
  const targetRadius = useRef<number | null>(null);

  useEffect(() => {
    if (frontViewVersion === 0) {
      return;
    }

    targetTheta.current = 0;
  }, [frontViewVersion]);

  useEffect(() => {
    if (backViewVersion === 0) {
      return;
    }

    targetTheta.current = Math.PI;
  }, [backViewVersion]);

  useEffect(() => {
    if (resetViewVersion === 0) {
      return;
    }

    const spherical = new Spherical().setFromVector3(new Vector3(...resetCameraPosition));
    targetTheta.current = spherical.theta;
    targetPhi.current = spherical.phi;
    targetRadius.current = spherical.radius;
  }, [resetCameraPosition, resetViewVersion]);

  useEffect(() => {
    if (zoomInVersion === 0) {
      return;
    }

    const spherical = new Spherical().setFromVector3(camera.position);
    targetRadius.current = Math.max(2.2, spherical.radius * 0.84);
  }, [camera.position, zoomInVersion]);

  useEffect(() => {
    if (zoomOutVersion === 0) {
      return;
    }

    const spherical = new Spherical().setFromVector3(camera.position);
    targetRadius.current = Math.min(7.5, spherical.radius * 1.16);
  }, [camera.position, zoomOutVersion]);

  useEffect(() => {
    if (manualControlVersion === 0) {
      return;
    }

    targetTheta.current = null;
    targetPhi.current = null;
    targetRadius.current = null;
  }, [manualControlVersion]);

  useFrame((_, delta) => {
    const spherical = new Spherical().setFromVector3(camera.position);
    let changed = false;

    if (targetTheta.current !== null) {
      let diff = targetTheta.current - spherical.theta;
      while (diff > Math.PI) diff -= 2 * Math.PI;
      while (diff < -Math.PI) diff += 2 * Math.PI;

      if (Math.abs(diff) < 0.006) {
        targetTheta.current = null;
      } else {
        spherical.theta += diff * (1 - Math.exp(-5 * delta));
        changed = true;
      }
    }

    if (targetPhi.current !== null) {
      const diff = targetPhi.current - spherical.phi;
      if (Math.abs(diff) < 0.006) {
        targetPhi.current = null;
      } else {
        spherical.phi += diff * (1 - Math.exp(-5 * delta));
        changed = true;
      }
    }

    if (targetRadius.current !== null) {
      const diff = targetRadius.current - spherical.radius;
      if (Math.abs(diff) < 0.01) {
        targetRadius.current = null;
      } else {
        spherical.radius += diff * (1 - Math.exp(-7 * delta));
        changed = true;
      }
    }

    if (changed) {
      camera.position.setFromSpherical(spherical);
    }
  }, -2);

  return null;
}

export function Scene3D({
  slots,
  onSlotClick,
  selectedSlot,
  cameraFocusSlot,
  bandModelUrl = DEFAULT_MODEL_URL,
  mobileOptimized = false,
  fullView = false,
  autoRotate = false,
  autoRotateDirection = 1,
  resetViewVersion = 0,
  zoomInVersion = 0,
  zoomOutVersion = 0,
  frontViewVersion = 0,
  backViewVersion = 0,
}: Scene3DProps) {
  const [manualControlVersion, setManualControlVersion] = useState(0);
  const cameraPosition = mobileOptimized && fullView
    ? MOBILE_FULL_VIEW_CAMERA_POSITION
    : DEFAULT_CAMERA_POSITION;
  const cameraFov = mobileOptimized && fullView ? 40 : 42;
  const minDistance = mobileOptimized && fullView ? 2.15 : 2.2;
  const maxDistance = mobileOptimized && fullView ? 6.8 : 7.5;

  return (
    <div className="relative h-full w-full bg-[#f7f7f7]">
      <Canvas
        dpr={[1, 2]}
        shadows
        gl={{ antialias: true }}
        camera={{ position: cameraPosition, fov: cameraFov }}
        onCreated={({ gl }) => {
          gl.toneMappingExposure = 1.08;
        }}
      >
        <color attach="background" args={['#f2f2f2']} />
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
        <Environment preset="studio" />

        <Suspense fallback={null}>
          <ConfiguratorModel
            slots={slots}
            selectedSlot={selectedSlot}
            onSlotClick={onSlotClick}
            bandModelUrl={bandModelUrl}
          />
          <ContactShadows
            opacity={0.3}
            blur={2.3}
            far={5.4}
            resolution={mobileOptimized ? 512 : 1024}
            scale={8}
            color="#000000"
            position={[0, -1.2, 0]}
          />
        </Suspense>

        <OrbitControls
          makeDefault
          enablePan={false}
          enableZoom
          zoomSpeed={0.9}
          autoRotate={autoRotate}
          autoRotateSpeed={autoRotateDirection * 1.8}
          minDistance={minDistance}
          maxDistance={maxDistance}
          enableDamping
          dampingFactor={0.08}
          target={[0, 0, 0]}
          minPolarAngle={0.7}
          maxPolarAngle={2.2}
          onStart={() => setManualControlVersion((current) => current + 1)}
        />

        <CameraController
          selectedSlotIndex={cameraFocusSlot ?? selectedSlot ?? 0}
          manualControlVersion={manualControlVersion}
        />
        <ViewerCommandController
          resetCameraPosition={cameraPosition}
          resetViewVersion={resetViewVersion}
          zoomInVersion={zoomInVersion}
          zoomOutVersion={zoomOutVersion}
          frontViewVersion={frontViewVersion}
          backViewVersion={backViewVersion}
          manualControlVersion={manualControlVersion}
        />
      </Canvas>
    </div>
  );
}
