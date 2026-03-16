import {
  Box3,
  Group,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three';

const RAIL_REFERENCE_SIZE = new Vector3(0.0258, 0.0019, 0.0046);
const RAIL_TOLERANCE = 0.0008;
const RAIL_SHAPE_TOLERANCE = 0.17;
const RAIL_CANDIDATE_SCORE_THRESHOLD = 0.22;
const WORLD_RIGHT = new Vector3(1, 0, 0);
const WORLD_UP = new Vector3(0, 1, 0);
const WORLD_FORWARD = new Vector3(0, 0, 1);

export interface BasisVectors {
  xAxis: Vector3;
  yAxis: Vector3;
  zAxis: Vector3;
}

export interface PreparedCharmModel {
  model: Group;
  contentCenter: Vector3;
  contentSize: Vector3;
  mountCenter: Vector3;
  mountSize: Vector3;
  mountBasis: BasisVectors;
}

function isMountRailSize(size: Vector3) {
  const dimensions = [Math.abs(size.x), Math.abs(size.y), Math.abs(size.z)].sort((a, b) => a - b);
  const referenceDimensions = [
    Math.abs(RAIL_REFERENCE_SIZE.x),
    Math.abs(RAIL_REFERENCE_SIZE.y),
    Math.abs(RAIL_REFERENCE_SIZE.z),
  ].sort((a, b) => a - b);

  const directMatch = dimensions.every((value, index) => Math.abs(value - referenceDimensions[index]) <= RAIL_TOLERANCE);
  if (directMatch) {
    return true;
  }

  // Some exports preserve the same rail shape but with different axis alignment or global unit scale.
  const largestDimension = dimensions[2];
  const referenceLargest = referenceDimensions[2];
  if (largestDimension <= 1e-8 || referenceLargest <= 1e-8) {
    return false;
  }

  const normalized = dimensions.map((value) => value / largestDimension);
  const normalizedReference = referenceDimensions.map((value) => value / referenceLargest);

  return normalized.every((value, index) => Math.abs(value - normalizedReference[index]) <= RAIL_SHAPE_TOLERANCE);
}

function getMountRailShapeScore(size: Vector3): number {
  const dimensions = [Math.abs(size.x), Math.abs(size.y), Math.abs(size.z)].sort((a, b) => a - b);
  const referenceDimensions = [
    Math.abs(RAIL_REFERENCE_SIZE.x),
    Math.abs(RAIL_REFERENCE_SIZE.y),
    Math.abs(RAIL_REFERENCE_SIZE.z),
  ].sort((a, b) => a - b);

  const largestDimension = dimensions[2];
  const referenceLargest = referenceDimensions[2];
  if (largestDimension <= 1e-8 || referenceLargest <= 1e-8) {
    return Number.POSITIVE_INFINITY;
  }

  const normalized = dimensions.map((value) => value / largestDimension);
  const normalizedReference = referenceDimensions.map((value) => value / referenceLargest);

  const baseShapeError = normalized.reduce((sum, value, index) => sum + Math.abs(value - normalizedReference[index]), 0) / 3;

  const thin2 = dimensions[1];
  const long = dimensions[2];
  const elongatedEnough = long > (thin2 * 2.2);
  const railLikeThickness = thin2 < (long * 0.38);

  if (!elongatedEnough || !railLikeThickness) {
    return Number.POSITIVE_INFINITY;
  }

  return baseShapeError;
}

function normalizeSafe(vector: Vector3, fallback: Vector3) {
  if (vector.lengthSq() <= 1e-10) {
    return fallback.clone();
  }

  return vector.normalize();
}

function orthogonalize(reference: Vector3, vector: Vector3, fallback: Vector3) {
  const projected = vector.clone().sub(reference.clone().multiplyScalar(vector.dot(reference)));
  return normalizeSafe(projected, fallback);
}

function computeCovariance(points: Vector3[]) {
  const mean = new Vector3();
  points.forEach((point) => mean.add(point));
  mean.multiplyScalar(1 / Math.max(points.length, 1));

  const covariance = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];

  points.forEach((point) => {
    const delta = point.clone().sub(mean);
    covariance[0][0] += delta.x * delta.x;
    covariance[0][1] += delta.x * delta.y;
    covariance[0][2] += delta.x * delta.z;
    covariance[1][0] += delta.y * delta.x;
    covariance[1][1] += delta.y * delta.y;
    covariance[1][2] += delta.y * delta.z;
    covariance[2][0] += delta.z * delta.x;
    covariance[2][1] += delta.z * delta.y;
    covariance[2][2] += delta.z * delta.z;
  });

  const scale = 1 / Math.max(points.length, 1);
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      covariance[row][col] *= scale;
    }
  }

  return { mean, covariance };
}

