import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  FaceLandmarker,
  FilesetResolver,
  HandLandmarker,
  PoseLandmarker,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs";

const video = document.getElementById("webcam");
const bgCanvas = document.getElementById("bgCanvas");
const bgCtx = bgCanvas.getContext("2d");
const glCanvas = document.getElementById("glCanvas");
const hudCanvas = document.getElementById("hudCanvas");
const hudCtx = hudCanvas.getContext("2d");

const els = {
  startOverlay: document.getElementById("startOverlay"),
  startWebcamBtn: document.getElementById("startWebcamBtn"),
  uploadMediaBtn: document.getElementById("uploadMediaBtn"),
  preview3dBtn: document.getElementById("preview3dBtn"),
  mediaInput: document.getElementById("mediaInput"),
  startNote: document.getElementById("startNote"),
  hudOverlay: document.getElementById("hudOverlay"),
  poseBox: document.getElementById("poseBox"),
  modelStatus: document.getElementById("modelStatus"),
  skullStatus: document.getElementById("skullStatus"),
  statsLine: document.getElementById("statsLine"),
  frameStatus: document.getElementById("frameStatus"),
  gestureHint: document.getElementById("gestureHint"),
  pitchLine: document.getElementById("pitchLine"),
  rollLine: document.getElementById("rollLine"),
  yawLine: document.getElementById("yawLine"),
  tuneDrawer: document.getElementById("tuneDrawer"),
  tuneBtn: document.getElementById("tuneBtn"),
  closeTuneBtn: document.getElementById("closeTuneBtn"),
  glowSlider: document.getElementById("glowSlider"),
  glowVal: document.getElementById("glowVal"),
  boneScaleSlider: document.getElementById("boneScaleSlider"),
  boneScaleVal: document.getElementById("boneScaleVal"),
  skullScaleSlider: document.getElementById("skullScaleSlider"),
  skullScaleVal: document.getElementById("skullScaleVal"),
  skullYSlider: document.getElementById("skullYSlider"),
  skullYVal: document.getElementById("skullYVal"),
  allOnBtn: document.getElementById("allOnBtn"),
  clearBtn: document.getElementById("clearBtn"),
  switchSourceBtn: document.getElementById("switchSourceBtn"),
  recBtn: document.getElementById("recBtn"),
  recLabel: document.getElementById("recLabel"),
  hideUiBtn: document.getElementById("hideUiBtn"),
  toast: document.getElementById("toast"),
};

const THEMES = {
  rose:  { main: new THREE.Color(0xffffff), rim: new THREE.Color(0xf472b6), hud: "#f472b6" },
  cyan:  { main: new THREE.Color(0xe0f2fe), rim: new THREE.Color(0x22d3ee), hud: "#22d3ee" },
  white: { main: new THREE.Color(0xffffff), rim: new THREE.Color(0xd4d4d8), hud: "#ffffff" },
  green: { main: new THREE.Color(0xdcfce7), rim: new THREE.Color(0x34d399), hud: "#34d399" },
};

const toggles = {
  frame: false,
  xray: true,
  smoke: true,
  skull: true,
  body: true,
  hands: true,
  mesh: true,
  face: true,
  box: true,
  pose: true,
  stats: true,
  hud: true,
  flip: true,
};

let activeThemeKey = "rose";
let glowIntensity = 1.55;
let boneThicknessMult = 1.25;
let skullScaleMult = 1.15;
let skullYOffset = 0.08;

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
];

const particles = Array.from({ length: 28 }, () => ({
  x: Math.random(),
  y: Math.random(),
  r: 28 + Math.random() * 68,
  vx: (Math.random() - 0.5) * 0.00025,
  vy: -0.00018 - Math.random() * 0.00042,
  alpha: 0.03 + Math.random() * 0.05,
}));

// ---------- THREE.JS SCENE ----------
const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas,
  alpha: true,
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -2000, 2000);
camera.position.z = 500;

function createXrayMaterial({ opacity = 0.9, power = 1.9, coreAlpha = 0.25, depthTest = true, side = THREE.DoubleSide } = {}) {
  const theme = THEMES[activeThemeKey];
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest,
    blending: THREE.AdditiveBlending,
    side,
    uniforms: {
      uColor: { value: theme.main.clone() },
      uRimColor: { value: theme.rim.clone() },
      uPower: { value: power },
      uIntensity: { value: glowIntensity },
      uOpacity: { value: opacity },
      uCoreAlpha: { value: coreAlpha },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uRimColor;
      uniform float uPower;
      uniform float uIntensity;
      uniform float uOpacity;
      uniform float uCoreAlpha;
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndv, uPower);
        float scan = 0.9 + 0.1 * sin(vLocalPos.y * 36.0 - uTime * 3.5);
        vec3 col = mix(uColor * uCoreAlpha, mix(uColor, uRimColor, 0.65), fresnel) * uIntensity * scan;
        float alpha = clamp((uCoreAlpha + fresnel * 0.95) * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

const skullXrayMat = createXrayMaterial({ opacity: 0.92, power: 1.9, coreAlpha: 0.18, depthTest: true, side: THREE.DoubleSide });
const boneXrayMat = createXrayMaterial({ opacity: 0.96, power: 1.5, coreAlpha: 0.52, depthTest: false, side: THREE.FrontSide });
const boneCoreMat = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.82,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  depthTest: false,
});
const skullWireMat = new THREE.MeshBasicMaterial({
  color: THEMES[activeThemeKey].rim.clone(),
  wireframe: true,
  transparent: true,
  opacity: 0.08,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});

// 1. 3D Anatomical Skull (assets/skull.glb)
const skullGroup = new THREE.Group();
skullGroup.visible = false;
scene.add(skullGroup);
let skullLoaded = false;

