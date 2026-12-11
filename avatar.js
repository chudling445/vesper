import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';

const canvas = document.querySelector('#avatar-canvas');
const sceneElement = document.querySelector('#scene');
const placeholder = document.querySelector('#model-placeholder');
const moviePlayer = document.querySelector('#movie-player');

let vrm = null;
let headNode = null;
let hasBlink = false;
let speaking = false;
let speakingTime = 0;
let lastTime = 0;
let headYaw = 0;
let headPitch = 0;

let baseZ = 3.7;
let zoomScale = 1;
let gazeReady = false;

let blinkClock = 2 + Math.random() * 2;
let blinkPhase = -1;
const BLINK_MIN = 2.2;
const BLINK_MAX = 5.6;
const IDLE_MS = 4200;

const pointer = { x: 0, y: 0, lastMove: -Infinity };

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
camera.position.set(0, 1.35, 3.7);

const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x000000, 0);
scene.add(new THREE.HemisphereLight(0xe9d8ff, 0x4d3549, 2.1));

const keyLight = new THREE.DirectionalLight(0xffe7f4, 2.2);
keyLight.position.set(-3, 5, 4);
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0xc49cff, 1.7);
rimLight.position.set(3, 2, -3);
scene.add(rimLight);

// A world-space point that her eyes and head aim at. It follows the cursor in
// normal use, and the film while a movie plays on the stage.
const lookTarget = new THREE.Object3D();
scene.add(lookTarget);
const gazePoint = new THREE.Vector3();
const headWorld = new THREE.Vector3();

function applyCamera() {
  const watching = document.body.classList.contains('watch-mode');
  const narrow = watching && camera.aspect < 1 ? 1 / Math.max(camera.aspect, 0.62) : 1;
  camera.position.z = baseZ * zoomScale * narrow;
}

function resize() {
  const width = canvas.clientWidth || sceneElement.clientWidth;
  const height = canvas.clientHeight || sceneElement.clientHeight;
  if (!width || !height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  applyCamera();
  camera.updateProjectionMatrix();
}

new ResizeObserver(resize).observe(canvas);
resize();

const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser));
loader.load(
  '/models/character.vrm',
  (gltf) => {
    vrm = gltf.userData.vrm;
    if (!vrm) {
      placeholder.querySelector('.placeholder-title').textContent = 'That file is not a VRM avatar';
      placeholder.querySelector('.placeholder-copy').innerHTML = 'Export a VRM model and save it as<br /><code>models/character.vrm</code>';
      return;
    }
    const bounds = new THREE.Box3().setFromObject(vrm.scene);
    const center = bounds.getCenter(new THREE.Vector3());
    const height = Math.max(bounds.max.y - bounds.min.y, 1.3);
    vrm.scene.position.set(-center.x, -bounds.min.y, -center.z);
    scene.add(vrm.scene);
    baseZ = height * 2.55;
    camera.position.set(0, height * 0.61, baseZ);
    camera.lookAt(0, height * 0.53, 0);
    resize();

    headNode = vrm.humanoid?.getNormalizedBoneNode?.('head') || null;
    hasBlink = Boolean(vrm.expressionManager?.getExpression?.('blink'));
    if (vrm.lookAt) {
      vrm.lookAt.autoUpdate = true;
      vrm.lookAt.target = lookTarget;
    }
    placeholder.classList.add('hidden');
  },
  undefined,
  (error) => {
    // The starter folder intentionally has no model. Keep the friendly drop-in hint visible.
    if (error?.message && !String(error.message).includes('404')) console.warn('Could not load the VRM avatar:', error);
  },
);

window.addEventListener('pointermove', (event) => {
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  pointer.lastMove = performance.now();
}, { passive: true });

