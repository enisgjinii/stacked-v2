import { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, Environment, OrbitControls, useGLTF } from '@react-three/drei';
import { Box3, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Vector3 } from 'three';
import type { SlotCharm } from '../types/database';
import { buildQuaternion, computePrincipalAxis, type BasisVectors, prepareCharmModel } from './charmModelUtils';

interface Scene3DProps {
  slots: SlotCharm[];
  onSlotClick: (position: number) => void;
  selectedSlot: number | null;
}

const MODEL_URL = '/models/shapr3d-export-feb-23-2026.glb';

const HIDDEN_MESHES = new Set(['mesh_2', 'mesh_3', 'mesh_4', 'mesh_5', 'mesh_7', 'mesh_9']);

const DEFAULT_LAYOUT_ORDER = ['mesh_7', 'mesh_4', 'mesh_2', 'mesh_3', 'mesh_5', 'mesh_9'] as const;
const LAYOUT_BY_COUNT: Record<number, readonly string[]> = {
  1: ['mesh_7'],
  2: ['mesh_4', 'mesh_2'],
  3: ['mesh_7', 'mesh_4', 'mesh_2'],
  4: ['mesh_7', 'mesh_4', 'mesh_2', 'mesh_3'],
  5: ['mesh_7', 'mesh_4', 'mesh_2', 'mesh_3', 'mesh_5'],
  6: ['mesh_7', 'mesh_4', 'mesh_2', 'mesh_3', 'mesh_5', 'mesh_9'],
};
const REFERENCE_MESH_NAME = 'mesh_7';

const DEFAULT_MODEL_ROTATION: [number, number, number] = [0.0, -0.3, 0.0];
const DEFAULT_CAMERA_POSITION: [number, number, number] = [0, 0.05, 4.4];

interface AnchorInfo {
  position: [number, number, number];
  size: number;
  basis: BasisVectors;
}

function projectOntoPlane(vector: Vector3, planeNormal: Vector3) {
  return vector.clone().sub(planeNormal.clone().multiplyScalar(vector.dot(planeNormal)));
}

function createAnchorBasis(longAxis: Vector3, center: Vector3, braceletCenter: Vector3) {
  const outward = projectOntoPlane(center.clone().sub(braceletCenter), longAxis);
  const fallbackOutward = new Vector3(0, 0, 1);

  if (outward.lengthSq() <= 1e-8) {
    outward.copy(fallbackOutward);
  }

  if (outward.z < 0) {
    outward.multiplyScalar(-1);
  }

  outward.normalize();

  const yAxis = outward.clone().cross(longAxis).normalize();
  const zAxis = longAxis.clone().cross(yAxis).normalize();

  return {
    xAxis: longAxis.clone().normalize(),
    yAxis,
    zAxis,
  };
}

