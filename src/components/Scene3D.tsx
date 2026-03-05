import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { ContactShadows, Environment, OrbitControls, TransformControls, useGLTF } from '@react-three/drei';
import {
  Box3,
  DoubleSide,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Quaternion,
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
}

interface SlotPlacement {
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

type SlotPlacementMap = Record<string, SlotPlacement>;

const DEFAULT_MODEL_URL = '/models/Whoop%20With%20Clasps%202.glb';
const DEBUG_PLACEMENTS_STORAGE_KEY = 'scene3d-slot-placements';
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

function sanitizeNumber(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function sanitizePlacement(value?: Partial<SlotPlacement>): SlotPlacement {
  return {
    x: sanitizeNumber(value?.x, DEFAULT_PLACEMENT.x),
    y: sanitizeNumber(value?.y, DEFAULT_PLACEMENT.y),
    z: sanitizeNumber(value?.z, DEFAULT_PLACEMENT.z),
    rx: sanitizeNumber(value?.rx, DEFAULT_PLACEMENT.rx),
    ry: sanitizeNumber(value?.ry, DEFAULT_PLACEMENT.ry),
    rz: sanitizeNumber(value?.rz, DEFAULT_PLACEMENT.rz),
    scale: Math.max(0.1, sanitizeNumber(value?.scale, DEFAULT_PLACEMENT.scale)),
  };
}

function getPlacement(slotIndex: number, placements: SlotPlacementMap) {
  return placements[String(slotIndex)] ?? DEFAULT_PLACEMENT;
}

function readStoredPlacements(): SlotPlacementMap {
  if (typeof window === 'undefined') {
    return {};
  }

  try {
    const rawValue = window.localStorage.getItem(DEBUG_PLACEMENTS_STORAGE_KEY);
    if (!rawValue) {
      return {};
    }

    const parsed = JSON.parse(rawValue) as Record<string, Partial<SlotPlacement>>;
    return Object.fromEntries(
      Object.entries(parsed).map(([key, value]) => [key, sanitizePlacement(value)])
    );
  } catch {
    return {};
  }
}

function roundValue(value: number, digits = 6) {
  return Number(value.toFixed(digits));
}

function degreesToRadians(value: number) {
  return (value * Math.PI) / 180;
}

function radiansToDegrees(value: number) {
  return (value * 180) / Math.PI;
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

function CharmClasp() {
  return (
    <group position={[0, 0, 0.0002]}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[0.019, 0.0022, 0.0048]} />
        <meshStandardMaterial color="#c9d1d8" metalness={0.75} roughness={0.26} />
      </mesh>
      <mesh castShadow receiveShadow position={[-0.0105, 0, 0]}>
        <boxGeometry args={[0.0026, 0.0058, 0.0056]} />
        <meshStandardMaterial color="#aeb8c1" metalness={0.72} roughness={0.3} />
      </mesh>
      <mesh castShadow receiveShadow position={[0.0105, 0, 0]}>
        <boxGeometry args={[0.0026, 0.0058, 0.0056]} />
        <meshStandardMaterial color="#aeb8c1" metalness={0.72} roughness={0.3} />
      </mesh>
    </group>
  );
}

function SlotPlacementObject({
  slot,
  placement,
  modelUrl,
  active,
  transformMode,
  onPlacementChange,
  onSelectSlot,
}: {
  slot: BraceletSlotConfig;
  placement: SlotPlacement;
  modelUrl: string | null;
  active: boolean;
  transformMode: 'translate' | 'rotate' | 'scale';
  onPlacementChange: (slotIndex: number, nextPlacement: SlotPlacement) => void;
  onSelectSlot: (position: number) => void;
}) {
  const placementRef = useRef<Group>(null);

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

  const handleObjectChange = () => {
    if (!placementRef.current) {
      return;
    }

    const nextPosition = placementRef.current.position;
    const nextRotation = placementRef.current.rotation;
    const uniformScale = (placementRef.current.scale.x + placementRef.current.scale.y + placementRef.current.scale.z) / 3;

    onPlacementChange(slot.index, {
      x: roundValue(nextPosition.x),
      y: roundValue(nextPosition.y),
      z: roundValue(nextPosition.z - slot.normalOffset),
      rx: roundValue(radiansToDegrees(nextRotation.x), 3),
      ry: roundValue(radiansToDegrees(nextRotation.y), 3),
      rz: roundValue(radiansToDegrees(nextRotation.z), 3),
      scale: roundValue(Math.max(0.1, uniformScale), 4),
    });
  };

  const placementNode = (
    <group
      ref={placementRef}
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

      {modelUrl ? (
        <>
          <group position={[0, 0, slot.normalOffset]}>
            <CharmClasp />
          </group>

          {active ? (
            <TransformControls
              mode={transformMode}
              space="local"
              size={0.52}
              showZ={transformMode !== 'translate'}
              onObjectChange={handleObjectChange}
            >
              {placementNode}
            </TransformControls>
          ) : placementNode}
        </>
      ) : null}
    </group>
  );
}

function ConfiguratorModel({
  slots,
  selectedSlot,
  placements,
  transformMode,
  onPlacementChange,
  onSlotClick,
  bandModelUrl,
}: {
  slots: SlotCharm[];
  selectedSlot: number | null;
  placements: SlotPlacementMap;
  transformMode: 'translate' | 'rotate' | 'scale';
  onPlacementChange: (slotIndex: number, nextPlacement: SlotPlacement) => void;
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
              transformMode={transformMode}
              onPlacementChange={onPlacementChange}
              onSelectSlot={onSlotClick}
            />
          </Suspense>
        );
      })}
    </group>
  );
}