new GLTFLoader().load(
  "assets/skull.glb",
  (gltf) => {
    const raw = gltf.scene;
    const inner = new THREE.Group();
    inner.add(raw);
    raw.rotation.set(0, 0, 0);

    inner.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(inner);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    const normScale = 1.0 / maxDim;
    inner.scale.setScalar(normScale);
    inner.position.set(-center.x * normScale, -center.y * normScale, -center.z * normScale);

    const wireClone = inner.clone();
    inner.traverse((obj) => { if (obj.isMesh) obj.material = skullXrayMat; });
    wireClone.traverse((obj) => { if (obj.isMesh) obj.material = skullWireMat; });

    skullGroup.add(inner);
    skullGroup.add(wireClone);
    wireClone.name = "skullWire";
    skullLoaded = true;
    els.skullStatus.textContent = "SKULL: 3D GLB READY";
  },
  undefined,
  () => { els.skullStatus.textContent = "SKULL: FALLBACK MESH"; }
);

// 2. Bold Sculpted Anatomical Bone Geometry
function createBoneGeometry(shaftRadius = 0.16, knobRadius = 0.27) {
  const pts = [
    new THREE.Vector2(0.0, -0.52),
    new THREE.Vector2(knobRadius * 0.88, -0.47),
    new THREE.Vector2(knobRadius, -0.37),
    new THREE.Vector2(shaftRadius * 1.15, -0.22),
    new THREE.Vector2(shaftRadius, 0.0),
    new THREE.Vector2(shaftRadius * 1.15, 0.22),
    new THREE.Vector2(knobRadius, 0.37),
    new THREE.Vector2(knobRadius * 0.88, 0.47),
    new THREE.Vector2(0.0, 0.52),
  ];
  return new THREE.LatheGeometry(pts, 8);
}

const handBoneGeo = createBoneGeometry(0.16, 0.27);
const handCoreGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.84, 6);
const jointGeo = new THREE.SphereGeometry(0.24, 8, 8);
const armBoneGeo = createBoneGeometry(0.14, 0.24);
const vertebraGeo = new THREE.CylinderGeometry(0.45, 0.48, 0.55, 8);
const ribGeo = new THREE.TorusGeometry(0.5, 0.048, 6, 16, Math.PI);
const UP_VEC = new THREE.Vector3(0, 1, 0);

function createHandRig() {
  const group = new THREE.Group();
  group.visible = false;

  const bones = HAND_CONNECTIONS.map(() => {
    const holder = new THREE.Group();
    holder.add(new THREE.Mesh(handBoneGeo, boneXrayMat), new THREE.Mesh(handCoreGeo, boneCoreMat));
    group.add(holder);
    return holder;
  });

  const joints = Array.from({ length: 21 }, () => {
    const j = new THREE.Mesh(jointGeo, boneCoreMat);
    group.add(j);
    return j;
  });

  const carpals = Array.from({ length: 5 }, () => {
    const c = new THREE.Mesh(jointGeo, boneXrayMat);
    group.add(c);
    return c;
  });

  scene.add(group);
  return { group, bones, joints, carpals };
}
const handRigs = [createHandRig(), createHandRig()];

function createBodyRig() {
  const group = new THREE.Group();
  group.visible = false;

  const makeLongBone = () => {
    const h = new THREE.Group();
    h.add(new THREE.Mesh(armBoneGeo, boneXrayMat), new THREE.Mesh(handCoreGeo, boneCoreMat));
    group.add(h);
    return h;
  };

  const leftClavicle = makeLongBone();
  const rightClavicle = makeLongBone();
  const leftHumerus = makeLongBone();
  const rightHumerus = makeLongBone();
  const leftRadius = makeLongBone();
  const leftUlna = makeLongBone();
  const rightRadius = makeLongBone();
  const rightUlna = makeLongBone();
  const sternum = makeLongBone();

  const vertebrae = Array.from({ length: 12 }, () => {
    const v = new THREE.Mesh(vertebraGeo, boneXrayMat);
    group.add(v);
    return v;
  });

  const ribs = Array.from({ length: 7 }, () => {
    const r = new THREE.Mesh(ribGeo, boneXrayMat);
    group.add(r);
    return r;
  });

  const joints = Array.from({ length: 6 }, () => {
    const j = new THREE.Mesh(jointGeo, boneCoreMat);
    group.add(j);
    return j;
  });

  scene.add(group);
  return {
    group,
    leftClavicle, rightClavicle,
    leftHumerus, rightHumerus,
    leftRadius, leftUlna,
    rightRadius, rightUlna,
    sternum, vertebrae, ribs, joints,
  };
}
const bodyRig = createBodyRig();

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _perp = new THREE.Vector3();
const tmpMat4 = new THREE.Matrix4();
const targetQuat = new THREE.Quaternion();
const smoothSkullPos = new THREE.Vector3();
const smoothSkullQuat = new THREE.Quaternion();
let smoothSkullScale = 180;

function placeBone(boneObj, a, b, thickness) {
  _vA.set(a.x, a.y, a.z || 0);
  _vB.set(b.x, b.y, b.z || 0);
  _vMid.addVectors(_vA, _vB).multiplyScalar(0.5);
  _vDir.subVectors(_vB, _vA);
  const len = Math.max(1, _vDir.length());
  _vDir.normalize();
  boneObj.position.copy(_vMid);
  boneObj.quaternion.setFromUnitVectors(UP_VEC, _vDir);
  boneObj.scale.set(thickness, len, thickness);
}

// ---------- MEDIAPIPE STATE ----------
let faceLandmarker = null;
let handLandmarker = null;
let poseLandmarker = null;
let modelsInitializedMode = null;
let mediaMode = "none";
let staticImage = null;
let webcamStream = null;
let lastVideoTime = -1;
let lastMpTimestamp = 0;
let lastFaceRes = null;
let lastHandRes = null;
let lastPoseRes = null;
let frameCount = 0;
let lastFpsTick = performance.now();
let currentFps = 0;
let mediaRecorder = null;
let recordedChunks = [];
let toastTimer = null;

