import { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, OrbitControls, useGLTF } from '@react-three/drei';
import {
  Box3,
  DoubleSide,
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
  bandModelUrl?: string;
  mobileOptimized?: boolean;
  placements?: SlotPlacementMap;
}

export interface SlotPlacement {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  scale: number;
}

interface BraceletSlotConfig {
  id: string;
  index: number;
  position: [number, number, number];
  normalOffset: number;
  planeSize: number;
  quaternion: Quaternion;
}

export type SlotPlacementMap = Record<string, SlotPlacement>;

const EMPTY_PLACEMENTS: SlotPlacementMap = {};
const DEFAULT_MODEL_URL = '/models/Whoop%20With%20Clasps%202.glb';
const DEFAULT_MODEL_ROTATION: [number, number, number] = [0.0, -0.3, 0.0];
const DEFAULT_CAMERA_POSITION: [number, number, number] = [0, 0.05, 4.4];
const DEFAULT_TARGET_MOUNT_WIDTH = 0.0242;
const WORLD_BASIS = {
  xAxis: new Vector3(1, 0, 0),
  yAxis: new Vector3(0, 1, 0),
  zAxis: new Vector3(0, 0, 1),
};
const DEFAULT_PLACEMENT: SlotPlacement = {
  x: 0,
  y: 0,
  z: 0,
  rx: 0,
  ry: 0,
  rz: 0,
  scale: 1,
};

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

  return buildQuaternion(WORLD_BASIS, { xAxis, yAxis, zAxis });
}

const BRACELET_SLOTS: BraceletSlotConfig[] = [
  { id: 'slot-1', index: 0, position: [0, 0.0204, 0.0248], normalOffset: 0.0015, planeSize: 0.026, quaternion: createSlotQuaternion([0, 0.0204, 0.0248]) },
  { id: 'slot-2', index: 1, position: [0, 0.0090, 0.0306], normalOffset: 0.0015, planeSize: 0.026, quaternion: createSlotQuaternion([0, 0.0090, 0.0306]) },
  { id: 'slot-3', index: 2, position: [0, -0.0028, 0.0314], normalOffset: 0.0015, planeSize: 0.026, quaternion: createSlotQuaternion([0, -0.0028, 0.0314]) },
  { id: 'slot-4', index: 3, position: [0, 0.0203, -0.0258], normalOffset: 0.0015, planeSize: 0.026, quaternion: createSlotQuaternion([0, 0.0203, -0.0258]) },
  { id: 'slot-5', index: 4, position: [0, 0.0090, -0.0309], normalOffset: 0.0015, planeSize: 0.026, quaternion: createSlotQuaternion([0, 0.0090, -0.0309]) },
  { id: 'slot-6', index: 5, position: [0, -0.0028, -0.0314], normalOffset: 0.0015, planeSize: 0.026, quaternion: createSlotQuaternion([0, -0.0028, -0.0314]) },
];

function getPlacement(slotIndex: number, placements: SlotPlacementMap) {
  return placements[String(slotIndex)] ?? DEFAULT_PLACEMENT;
}

function degreesToRadians(value: number) {
  return (value * Math.PI) / 180;
}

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

function CharmMount({ modelUrl }: { modelUrl: string }) {
  const { scene } = useGLTF(modelUrl);

  const { model, baseQuaternion, offset, scale } = useMemo(() => {
    const prepared = prepareCharmModel(scene);
    const mountLength = Math.max(prepared.mountSize.x, prepared.mountSize.y, prepared.mountSize.z) || 1;
    const baseScale = DEFAULT_TARGET_MOUNT_WIDTH / mountLength;

    return {
      model: prepared.model,
      baseQuaternion: buildQuaternion(prepared.mountBasis, WORLD_BASIS),
      offset: [
        -prepared.mountCenter.x * baseScale,
        -prepared.mountCenter.y * baseScale,
        -prepared.mountCenter.z * baseScale,
      ] as [number, number, number],
      scale: baseScale,
    };
  }, [scene]);

  return (
    <group quaternion={baseQuaternion}>
      <group position={offset} scale={scale}>
        <primitive object={model} dispose={null} />
      </group>
    </group>
  );
}

