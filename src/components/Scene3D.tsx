import { useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera, Environment } from '@react-three/drei';
import * as THREE from 'three';
import type { Charm, SlotCharm } from '../types/database';

interface Scene3DProps {
  slots: SlotCharm[];
  onSlotClick: (position: number) => void;
  selectedSlot: number | null;
  bandModelUrl?: string;
}

function Band({ modelUrl, slots, onSlotClick, selectedSlot }: {
  modelUrl?: string;
  slots: SlotCharm[];
  onSlotClick: (position: number) => void;
  selectedSlot: number | null;
}) {
  const bandRef = useRef<THREE.Mesh>(null);
  const radius = 1.2;
  const bandHeight = 0.3;

  return (
    <group>
      <mesh ref={bandRef} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[radius, bandHeight, 16, 50]} />
        <meshStandardMaterial color="#1a1a1a" roughness={0.3} metalness={0.8} />
      </mesh>

      {slots.map((slot) => {
        const angle = (slot.position / 6) * Math.PI * 2 - Math.PI / 2;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        const isSelected = selectedSlot === slot.position;

        return (
          <group key={slot.position}>
            <mesh
              position={[x, 0, z]}
              onClick={(e) => {
                e.stopPropagation();
                onSlotClick(slot.position);
              }}
            >
              <sphereGeometry args={[0.15, 16, 16]} />
              <meshStandardMaterial
                color={isSelected ? '#3b82f6' : slot.charm ? '#10b981' : '#6b7280'}
                emissive={isSelected ? '#3b82f6' : slot.charm ? '#10b981' : '#000000'}
                emissiveIntensity={isSelected ? 0.5 : slot.charm ? 0.3 : 0}
                roughness={0.2}
                metalness={0.9}
              />
            </mesh>

            {slot.charm && (
              <mesh position={[x, 0.3, z]}>
                <boxGeometry args={[0.2, 0.2, 0.2]} />
                <meshStandardMaterial
                  color="#fbbf24"
                  roughness={0.1}
                  metalness={0.9}
                />
              </mesh>
            )}
          </group>
        );
      })}
    </group>
  );
}

export function Scene3D({ slots, onSlotClick, selectedSlot, bandModelUrl }: Scene3DProps) {
  return (
    <div className="w-full h-full bg-gradient-to-br from-gray-900 to-gray-800">
      <Canvas
        shadows
        gl={{ antialias: true, alpha: true }}
        dpr={[1, 2]}
      >
        <PerspectiveCamera makeDefault position={[0, 2, 4]} fov={50} />

        <ambientLight intensity={0.5} />
        <directionalLight
          position={[5, 5, 5]}
          intensity={1}
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
        />
        <pointLight position={[-5, 5, -5]} intensity={0.5} />

        <Band
          modelUrl={bandModelUrl}
          slots={slots}
          onSlotClick={onSlotClick}
          selectedSlot={selectedSlot}
        />

        <Environment preset="city" />

        <OrbitControls
          enablePan={false}
          enableZoom={true}
          minDistance={2}
          maxDistance={8}
          maxPolarAngle={Math.PI / 2}
          minPolarAngle={Math.PI / 6}
        />
      </Canvas>
    </div>
  );
}