const frameBox = {
  active: false,
  x: 0, y: 0, w: 0, h: 0,
  corners: [],
};

const recCanvas = document.createElement("canvas");
const recCtx = recCanvas.getContext("2d");

function resizeAll() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  bgCanvas.width = Math.floor(vw * dpr);
  bgCanvas.height = Math.floor(vh * dpr);
  bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  hudCanvas.width = Math.floor(vw * dpr);
  hudCanvas.height = Math.floor(vh * dpr);
  hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  renderer.setSize(vw, vh, false);
  camera.left = -vw / 2;
  camera.right = vw / 2;
  camera.top = vh / 2;
  camera.bottom = -vh / 2;
  camera.updateProjectionMatrix();

  recCanvas.width = vw;
  recCanvas.height = vh;
}

// Reliable sequential loader with automatic GPU -> CPU fallback per model!
async function createLandmarkerWithFallback(factory, label, runningMode) {
  els.modelStatus.textContent = `MODEL: LOADING ${label}…`;
  try {
    return await factory("GPU", runningMode);
  } catch (gpuErr) {
    console.warn(`${label} GPU delegate failed, falling back to CPU:`, gpuErr);
    return await factory("CPU", runningMode);
  }
}

async function initModels(runningMode = "VIDEO") {
  if (modelsInitializedMode === runningMode && faceLandmarker && handLandmarker && poseLandmarker) {
    return;
  }

  if (faceLandmarker && handLandmarker && poseLandmarker) {
    await faceLandmarker.setOptions({ runningMode });
    await handLandmarker.setOptions({ runningMode });
    await poseLandmarker.setOptions({ runningMode });
    modelsInitializedMode = runningMode;
    els.modelStatus.textContent = "MODEL: READY (FACE + HAND + POSE)";
    return;
  }

  els.startNote.textContent = "Loading MediaPipe Face, Hand & Pose models (one moment)…";
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm"
  );

  faceLandmarker = await createLandmarkerWithFallback(
    (delegate, mode) =>
      FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
          delegate,
        },
        outputFacialTransformationMatrixes: true,
        runningMode: mode,
        numFaces: 1,
      }),
    "FACE",
    runningMode
  );

  handLandmarker = await createLandmarkerWithFallback(
    (delegate, mode) =>
      HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
          delegate,
        },
        runningMode: mode,
        numHands: 2,
      }),
    "HANDS",
    runningMode
  );

  poseLandmarker = await createLandmarkerWithFallback(
    (delegate, mode) =>
      PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
          delegate,
        },
        runningMode: mode,
        numPoses: 1,
      }),
    "POSE",
    runningMode
  );

  modelsInitializedMode = runningMode;
  els.modelStatus.textContent = "MODEL: READY (FACE + HAND + POSE)";
}

function stopWebcam() {
  if (webcamStream) {
    webcamStream.getTracks().forEach((t) => t.stop());
    webcamStream = null;
  }
}

async function startWebcam() {
  try {
    els.startWebcamBtn.disabled = true;
    await initModels("VIDEO");
    stopWebcam();
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
      audio: false,
    });
    webcamStream = stream;
    staticImage = null;
    video.src = "";
    video.srcObject = stream;
    await video.play();
    mediaMode = "webcam";
    lastVideoTime = -1;
    els.startOverlay.classList.add("hidden");
  } catch (err) {
    console.error("Webcam/Model start error:", err);
    els.modelStatus.textContent = `ERROR: ${err.message}`;
    els.startNote.textContent = "Error: " + err.message;
  } finally {
    els.startWebcamBtn.disabled = false;
  }
}

async function handleMediaFile(file) {
  if (!file) return;
  stopWebcam();
  try {
    if (file.type.startsWith("video/")) {
      await initModels("VIDEO");
      staticImage = null;
      video.srcObject = null;
      video.src = URL.createObjectURL(file);
      video.loop = true;
      await video.play();
      mediaMode = "video";
      lastVideoTime = -1;
      els.startOverlay.classList.add("hidden");
    } else if (file.type.startsWith("image/")) {
      await initModels("IMAGE");
      const img = new Image();
      img.onload = () => {
        staticImage = img;
        mediaMode = "image";
        try { lastFaceRes = faceLandmarker.detect(img); } catch (e) { console.warn(e); }
        try { lastHandRes = handLandmarker.detect(img); } catch (e) { console.warn(e); }
        try { lastPoseRes = poseLandmarker.detect(img); } catch (e) { console.warn(e); }
        els.startOverlay.classList.add("hidden");
      };
      img.src = URL.createObjectURL(file);
    }
  } catch (err) {
    console.error("Media error:", err);
    els.modelStatus.textContent = `ERROR: ${err.message}`;
    els.startNote.textContent = "Error loading media: " + err.message;
  }
}

function getCoverRect(srcW, srcH, vw, vh) {
  const scale = Math.max(vw / srcW, vh / srcH);
  const w = srcW * scale;
  const h = srcH * scale;
  return { x: (vw - w) * 0.5, y: (vh - h) * 0.5, w, h };
}

function map2D(lm, rect, mirror) {
  const nx = mirror ? 1 - lm.x : lm.x;
  return { x: rect.x + nx * rect.w, y: rect.y + lm.y * rect.h };
}

function map3D(lm, rect, mirror, vw, vh, depthScale = 220) {
  const p = map2D(lm, rect, mirror);
  return { x: p.x - vw / 2, y: vh / 2 - p.y, z: -(lm.z || 0) * depthScale };
}

function computeBounds(pts) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