function SlotPlacementObject({
  slot,
  placement,
  modelUrl,
  active,
  onSelectSlot,
}: {
  slot: BraceletSlotConfig;
  placement: SlotPlacement;
  modelUrl: string | null;
  active: boolean;
  onSelectSlot: (position: number) => void;
}) {
  const placementPosition = [
    placement.x,
    placement.y,
    slot.normalOffset + placement.z,
  ] as [number, number, number];

  const placementRotation = [
    degreesToRadians(placement.rx),
    degreesToRadians(placement.ry),
    degreesToRadians(placement.rz),
  ] as [number, number, number];
  const placementNode = (
    <group
      position={placementPosition}
      rotation={placementRotation}
      scale={[placement.scale, placement.scale, placement.scale]}
    >
      {modelUrl ? <CharmMount modelUrl={modelUrl} /> : null}
    </group>
  );

  return (
    <group position={slot.position} quaternion={slot.quaternion}>
      <mesh
        position={[0, 0, slot.normalOffset]}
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
        visible={!modelUrl}
      >
        <sphereGeometry args={[0.0017, 16, 16]} />
        <meshStandardMaterial
          color={active ? '#111111' : '#7f7f7f'}
          transparent
          opacity={active ? 0.9 : 0.45}
        />
      </mesh>

      {modelUrl ? (
        <mesh position={[0, 0, slot.normalOffset]} visible={false} onClick={(event) => {
          event.stopPropagation();
          onSelectSlot(slot.index);
        }}>
          <sphereGeometry args={[0.006, 16, 16]} />
          <meshBasicMaterial transparent opacity={0} />
        </mesh>
      ) : null}

      {active ? (
        <mesh position={[0, 0, slot.normalOffset]} renderOrder={1}>
          <planeGeometry args={[slot.planeSize, slot.planeSize]} />
          <meshBasicMaterial
            color="#36d3ff"
            transparent
            opacity={0.16}
            side={DoubleSide}
            depthWrite={false}
          />
        </mesh>
      ) : null}

      {modelUrl ? placementNode : null}
    </group>
  );
}

function ConfiguratorModel({
  slots,
  selectedSlot,
  placements,
  onSlotClick,
  bandModelUrl,
}: {
  slots: SlotCharm[];
  selectedSlot: number | null;
  placements: SlotPlacementMap;
  onSlotClick: (position: number) => void;
  bandModelUrl: string;
}) {
  const { scene } = useGLTF(bandModelUrl);

  const { model, scale, centeredPosition } = useMemo(() => {
    const cloned = scene.clone(true);

    cloned.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) {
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
  }, [scene]);

  return (
    <group scale={scale} position={centeredPosition} rotation={DEFAULT_MODEL_ROTATION}>
      <primitive object={model} dispose={null} />

      {BRACELET_SLOTS.map((slotConfig) => {
        const slotCharm = slots.find((slot) => slot.position === slotConfig.index)?.charm ?? null;

        return (
          <Suspense key={slotConfig.id} fallback={null}>
            <SlotPlacementObject
              slot={slotConfig}
              placement={getPlacement(slotConfig.index, placements)}
              modelUrl={slotCharm?.model_url ?? null}
              active={selectedSlot === slotConfig.index}
              onSelectSlot={onSlotClick}
            />
          </Suspense>
        );
      })}
    </group>
  );
}

function CameraController({ selectedSlotIndex }: { selectedSlotIndex: number }) {
  const camera = useThree((s) => s.camera);
  const isAnimating = useRef(false);
  const targetTheta = useRef(0);
  const prevSide = useRef<'front' | 'back'>('front');

  useEffect(() => {
    const slot = BRACELET_SLOTS.find((s) => s.index === selectedSlotIndex);
    if (!slot) return;

    const newSide: 'front' | 'back' = slot.position[2] >= 0 ? 'front' : 'back';
    if (newSide === prevSide.current) return;

    prevSide.current = newSide;
    targetTheta.current = newSide === 'front' ? 0 : Math.PI;
    isAnimating.current = true;
  }, [selectedSlotIndex]);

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

useGLTF.preload(DEFAULT_MODEL_URL);

export function Scene3D({
  slots,
  onSlotClick,
  selectedSlot,
  bandModelUrl = DEFAULT_MODEL_URL,
  mobileOptimized = false,
  placements = EMPTY_PLACEMENTS,
}: Scene3DProps) {

  return (
    <div className="relative h-full w-full bg-[#f7f7f7]">
      <Canvas
        dpr={[1, 2]}
        shadows
        gl={{ antialias: true }}
        camera={{ position: DEFAULT_CAMERA_POSITION, fov: 42 }}
        onCreated={({ gl }) => {
          gl.useLegacyLights = false;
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
            placements={placements}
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
          minDistance={2.2}
          maxDistance={7.5}
          enableDamping
          dampingFactor={0.08}
          target={[0, 0, 0]}
          minPolarAngle={0.7}
          maxPolarAngle={2.2}
        />

        <CameraController selectedSlotIndex={selectedSlot ?? 0} />
      </Canvas>
    </div>
  );
}