let dragX = null;
canvas.addEventListener('pointerdown', (event) => {
  dragX = event.clientX;
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', (event) => {
  if (dragX === null || !vrm) return;
  const delta = event.clientX - dragX;
  dragX = event.clientX;
  vrm.scene.rotation.y += delta * 0.008;
});
canvas.addEventListener('pointerup', () => { dragX = null; });
canvas.addEventListener('pointercancel', () => { dragX = null; });
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  zoomScale = THREE.MathUtils.clamp(zoomScale + event.deltaY * 0.0009, 0.45, 1.9);
  applyCamera();
}, { passive: false });

window.setAvatarSpeaking = (value) => { speaking = Boolean(value); };

function updateGaze(delta, now) {
  if (!vrm) return;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const watching = document.body.classList.contains('watch-mode');
  let nx = 0;
  let ny = 0;

  if (watching) {
    const screen = moviePlayer?.getBoundingClientRect();
    if (screen?.width) {
      nx = (screen.left + screen.width / 2 - (rect.left + rect.width / 2)) / (rect.width / 2);
      ny = (rect.top + rect.height / 2 - (screen.top + screen.height / 2)) / (rect.height / 2);
      if (moviePlayer && !moviePlayer.paused && !moviePlayer.ended) {
        const t = now * 0.0004;
        nx += Math.sin(t) * 0.09;
        ny += Math.cos(t * 1.7) * 0.06;
      }
    }
  } else if (now - pointer.lastMove < IDLE_MS) {
    nx = (pointer.x - (rect.left + rect.width / 2)) / (rect.width / 2);
    ny = (rect.top + rect.height / 2 - pointer.y) / (rect.height / 2);
  }

  const smooth = 1 - Math.pow(0.002, delta);
  nx = THREE.MathUtils.clamp(nx, -1.6, 1.6);
  ny = THREE.MathUtils.clamp(ny, -1.2, 1.2);

  if (headNode) headNode.getWorldPosition(headWorld);
  else headWorld.set(0, 1.4, 0);

  // Aim a little in front of her face, then nudge with the cursor. This is the
  // same gaze the voice client uses on this model, so the eyes can reach it.
  gazePoint.set(
    headWorld.x + nx * 0.55,
    headWorld.y + 0.1 + ny * 0.25,
    headWorld.z + 1.1,
  );
  if (!gazeReady) {
    lookTarget.position.copy(gazePoint);
    gazeReady = true;
  } else {
    lookTarget.position.lerp(gazePoint, smooth);
  }

  if (headNode) {
    const yaw = THREE.MathUtils.clamp(nx, -1.2, 1.2) * 0.22;
    const pitch = -THREE.MathUtils.clamp(ny, -1, 1) * 0.12;
    headYaw += (yaw - headYaw) * smooth;
    headPitch += (pitch - headPitch) * smooth;
    headNode.rotation.y = headYaw;
    headNode.rotation.x = headPitch;
  }
}

function updateBlink(delta) {
  const expressions = vrm?.expressionManager;
  if (!expressions) return;
  if (blinkPhase < 0) {
    blinkClock -= delta;
    if (blinkClock <= 0) blinkPhase = 0;
    return;
  }
  blinkPhase += delta / 0.13;
  if (blinkPhase >= 1) {
    blinkPhase = -1;
    blinkClock = BLINK_MIN + Math.random() * (BLINK_MAX - BLINK_MIN);
    expressions.setValue('blink', 0);
  } else if (hasBlink) {
    expressions.setValue('blink', Math.sin(blinkPhase * Math.PI));
  }
}

function animate(now) {
  requestAnimationFrame(animate);
  const delta = Math.min((now - (lastTime || now)) / 1000, 0.05);
  lastTime = now;
  if (vrm) {
    updateGaze(delta, now);
    updateBlink(delta);
    speakingTime += delta;
    const mouth = speaking ? 0.12 + Math.max(0, Math.sin(speakingTime * 12)) * 0.42 : 0;
    vrm.expressionManager?.setValue('aa', mouth);
    vrm.update(delta);
  }
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