function updateFingerFrameBox(handRes, rect, mirror, vw, vh, now) {
  frameBox.corners = [];
  if (!toggles.frame) {
    frameBox.active = false;
    els.frameStatus.textContent = "FRAME: OFF (FULL SKELETON)";
    els.gestureHint.classList.add("hidden");
    return;
  }

  // Animated demo frame in preview3d so users can immediately preview Frame clipping!
  if (mediaMode === "preview3d") {
    const fw = Math.min(vw * 0.42, 420);
    const fh = Math.min(vh * 0.46, 360);
    frameBox.x = (vw - fw) * 0.5 + Math.sin(now * 0.0012) * Math.min(vw * 0.08, 70);
    frameBox.y = (vh - fh) * 0.45 + Math.cos(now * 0.001) * Math.min(vh * 0.06, 40);
    frameBox.w = fw;
    frameBox.h = fh;
    frameBox.active = true;
    els.frameStatus.textContent = `FRAME: PREVIEW (${Math.round(fw)}×${Math.round(fh)})`;
    els.gestureHint.classList.add("hidden");
    return;
  }

  const hands = handRes?.landmarks || [];
  if (hands.length >= 2) {
    const corners = [
      map2D(hands[0][4], rect, mirror),
      map2D(hands[0][8], rect, mirror),
      map2D(hands[1][4], rect, mirror),
      map2D(hands[1][8], rect, mirror),
    ];
    frameBox.corners = corners;
    const b = computeBounds(corners);
    const pad = 16;
    const tx = Math.max(0, Math.round(b.minX - pad));
    const ty = Math.max(0, Math.round(b.minY - pad));
    const tw = Math.min(vw - tx, Math.round(b.maxX - b.minX + pad * 2));
    const th = Math.min(vh - ty, Math.round(b.maxY - b.minY + pad * 2));

    if (tw > 36 && th > 36) {
      if (!frameBox.active) {
        frameBox.x = tx; frameBox.y = ty; frameBox.w = tw; frameBox.h = th;
      } else {
        frameBox.x += (tx - frameBox.x) * 0.35;
        frameBox.y += (ty - frameBox.y) * 0.35;
        frameBox.w += (tw - frameBox.w) * 0.35;
        frameBox.h += (th - frameBox.h) * 0.35;
      }
      frameBox.active = true;
      els.frameStatus.textContent = `FRAME: LOCKED (${Math.round(frameBox.w)}×${Math.round(frameBox.h)})`;
      els.gestureHint.classList.add("hidden");
      return;
    }
  }

  frameBox.active = false;
  els.frameStatus.textContent = "FRAME: WAITING (SHOW 2 HANDS)";
  if (mediaMode !== "none") {
    els.gestureHint.classList.remove("hidden");
  }
}

function drawCornerBox(minX, minY, maxX, maxY, color = "rgba(255,255,255,0.85)", width = 1.5) {
  const pad = 14;
  const x1 = minX - pad, y1 = minY - pad;
  const x2 = maxX + pad, y2 = maxY + pad;
  const len = Math.min(28, (x2 - x1) * 0.22, (y2 - y1) * 0.22);

  hudCtx.save();
  hudCtx.strokeStyle = color;
  hudCtx.lineWidth = width;
  hudCtx.beginPath();
  hudCtx.moveTo(x1, y1 + len); hudCtx.lineTo(x1, y1); hudCtx.lineTo(x1 + len, y1);
  hudCtx.moveTo(x2 - len, y1); hudCtx.lineTo(x2, y1); hudCtx.lineTo(x2, y1 + len);
  hudCtx.moveTo(x1, y2 - len); hudCtx.lineTo(x1, y2); hudCtx.lineTo(x1 + len, y2);
  hudCtx.moveTo(x2 - len, y2); hudCtx.lineTo(x2, y2); hudCtx.lineTo(x2, y2 - len);
  hudCtx.stroke();
  hudCtx.restore();
}

function drawSmoke(vw, vh) {
  const c = THEMES[activeThemeKey].rim;
  const r = Math.round(c.r * 255), g = Math.round(c.g * 255), b = Math.round(c.b * 255);
  bgCtx.save();
  for (const p of particles) {
    p.x += p.vx;
    p.y += p.vy;
    if (p.y < -0.15) { p.y = 1.15; p.x = Math.random(); }
    if (p.x < -0.1) p.x = 1.1;
    if (p.x > 1.1) p.x = -0.1;
    const gx = p.x * vw, gy = p.y * vh;
    const grad = bgCtx.createRadialGradient(gx, gy, 0, gx, gy, p.r);
    grad.addColorStop(0, `rgba(${r},${g},${b},${p.alpha})`);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    bgCtx.fillStyle = grad;
    bgCtx.beginPath();
    bgCtx.arc(gx, gy, p.r, 0, Math.PI * 2);
    bgCtx.fill();
  }
  bgCtx.restore();
}

function drawVideoToBg(sourceEl, rect, mirror, vw, filterStr) {
  bgCtx.save();
  bgCtx.filter = filterStr;
  if (mirror) {
    bgCtx.translate(vw, 0);
    bgCtx.scale(-1, 1);
    bgCtx.drawImage(sourceEl, vw - rect.x - rect.w, rect.y, rect.w, rect.h);
  } else {
    bgCtx.drawImage(sourceEl, rect.x, rect.y, rect.w, rect.h);
  }
  bgCtx.restore();
}