function multiplyMatrixVector(matrix: number[][], vector: Vector3) {
  return new Vector3(
    matrix[0][0] * vector.x + matrix[0][1] * vector.y + matrix[0][2] * vector.z,
    matrix[1][0] * vector.x + matrix[1][1] * vector.y + matrix[1][2] * vector.z,
    matrix[2][0] * vector.x + matrix[2][1] * vector.y + matrix[2][2] * vector.z
  );
}

function powerIteration(matrix: number[][], seed: Vector3, orthogonalTo: Vector3[] = []) {
  let vector = seed.clone().normalize();

  for (let step = 0; step < 32; step += 1) {
    const multiplied = multiplyMatrixVector(matrix, vector);

    orthogonalTo.forEach((axis) => {
      multiplied.addScaledVector(axis, -multiplied.dot(axis));
    });

    vector = normalizeSafe(multiplied, seed);
  }

  return vector;
}

function extractPointsFromMesh(mesh: Mesh) {
  const points: Vector3[] = [];
  const position = mesh.geometry.attributes.position;

  for (let index = 0; index < position.count; index += 1) {
    points.push(new Vector3(position.getX(index), position.getY(index), position.getZ(index)));
  }

  return points;
}

function createBasis(xAxis: Vector3, zAxis: Vector3) {
  const normalizedX = normalizeSafe(xAxis.clone(), WORLD_RIGHT);
  const normalizedZ = orthogonalize(normalizedX, zAxis.clone(), new Vector3(0, 0, 1));
  const normalizedY = normalizeSafe(normalizedZ.clone().cross(normalizedX), new Vector3(0, 1, 0));
  const correctedZ = normalizeSafe(normalizedX.clone().cross(normalizedY), normalizedZ);

  return {
    xAxis: normalizedX,
    yAxis: normalizedY,
    zAxis: correctedZ,
  };
}

export function computePrincipalAxis(points: Vector3[]) {
  const { mean, covariance } = computeCovariance(points);
  let primary = powerIteration(covariance, new Vector3(1, 0, 0));
  if (primary.dot(WORLD_RIGHT) < 0) {
    primary = primary.multiplyScalar(-1);
  }

  return { center: mean, axis: primary };
}

function computePrincipalBasis(points: Vector3[]): BasisVectors {
  const { covariance } = computeCovariance(points);

  let xAxis = powerIteration(covariance, new Vector3(1, 0, 0));
  if (xAxis.dot(WORLD_RIGHT) < 0) {
    xAxis = xAxis.multiplyScalar(-1);
  }

  // Secondary axis comes from the same rail geometry (orthogonal to rail axis).
  let yAxis = powerIteration(covariance, new Vector3(0, 1, 0), [xAxis]);
  yAxis = orthogonalize(xAxis, yAxis, WORLD_UP);

  let zAxis = normalizeSafe(xAxis.clone().cross(yAxis), WORLD_FORWARD);
  yAxis = normalizeSafe(zAxis.clone().cross(xAxis), yAxis);

  // Keep minor axis sign stable against world up to avoid random flips per model.
  if (yAxis.dot(WORLD_UP) < 0) {
    yAxis = yAxis.multiplyScalar(-1);
    zAxis = zAxis.multiplyScalar(-1);
  }

  return { xAxis, yAxis, zAxis };
}

export function buildQuaternion(fromBasis: BasisVectors, toBasis: BasisVectors) {
  const fromMatrix = new Matrix4().makeBasis(fromBasis.xAxis, fromBasis.yAxis, fromBasis.zAxis);
  const toMatrix = new Matrix4().makeBasis(toBasis.xAxis, toBasis.yAxis, toBasis.zAxis);
  const alignment = new Matrix4().multiplyMatrices(toMatrix, fromMatrix.clone().invert());

  return new Quaternion().setFromRotationMatrix(alignment);
}

