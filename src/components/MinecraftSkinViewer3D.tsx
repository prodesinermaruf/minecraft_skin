import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getSkinUvParts, SKIN_HEIGHT, SKIN_WIDTH, type MinecraftModelType, type UvRect } from '../shared/minecraftSkin';

export type CameraPreset = 'threeQuarter' | 'front' | 'back' | 'left' | 'right';

interface MinecraftSkinViewer3DProps {
  skinPngDataUrl: string;
  modelType: MinecraftModelType;
  showOverlay: boolean;
  walkingPose: boolean;
  cameraPreset: CameraPreset;
  zoomDeltaSignal: { seq: number; delta: number };
  isGenerated?: boolean;
}

const PIXEL_UNIT = 1 / 16; // 16px = 1 world unit; character height = 2.0 units

function applyBoxUv(geometry: THREE.BoxGeometry, faces: {
  top: UvRect;
  bottom: UvRect;
  right: UvRect;
  left: UvRect;
  front: UvRect;
  back: UvRect;
}) {
  const uvAttr = geometry.attributes.uv;
  // BoxGeometry face order: 0:+X(left), 1:-X(right), 2:+Y(top), 3:-Y(bottom), 4:+Z(front), 5:-Z(back)
  const faceOrder: UvRect[] = [
    faces.left,
    faces.right,
    faces.top,
    faces.bottom,
    faces.front,
    faces.back,
  ];

  faceOrder.forEach((rect, faceIdx) => {
    // Slight inset (0.01px) prevents sub-pixel bleeding between adjacent UV islands
    const eps = 0.005;
    const u0 = (rect.x + eps) / SKIN_WIDTH;
    const u1 = (rect.x + rect.w - eps) / SKIN_WIDTH;
    const vTop = 1 - (rect.y + eps) / SKIN_HEIGHT;
    const vBottom = 1 - (rect.y + rect.h - eps) / SKIN_HEIGHT;

    const base = faceIdx * 4;
    uvAttr.setXY(base + 0, u0, vTop);
    uvAttr.setXY(base + 1, u1, vTop);
    uvAttr.setXY(base + 2, u0, vBottom);
    uvAttr.setXY(base + 3, u1, vBottom);
  });
  uvAttr.needsUpdate = true;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function MinecraftSkinViewer3D({
  skinPngDataUrl,
  modelType,
  showOverlay,
  walkingPose,
  cameraPreset,
  zoomDeltaSignal,
  isGenerated = false,
}: MinecraftSkinViewer3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const stateRef = useRef({
    modelType,
    showOverlay,
    walkingPose,
    skinPngDataUrl,
  });
  stateRef.current = { modelType, showOverlay, walkingPose, skinPngDataUrl };

  const controlsBridgeRef = useRef<{
    rebuildCharacter: (m: MinecraftModelType) => void;
    updateTexture: (url: string) => void;
    setOverlayVisible: (v: boolean) => void;
    setWalking: (w: boolean) => void;
    applyPreset: (p: CameraPreset) => void;
    applyZoomDelta: (delta: number) => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(300, container.clientWidth);
    const height = Math.max(300, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f1623);
    scene.fog = new THREE.FogExp2(0x0f1623, 0.06);

    const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 100);
    camera.position.set(2.15, 1.52, 3.55);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    // Three-point studio lighting with warm/cool contrast
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.45);
    keyLight.position.set(3.2, 4.8, 3.6);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -2.2;
      keyLight.shadow.camera.right = 2.2;
      keyLight.shadow.camera.top = 2.6;
      keyLight.shadow.camera.bottom = -1.2;
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 14;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.65);
    rimLight.position.set(-3.0, 2.8, -3.5);
    scene.add(rimLight);

    // Subtle studio stage pedestal + radial contact shadow
    const pedestalGroup = new THREE.Group();
    const pedestalGeo = new THREE.CylinderGeometry(1.18, 1.28, 0.08, 48);
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0x182235,
      roughness: 0.62,
      metalness: 0.28,
    });
    const pedestalMesh = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestalMesh.position.y = -0.04;
    pedestalMesh.receiveShadow = !isSoftwareGl;
    pedestalGroup.add(pedestalMesh);

    const ringGeo = new THREE.RingGeometry(1.12, 1.16, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.004;
    pedestalGroup.add(ringMesh);

    // Contact shadow plane directly under feet
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const sCtx = shadowCanvas.getContext('2d')!;
    const grad = sCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
    grad.addColorStop(0, 'rgba(0,0,0,0.58)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, 128, 128);
    const contactTex = new THREE.CanvasTexture(shadowCanvas);
    const contactGeo = new THREE.CircleGeometry(0.75, 32);
    const contactMat = new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      depthWrite: false,
    });
    const contactMesh = new THREE.Mesh(contactGeo, contactMat);
    contactMesh.rotation.x = -Math.PI / 2;
    contactMesh.position.y = 0.008;
    pedestalGroup.add(contactMesh);

    scene.add(pedestalGroup);

    // Skin Canvas + Texture (pre-filled opaquely so frame 1 is never invisible)
    const skinCanvas = document.createElement('canvas');
    skinCanvas.width = SKIN_WIDTH;
    skinCanvas.height = SKIN_HEIGHT;
    const skinCtx = skinCanvas.getContext('2d')!;
    skinCtx.fillStyle = '#334155';
    skinCtx.fillRect(0, 0, SKIN_WIDTH, SKIN_HEIGHT);
    const skinTexture = new THREE.CanvasTexture(skinCanvas);
    skinTexture.colorSpace = THREE.SRGBColorSpace;
    skinTexture.magFilter = THREE.NearestFilter;
    skinTexture.minFilter = THREE.NearestFilter;
    skinTexture.generateMipmaps = false;

    const baseMaterial = new THREE.MeshStandardMaterial({
      map: skinTexture,
      roughness: 0.82,
      metalness: 0.06,
    });

    const overlayMaterial = new THREE.MeshStandardMaterial({
      map: skinTexture,
      roughness: 0.72,
      metalness: 0.1,
      transparent: true,
      alphaTest: 0.15,
      side: THREE.DoubleSide,
    });

    const characterRoot = new THREE.Group();
    scene.add(characterRoot);

    const limbRefs: {
      headPivot?: THREE.Group;
      rightArmPivot?: THREE.Group;
      leftArmPivot?: THREE.Group;
      rightLegPivot?: THREE.Group;
      leftLegPivot?: THREE.Group;
      overlays: THREE.Mesh[];
      geometries: THREE.BufferGeometry[];
    } = { overlays: [], geometries: [] };

    const rebuildCharacter = (targetModel: MinecraftModelType) => {
      // Clear previous character meshes and geometries
      while (characterRoot.children.length > 0) {
        characterRoot.remove(characterRoot.children[0]);
      }
      limbRefs.geometries.forEach((g) => g.dispose());
      limbRefs.geometries = [];
      limbRefs.overlays = [];

      const parts = new Map(getSkinUvParts(targetModel).map((p) => [p.id, p]));
      const armW = targetModel === 'slim' ? 3 : 4;
      const inflateBase = 0.032; // 0.5px overlay offset

      const createPartMesh = (
        partId: string,
        isOverlay: boolean,
        inflate = 0
      ): THREE.Mesh => {
        const part = parts.get(partId)!;
        const [wPx, hPx, dPx] = part.size;
        const geo = new THREE.BoxGeometry(
          wPx * PIXEL_UNIT + inflate * 2,
          hPx * PIXEL_UNIT + inflate * 2,
          dPx * PIXEL_UNIT + inflate * 2
        );
        applyBoxUv(geo, part.faces);
        limbRefs.geometries.push(geo);
        const mesh = new THREE.Mesh(geo, isOverlay ? overlayMaterial : baseMaterial);
        mesh.castShadow = !isSoftwareGl && !isOverlay;
        mesh.receiveShadow = !isSoftwareGl;
        if (isOverlay) {
          mesh.visible = stateRef.current.showOverlay;
          limbRefs.overlays.push(mesh);
        }
        return mesh;
      };

      // Head pivot at y=1.50 (neck)
      const headPivot = new THREE.Group();
      headPivot.position.set(0, 1.5, 0);
      const headMesh = createPartMesh('head', false);
      headMesh.position.set(0, 0.25, 0);
      const hatMesh = createPartMesh('hat', true, inflateBase);
      hatMesh.position.set(0, 0.25, 0);
      headPivot.add(headMesh, hatMesh);
      characterRoot.add(headPivot);
      limbRefs.headPivot = headPivot;

      // Torso centered at y=1.125
      const torsoMesh = createPartMesh('torso', false);
      torsoMesh.position.set(0, 1.125, 0);
      const jacketMesh = createPartMesh('jacket', true, inflateBase * 0.85);
      jacketMesh.position.set(0, 1.125, 0);
      characterRoot.add(torsoMesh, jacketMesh);

      // Arms pivot at shoulder y=1.375
      const armOffsetX = (4 + armW / 2) * PIXEL_UNIT;

      const rightArmPivot = new THREE.Group();
      rightArmPivot.position.set(-armOffsetX, 1.375, 0);
      const rArmMesh = createPartMesh('rightArm', false);
      rArmMesh.position.set(0, -0.25, 0);
      const rSleeveMesh = createPartMesh('rightSleeve', true, inflateBase * 0.8);
      rSleeveMesh.position.set(0, -0.25, 0);
      rightArmPivot.add(rArmMesh, rSleeveMesh);
      characterRoot.add(rightArmPivot);
      limbRefs.rightArmPivot = rightArmPivot;

      const leftArmPivot = new THREE.Group();
      leftArmPivot.position.set(armOffsetX, 1.375, 0);
      const lArmMesh = createPartMesh('leftArm', false);
      lArmMesh.position.set(0, -0.25, 0);
      const lSleeveMesh = createPartMesh('leftSleeve', true, inflateBase * 0.8);
      lSleeveMesh.position.set(0, -0.25, 0);
      leftArmPivot.add(lArmMesh, lSleeveMesh);
      characterRoot.add(leftArmPivot);
      limbRefs.leftArmPivot = leftArmPivot;

      // Legs pivot at hip y=0.75
      const rightLegPivot = new THREE.Group();
      rightLegPivot.position.set(-0.125, 0.75, 0);
      const rLegMesh = createPartMesh('rightLeg', false);
      rLegMesh.position.set(0, -0.375, 0);
      const rPantMesh = createPartMesh('rightPant', true, inflateBase * 0.8);
      rPantMesh.position.set(0, -0.375, 0);
      rightLegPivot.add(rLegMesh, rPantMesh);
      characterRoot.add(rightLegPivot);
      limbRefs.rightLegPivot = rightLegPivot;

      const leftLegPivot = new THREE.Group();
      leftLegPivot.position.set(0.125, 0.75, 0);
      const lLegMesh = createPartMesh('leftLeg', false);
      lLegMesh.position.set(0, -0.375, 0);
      const lPantMesh = createPartMesh('leftPant', true, inflateBase * 0.8);
      lPantMesh.position.set(0, -0.375, 0);
      leftLegPivot.add(lLegMesh, lPantMesh);
      characterRoot.add(leftLegPivot);
      limbRefs.leftLegPivot = leftLegPivot;
    };

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.05, 0);
    controls.enablePan = false;
    controls.minDistance = 1.8;
    controls.maxDistance = 6.2;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.update();

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let walkPhase = 0;
    let lastWalkTime = performance.now();
    let targetCamPos: THREE.Vector3 | null = null;
    const _scratchDir = new THREE.Vector3();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 16);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min(0.05, (now - lastWalkTime) / 1000);
        lastWalkTime = now;

        if (targetCamPos) {
          const factor = isSoftwareGl ? 1 : 1 - Math.exp(-9 * dt);
          camera.position.lerp(targetCamPos, factor);
          if (camera.position.distanceTo(targetCamPos) < 0.01) {
            camera.position.copy(targetCamPos);
            targetCamPos = null;
          } else {
            renderDirty = true;
          }
        }

        if (stateRef.current.walkingPose && !isSoftwareGl) {
          walkPhase += dt * 4.2;
          const swing = Math.sin(walkPhase) * 0.45;
          if (limbRefs.rightArmPivot) limbRefs.rightArmPivot.rotation.x = swing;
          if (limbRefs.leftArmPivot) limbRefs.leftArmPivot.rotation.x = -swing;
          if (limbRefs.rightLegPivot) limbRefs.rightLegPivot.rotation.x = -swing * 0.9;
          if (limbRefs.leftLegPivot) limbRefs.leftLegPivot.rotation.x = swing * 0.9;
          if (limbRefs.headPivot) limbRefs.headPivot.rotation.y = Math.sin(walkPhase * 0.5) * 0.1;
          renderDirty = true;
        } else {
          // Subtle hero stance
          const poseAngle = stateRef.current.walkingPose ? 0.35 : 0.06;
          if (limbRefs.rightArmPivot) limbRefs.rightArmPivot.rotation.x = poseAngle;
          if (limbRefs.leftArmPivot) limbRefs.leftArmPivot.rotation.x = -poseAngle;
          if (limbRefs.rightLegPivot) limbRefs.rightLegPivot.rotation.x = -poseAngle * 0.7;
          if (limbRefs.leftLegPivot) limbRefs.leftLegPivot.rotation.x = poseAngle * 0.7;
          if (limbRefs.headPivot) limbRefs.headPivot.rotation.y = 0;
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const onControlsStart = () => {
      targetCamPos = null;
    };
    const onControlsChange = () => {
      requestRender();
    };
    controls.addEventListener('start', onControlsStart);
    controls.addEventListener('change', onControlsChange);

    let lastModel: MinecraftModelType | null = null;
    let lastTextureUrl = '';
    let lastOverlay = stateRef.current.showOverlay;
    let lastWalking = stateRef.current.walkingPose;
    let lastPreset: CameraPreset | null = 'threeQuarter';

    const updateTexture = (url: string) => {
      if (!url || url === lastTextureUrl) return;
      lastTextureUrl = url;
      const img = new Image();
      img.onload = () => {
        skinCtx.clearRect(0, 0, SKIN_WIDTH, SKIN_HEIGHT);
        skinCtx.drawImage(img, 0, 0, SKIN_WIDTH, SKIN_HEIGHT);
        skinTexture.needsUpdate = true;
        requestRender();
      };
      img.onerror = () => {
        requestRender();
      };
      img.src = url;
    };

    const applyPreset = (preset: CameraPreset) => {
      if (preset === lastPreset) return;
      lastPreset = preset;
      const dist = 3.9;
      const map: Record<CameraPreset, THREE.Vector3> = {
        threeQuarter: new THREE.Vector3(2.15, 1.52, 3.55),
        front: new THREE.Vector3(0, 1.25, dist),
        back: new THREE.Vector3(0, 1.25, -dist),
        left: new THREE.Vector3(dist, 1.25, 0),
        right: new THREE.Vector3(-dist, 1.25, 0),
      };
      targetCamPos = map[preset].clone();
      requestRender();
    };

    const applyZoomDelta = (delta: number) => {
      targetCamPos = null;
      lastPreset = null;
      _scratchDir.copy(camera.position).sub(controls.target);
      const len = _scratchDir.length();
      const nextLen = THREE.MathUtils.clamp(len + delta, controls.minDistance, controls.maxDistance);
      _scratchDir.normalize().multiplyScalar(nextLen);
      camera.position.copy(controls.target).add(_scratchDir);
      controls.update();
      requestRender();
    };

    controlsBridgeRef.current = {
      rebuildCharacter: (m) => {
        if (m === lastModel) return;
        lastModel = m;
        rebuildCharacter(m);
        requestRender();
      },
      updateTexture,
      setOverlayVisible: (visible) => {
        if (visible === lastOverlay) return;
        lastOverlay = visible;
        limbRefs.overlays.forEach((m) => {
          m.visible = visible;
        });
        requestRender();
      },
      setWalking: (w) => {
        if (w === lastWalking) return;
        lastWalking = w;
        requestRender();
      },
      applyPreset,
      applyZoomDelta,
    };

    lastModel = stateRef.current.modelType;
    rebuildCharacter(stateRef.current.modelType);
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    if (stateRef.current.skinPngDataUrl) {
      updateTexture(stateRef.current.skinPngDataUrl);
    } else {
      requestRender();
    }

    const onResize = () => {
      if (!container) return;
      const w = Math.max(280, container.clientWidth);
      const h = Math.max(280, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('change', onControlsChange);
      controls.dispose();
      limbRefs.geometries.forEach((g) => g.dispose());
      pedestalGeo.dispose();
      pedestalMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      contactGeo.dispose();
      contactMat.dispose();
      contactTex.dispose();
      skinTexture.dispose();
      baseMaterial.dispose();
      overlayMaterial.dispose();
      envTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      controlsBridgeRef.current = null;
    };
  }, []);

  useEffect(() => {
    controlsBridgeRef.current?.rebuildCharacter(modelType);
  }, [modelType]);

  useEffect(() => {
    controlsBridgeRef.current?.updateTexture(skinPngDataUrl);
  }, [skinPngDataUrl]);

  useEffect(() => {
    controlsBridgeRef.current?.setOverlayVisible(showOverlay);
  }, [showOverlay]);

  useEffect(() => {
    controlsBridgeRef.current?.setWalking(walkingPose);
  }, [walkingPose]);

  useEffect(() => {
    controlsBridgeRef.current?.applyPreset(cameraPreset);
  }, [cameraPreset]);

  useEffect(() => {
    if (zoomDeltaSignal.seq > 0) {
      controlsBridgeRef.current?.applyZoomDelta(zoomDeltaSignal.delta);
    }
  }, [zoomDeltaSignal]);

  return (
    <div
      ref={mountRef}
      data-testid="minecraft-3d-viewport"
      data-model={modelType}
      data-generated={isGenerated ? 'true' : 'false'}
      className="w-full h-full min-h-[380px] relative select-none cursor-grab active:cursor-grabbing"
    />
  );
}