function DebugInput({
  label,
  value,
  step,
  onChange,
}: {
  label: string;
  value: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-neutral-500">{label}</span>
      <input
        type="number"
        value={Number.isFinite(value) ? value : 0}
        step={step}
        onChange={(event) => onChange(Number(event.target.value))}
        className="rounded-xl border border-neutral-200 bg-white px-2 py-1.5 text-xs text-neutral-800 outline-none transition focus:border-neutral-500"
      />
    </label>
  );
}

useGLTF.preload(DEFAULT_MODEL_URL);

export function Scene3D({
  slots,
  onSlotClick,
  selectedSlot,
  bandModelUrl = DEFAULT_MODEL_URL,
  mobileOptimized = false,
}: Scene3DProps) {
  const [placements, setPlacements] = useState<SlotPlacementMap>(() => readStoredPlacements());
  const [transformMode, setTransformMode] = useState<'translate' | 'rotate' | 'scale'>('translate');
  const [positionStep, setPositionStep] = useState(0.002);
  const [rotationStep, setRotationStep] = useState(10);
  const [scaleStep, setScaleStep] = useState(0.05);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [debugPanelOpen, setDebugPanelOpen] = useState(false);

  const activeSlotIndex = selectedSlot ?? 0;
  const activeSlotConfig = BRACELET_SLOTS.find((slot) => slot.index === activeSlotIndex) ?? BRACELET_SLOTS[0];
  const activeCharm = slots.find((slot) => slot.position === activeSlotIndex)?.charm ?? null;
  const activePlacement = getPlacement(activeSlotIndex, placements);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    window.localStorage.setItem(DEBUG_PLACEMENTS_STORAGE_KEY, JSON.stringify(placements));
  }, [placements]);

  useEffect(() => {
    if (copyState === 'idle' || typeof window === 'undefined') {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setCopyState('idle');
    }, 1800);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [copyState]);

  const updatePlacement = (slotIndex: number, nextPlacement: SlotPlacement) => {
    setPlacements((current) => ({
      ...current,
      [String(slotIndex)]: sanitizePlacement(nextPlacement),
    }));
  };

  const updateActivePlacement = (updater: (current: SlotPlacement) => SlotPlacement) => {
    updatePlacement(activeSlotIndex, updater(getPlacement(activeSlotIndex, placements)));
  };

  const setActiveField = (field: keyof SlotPlacement, value: number) => {
    updateActivePlacement((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const copyActivePlacement = async () => {
    if (typeof navigator === 'undefined') {
      return;
    }

    const payload = JSON.stringify(
      {
        slotId: activeSlotConfig.id,
        charmId: activeCharm?.id ?? null,
        offset: [activePlacement.x, activePlacement.y, activePlacement.z],
        rotation: [activePlacement.rx, activePlacement.ry, activePlacement.rz],
        scale: [activePlacement.scale, activePlacement.scale, activePlacement.scale],
      },
      null,
      2
    );

    try {
      await navigator.clipboard.writeText(payload);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  };

  const copyAllPlacements = async () => {
    if (typeof navigator === 'undefined') {
      return;
    }

    const payload = JSON.stringify(
      BRACELET_SLOTS.map((slotConfig) => {
        const slotCharm = slots.find((slot) => slot.position === slotConfig.index)?.charm ?? null;
        const slotPlacement = getPlacement(slotConfig.index, placements);

        return {
          slotId: slotConfig.id,
          charmId: slotCharm?.id ?? null,
          offset: [slotPlacement.x, slotPlacement.y, slotPlacement.z],
          rotation: [slotPlacement.rx, slotPlacement.ry, slotPlacement.rz],
          scale: [slotPlacement.scale, slotPlacement.scale, slotPlacement.scale],
        };
      }),
      null,
      2
    );

    try {
      await navigator.clipboard.writeText(payload);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  };

  const resetActivePlacement = () => {
    updatePlacement(activeSlotIndex, DEFAULT_PLACEMENT);
  };

  const activePlacementJson = JSON.stringify(
    {
      slotId: activeSlotConfig.id,
      charmId: activeCharm?.id ?? null,
      offset: [activePlacement.x, activePlacement.y, activePlacement.z],
      rotation: [activePlacement.rx, activePlacement.ry, activePlacement.rz],
      scale: [activePlacement.scale, activePlacement.scale, activePlacement.scale],
    },
    null,
    2
  );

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
            transformMode={transformMode}
            onPlacementChange={updatePlacement}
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
      </Canvas>

      <button
        type="button"
        className="absolute left-3 top-3 z-20 rounded-xl border border-black/15 bg-white/95 px-3 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-neutral-700 shadow-md backdrop-blur transition hover:bg-white"
        onClick={() => setDebugPanelOpen((current) => !current)}
      >
        {debugPanelOpen ? 'Hide 3D Debug' : 'Show 3D Debug'}
      </button>

      {debugPanelOpen ? (
        <div className="absolute left-3 top-14 z-20 max-h-[calc(100%-4rem)] w-[min(23rem,calc(100%-1.5rem))] overflow-auto rounded-2xl border border-black/15 bg-white/96 p-3 shadow-xl backdrop-blur">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-neutral-500">3D Debug</p>
          <p className="mt-1 text-sm text-neutral-800">Slot {activeSlotIndex + 1} local placement</p>
          <p className="mt-1 text-xs text-neutral-500">
            The inputs are here. Drag with the gizmo or type values directly, then copy the JSON box.
          </p>

          <div className="mt-3 grid grid-cols-3 gap-2">
            <button
              type="button"
              className={`rounded-xl px-2 py-2 text-xs font-medium transition ${transformMode === 'translate' ? 'bg-neutral-900 text-white' : 'border border-neutral-200 text-neutral-700 hover:border-neutral-400 hover:bg-neutral-50'}`}
              onClick={() => setTransformMode('translate')}
            >
              Move
            </button>
            <button
              type="button"
              className={`rounded-xl px-2 py-2 text-xs font-medium transition ${transformMode === 'rotate' ? 'bg-neutral-900 text-white' : 'border border-neutral-200 text-neutral-700 hover:border-neutral-400 hover:bg-neutral-50'}`}
              onClick={() => setTransformMode('rotate')}
            >
              Rotate
            </button>
            <button
              type="button"
              className={`rounded-xl px-2 py-2 text-xs font-medium transition ${transformMode === 'scale' ? 'bg-neutral-900 text-white' : 'border border-neutral-200 text-neutral-700 hover:border-neutral-400 hover:bg-neutral-50'}`}
              onClick={() => setTransformMode('scale')}
            >
              Scale
            </button>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2">
            <DebugInput label="Pos Step" value={positionStep} step={0.0005} onChange={setPositionStep} />
            <DebugInput label="Rot Step" value={rotationStep} step={1} onChange={setRotationStep} />
            <DebugInput label="Scale Step" value={scaleStep} step={0.01} onChange={setScaleStep} />
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2">
          <button
            type="button"
            className="rounded-xl border border-neutral-200 px-2 py-2 text-xs font-medium text-neutral-700 transition hover:border-neutral-400 hover:bg-neutral-50"
            onClick={() => updateActivePlacement((current) => ({ ...current, y: current.y + positionStep }))}
          >
            Up
          </button>
          <button
            type="button"
            className="rounded-xl border border-neutral-200 px-2 py-2 text-xs font-medium text-neutral-700 transition hover:border-neutral-400 hover:bg-neutral-50"
            onClick={() => updateActivePlacement((current) => ({ ...current, x: current.x - positionStep }))}
          >
            Left
          </button>
          <button
            type="button"
            className="rounded-xl border border-neutral-200 px-2 py-2 text-xs font-medium text-neutral-700 transition hover:border-neutral-400 hover:bg-neutral-50"
            onClick={() => updateActivePlacement((current) => ({ ...current, x: current.x + positionStep }))}
          >
            Right
          </button>
          <button
            type="button"
            className="rounded-xl border border-neutral-200 px-2 py-2 text-xs font-medium text-neutral-700 transition hover:border-neutral-400 hover:bg-neutral-50"
            onClick={() => updateActivePlacement((current) => ({ ...current, y: current.y - positionStep }))}
          >
            Down
          </button>
          <button
            type="button"
            className="rounded-xl border border-neutral-200 px-2 py-2 text-xs font-medium text-neutral-700 transition hover:border-neutral-400 hover:bg-neutral-50"
            onClick={() => updateActivePlacement((current) => ({ ...current, z: current.z - positionStep }))}
          >
            In
          </button>
          <button
            type="button"
            className="rounded-xl border border-neutral-200 px-2 py-2 text-xs font-medium text-neutral-700 transition hover:border-neutral-400 hover:bg-neutral-50"
            onClick={() => updateActivePlacement((current) => ({ ...current, z: current.z + positionStep }))}
          >
            Out
          </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
          <DebugInput label="Offset X" value={activePlacement.x} step={positionStep} onChange={(value) => setActiveField('x', value)} />
          <DebugInput label="Offset Y" value={activePlacement.y} step={positionStep} onChange={(value) => setActiveField('y', value)} />
          <DebugInput label="Offset Z" value={activePlacement.z} step={positionStep} onChange={(value) => setActiveField('z', value)} />
          <DebugInput label="Scale" value={activePlacement.scale} step={scaleStep} onChange={(value) => setActiveField('scale', value)} />
          <DebugInput label="Rot X" value={activePlacement.rx} step={rotationStep} onChange={(value) => setActiveField('rx', value)} />
          <DebugInput label="Rot Y" value={activePlacement.ry} step={rotationStep} onChange={(value) => setActiveField('ry', value)} />
          <DebugInput label="Rot Z" value={activePlacement.rz} step={rotationStep} onChange={(value) => setActiveField('rz', value)} />
          </div>

          <textarea
            readOnly
            value={activePlacementJson}
            className="mt-3 h-28 w-full resize-none rounded-2xl border border-neutral-200 bg-neutral-950 px-3 py-2 font-mono text-[11px] text-neutral-100 outline-none"
          />

          <div className="mt-3 flex gap-2">
          <button
            type="button"
            className="flex-1 rounded-xl border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-700 transition hover:border-neutral-400 hover:bg-neutral-50"
            onClick={resetActivePlacement}
          >
            Reset Slot
          </button>
          <button
            type="button"
            className="flex-1 rounded-xl bg-neutral-900 px-3 py-2 text-xs font-medium text-white transition hover:bg-neutral-700"
            onClick={copyActivePlacement}
          >
            Copy Slot
          </button>
          </div>

          <button
            type="button"
            className="mt-2 w-full rounded-xl border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-700 transition hover:border-neutral-400 hover:bg-neutral-50"
            onClick={copyAllPlacements}
          >
            Copy All Slots
          </button>

          <p className="mt-2 text-[11px] text-neutral-500">
            Click a gray slot marker to switch slots in 3D. In `Move` mode the gizmo stays on the local slot plane.
          </p>
          <p className="mt-1 text-[11px] text-neutral-500">
            {copyState === 'copied' ? 'Copied to clipboard.' : copyState === 'failed' ? 'Clipboard copy failed. You can still copy from the JSON box.' : 'The input panel is fixed at the top-left of the preview.'}
          </p>
        </div>
      ) : null}
    </div>
  );
}
