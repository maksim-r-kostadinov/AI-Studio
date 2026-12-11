import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { AvatarMeasurements } from '../../types/body';

export type { AvatarMeasurements } from '../../types/body';

export type GarmentId = 'jacket' | 'jeans' | 'blouse';

interface MannequinViewerProps {
  rotation: number;
  zoom: number;
  showAfter: boolean;
  wornGarments: GarmentId[];
  measurements: AvatarMeasurements;
  onRotationChange: (rotation: number) => void;
}

interface Deformable {
  geometry: THREE.BufferGeometry;
  base: Float32Array;
}

interface MannequinScene {
  model: THREE.Group;
  body: THREE.Group;
  garments: Record<GarmentId, THREE.Group>;
  deformables: Deformable[];
  textures: THREE.Texture[];
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

function detectWebGlFailure() {
  try {
    const canvas = document.createElement('canvas');
    return !(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return true;
  }
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);

function makeLathe(points: Array<[number, number]>, zScale = 1, segments = 64) {
  const geometry = new THREE.LatheGeometry(
    points.map(([radius, y]) => new THREE.Vector2(radius, y)),
    segments
  );
  if (zScale !== 1) geometry.scale(1, 1, zScale);
  return geometry;
}

function addMesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: [number, number, number],
  rotation: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1]
) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.scale.set(...scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/**
 * Limb geometry is a lathe with a rounded cap at both ends. Radius stops are
 * expressed from the bottom (0) to the top (1) of the limb.
 */
function makeLimbGeometry(
  length: number,
  stops: Array<[number, number]>,
  segments = 24
) {
  const radiusAt = (t: number) => {
    for (let index = 1; index < stops.length; index += 1) {
      const [t1, r1] = stops[index];
      const [t0, r0] = stops[index - 1];
      if (t <= t1) {
        const mix = (t - t0) / Math.max(t1 - t0, 0.0001);
        return r0 + (r1 - r0) * mix;
      }
    }
    return stops[stops.length - 1][1];
  };

  const points: THREE.Vector2[] = [new THREE.Vector2(0.001, -length / 2)];
  for (let step = 0; step <= 8; step += 1) {
    const t = step / 8;
    const y = (t - 0.5) * length;
    const cap = Math.sin(Math.PI * t) * 0.08 + 0.92;
    points.push(new THREE.Vector2(radiusAt(t) * cap, y));
  }
  points.push(new THREE.Vector2(0.001, length / 2));
  return new THREE.LatheGeometry(points, segments);
}

function placeLimb(mesh: THREE.Mesh, start: THREE.Vector3, end: THREE.Vector3) {
  const direction = end.clone().sub(start);
  const length = direction.length();
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(Y_AXIS, direction.normalize());
  return length;
}

function addLimb(
  parent: THREE.Object3D,
  material: THREE.Material,
  start: THREE.Vector3,
  end: THREE.Vector3,
  thickness: number,
  stops: Array<[number, number]>,
  segments = 24
) {
  void thickness;
  const length = start.distanceTo(end);
  const geometry = makeLimbGeometry(length, stops, segments);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  placeLimb(mesh, start, end);
  parent.add(mesh);
}

function deformTorso(entry: Deformable, measurements: AvatarMeasurements) {
  const chestRatio = clamp(measurements.chest / 92, 0.82, 1.22);
  const waistRatio = clamp(measurements.waist / 74, 0.78, 1.3);
  const hipRatio = clamp(measurements.hip / 98, 0.8, 1.24);
  const position = entry.geometry.attributes.position as THREE.BufferAttribute;

  for (let index = 0; index < position.count; index += 1) {
    const x = entry.base[index * 3];
    const y = entry.base[index * 3 + 1];
    const z = entry.base[index * 3 + 2];
    const chestBand = Math.max(0, 1 - Math.abs(y - 1.27) / 0.16);
    const waistBand = Math.max(0, 1 - Math.abs(y - 1.06) / 0.085);
    const hipBand = Math.max(0, 1 - Math.abs(y - 0.91) / 0.1);
    const shoulderBand = Math.max(0, 1 - Math.abs(y - 1.41) / 0.07);
    const factor =
      1 +
      (chestRatio - 1) * (chestBand + shoulderBand * 0.45) +
      (waistRatio - 1) * waistBand +
      (hipRatio - 1) * hipBand;
    const safeFactor = clamp(factor, 0.82, 1.22);
    position.setX(index, x * safeFactor);
    position.setZ(index, z * (1 + (safeFactor - 1) * 1.15));
  }

  position.needsUpdate = true;
  entry.geometry.computeVertexNormals();
}

function createFabricBumpTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = '#808080';
    context.fillRect(0, 0, 64, 64);
    for (let index = 0; index < 1400; index += 1) {
      const shade = 96 + Math.floor(Math.random() * 64);
      context.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.55)`;
      context.fillRect(Math.random() * 64, Math.random() * 64, 1, 1);
    }
    context.fillStyle = 'rgba(70, 70, 70, 0.22)';
    for (let index = 0; index < 64; index += 4) {
      context.fillRect(index, 0, 1, 64);
      context.fillRect(0, index, 64, 1);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(7, 10);
  return texture;
}

/**
 * Procedural mannequin and clothing. Every mesh, material and texture is
 * generated at runtime from project code; no Figma exports, photographs or
 * external 3D models are used.
 */
function createMannequin(): MannequinScene {
  const model = new THREE.Group();
  const body = new THREE.Group();
  model.add(body);

  const textures: THREE.Texture[] = [];
  const fabricBump = createFabricBumpTexture();
  textures.push(fabricBump);

  const skinMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xcbb9ab,
    roughness: 0.58,
    metalness: 0,
    clearcoat: 0.08,
    clearcoatRoughness: 0.7,
    sheen: 0.25,
    sheenColor: new THREE.Color(0xf3e4d8),
    sheenRoughness: 0.85,
  });
  const jointMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xc3b1a3,
    roughness: 0.62,
    metalness: 0,
    clearcoat: 0.06,
    clearcoatRoughness: 0.75,
  });

  const torsoGroup = new THREE.Group();
  body.add(torsoGroup);

  // Torso: smooth lathe profile, elliptical depth, anatomical waist/chest/hip.
  const torsoProfile: Array<[number, number]> = [
    [0.001, 0.84],
    [0.13, 0.84],
    [0.158, 0.885],
    [0.165, 0.93],
    [0.152, 0.99],
    [0.129, 1.06],
    [0.142, 1.14],
    [0.161, 1.23],
    [0.17, 1.3],
    [0.169, 1.37],
    [0.154, 1.42],
    [0.112, 1.46],
    [0.062, 1.49],
    [0.001, 1.5],
  ];
  const torsoGeometry = makeLathe(torsoProfile, 0.63, 72);
  const torsoMesh = addMesh(torsoGroup, torsoGeometry, skinMaterial, [0, 0, 0]);
  torsoMesh.castShadow = true;

  // Rounded pelvis joins the torso to the thighs without a visible seam.
  addMesh(
    body,
    new THREE.SphereGeometry(0.17, 40, 28),
    skinMaterial,
    [0, 0.89, 0],
    [0, 0, 0],
    [1, 0.62, 0.68]
  );

  // Slight glute volume, kept neutral and anatomical.
  for (const side of [-1, 1] as const) {
    addMesh(
      body,
      new THREE.SphereGeometry(0.085, 24, 18),
      skinMaterial,
      [side * 0.07, 0.9, -0.075],
      [0, 0, 0],
      [1, 0.9, 0.8]
    );
  }

  // Deltoids and collarbone bridge the torso into the arms.
  for (const side of [-1, 1] as const) {
    addMesh(
      body,
      new THREE.SphereGeometry(0.075, 28, 20),
      skinMaterial,
      [side * 0.174, 1.405, 0],
      [0, 0, 0],
      [1.05, 0.92, 0.9]
    );
  }

  const neckProfile: Array<[number, number]> = [
    [0.001, 1.44],
    [0.062, 1.44],
    [0.058, 1.49],
    [0.052, 1.54],
    [0.056, 1.565],
    [0.001, 1.57],
  ];
  addMesh(body, makeLathe(neckProfile, 0.92, 40), skinMaterial, [0, 0, 0]);

  // Head: cranium, jaw, nose and ears. No facial features are implied.
  addMesh(
    body,
    new THREE.SphereGeometry(0.1, 40, 28),
    skinMaterial,
    [0, 1.655, 0.005],
    [0, 0, 0],
    [0.93, 1.13, 1.0]
  );
  addMesh(
    body,
    new THREE.SphereGeometry(0.075, 28, 20),
    skinMaterial,
    [0, 1.585, 0.026],
    [0, 0, 0],
    [0.9, 0.72, 0.88]
  );
  addMesh(
    body,
    new THREE.SphereGeometry(0.019, 18, 12),
    skinMaterial,
    [0, 1.65, 0.101],
    [0, 0, 0],
    [0.72, 1.0, 1.15]
  );
  for (const side of [-1, 1] as const) {
    addMesh(
      body,
      new THREE.SphereGeometry(0.024, 16, 12),
      skinMaterial,
      [side * 0.09, 1.655, 0],
      [0, 0, 0],
      [0.52, 1.15, 0.9]
    );
  }

  const armJoints = {
    shoulder: new THREE.Vector3(0.178, 1.405, 0),
    elbow: new THREE.Vector3(0.236, 1.135, 0.004),
    wrist: new THREE.Vector3(0.258, 0.885, 0.022),
    hand: new THREE.Vector3(0.263, 0.795, 0.035),
  };

  const buildArm = (side: -1 | 1) => {
    const mirror = (point: THREE.Vector3) =>
      new THREE.Vector3(point.x * side, point.y, point.z);
    const shoulder = mirror(armJoints.shoulder);
    const elbow = mirror(armJoints.elbow);
    const wrist = mirror(armJoints.wrist);
    const hand = mirror(armJoints.hand);

    addLimb(body, skinMaterial, shoulder, elbow, 0.05, [
      [0, 0.052],
      [0.35, 0.056],
      [0.78, 0.047],
      [1, 0.043],
    ]);
    addMesh(
      body,
      new THREE.SphereGeometry(0.047, 24, 18),
      jointMaterial,
      [elbow.x, elbow.y, elbow.z],
      [0, 0, 0],
      [1, 1.05, 0.95]
    );
    addLimb(body, skinMaterial, elbow, wrist, 0.038, [
      [0, 0.043],
      [0.25, 0.045],
      [0.7, 0.036],
      [1, 0.029],
    ]);
    addMesh(
      body,
      new THREE.SphereGeometry(0.032, 20, 14),
      jointMaterial,
      [wrist.x, wrist.y, wrist.z]
    );
    addMesh(
      body,
      new THREE.SphereGeometry(0.045, 24, 18),
      skinMaterial,
      [hand.x, hand.y, hand.z],
      [0, 0, side * 0.05],
      [0.68, 1.65, 0.72]
    );
    addMesh(
      body,
      new THREE.CapsuleGeometry(0.013, 0.045, 6, 12),
      skinMaterial,
      [hand.x - side * 0.032, hand.y + 0.03, hand.z + 0.01],
      [0.35, 0, side * 0.55]
    );
  };

  buildArm(-1);
  buildArm(1);

  const hip = new THREE.Vector3(0.09, 0.905, 0);
  const knee = new THREE.Vector3(0.098, 0.49, 0.006);
  const ankle = new THREE.Vector3(0.105, 0.085, 0.012);

  const buildLeg = (side: -1 | 1) => {
    const mirror = (point: THREE.Vector3) =>
      new THREE.Vector3(point.x * side, point.y, point.z);
    const hipPoint = mirror(hip);
    const kneePoint = mirror(knee);
    const anklePoint = mirror(ankle);

    addLimb(body, skinMaterial, hipPoint, kneePoint, 0.085, [
      [0, 0.088],
      [0.28, 0.086],
      [0.68, 0.068],
      [1, 0.058],
    ]);
    addMesh(
      body,
      new THREE.SphereGeometry(0.059, 24, 18),
      jointMaterial,
      [kneePoint.x, kneePoint.y, kneePoint.z + 0.006],
      [0, 0, 0],
      [0.95, 1.05, 0.9]
    );
    addLimb(body, skinMaterial, kneePoint, anklePoint, 0.05, [
      [0, 0.056],
      [0.24, 0.064],
      [0.62, 0.044],
      [1, 0.031],
    ]);
    addMesh(
      body,
      new THREE.SphereGeometry(0.036, 20, 14),
      jointMaterial,
      [anklePoint.x, anklePoint.y, anklePoint.z]
    );
    addMesh(
      body,
      new THREE.CapsuleGeometry(0.045, 0.085, 8, 16),
      skinMaterial,
      [anklePoint.x, 0.047, 0.072],
      [Math.PI / 2, 0, 0],
      [1.15, 1, 0.92]
    );
    addMesh(
      body,
      new THREE.SphereGeometry(0.047, 20, 14),
      skinMaterial,
      [anklePoint.x, 0.047, -0.025],
      [0, 0, 0],
      [0.95, 0.95, 1.1]
    );
  };

  buildLeg(-1);
  buildLeg(1);

  // Soft shadow catcher; the model itself casts a real-time shadow.
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(1.6, 64),
    new THREE.ShadowMaterial({ color: 0x573776, opacity: 0.18 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.001;
  ground.receiveShadow = true;
  model.add(ground);

  const jacketMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x3e4259,
    roughness: 0.82,
    metalness: 0,
    sheen: 0.42,
    sheenColor: new THREE.Color(0x8e93b5),
    sheenRoughness: 0.9,
    bumpMap: fabricBump,
    bumpScale: 0.012,
  });
  const jeansMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x405a78,
    roughness: 0.86,
    metalness: 0,
    sheen: 0.3,
    sheenColor: new THREE.Color(0x9fb8cf),
    sheenRoughness: 0.92,
    bumpMap: fabricBump,
    bumpScale: 0.014,
  });
  const blouseMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x996650,
    roughness: 0.8,
    metalness: 0,
    sheen: 0.5,
    sheenColor: new THREE.Color(0xd7b9a8),
    sheenRoughness: 0.85,
    bumpMap: fabricBump,
    bumpScale: 0.009,
  });
  const zipperMaterial = new THREE.MeshStandardMaterial({
    color: 0xd6d2da,
    roughness: 0.34,
    metalness: 0.55,
  });
  const seamMaterial = new THREE.MeshStandardMaterial({
    color: 0x6b829d,
    roughness: 0.75,
  });
  const buttonMaterial = new THREE.MeshStandardMaterial({
    color: 0xe7d9cf,
    roughness: 0.5,
  });

  const deformables: Deformable[] = [];
  const registerDeformable = (geometry: THREE.BufferGeometry) => {
    const position = geometry.attributes.position as THREE.BufferAttribute;
    deformables.push({
      geometry,
      base: Float32Array.from(position.array),
    });
  };
  registerDeformable(torsoGeometry);

  // Jacket: fitted shell, sleeves, collar, zipper and pockets.
  const jacket = new THREE.Group();
  const jacketProfile: Array<[number, number]> = [
    [0.001, 0.9],
    [0.142, 0.9],
    [0.168, 0.94],
    [0.158, 1.0],
    [0.14, 1.06],
    [0.15, 1.14],
    [0.17, 1.23],
    [0.182, 1.31],
    [0.178, 1.38],
    [0.158, 1.43],
    [0.105, 1.465],
    [0.075, 1.48],
    [0.001, 1.487],
  ];
  const jacketShell = addMesh(
    jacket,
    makeLathe(jacketProfile, 0.68, 72),
    jacketMaterial,
    [0, 0, 0]
  );
  registerDeformable(jacketShell.geometry);

  addMesh(
    jacket,
    new THREE.TorusGeometry(0.083, 0.016, 10, 36),
    jacketMaterial,
    [0, 1.468, 0],
    [Math.PI / 2, 0, 0],
    [1, 0.76, 1]
  );
  addMesh(
    jacket,
    new THREE.BoxGeometry(0.008, 0.5, 0.012),
    zipperMaterial,
    [0, 1.19, 0.118]
  );
  addMesh(
    jacket,
    new THREE.BoxGeometry(0.016, 0.026, 0.01),
    zipperMaterial,
    [0, 1.38, 0.123]
  );
  addMesh(
    jacket,
    new THREE.CylinderGeometry(0.164, 0.17, 0.035, 40),
    jacketMaterial,
    [0, 0.925, 0],
    [0, 0, 0],
    [1, 1, 0.69]
  );
  for (const side of [-1, 1] as const) {
    addMesh(
      jacket,
      new THREE.BoxGeometry(0.085, 0.012, 0.012),
      seamMaterial,
      [side * 0.085, 1.02, 0.112],
      [0, 0, side * 0.08]
    );
    const mirror = (point: THREE.Vector3) =>
      new THREE.Vector3(point.x * side, point.y, point.z);
    const shoulder = mirror(armJoints.shoulder);
    const elbow = mirror(armJoints.elbow);
    const wrist = mirror(armJoints.wrist);
    addLimb(jacket, jacketMaterial, shoulder, elbow, 0.058, [
      [0, 0.061],
      [0.35, 0.064],
      [0.78, 0.054],
      [1, 0.05],
    ]);
    addLimb(jacket, jacketMaterial, elbow, wrist, 0.046, [
      [0, 0.05],
      [0.25, 0.052],
      [0.72, 0.043],
      [1, 0.038],
    ]);
    addMesh(
      jacket,
      new THREE.TorusGeometry(0.04, 0.008, 8, 24),
      jacketMaterial,
      [wrist.x, wrist.y, wrist.z],
      [0, 0, 0],
      [1, 1, 0.85]
    );
  }
  model.add(jacket);

  // Jeans: waist shell, tapered legs, waistband, seams and pockets.
  const jeans = new THREE.Group();
  const jeansProfile: Array<[number, number]> = [
    [0.001, 0.82],
    [0.142, 0.82],
    [0.166, 0.86],
    [0.174, 0.91],
    [0.166, 0.97],
    [0.151, 1.01],
    [0.148, 1.035],
    [0.001, 1.035],
  ];
  const jeansShell = addMesh(
    jeans,
    makeLathe(jeansProfile, 0.7, 64),
    jeansMaterial,
    [0, 0, 0]
  );
  registerDeformable(jeansShell.geometry);

  addMesh(
    jeans,
    new THREE.CylinderGeometry(0.151, 0.153, 0.045, 48),
    jeansMaterial,
    [0, 1.012, 0],
    [0, 0, 0],
    [1, 1, 0.72]
  );
  addMesh(
    jeans,
    new THREE.BoxGeometry(0.012, 0.2, 0.012),
    seamMaterial,
    [0, 0.965, 0.108]
  );
  for (const side of [-1, 1] as const) {
    addMesh(
      jeans,
      new THREE.BoxGeometry(0.075, 0.01, 0.01),
      seamMaterial,
      [side * 0.07, 0.985, 0.11],
      [0, 0, side * 0.06]
    );
    const mirror = (point: THREE.Vector3) =>
      new THREE.Vector3(point.x * side, point.y, point.z);
    const hipPoint = mirror(new THREE.Vector3(0.09, 0.92, 0));
    const kneePoint = mirror(knee);
    const anklePoint = mirror(ankle);
    addLimb(jeans, jeansMaterial, hipPoint, kneePoint, 0.095, [
      [0, 0.098],
      [0.3, 0.095],
      [0.7, 0.077],
      [1, 0.066],
    ]);
    addLimb(jeans, jeansMaterial, kneePoint, anklePoint, 0.06, [
      [0, 0.064],
      [0.24, 0.071],
      [0.62, 0.052],
      [1, 0.042],
    ]);
    addMesh(
      jeans,
      new THREE.BoxGeometry(0.008, 0.38, 0.008),
      seamMaterial,
      [side * 0.167, 0.7, 0.01]
    );
  }
  model.add(jeans);

  // Blouse: soft shell with short sleeves, neckline and buttons.
  const blouse = new THREE.Group();
  const blouseProfile: Array<[number, number]> = [
    [0.001, 1.0],
    [0.145, 1.0],
    [0.157, 1.05],
    [0.144, 1.11],
    [0.153, 1.18],
    [0.171, 1.26],
    [0.18, 1.34],
    [0.171, 1.4],
    [0.145, 1.45],
    [0.092, 1.48],
    [0.062, 1.492],
    [0.001, 1.497],
  ];
  const blouseShell = addMesh(
    blouse,
    makeLathe(blouseProfile, 0.69, 72),
    blouseMaterial,
    [0, 0, 0]
  );
  registerDeformable(blouseShell.geometry);

  addMesh(
    blouse,
    new THREE.TorusGeometry(0.072, 0.01, 8, 32),
    blouseMaterial,
    [0, 1.492, 0],
    [Math.PI / 2, 0, 0],
    [1, 0.8, 1]
  );
  for (let index = 0; index < 4; index += 1) {
    addMesh(
      blouse,
      new THREE.SphereGeometry(0.008, 12, 8),
      buttonMaterial,
      [0, 1.16 + index * 0.075, 0.119]
    );
  }
  for (const side of [-1, 1] as const) {
    const mirror = (point: THREE.Vector3) =>
      new THREE.Vector3(point.x * side, point.y, point.z);
    const shoulder = mirror(armJoints.shoulder);
    const elbow = mirror(
      new THREE.Vector3(0.226, 1.22, 0.003)
    );
    addLimb(blouse, blouseMaterial, shoulder, elbow, 0.06, [
      [0, 0.064],
      [0.45, 0.06],
      [1, 0.056],
    ]);
    addMesh(
      blouse,
      new THREE.TorusGeometry(0.056, 0.008, 8, 24),
      blouseMaterial,
      [elbow.x, elbow.y, elbow.z],
      [0, 0, 0],
      [1, 1, 0.85]
    );
  }
  model.add(blouse);

  model.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });

  return {
    model,
    body,
    garments: { jacket, jeans, blouse },
    deformables,
    textures,
  };
}

const MannequinViewer = ({
  rotation,
  zoom,
  showAfter,
  wornGarments,
  measurements,
  onRotationChange,
}: MannequinViewerProps) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const renderRef = useRef<() => void>(() => {});
  const dragRef = useRef<{ startX: number; startRotation: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [webglError, setWebglError] = useState(detectWebGlFailure);

  const latest = useRef({
    rotation,
    zoom,
    showAfter,
    wornGarments,
    measurements,
    onRotationChange,
  });

  useEffect(() => {
    latest.current = {
      rotation,
      zoom,
      showAfter,
      wornGarments,
      measurements,
      onRotationChange,
    };
  }, [rotation, zoom, showAfter, wornGarments, measurements, onRotationChange]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;

    const scene = new THREE.Scene();
    const { model, body, garments, deformables, textures } = createMannequin();
    scene.add(model);

    const hemisphere = new THREE.HemisphereLight(0xfaf6fc, 0x8c8496, 1.35);
    scene.add(hemisphere);

    const keyLight = new THREE.DirectionalLight(0xfff8f0, 3.1);
    keyLight.position.set(2.2, 3.6, 2.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.left = -1.6;
    keyLight.shadow.camera.right = 1.6;
    keyLight.shadow.camera.top = 2.4;
    keyLight.shadow.camera.bottom = -0.4;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 9;
    keyLight.shadow.bias = -0.00025;
    keyLight.shadow.radius = 5;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xf3e9ff, 1.05);
    fillLight.position.set(-3, 2, 1.5);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xe0cbf5, 1.35);
    rimLight.position.set(-0.5, 2.4, -3.4);
    scene.add(rimLight);

    const floorBounce = new THREE.DirectionalLight(0xfff3e8, 0.45);
    floorBounce.position.set(0, -1, 2);
    scene.add(floorBounce);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      queueMicrotask(() => setWebglError(true));
      textures.forEach((texture) => texture.dispose());
      return;
    }

    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    panel.appendChild(renderer.domElement);

    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 30);
    let lastMeasurementSignature = '';

    const applyMeasurements = (current: typeof latest.current) => {
      const heightScale = clamp(current.measurements.height / 170, 0.82, 1.18);
      const weightScale = clamp(current.measurements.weight / 65, 0.88, 1.12);
      model.scale.set(1, heightScale, 1);
      model.position.y = 0;
      model.rotation.y = THREE.MathUtils.degToRad(current.rotation);

      const signature = [
        current.measurements.height,
        current.measurements.weight,
        current.measurements.chest,
        current.measurements.waist,
        current.measurements.hip,
      ].join(':');

      if (signature !== lastMeasurementSignature) {
        lastMeasurementSignature = signature;
        deformables.forEach((entry) => deformTorso(entry, current.measurements));
        model.traverse((object) => {
          if (object instanceof THREE.Mesh) {
            object.geometry.computeBoundingSphere();
          }
        });
      }

      // Weight also affects the soft tissue of the body, not the head.
      body.scale.set(weightScale, 1, weightScale);

      for (const id of ['jacket', 'jeans', 'blouse'] as const) {
        garments[id].visible = current.showAfter && current.wornGarments.includes(id);
      }
    };

    const render = () => {
      const current = latest.current;
      const width = panel.clientWidth;
      const height = panel.clientHeight;
      if (width === 0 || height === 0) return;

      applyMeasurements(current);

      const distance = 3.9 / clamp(current.zoom, 0.8, 1.4);
      camera.position.set(0, 1.12, distance);
      camera.lookAt(0, 0.92, 0);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();

      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      renderer.render(scene, camera);
    };

    renderRef.current = render;
    render();

    const resizeObserver = new ResizeObserver(() => render());
    resizeObserver.observe(panel);

    return () => {
      resizeObserver.disconnect();
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentElement === panel) {
        panel.removeChild(renderer.domElement);
      }
      model.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material)
            ? object.material
            : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      textures.forEach((texture) => texture.dispose());
      renderRef.current = () => {};
    };
  }, []);

  useEffect(() => {
    renderRef.current();
  }, [rotation, zoom, showAfter, wornGarments, measurements]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    dragRef.current = {
      startX: event.clientX,
      startRotation: latest.current.rotation,
    };
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const delta = event.clientX - dragRef.current.startX;
    const next = clamp(dragRef.current.startRotation + delta * 0.45, -180, 180);
    latest.current.onRotationChange(Math.round(next));
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const step = event.key === 'ArrowLeft' ? -8 : 8;
    latest.current.onRotationChange(
      clamp(latest.current.rotation + step, -180, 180)
    );
  };

  return (
    <div
      className={`ai-viewer-panels${dragging ? ' ai-viewer-panels--dragging' : ''}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={handleKeyDown}
      tabIndex={0}
      role="application"
      aria-label="Интерактивен 3D манекен. Плъзнете хоризонтално или използвайте стрелките, за да го завъртите."
    >
      <div className="ai-viewer-panel" ref={panelRef} aria-hidden="true" />
      {webglError && (
        <div className="ai-viewer-fallback" role="status">
          3D прегледът изисква WebGL. Моля, използвайте браузър с включен WebGL.
        </div>
      )}
    </div>
  );
};

export { MannequinViewer };