function updateSkull3D(faceRes, rect, mirror, vw, vh, now) {
  if (mediaMode === "preview3d" && skullLoaded) {
    const baseScale = Math.min(vw, vh) * 0.28;
    skullGroup.visible = toggles.skull;
    skullGroup.position.set(0, baseScale * 0.78, 0);
    skullGroup.scale.setScalar(baseScale);
    skullGroup.rotation.set(Math.sin(now * 0.0007) * 0.08, Math.sin(now * 0.0009) * 0.32, 0);
    const wire = skullGroup.getObjectByName("skullWire");
    if (wire) wire.visible = toggles.mesh;
    return;
  }

  const lms = faceRes?.faceLandmarks?.[0];
  if (!lms || !skullLoaded || !toggles.skull) {
    skullGroup.visible = false;
    return;
  }

  const pts2d = lms.map((lm) => map2D(lm, rect, mirror));
  const bounds = computeBounds(pts2d);
  const faceW = bounds.maxX - bounds.minX;
  const faceH = bounds.maxY - bounds.minY;
  const targetX = (bounds.minX + bounds.maxX) * 0.5 - vw / 2;
  const targetY = vh / 2 - (bounds.minY + bounds.maxY) * 0.5 + faceH * skullYOffset;
  const targetScale = Math.max(faceW, faceH) * skullScaleMult;

  if (faceRes.facialTransformationMatrixes?.[0]?.data) {
    const m = faceRes.facialTransformationMatrixes[0].data;
    tmpMat4.fromArray(m);
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    tmpMat4.decompose(pos, targetQuat, scl);
    if (mirror) {
      targetQuat.y = -targetQuat.y;
      targetQuat.z = -targetQuat.z;
    }
    els.pitchLine.textContent = `PITCH: ${(Math.asin(-Math.max(-1, Math.min(1, m[9]))) * 180 / Math.PI).toFixed(1)}°`;
    els.rollLine.textContent = `ROLL: ${(Math.atan2(m[1], m[5]) * 180 / Math.PI).toFixed(1)}°`;
    els.yawLine.textContent = `YAW: ${(Math.atan2(m[8], m[10]) * 180 / Math.PI).toFixed(1)}°`;
  }

  smoothSkullPos.lerp(new THREE.Vector3(targetX, targetY, 0), 0.35);
  smoothSkullQuat.slerp(targetQuat, 0.35);
  smoothSkullScale += (targetScale - smoothSkullScale) * 0.35;

  skullGroup.visible = true;
  skullGroup.position.copy(smoothSkullPos);
  skullGroup.quaternion.copy(smoothSkullQuat);
  skullGroup.scale.setScalar(smoothSkullScale);
  const wire = skullGroup.getObjectByName("skullWire");
  if (wire) wire.visible = toggles.mesh;
}

function updateBody3D(poseRes, rect, mirror, vw, vh) {
  if (!toggles.body) {
    bodyRig.group.visible = false;
    return;
  }

  if (mediaMode === "preview3d") {
    const s = Math.min(vw, vh) * 0.28;
    const neck = { x: 0, y: s * 0.32, z: 0 };
    const ls = { x: -s * 0.92, y: s * 0.12, z: 0 };
    const rs = { x: s * 0.92, y: s * 0.12, z: 0 };
    const le = { x: -s * 1.15, y: -s * 0.62, z: 20 };
    const re = { x: s * 1.15, y: -s * 0.62, z: 20 };
    const lw = { x: -s * 0.85, y: -s * 1.05, z: 40 };
    const rw = { x: s * 0.85, y: -s * 1.05, z: 40 };
    const hipMid = { x: 0, y: -s * 1.08, z: 0 };
    renderSkeletonFromJoints(neck, ls, rs, le, re, lw, rw, hipMid, s * 1.84);
    return;
  }

  const lms = poseRes?.landmarks?.[0];
  if (!lms) {
    bodyRig.group.visible = false;
    return;
  }

  const ls = map3D(lms[11], rect, mirror, vw, vh, 120);
  const rs = map3D(lms[12], rect, mirror, vw, vh, 120);
  const le = map3D(lms[13], rect, mirror, vw, vh, 120);
  const re = map3D(lms[14], rect, mirror, vw, vh, 120);
  const lw = map3D(lms[15], rect, mirror, vw, vh, 120);
  const rw = map3D(lms[16], rect, mirror, vw, vh, 120);

  const shoulderWidth = Math.max(80, Math.hypot(rs.x - ls.x, rs.y - ls.y));
  const shMid = { x: (ls.x + rs.x) * 0.5, y: (ls.y + rs.y) * 0.5, z: (ls.z + rs.z) * 0.5 };
  const neck = { x: shMid.x, y: shMid.y + shoulderWidth * 0.14, z: shMid.z };

  // When seated at a laptop webcam, hips (23, 24) are often off-screen — fall back cleanly!
  const hipsVisible =
    (lms[23]?.visibility ?? 0) > 0.45 &&
    (lms[24]?.visibility ?? 0) > 0.45 &&
    lms[23].y < 0.98 &&
    lms[24].y < 0.98;

  let hipMid;
  if (hipsVisible) {
    const lh = map3D(lms[23], rect, mirror, vw, vh, 120);
    const rh = map3D(lms[24], rect, mirror, vw, vh, 120);
    hipMid = { x: (lh.x + rh.x) * 0.5, y: (lh.y + rh.y) * 0.5, z: (lh.z + rh.z) * 0.5 };
  } else {
    hipMid = { x: shMid.x, y: shMid.y - shoulderWidth * 1.15, z: shMid.z };
  }

  renderSkeletonFromJoints(neck, ls, rs, le, re, lw, rw, hipMid, shoulderWidth);
}