export function enhanceCharmMaterial(mesh: Mesh) {
  const { material } = mesh;

  if (Array.isArray(material)) {
    material.forEach((entry) => {
      if (entry instanceof MeshStandardMaterial || entry instanceof MeshPhysicalMaterial) {
        entry.roughness = Math.max(0.24, entry.roughness * 0.92);
        entry.metalness = Math.min(0.78, entry.metalness + 0.05);
        entry.envMapIntensity = 1.2;
        entry.needsUpdate = true;
      }
    });
    return;
  }

  if (material instanceof MeshStandardMaterial || material instanceof MeshPhysicalMaterial) {
    material.roughness = Math.max(0.24, material.roughness * 0.92);
    material.metalness = Math.min(0.78, material.metalness + 0.05);
    material.envMapIntensity = 1.2;
    material.needsUpdate = true;
  }
}

export function prepareCharmModel(scene: Group): PreparedCharmModel {
  const cloned = scene.clone(true);
  const visibleMeshes: Mesh[] = [];
  let mountMesh: Mesh | null = null;
  let mountCenter: Vector3 | null = null;
  let mountSize: Vector3 | null = null;
  let mountCandidateMesh: Mesh | null = null;
  let mountCandidateCenter: Vector3 | null = null;
  let mountCandidateSize: Vector3 | null = null;
  let mountCandidateScore = Number.POSITIVE_INFINITY;

  cloned.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) {
      return;
    }

    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.geometry.computeBoundingBox();

    const boundingBox = mesh.geometry.boundingBox;
    if (!boundingBox) {
      visibleMeshes.push(mesh);
      return;
    }

    const center = boundingBox.getCenter(new Vector3());
    const size = boundingBox.getSize(new Vector3());

    if (isMountRailSize(size)) {
      mountMesh = mesh;
      mountCenter = center;
      mountSize = size;
      return;
    }

    const candidateScore = getMountRailShapeScore(size);
    if (Number.isFinite(candidateScore) && candidateScore <= RAIL_CANDIDATE_SCORE_THRESHOLD) {
      if (candidateScore < mountCandidateScore) {
        mountCandidateMesh = mesh;
        mountCandidateCenter = center;
        mountCandidateSize = size;
        mountCandidateScore = candidateScore;
      }
    }

    visibleMeshes.push(mesh);
  });

  if (!mountMesh && mountCandidateMesh && mountCandidateCenter && mountCandidateSize) {
    mountMesh = mountCandidateMesh;
    mountCenter = mountCandidateCenter;
    mountSize = mountCandidateSize;
    const candidateIndex = visibleMeshes.indexOf(mountCandidateMesh);
    if (candidateIndex >= 0) {
      visibleMeshes.splice(candidateIndex, 1);
    }
  }

  cloned.updateMatrixWorld(true);

  const contentBox = new Box3();
  visibleMeshes.forEach((mesh) => {
    mesh.geometry.computeBoundingBox();
    const boundingBox = mesh.geometry.boundingBox;
    if (!boundingBox) {
      return;
    }

    contentBox.union(boundingBox.clone().applyMatrix4(mesh.matrixWorld));
  });

  const fallbackBox = contentBox.isEmpty() ? new Box3().setFromObject(cloned) : contentBox;
  const contentCenter = fallbackBox.getCenter(new Vector3());
  const contentSize = fallbackBox.getSize(new Vector3());
  const resolvedMountCenter = mountCenter ?? contentCenter.clone();
  const resolvedMountSize = mountSize ?? contentSize.clone();

  let mountBasis: BasisVectors;

  if (mountMesh) {
    const points = extractPointsFromMesh(mountMesh);
    mountBasis = computePrincipalBasis(points);
  } else {
    mountBasis = createBasis(new Vector3(1, 0, 0), contentCenter.clone().sub(resolvedMountCenter));
  }

  return {
    model: cloned,
    contentCenter,
    contentSize,
    mountCenter: resolvedMountCenter,
    mountSize: resolvedMountSize,
    mountBasis,
  };
}
