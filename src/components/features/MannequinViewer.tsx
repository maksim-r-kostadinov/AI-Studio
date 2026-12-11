import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

export type GarmentId = 'jacket' | 'jeans' | 'blouse';

export interface AvatarMeasurements {
  height: number;
  weight: number;
  chest: number;
  waist: number;
  hip: number;
}

interface MannequinViewerProps {
  rotation: number;
  zoom: number;
  showAfter: boolean;
  wornGarments: GarmentId[];
  measurements: AvatarMeasurements;
  onRotationChange: (rotation: number) => void;
}

interface RendererEntry {
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  panel: HTMLDivElement;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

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
  parent.add(mesh);
  return mesh;
}

function makeTorsoGeometry(points: Array<[number, number]>, zScale = 1) {
  const geometry = new THREE.LatheGeometry(
    points.map(([radius, y]) => new THREE.Vector2(radius, y)),
    48
  );
  geometry.scale(1, 1, zScale);
  return geometry;
}

/**
 * Original procedural mannequin. No photographic or Figma-exported assets are
 * used: the body, garments and floor shadow are generated locally at runtime.
 */
function createMannequin() {
  const model = new THREE.Group();
  const body = new THREE.Group();
  model.add(body);

  const mannequinMaterial = new THREE.MeshStandardMaterial({
    color: 0xb7b1bd,
    roughness: 0.82,
    metalness: 0.03,
  });
  const jointMaterial = new THREE.MeshStandardMaterial({
    color: 0xa9a2b0,
    roughness: 0.85,
    metalness: 0.02,
  });

  // Torso: a lathe profile keeps the silhouette smooth and neutral.
  const torsoProfile: Array<[number, number]> = [
    [0.001, 0.82],
    [0.145, 0.82],
    [0.156, 0.9],
    [0.126, 1.02],
    [0.148, 1.18],
    [0.172, 1.34],
    [0.158, 1.43],
    [0.075, 1.49],
    [0.001, 1.5],
  ];
  addMesh(body, makeTorsoGeometry(torsoProfile, 0.72), mannequinMaterial, [0, 0, 0]);

  // Pelvis and shoulders bridge the lathe torso into the limbs.
  addMesh(
    body,
    new THREE.SphereGeometry(0.155, 32, 24),
    mannequinMaterial,
    [0, 0.91, 0],
    [0, 0, 0],
    [1, 0.72, 0.72]
  );

  addMesh(
    body,
    new THREE.CapsuleGeometry(0.055, 0.24, 8, 20),
    mannequinMaterial,
    [0, 1.42, 0],
    [0, 0, Math.PI / 2]
  );

  addMesh(
    body,
    new THREE.CylinderGeometry(0.048, 0.055, 0.11, 24),
    jointMaterial,
    [0, 1.53, 0]
  );

  addMesh(
    body,
    new THREE.SphereGeometry(0.105, 32, 24),
    mannequinMaterial,
    [0, 1.66, 0],
    [0, 0, 0],
    [0.9, 1.14, 0.95]
  );

  const buildArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    const x = side * 0.205;

    addMesh(
      arm,
      new THREE.CapsuleGeometry(0.046, 0.25, 8, 16),
      mannequinMaterial,
      [x, 1.255, 0],
      [0, 0, side * -0.06]
    );
    addMesh(
      arm,
      new THREE.SphereGeometry(0.048, 20, 16),
      jointMaterial,
      [x + side * 0.01, 1.115, 0]
    );
    addMesh(
      arm,
      new THREE.CapsuleGeometry(0.038, 0.23, 8, 16),
      mannequinMaterial,
      [x + side * 0.015, 0.99, 0.005]
    );
    addMesh(
      arm,
      new THREE.SphereGeometry(0.045, 20, 16),
      mannequinMaterial,
      [x + side * 0.018, 0.855, 0.01],
      [0, 0, 0],
      [0.85, 1.15, 0.8]
    );

    body.add(arm);
    return arm;
  };

  buildArm(-1);
  buildArm(1);

  const buildLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    const x = side * 0.09;

    addMesh(
      leg,
      new THREE.CapsuleGeometry(0.062, 0.34, 8, 16),
      mannequinMaterial,
      [x, 0.7, 0]
    );
    addMesh(
      leg,
      new THREE.SphereGeometry(0.057, 20, 16),
      jointMaterial,
      [x, 0.5, 0]
    );
    addMesh(
      leg,
      new THREE.CapsuleGeometry(0.047, 0.34, 8, 16),
      mannequinMaterial,
      [x, 0.31, 0.005]
    );
    addMesh(
      leg,
      new THREE.CapsuleGeometry(0.04, 0.14, 6, 14),
      mannequinMaterial,
      [x, 0.045, 0.065],
      [Math.PI / 2, 0, 0]
    );

    body.add(leg);
    return leg;
  };

  buildLeg(-1);
  buildLeg(1);

  // A soft floor shadow gives the model weight without using any image asset.
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const ctx = shadowCanvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    gradient.addColorStop(0, 'rgba(87, 55, 118, 0.22)');
    gradient.addColorStop(0.55, 'rgba(87, 55, 118, 0.09)');
    gradient.addColorStop(1, 'rgba(87, 55, 118, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  }
  const shadowTexture = new THREE.CanvasTexture(shadowCanvas);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.85, 0.85),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.002;
  model.add(shadow);

  const jacketMaterial = new THREE.MeshStandardMaterial({
    color: 0x3d4058,
    roughness: 0.72,
  });
  const jeansMaterial = new THREE.MeshStandardMaterial({
    color: 0x405a78,
    roughness: 0.8,
  });
  const blouseMaterial = new THREE.MeshStandardMaterial({
    color: 0x96654f,
    roughness: 0.78,
  });
  const zipperMaterial = new THREE.MeshStandardMaterial({
    color: 0xc9c3ce,
    roughness: 0.5,
    metalness: 0.25,
  });

  // Garments: original procedural overlays, toggled from the wardrobe.
  const jacket = new THREE.Group();
  const jacketProfile: Array<[number, number]> = [
    [0.001, 0.94],
    [0.16, 0.94],
    [0.183, 1.04],
    [0.148, 1.16],
    [0.168, 1.3],
    [0.196, 1.4],
    [0.176, 1.46],
    [0.075, 1.49],
    [0.001, 1.5],
  ];
  addMesh(jacket, makeTorsoGeometry(jacketProfile, 0.78), jacketMaterial, [0, 0, 0]);
  addMesh(
    jacket,
    new THREE.TorusGeometry(0.075, 0.018, 8, 24),
    jacketMaterial,
    [0, 1.465, 0],
    [Math.PI / 2, 0, 0]
  );
  addMesh(
    jacket,
    new THREE.BoxGeometry(0.006, 0.42, 0.012),
    zipperMaterial,
    [0, 1.2, 0.171]
  );
  for (const side of [-1, 1] as const) {
    addMesh(
      jacket,
      new THREE.CapsuleGeometry(0.055, 0.25, 8, 16),
      jacketMaterial,
      [side * 0.205, 1.255, 0],
      [0, 0, side * -0.06]
    );
    addMesh(
      jacket,
      new THREE.CapsuleGeometry(0.047, 0.22, 8, 16),
      jacketMaterial,
      [side * 0.22, 0.99, 0.005]
    );
  }
  model.add(jacket);

  const jeans = new THREE.Group();
  addMesh(
    jeans,
    new THREE.CylinderGeometry(0.165, 0.17, 0.09, 32),
    jeansMaterial,
    [0, 0.935, 0],
    [0, 0, 0],
    [1, 1, 0.76]
  );
  for (const side of [-1, 1] as const) {
    addMesh(
      jeans,
      new THREE.CapsuleGeometry(0.069, 0.33, 8, 16),
      jeansMaterial,
      [side * 0.09, 0.7, 0]
    );
    addMesh(
      jeans,
      new THREE.CapsuleGeometry(0.054, 0.33, 8, 16),
      jeansMaterial,
      [side * 0.09, 0.31, 0.005]
    );
  }
  model.add(jeans);

  const blouse = new THREE.Group();
  const blouseProfile: Array<[number, number]> = [
    [0.001, 0.97],
    [0.158, 0.97],
    [0.174, 1.05],
    [0.142, 1.17],
    [0.162, 1.3],
    [0.188, 1.39],
    [0.17, 1.46],
    [0.075, 1.49],
    [0.001, 1.5],
  ];
  addMesh(blouse, makeTorsoGeometry(blouseProfile, 0.75), blouseMaterial, [0, 0, 0]);
  for (const side of [-1, 1] as const) {
    addMesh(
      blouse,
      new THREE.CapsuleGeometry(0.052, 0.16, 8, 16),
      blouseMaterial,
      [side * 0.205, 1.31, 0],
      [0, 0, side * -0.06]
    );
  }
  model.add(blouse);

  return {
    model,
    garments: { jacket, jeans, blouse },
    shadowTexture,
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
  const leftPanelRef = useRef<HTMLDivElement | null>(null);
  const middlePanelRef = useRef<HTMLDivElement | null>(null);
  const rightPanelRef = useRef<HTMLDivElement | null>(null);
  const renderRef = useRef<() => void>(() => {});
  const dragRef = useRef<{ startX: number; startRotation: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [webglError, setWebglError] = useState(false);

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
    const panels = [
      leftPanelRef.current,
      middlePanelRef.current,
      rightPanelRef.current,
    ].filter((panel): panel is HTMLDivElement => panel !== null);

    if (panels.length !== 3) return;

    const scene = new THREE.Scene();
    const { model, garments, shadowTexture } = createMannequin();
    scene.add(model);

    const hemisphere = new THREE.HemisphereLight(0xffffff, 0x8c8496, 1.5);
    scene.add(hemisphere);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
    keyLight.position.set(2.5, 4, 3.5);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xffffff, 1.1);
    fillLight.position.set(-3, 2.5, -2.5);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xe0cbf5, 0.9);
    rimLight.position.set(0, 2, -4);
    scene.add(rimLight);

    const entries: RendererEntry[] = [];

    const disposeModel = () => {
      model.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const material = object.material;
          if (Array.isArray(material)) {
            material.forEach((entry) => entry.dispose());
          } else {
            material.dispose();
          }
        }
      });
      shadowTexture.dispose();
    };

    try {
      for (const panel of panels) {
        const renderer = new THREE.WebGLRenderer({
          antialias: true,
          alpha: true,
          powerPreference: 'high-performance',
        });
        renderer.setClearColor(0x000000, 0);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        renderer.domElement.style.display = 'block';
        panel.appendChild(renderer.domElement);

        const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
        entries.push({ renderer, camera, panel });
      }
    } catch {
      setWebglError(true);
      entries.forEach(({ renderer, panel }) => {
        renderer.dispose();
        if (renderer.domElement.parentElement === panel) {
          panel.removeChild(renderer.domElement);
        }
      });
      disposeModel();
      return;
    }

    const render = () => {
      const current = latest.current;
      const heightScale = clamp(current.measurements.height / 170, 0.84, 1.16);
      const girth = clamp(
        (current.measurements.chest / 92 +
          current.measurements.waist / 74 +
          current.measurements.hip / 98) /
          3,
        0.86,
        1.13
      );
      const weightScale = clamp(current.measurements.weight / 65, 0.9, 1.1);

      model.scale.set(girth * weightScale, heightScale, girth * weightScale);
      model.rotation.y = THREE.MathUtils.degToRad(current.rotation);

      for (const id of ['jacket', 'jeans', 'blouse'] as const) {
        garments[id].visible =
          current.showAfter && current.wornGarments.includes(id);
      }

      const distance = 4.0 / clamp(current.zoom, 0.8, 1.4);
      const centerY = 0.95 * heightScale;

      entries.forEach(({ renderer, camera, panel }, index) => {
        const width = panel.clientWidth;
        const height = panel.clientHeight;
        if (width === 0 || height === 0) return;

        // Left: back view, middle: profile, right: front view.
        const angle = [Math.PI, Math.PI / 2, 0][index];
        camera.position.set(
          Math.sin(angle) * distance,
          centerY + 0.05,
          Math.cos(angle) * distance
        );
        camera.lookAt(0, centerY, 0);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();

        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height, false);
        renderer.render(scene, camera);
      });
    };

    renderRef.current = render;
    render();

    const resizeObserver = new ResizeObserver(() => render());
    panels.forEach((panel) => resizeObserver.observe(panel));

    return () => {
      resizeObserver.disconnect();
      entries.forEach(({ renderer, panel }) => {
        renderer.dispose();
        renderer.forceContextLoss();
        if (renderer.domElement.parentElement === panel) {
          panel.removeChild(renderer.domElement);
        }
      });
      disposeModel();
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
      <div className="ai-viewer-panel" ref={leftPanelRef} aria-hidden="true" />
      <div className="ai-viewer-panel" ref={middlePanelRef} aria-hidden="true" />
      <div className="ai-viewer-panel" ref={rightPanelRef} aria-hidden="true" />
      {webglError && (
        <div className="ai-viewer-fallback" role="status">
          3D прегледът изисква WebGL. Моля, използвайте браузър с включен WebGL.
        </div>
      )}
    </div>
  );
};

export { MannequinViewer };