function renderSkeletonFromJoints(neck, ls, rs, le, re, lw, rw, hipMid, shoulderWidth) {
  bodyRig.group.visible = true;
  const boneT = Math.max(22, shoulderWidth * 0.13) * boneThicknessMult;
  const shMid = { x: (ls.x + rs.x) * 0.5, y: (ls.y + rs.y) * 0.5, z: (ls.z + rs.z) * 0.5 };
  const sternumTop = { x: shMid.x, y: shMid.y - shoulderWidth * 0.04, z: shMid.z + 8 };
  const sternumBot = { x: shMid.x, y: shMid.y - shoulderWidth * 0.52, z: shMid.z + 10 };

  placeBone(bodyRig.leftClavicle, sternumTop, ls, boneT * 0.92);
  placeBone(bodyRig.rightClavicle, sternumTop, rs, boneT * 0.92);
  placeBone(bodyRig.sternum, sternumTop, sternumBot, boneT * 1.15);
  placeBone(bodyRig.leftHumerus, ls, le, boneT * 1.1);
  placeBone(bodyRig.rightHumerus, rs, re, boneT * 1.1);

  const makeDoubleForearm = (radObj, ulnObj, elbow, wrist) => {
    const dx = wrist.x - elbow.x;
    const dy = wrist.y - elbow.y;
    const len = Math.hypot(dx, dy) || 1;
    _perp.set((-dy / len) * boneT * 0.34, (dx / len) * boneT * 0.34, 0);
    placeBone(radObj,
      { x: elbow.x + _perp.x, y: elbow.y + _perp.y, z: elbow.z },
      { x: wrist.x + _perp.x, y: wrist.y + _perp.y, z: wrist.z },
      boneT * 0.62
    );
    placeBone(ulnObj,
      { x: elbow.x - _perp.x, y: elbow.y - _perp.y, z: elbow.z },
      { x: wrist.x - _perp.x, y: wrist.y - _perp.y, z: wrist.z },
      boneT * 0.62
    );
  };
  makeDoubleForearm(bodyRig.leftRadius, bodyRig.leftUlna, le, lw);
  makeDoubleForearm(bodyRig.rightRadius, bodyRig.rightUlna, re, rw);

  bodyRig.vertebrae.forEach((vMesh, i) => {
    const t = i / (bodyRig.vertebrae.length - 1);
    vMesh.position.set(
      neck.x + (hipMid.x - neck.x) * t,
      neck.y + (hipMid.y - neck.y) * t,
      neck.z + (hipMid.z - neck.z) * t - 14
    );
    const vW = shoulderWidth * (0.095 + t * 0.03) * boneThicknessMult;
    vMesh.scale.set(vW, vW * 0.72, vW * 0.65);
  });

  bodyRig.ribs.forEach((rib, i) => {
    const t = i / (bodyRig.ribs.length - 1);
    const yPos = shMid.y - shoulderWidth * (0.08 + t * 0.64);
    const ribW = shoulderWidth * (0.42 + Math.sin(t * Math.PI * 0.85) * 0.28);
    rib.position.set(shMid.x, yPos, shMid.z - 8);
    rib.rotation.set(Math.PI * 0.42, 0, 0);
    rib.scale.set(ribW, ribW * 0.56, ribW * 0.72);
  });

  const jPts = [ls, rs, le, re, lw, rw];
  bodyRig.joints.forEach((j, i) => {
    j.position.set(jPts[i].x, jPts[i].y, jPts[i].z || 0);
    j.scale.setScalar(boneT * 0.62);
  });
}

function updateHands3D(handRes, rect, mirror, vw, vh) {
  handRigs.forEach((rig, idx) => {
    const lms = handRes?.landmarks?.[idx];
    if (!lms || !toggles.hands) {
      rig.group.visible = false;
      return;
    }

    rig.group.visible = true;
    const pts3d = lms.map((lm) => map3D(lm, rect, mirror, vw, vh, 180));
    const pts2d = lms.map((lm) => map2D(lm, rect, mirror));
    const bounds = computeBounds(pts2d);
    const handSpan = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 90);
    const boneT = Math.max(24, handSpan * 0.165) * boneThicknessMult;

    rig.joints.forEach((jMesh, jIdx) => {
      const p = pts3d[jIdx];
      jMesh.position.set(p.x, p.y, p.z);
      const s = jIdx === 0 ? boneT * 0.52 : jIdx % 4 === 0 ? boneT * 0.34 : boneT * 0.42;
      jMesh.scale.setScalar(s);
    });

    rig.bones.forEach((bHolder, bIdx) => {
      const [aIdx, cIdx] = HAND_CONNECTIONS[bIdx];
      placeBone(bHolder, pts3d[aIdx], pts3d[cIdx], boneT * 0.62);
    });

    const wPt = pts3d[0];
    const baseIndices = [1, 5, 9, 13, 17];
    rig.carpals.forEach((cMesh, cIdx) => {
      const bPt = pts3d[baseIndices[cIdx]];
      cMesh.position.set(
        wPt.x + (bPt.x - wPt.x) * 0.24,
        wPt.y + (bPt.y - wPt.y) * 0.24,
        wPt.z + (bPt.z - wPt.z) * 0.24
      );
      cMesh.scale.setScalar(boneT * 0.38);
    });

    if (toggles.box && !frameBox.active) {
      drawCornerBox(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY);
      const label = handRes.handednesses?.[idx]?.[0]?.categoryName || "HAND";
      hudCtx.save();
      hudCtx.font = "11px 'Courier New', monospace";
      hudCtx.fillStyle = "rgba(255,255,255,0.88)";
      hudCtx.fillText(
        `${label.toUpperCase()} · X:${Math.round(pts2d[0].x)} Y:${Math.round(pts2d[0].y)} · LM:21`,
        bounds.minX - 14,
        bounds.minY - 20
      );
      hudCtx.restore();
    }
  });
}

function drawFaceHud2D(faceRes, rect, mirror) {
  const lms = faceRes?.faceLandmarks?.[0];
  if (!lms) return;
  const pts = lms.map((lm) => map2D(lm, rect, mirror));
  const bounds = computeBounds(pts);

  if (toggles.face) {
    const nose = pts[1];
    hudCtx.save();
    hudCtx.strokeStyle = "rgba(255,255,255,0.42)";
    hudCtx.lineWidth = 1;
    hudCtx.beginPath();
    hudCtx.moveTo(bounds.minX - 12, nose.y);
    hudCtx.lineTo(bounds.maxX + 12, nose.y);
    hudCtx.moveTo(nose.x, bounds.minY - 12);
    hudCtx.lineTo(nose.x, bounds.maxY + 12);
    hudCtx.stroke();
    hudCtx.fillStyle = "#ffffff";
    [1, 33, 263, 61, 291, 152].forEach((i) => {
      hudCtx.fillRect(pts[i].x - 2.5, pts[i].y - 2.5, 5, 5);
    });
    hudCtx.restore();
  }

  if (toggles.box && !frameBox.active) {
    drawCornerBox(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY);
  }
}