function SlotAnchorHotspot({ anchor, isSelected, onClick }: { anchor: AnchorInfo; isSelected: boolean; onClick: () => void }) {
  const markerRadius = Math.max(anchor.size * 0.085, 0.0014);
  const hotspotRadius = Math.max(anchor.size * 0.24, 0.0026);

  useEffect(() => () => {
    document.body.style.cursor = 'auto';
  }, []);

  return (
    <group position={anchor.position}>
      {isSelected && (
        <>
          <mesh>
            <sphereGeometry args={[markerRadius, 20, 20]} />
            <meshStandardMaterial
              color="#333333"
              transparent
              opacity={0.9}
              roughness={0.35}
              metalness={0.12}
            />
          </mesh>
          <mesh scale={1.35}>
            <sphereGeometry args={[markerRadius, 20, 20]} />
            <meshStandardMaterial
              color="#8a8a8a"
              transparent
              opacity={0.1}
              roughness={1}
              metalness={0}
            />
          </mesh>
        </>
      )}

      <mesh
        onClick={(event) => {
          event.stopPropagation();
          onClick();
        }}
        onPointerOver={() => {
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      >
        <sphereGeometry args={[hotspotRadius, 18, 18]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function getLayoutMeshNames(count: number) {
  return LAYOUT_BY_COUNT[count] ?? DEFAULT_LAYOUT_ORDER.slice(0, Math.max(0, Math.min(count, DEFAULT_LAYOUT_ORDER.length)));
}

function CharmOnBand({
  modelUrl,
  targetPosition,
  referenceAnchor,
}: {
  modelUrl: string;
  targetPosition: [number, number, number];
  referenceAnchor: AnchorInfo;
}) {
  const { scene } = useGLTF(modelUrl);
  const groupRef = useRef<Group>(null);

  const { model, charmScale, offset, quaternion } = useMemo(() => {
    const prepared = prepareCharmModel(scene);
    const mountLength = Math.max(prepared.mountSize.x, prepared.mountSize.y, prepared.mountSize.z) || 1;
    const targetSize = referenceAnchor.size * 0.94;
    const scale = targetSize / mountLength;

    return {
      model: prepared.model,
      charmScale: scale,
      offset: [
        -prepared.mountCenter.x * scale,
        -prepared.mountCenter.y * scale,
        -prepared.mountCenter.z * scale,
      ] as [number, number, number],
      quaternion: buildQuaternion(prepared.mountBasis, referenceAnchor.basis),
    };
  }, [scene, referenceAnchor]);

  const scaleProgress = useRef(0);

  useEffect(() => {
    scaleProgress.current = 0;
  }, [modelUrl]);

  useFrame((_, delta) => {
    if (!groupRef.current) {
      return;
    }

    scaleProgress.current = Math.min(1, scaleProgress.current + delta * 5);
    const t = scaleProgress.current;
    const easedScale = 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2);
    const scale = charmScale * easedScale;
    groupRef.current.scale.set(scale, scale, scale);
  });

  return (
    <group position={targetPosition} quaternion={quaternion}>
      <group ref={groupRef} scale={0} position={offset}>
        <primitive object={model} dispose={null} />
      </group>
    </group>
  );
}

function ConfiguratorModel({
  slots,
  onSlotClick,
  selectedSlot,
}: {
  slots: SlotCharm[];
  onSlotClick: (position: number) => void;
  selectedSlot: number | null;
}) {
  const { scene } = useGLTF(MODEL_URL);

  const { model, scale, centeredPosition, anchors } = useMemo(() => {
    const cloned = scene.clone(true);
    const anchorMap: Record<string, AnchorInfo> = {};

    cloned.traverse((object) => {
      const mesh = object as Mesh;

      if (HIDDEN_MESHES.has(mesh.name)) {
        mesh.visible = false;
      }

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

    const braceletBox = new Box3().setFromObject(cloned);
    const braceletCenter = braceletBox.getCenter(new Vector3());

    HIDDEN_MESHES.forEach((meshName) => {
      const slotMesh = cloned.getObjectByName(meshName) as Mesh | undefined;
      if (!slotMesh?.isMesh) {
        return;
      }

      slotMesh.geometry.computeBoundingBox();
      const boundingBox = slotMesh.geometry.boundingBox;
      if (!boundingBox) {
        return;
      }

      const points = [];
      const position = slotMesh.geometry.attributes.position;
      for (let index = 0; index < position.count; index += 1) {
        points.push(new Vector3(position.getX(index), position.getY(index), position.getZ(index)));
      }

      const { axis } = computePrincipalAxis(points);
      const center = boundingBox.getCenter(new Vector3());
      const size = boundingBox.getSize(new Vector3());

      anchorMap[meshName] = {
        position: [center.x, center.y, center.z],
        size: Math.max(size.x, size.y, size.z),
        basis: createAnchorBasis(axis, center, braceletCenter),
      };
    });

    const size = braceletBox.getSize(new Vector3());
    const center = braceletCenter;
    const maxDimension = Math.max(size.x, size.y, size.z) || 1;
    const fitScale = 2.6 / maxDimension;

    return {
      model: cloned,
      scale: fitScale,
      centeredPosition: [-center.x * fitScale, -center.y * fitScale, -center.z * fitScale] as [number, number, number],
      anchors: anchorMap,
    };
  }, [scene]);

  return (
    <group scale={scale} position={centeredPosition} rotation={DEFAULT_MODEL_ROTATION}>
      <primitive object={model} dispose={null} />

      {Object.entries(anchors).map(([meshName, anchor]) => {
        const isSelected = getLayoutMeshNames(Math.max(1, slots.filter((slot) => slot.charm).length)).includes(meshName);

        return (
          <SlotAnchorHotspot
            key={`anchor-${meshName}`}
            anchor={anchor}
            isSelected={isSelected && selectedSlot !== null}
            onClick={() => onSlotClick(selectedSlot ?? 0)}
          />
        );
      })}

      {(() => {
        const filledSlots = slots.filter((slot) => slot.charm !== null);
        const layoutMeshNames = getLayoutMeshNames(filledSlots.length);
        const referenceAnchor = anchors[REFERENCE_MESH_NAME] ?? anchors[layoutMeshNames[0]];

        if (!referenceAnchor) {
          return null;
        }

        return filledSlots.map((slot, index) => {
          const targetMeshName = layoutMeshNames[index];
          const targetAnchor = targetMeshName ? anchors[targetMeshName] : null;

          if (!targetAnchor || !slot.charm) {
            return null;
          }

          return (
            <Suspense key={`charm-${slot.position}-${slot.charm.id}`} fallback={null}>
              <CharmOnBand
                modelUrl={slot.charm.model_url}
                targetPosition={targetAnchor.position}
                referenceAnchor={referenceAnchor}
              />
            </Suspense>
          );
        });
      })()}
    </group>
  );
}

useGLTF.preload(MODEL_URL);

export function Scene3D({ slots, onSlotClick, selectedSlot }: Scene3DProps) {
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
          <ConfiguratorModel slots={slots} onSlotClick={onSlotClick} selectedSlot={selectedSlot} />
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
