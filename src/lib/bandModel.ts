import { Box3, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const DEFAULT_BAND_MODEL_URL = '/models/Whoop%20With%20Clasps%202.glb';
export const BAND_MODEL_FILE_ACCEPT = '.glb,model/gltf-binary';
export const BAND_MODEL_DIMENSION_TOLERANCE = 0.03;

export interface BandModelMetrics {
  size: [number, number, number];
}

function roundDimension(value: number) {
  return Number(value.toFixed(6));
}

async function loadBandModelMetrics(modelUrl: string): Promise<BandModelMetrics> {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(modelUrl);
  const box = new Box3().setFromObject(gltf.scene);
  const size = box.getSize(new Vector3());

  if (size.x <= 1e-6 || size.y <= 1e-6 || size.z <= 1e-6) {
    throw new Error('The model appears empty.');
  }

  return {
    size: [
      roundDimension(size.x),
      roundDimension(size.y),
      roundDimension(size.z),
    ],
  };
}

export interface BandModelValidationResult {
  reference: BandModelMetrics;
  candidate: BandModelMetrics;
  maxDimensionDelta: number;
}

export async function validateBandModelAgainstReference(
  candidateUrl: string,
  referenceUrl: string,
): Promise<BandModelValidationResult> {
  const [reference, candidate] = await Promise.all([
    loadBandModelMetrics(referenceUrl),
    loadBandModelMetrics(candidateUrl),
  ]);

  const maxDimensionDelta = candidate.size.reduce((largest, value, index) => {
    const referenceValue = reference.size[index] || 1;
    const delta = Math.abs(value - referenceValue) / Math.max(referenceValue, 1e-6);
    return Math.max(largest, delta);
  }, 0);

  return {
    reference,
    candidate,
    maxDimensionDelta,
  };
}