function drawFrameWindowHUD(now) {
  if (!frameBox.active) return;
  const { x, y, w, h, corners } = frameBox;
  const themeHex = THEMES[activeThemeKey].hud;

  hudCtx.save();
  hudCtx.strokeStyle = themeHex;
  hudCtx.lineWidth = 2;
  hudCtx.shadowColor = themeHex;
  hudCtx.shadowBlur = 16;
  hudCtx.strokeRect(x, y, w, h);

  const scanY = y + ((now * 0.14) % Math.max(10, h));
  hudCtx.fillStyle = "rgba(255,255,255,0.22)";
  hudCtx.fillRect(x, scanY, w, 2);

  // Highlight the 4 finger-tip pinch markers
  hudCtx.fillStyle = "#ffffff";
  corners.forEach((pt) => {
    hudCtx.beginPath();
    hudCtx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
    hudCtx.fill();
  });

  hudCtx.shadowBlur = 0;
  hudCtx.font = "11px 'Courier New', monospace";
  hudCtx.fillStyle = "#ffffff";
  hudCtx.fillText(`X-RAY WINDOW · ${Math.round(w)}×${Math.round(h)} px`, x, Math.max(16, y - 8));
  hudCtx.restore();
  drawCornerBox(x + 14, y + 14, x + w - 14, y + h - 14, "#ffffff", 2.2);
}

function loop(now) {
  requestAnimationFrame(loop);

  frameCount++;
  if (now - lastFpsTick >= 500) {
    currentFps = Math.round((frameCount * 1000) / (now - lastFpsTick));
    frameCount = 0;
    lastFpsTick = now;
  }

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  skullXrayMat.uniforms.uTime.value = now * 0.001;
  boneXrayMat.uniforms.uTime.value = now * 0.001;

  bgCtx.fillStyle = "#040407";
  bgCtx.fillRect(0, 0, vw, vh);
  hudCtx.clearRect(0, 0, vw, vh);

  const mirror = toggles.flip && mediaMode === "webcam";
  let rect = null;
  let sourceEl = null;

  if (mediaMode === "image" && staticImage) {
    rect = getCoverRect(staticImage.width, staticImage.height, vw, vh);
    sourceEl = staticImage;
  } else if ((mediaMode === "webcam" || mediaMode === "video") && video.readyState >= 2 && video.videoWidth > 0) {
    if (video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      const ts = Math.max(lastMpTimestamp + 1, Math.round(now));
      lastMpTimestamp = ts;

      if (faceLandmarker) {
        try { lastFaceRes = faceLandmarker.detectForVideo(video, ts); } catch (e) { console.warn("Face detect:", e); }
      }
      if (handLandmarker) {
        try { lastHandRes = handLandmarker.detectForVideo(video, ts); } catch (e) { console.warn("Hand detect:", e); }
      }
      if (poseLandmarker) {
        try { lastPoseRes = poseLandmarker.detectForVideo(video, ts); } catch (e) { console.warn("Pose detect:", e); }
      }
    }
    rect = getCoverRect(video.videoWidth, video.videoHeight, vw, vh);
    sourceEl = video;
  }

  updateFingerFrameBox(lastHandRes, rect || { x: 0, y: 0, w: vw, h: vh }, mirror, vw, vh, now);

  if (sourceEl && rect) {
    if (toggles.frame) {
      drawVideoToBg(sourceEl, rect, mirror, vw, "none");
      if (frameBox.active) {
        bgCtx.save();
        bgCtx.beginPath();
        bgCtx.rect(frameBox.x, frameBox.y, frameBox.w, frameBox.h);
        bgCtx.clip();
        if (toggles.xray) drawVideoToBg(sourceEl, rect, mirror, vw, "grayscale(1) contrast(1.45) brightness(0.48)");
        if (toggles.smoke) drawSmoke(vw, vh);
        bgCtx.restore();
      }
    } else {
      const f = toggles.xray ? "grayscale(1) contrast(1.45) brightness(0.52)" : "none";
      drawVideoToBg(sourceEl, rect, mirror, vw, f);
      if (toggles.smoke) drawSmoke(vw, vh);
    }
  } else if (toggles.smoke) {
    drawSmoke(vw, vh);
  }

  const shouldHideSkeletonForFrame = toggles.frame && !frameBox.active && mediaMode !== "preview3d";
  if (shouldHideSkeletonForFrame) {
    skullGroup.visible = false;
    bodyRig.group.visible = false;
    handRigs.forEach((r) => { r.group.visible = false; });
    renderer.setScissorTest(false);
    renderer.clear();
  } else {
    updateSkull3D(lastFaceRes, rect || { x: 0, y: 0, w: vw, h: vh }, mirror, vw, vh, now);
    updateBody3D(lastPoseRes, rect || { x: 0, y: 0, w: vw, h: vh }, mirror, vw, vh);
    if (rect) updateHands3D(lastHandRes, rect, mirror, vw, vh);
    else handRigs.forEach((r) => { r.group.visible = false; });

    renderer.setScissorTest(false);
    renderer.clear(true, true, true);
    if (toggles.frame && frameBox.active) {
      const sx = Math.max(0, Math.round(frameBox.x));
      const sy = Math.max(0, Math.round(vh - (frameBox.y + frameBox.h)));
      const sw = Math.max(1, Math.round(frameBox.w));
      const sh = Math.max(1, Math.round(frameBox.h));
      renderer.setScissorTest(true);
      renderer.setScissor(sx, sy, sw, sh);
    }
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
  }

  if (rect && (!toggles.frame || frameBox.active)) {
    drawFaceHud2D(lastFaceRes, rect, mirror);
  }
  drawFrameWindowHUD(now);

  if (mediaRecorder && mediaRecorder.state === "recording") {
    recCtx.clearRect(0, 0, vw, vh);
    recCtx.drawImage(bgCanvas, 0, 0, vw, vh);
    recCtx.drawImage(glCanvas, 0, 0, vw, vh);
    recCtx.drawImage(hudCanvas, 0, 0, vw, vh);
  }

  const faceCount = lastFaceRes?.faceLandmarks?.length || 0;
  const handCount = lastHandRes?.landmarks?.length || 0;
  const poseCount = lastPoseRes?.landmarks?.length || 0;
  els.hudOverlay.classList.toggle("hidden", !toggles.hud);
  els.poseBox.classList.toggle("hidden", !toggles.pose);
  els.statsLine.classList.toggle("hidden", !toggles.stats);
  els.statsLine.textContent = `FPS: ${currentFps} · FACE: ${faceCount} · HAND: ${handCount} · POSE: ${poseCount}`;
}

