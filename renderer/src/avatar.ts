import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

type AvatarHandle = {
  setSpeaking: (value: boolean, ms?: number) => void;
  setMood: (mood: string) => void;
};

// Which VRM expression each mood wears, and how strong it is.
const MOOD_FACE: Record<string, Record<string, number>> = {
  happy: { happy: 0.75 },
  shy: { happy: 0.4 },
  angry: { angry: 0.8 },
  sad: { sad: 0.7 },
  surprised: { surprised: 0.85 },
  excited: { happy: 0.95 },
  smug: { relaxed: 0.5 },
};

export function createAvatar(
  canvas: HTMLCanvasElement,
  onReady: () => void,
  onPoke?: () => void,
): AvatarHandle {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  scene.add(new THREE.HemisphereLight(0xf0dcff, 0x4a3549, 2.2));
  const keyLight = new THREE.DirectionalLight(0xffe8f4, 2.4);
  keyLight.position.set(-2, 4, 3);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0xbf9aff, 1.9);
  rimLight.position.set(2.5, 2, -2.5);
  scene.add(rimLight);

  let vrm: any = null;
  let headNode: THREE.Object3D | null = null;
  let hasBlink = false;
  let hasAa = false;
  let speakingUntil = 0;
  let currentMood = 'happy';
  let currentMoodWeights: Record<string, number> = {};
  const moodTargets: Record<string, number> = {};
  const supportedMoods = new Set<string>();
  let blinkPhase = -1;
  let blinkClock = 2 + Math.random() * 2;
  const rest = new Map<THREE.Object3D, THREE.Euler>();
  const pointer = { x: 0, y: 0, lastMove: -Infinity };
  const headAt = new THREE.Vector3();
  const gaze = new THREE.Object3D();
  scene.add(gaze);

  function resize(): void {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  new ResizeObserver(resize).observe(canvas);
  resize();

  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  loader.load(
    'vesper://model/character.vrm',
    (gltf) => {
      vrm = gltf.userData.vrm;
      if (!vrm) return;

      VRMUtils.rotateVRM0(vrm);
      scene.add(vrm.scene);

      const bounds = new THREE.Box3().setFromObject(vrm.scene);
      const center = bounds.getCenter(new THREE.Vector3());
      const height = Math.max(bounds.max.y - bounds.min.y, 1.2);
      vrm.scene.position.set(-center.x, -bounds.min.y, -center.z);

      headNode = vrm.humanoid?.getNormalizedBoneNode?.('head') || null;
      const expression = (name: string): boolean => {
        try {
          return Boolean(vrm.expressionManager?.getExpression?.(name));
        } catch {
          return false;
        }
      };
      hasBlink = expression('blink');
      hasAa = expression('aa');
      for (const name of ['happy', 'angry', 'sad', 'relaxed', 'surprised']) {
        if (expression(name)) supportedMoods.add(name);
      }
      applyMood(currentMood);

      // Arms down. VRM 0.x models are mirrored on this axis.
      const arm = vrm.meta?.metaVersion === '0' ? -1.3 : 1.3;
      vrm.humanoid?.getNormalizedBoneNode?.('leftUpperArm')?.rotation.set(0, 0, -arm);
      vrm.humanoid?.getNormalizedBoneNode?.('rightUpperArm')?.rotation.set(0, 0, arm);

      for (const name of ['hips', 'spine', 'chest', 'neck', 'head', 'leftUpperArm', 'rightUpperArm']) {
        const node = vrm.humanoid?.getNormalizedBoneNode?.(name);
        if (node) rest.set(node, node.rotation.clone());
      }

      const headY = headNode?.getWorldPosition(new THREE.Vector3()).y || height * 0.9;
      camera.position.set(0, headY * 1.02, headY * 1.85);
      camera.lookAt(0, headY * 0.82, 0);
      resize();
      onReady();
    },
    undefined,
    (error) => {
      console.warn('Could not load the VRM avatar:', error);
    },
  );

  window.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    pointer.lastMove = performance.now();
  }, { passive: true });

  canvas.addEventListener('pointerleave', () => {
    pointer.x = 0;
    pointer.y = 0;
  });

  let dragging = false;
  let dragX = 0;
  let downX = 0;
  let downY = 0;
  let moved = 0;
  canvas.addEventListener('pointerdown', (event) => {
    dragging = true;
    dragX = event.clientX;
    downX = event.clientX;
    downY = event.clientY;
    moved = 0;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    moved = Math.max(moved, Math.abs(event.clientX - downX) + Math.abs(event.clientY - downY));
    if (!vrm) return;
    vrm.scene.rotation.y += (event.clientX - dragX) * 0.01;
    dragX = event.clientX;
  });
  canvas.addEventListener('pointerup', () => {
    dragging = false;
    if (moved < 6) onPoke?.(); // a click, not a drag
  });
  canvas.addEventListener('pointercancel', () => { dragging = false; });

  function applyMood(mood: string): void {
    currentMood = mood;
    const face = MOOD_FACE[mood] || MOOD_FACE.happy;
    for (const name of supportedMoods) moodTargets[name] = face[name] ?? 0;
  }

  function pose(name: string, apply: (rotation: THREE.Euler) => void): void {
    const node = vrm?.humanoid?.getNormalizedBoneNode?.(name) as THREE.Object3D | undefined;
    if (!node) return;
    const base = rest.get(node);
    if (base) node.rotation.copy(base);
    apply(node.rotation);
  }

  let lastTime = 0;
  function animate(now: number): void {
    requestAnimationFrame(animate);
    const delta = Math.min((now - (lastTime || now)) / 1000, 0.05);
    lastTime = now;

    if (vrm) {
      const active = now - pointer.lastMove < 4200;
      const nx = THREE.MathUtils.clamp(active ? pointer.x : 0, -1.4, 1.4);
      const ny = THREE.MathUtils.clamp(active ? -pointer.y : 0, -1.2, 1.2);
      const time = now / 1000;
      const breathe = Math.sin(time * 1.55) * 0.5 + 0.5;

      pose('hips', (r) => { r.z += Math.sin(time * 0.5) * 0.012; });
      pose('spine', (r) => { r.x += breathe * 0.006; });
      pose('chest', (r) => { r.x += breathe * 0.009; r.z -= Math.sin(time * 0.5) * 0.006; });
      pose('neck', (r) => { r.y += Math.sin(time * 0.42) * 0.018 + nx * 0.05; });
      pose('head', (r) => {
        r.y += Math.sin(time * 0.36 + 1) * 0.02 + nx * 0.16;
        r.x += Math.sin(time * 0.5 + 1) * 0.012 - ny * 0.08;
        r.z += Math.sin(time * 0.33 + 2) * 0.012;
      });
      pose('leftUpperArm', (r) => { r.z += Math.sin(time * 1.55) * 0.006; });
      pose('rightUpperArm', (r) => { r.z -= Math.sin(time * 1.55) * 0.006; });

      if (headNode) headNode.getWorldPosition(headAt);
      gaze.position.set(headAt.x + nx * 0.5, headAt.y + 0.08 + ny * 0.22, headAt.z + 1.0);
      if (vrm.lookAt) {
        vrm.lookAt.autoUpdate = true;
        vrm.lookAt.target = gaze;
      }

      if (hasBlink) {
        if (blinkPhase < 0) {
          blinkClock -= delta;
          if (blinkClock <= 0) blinkPhase = 0;
        } else {
          blinkPhase += delta / 0.13;
          if (blinkPhase >= 1) {
            blinkPhase = -1;
            blinkClock = 2.2 + Math.random() * 3.4;
            vrm.expressionManager?.setValue('blink', 0);
          } else {
            vrm.expressionManager?.setValue('blink', Math.sin(blinkPhase * Math.PI));
          }
        }
      }

      for (const name of supportedMoods) {
        const target = moodTargets[name] ?? 0;
        const value = currentMoodWeights[name] ?? 0;
        currentMoodWeights[name] = value + (target - value) * Math.min(1, delta * 6);
        vrm.expressionManager?.setValue(name, currentMoodWeights[name]);
      }

      const mouth = now < speakingUntil ? 0.12 + Math.max(0, Math.sin(time * 12)) * 0.38 : 0;
      if (hasAa) vrm.expressionManager?.setValue('aa', mouth);

      vrm.update(delta);
    }

    renderer.render(scene, camera);
  }

  requestAnimationFrame(animate);

  return {
    setSpeaking(value: boolean, ms = 2100): void {
      speakingUntil = value ? performance.now() + ms : 0;
    },
    setMood(mood: string): void {
      applyMood(MOOD_FACE[mood] ? mood : 'happy');
    },
  };
}