function applyTheme(themeKey) {
  activeThemeKey = themeKey;
  const t = THEMES[themeKey];
  skullXrayMat.uniforms.uColor.value.copy(t.main);
  skullXrayMat.uniforms.uRimColor.value.copy(t.rim);
  boneXrayMat.uniforms.uColor.value.copy(t.main);
  boneXrayMat.uniforms.uRimColor.value.copy(t.rim);
  skullWireMat.color.copy(t.rim);
  document.documentElement.style.setProperty("--accent", t.hud);
}

function syncToggleButtons() {
  document.querySelectorAll("[data-toggle]").forEach((btn) => {
    btn.classList.toggle("active", Boolean(toggles[btn.dataset.toggle]));
  });
}

function toggleRecording() {
  if (mediaRecorder && mediaRecorder.state === "recording") {
    mediaRecorder.stop();
    return;
  }
  const stream = recCanvas.captureStream(30);
  recordedChunks = [];
  mediaRecorder = new MediaRecorder(stream, { mimeType: "video/webm" });
  mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) recordedChunks.push(e.data); };
  mediaRecorder.onstop = () => {
    const blob = new Blob(recordedChunks, { type: "video/webm" });
    const link = document.createElement("a");
    link.download = "xray-vision-hud-3d.webm";
    link.href = URL.createObjectURL(blob);
    link.click();
    els.recBtn.classList.remove("recording");
    els.recLabel.textContent = "REC";
  };
  mediaRecorder.start();
  els.recBtn.classList.add("recording");
  els.recLabel.textContent = "STOP";
}

function toggleHideUI(force) {
  const hide = typeof force === "boolean" ? force : !document.body.classList.contains("ui-hidden");
  document.body.classList.toggle("ui-hidden", hide);
  if (hide) {
    els.tuneDrawer.classList.add("hidden");
    els.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 2800);
  } else {
    els.toast.classList.add("hidden");
  }
}

// Event Listeners
window.addEventListener("resize", resizeAll);
els.startWebcamBtn.addEventListener("click", startWebcam);
els.uploadMediaBtn.addEventListener("click", () => els.mediaInput.click());
els.switchSourceBtn.addEventListener("click", () => els.mediaInput.click());
els.mediaInput.addEventListener("change", (e) => handleMediaFile(e.target.files?.[0]));
els.preview3dBtn.addEventListener("click", () => {
  mediaMode = "preview3d";
  toggles.frame = false;
  syncToggleButtons();
  els.startOverlay.classList.add("hidden");
});

document.querySelectorAll("[data-toggle]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const key = btn.dataset.toggle;
    toggles[key] = !toggles[key];
    syncToggleButtons();
  });
});

els.tuneBtn.addEventListener("click", () => els.tuneDrawer.classList.toggle("hidden"));
els.closeTuneBtn.addEventListener("click", () => els.tuneDrawer.classList.add("hidden"));

document.querySelectorAll(".swatch").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".swatch").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    applyTheme(btn.dataset.theme);
  });
});

els.glowSlider.addEventListener("input", () => {
  glowIntensity = parseFloat(els.glowSlider.value);
  els.glowVal.textContent = glowIntensity.toFixed(2);
  skullXrayMat.uniforms.uIntensity.value = glowIntensity;
  boneXrayMat.uniforms.uIntensity.value = glowIntensity;
});

els.boneScaleSlider.addEventListener("input", () => {
  boneThicknessMult = parseFloat(els.boneScaleSlider.value);
  els.boneScaleVal.textContent = `${boneThicknessMult.toFixed(2)}x`;
});

els.skullScaleSlider.addEventListener("input", () => {
  skullScaleMult = parseFloat(els.skullScaleSlider.value);
  els.skullScaleVal.textContent = `${skullScaleMult.toFixed(2)}x`;
});

els.skullYSlider.addEventListener("input", () => {
  skullYOffset = parseFloat(els.skullYSlider.value);
  els.skullYVal.textContent = skullYOffset.toFixed(2);
});

els.allOnBtn.addEventListener("click", () => {
  Object.keys(toggles).forEach((k) => { if (k !== "frame") toggles[k] = true; });
  syncToggleButtons();
});

els.clearBtn.addEventListener("click", () => {
  Object.keys(toggles).forEach((k) => { toggles[k] = k === "hud" || k === "flip"; });
  syncToggleButtons();
});

els.recBtn.addEventListener("click", toggleRecording);
els.hideUiBtn.addEventListener("click", () => toggleHideUI());

window.addEventListener("keydown", (e) => {
  if (e.key === "h" || e.key === "H") toggleHideUI();
  else if (e.key === "f" || e.key === "F") {
    toggles.frame = !toggles.frame;
    syncToggleButtons();
  } else if (e.key === "x" || e.key === "X") {
    toggles.xray = !toggles.xray;
    syncToggleButtons();
  } else if (e.key === "Escape") toggleHideUI(false);
});

resizeAll();
requestAnimationFrame(loop);
