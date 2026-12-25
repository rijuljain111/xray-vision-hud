import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  FaceLandmarker,
  FilesetResolver,
  HandLandmarker,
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
  pitchLine: document.getElementById("pitchLine"),
  rollLine: document.getElementById("rollLine"),
  yawLine: document.getElementById("yawLine"),
  tuneDrawer: document.getElementById("tuneDrawer"),
  tuneBtn: document.getElementById("tuneBtn"),
  closeTuneBtn: document.getElementById("closeTuneBtn"),
  glowSlider: document.getElementById("glowSlider"),
  glowVal: document.getElementById("glowVal"),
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
  rose:  { main: new THREE.Color(0xffffff), rim: new THREE.Color(0xf472b6), hud: "rgba(244, 114, 182, 0.85)" },
  cyan:  { main: new THREE.Color(0xe0f2fe), rim: new THREE.Color(0x22d3ee), hud: "rgba(34, 211, 238, 0.85)" },
  white: { main: new THREE.Color(0xffffff), rim: new THREE.Color(0xd4d4d8), hud: "rgba(255, 255, 255, 0.85)" },
  green: { main: new THREE.Color(0xdcfce7), rim: new THREE.Color(0x34d399), hud: "rgba(52, 211, 153, 0.85)" },
};

const toggles = {
  xray: true,
  smoke: true,
  skull: true,
  mesh: true,
  face: true,
  box: true,
  hands: true,
  bones: true,
  pose: true,
  stats: true,
  hud: true,
  flip: true,
};

let activeThemeKey = "rose";
let glowIntensity = 1.35;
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

// Ambient smoke particles
const particles = Array.from({ length: 34 }, () => ({
  x: Math.random(),
  y: Math.random(),
  r: 28 + Math.random() * 68,
  vx: (Math.random() - 0.5) * 0.00025,
  vy: -0.00018 - Math.random() * 0.00042,
  alpha: 0.028 + Math.random() * 0.048,
}));

// ---------- THREE.JS SCENE SETUP ----------
const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas,
  alpha: true,
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();
// Orthographic camera matching screen coordinates (-vw/2..vw/2, vh/2..-vh/2)
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -2000, 2000);
camera.position.z = 500;

// Custom X-Ray Fresnel GLSL ShaderMaterial
function createXrayMaterial({ opacity = 0.65, power = 2.4, coreAlpha = 0.14 } = {}) {
  const theme = THEMES[activeThemeKey];
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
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
        float scan = 0.88 + 0.12 * sin(vLocalPos.y * 40.0 - uTime * 3.5);
        vec3 col = mix(uColor * uCoreAlpha, mix(uColor, uRimColor, 0.72), fresnel) * uIntensity * scan;
        float alpha = clamp((uCoreAlpha + fresnel * 0.92) * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

const skullXrayMat = createXrayMaterial({ opacity: 0.88, power: 2.0, coreAlpha: 0.16 });
const boneXrayMat = createXrayMaterial({ opacity: 0.95, power: 1.7, coreAlpha: 0.36 });
const skullWireMat = new THREE.MeshBasicMaterial({
  color: THEMES[activeThemeKey].rim.clone(),
  wireframe: true,
  transparent: true,
  opacity: 0.075,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});

// 3D Skull Group (loaded from assets/skull.glb)
const skullGroup = new THREE.Group();
skullGroup.visible = false;
scene.add(skullGroup);
let skullLoaded = false;

function loadSkullAsset() {
  const loader = new GLTFLoader();
  loader.load(
    "assets/skull.glb",
    (gltf) => {
      const raw = gltf.scene;
      // Raw skull.glb is already Y-up and +Z facing forward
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

      inner.traverse((obj) => {
        if (obj.isMesh) obj.material = skullXrayMat;
      });
      wireClone.traverse((obj) => {
        if (obj.isMesh) obj.material = skullWireMat;
      });

      skullGroup.add(inner);
      skullGroup.add(wireClone);
      wireClone.name = "skullWire";

      skullLoaded = true;
      els.skullStatus.textContent = "SKULL: 3D GLB READY";
    },
    undefined,
    (err) => {
      console.warn("Skull GLB failed to load:", err);
      els.skullStatus.textContent = "SKULL: FALLBACK MESH";
    }
  );
}
loadSkullAsset();

// Sculpted hourglass anatomical bone geometry (thick epiphyses, tapered shaft)
function createBoneGeometry() {
  const pts = [
    new THREE.Vector2(0.0, -0.5),
    new THREE.Vector2(0.16, -0.46),
    new THREE.Vector2(0.17, -0.37),
    new THREE.Vector2(0.085, -0.22),
    new THREE.Vector2(0.072, 0.0),
    new THREE.Vector2(0.085, 0.22),
    new THREE.Vector2(0.17, 0.37),
    new THREE.Vector2(0.16, 0.46),
    new THREE.Vector2(0.0, 0.5),
  ];
  return new THREE.LatheGeometry(pts, 12);
}

const sharedBoneGeo = createBoneGeometry();
const sharedJointGeo = new THREE.SphereGeometry(0.125, 10, 10);
const UP_VEC = new THREE.Vector3(0, 1, 0);

function createHandRig() {
  const group = new THREE.Group();
  group.visible = false;

  const bones = HAND_CONNECTIONS.map(() => {
    const m = new THREE.Mesh(sharedBoneGeo, boneXrayMat);
    group.add(m);
    return m;
  });

  const joints = Array.from({ length: 21 }, () => {
    const j = new THREE.Mesh(sharedJointGeo, boneXrayMat);
    group.add(j);
    return j;
  });

  scene.add(group);
  return { group, bones, joints };
}

const handRigs = [createHandRig(), createHandRig()];

// Reusable vectors for zero-allocation 60fps updates
const vA = new THREE.Vector3();
const vB = new THREE.Vector3();
const vMid = new THREE.Vector3();
const vDir = new THREE.Vector3();
const tmpMat4 = new THREE.Matrix4();
const targetQuat = new THREE.Quaternion();
const smoothSkullPos = new THREE.Vector3(0, 0, 0);
const smoothSkullQuat = new THREE.Quaternion();
let smoothSkullScale = 180;

// MediaPipe State
let faceLandmarker = null;
let handLandmarker = null;
let mediaMode = "none"; // "none" | "webcam" | "video" | "image" | "preview3d"
let staticImage = null;
let webcamStream = null;
let lastVideoTime = -1;
let lastFaceRes = null;
let lastHandRes = null;
let frameCount = 0;
let lastFpsTick = performance.now();
let currentFps = 0;
let mediaRecorder = null;
let recordedChunks = [];
let toastTimer = null;

// Composite offscreen canvas for clean REC video recording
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

async function initModels(runningMode = "VIDEO") {
  if (faceLandmarker && handLandmarker) {
    await faceLandmarker.setOptions({ runningMode });
    await handLandmarker.setOptions({ runningMode });
    return;
  }

  els.modelStatus.textContent = "MODEL: LOADING (~12 MB)…";
  els.startNote.textContent = "Loading pretrained MediaPipe Face & Hand models…";

  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm"
  );

  faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
      delegate: "GPU",
    },
    outputFacialTransformationMatrixes: true,
    runningMode,
    numFaces: 1,
  });

  handLandmarker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
      delegate: "GPU",
    },
    runningMode,
    numHands: 2,
  });

  els.modelStatus.textContent = "MODEL: READY (MEDIAPIPE)";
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
        lastFaceRes = faceLandmarker.detect(img);
        lastHandRes = handLandmarker.detect(img);
        els.startOverlay.classList.add("hidden");
      };
      img.src = URL.createObjectURL(file);
    }
  } catch (err) {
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

function map3D(lm, rect, mirror, vw, vh, depthScale = 260) {
  const p = map2D(lm, rect, mirror);
  return {
    x: p.x - vw / 2,
    y: vh / 2 - p.y,
    z: -lm.z * depthScale,
  };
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

function drawCornerBox(minX, minY, maxX, maxY) {
  const pad = 16;
  const x1 = minX - pad, y1 = minY - pad;
  const x2 = maxX + pad, y2 = maxY + pad;
  const len = Math.min(26, (x2 - x1) * 0.22, (y2 - y1) * 0.22);

  hudCtx.save();
  hudCtx.strokeStyle = "rgba(255,255,255,0.84)";
  hudCtx.lineWidth = 1.5;
  hudCtx.beginPath();
  hudCtx.moveTo(x1, y1 + len); hudCtx.lineTo(x1, y1); hudCtx.lineTo(x1 + len, y1);
  hudCtx.moveTo(x2 - len, y1); hudCtx.lineTo(x2, y1); hudCtx.lineTo(x2, y1 + len);
  hudCtx.moveTo(x1, y2 - len); hudCtx.lineTo(x1, y2); hudCtx.lineTo(x1 + len, y2);
  hudCtx.moveTo(x2 - len, y2); hudCtx.lineTo(x2, y2); hudCtx.lineTo(x2, y2 - len);
  hudCtx.stroke();
  hudCtx.restore();
}

function drawSmoke(vw, vh) {
  const themeColor = THEMES[activeThemeKey].rim;
  const r = Math.round(themeColor.r * 255);
  const g = Math.round(themeColor.g * 255);
  const b = Math.round(themeColor.b * 255);

  bgCtx.save();
  for (const p of particles) {
    p.x += p.vx;
    p.y += p.vy;
    if (p.y < -0.15) { p.y = 1.15; p.x = Math.random(); }
    if (p.x < -0.1) p.x = 1.1;
    if (p.x > 1.1) p.x = -0.1;

    const gx = p.x * vw;
    const gy = p.y * vh;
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

function updateSkull3D(faceRes, rect, mirror, vw, vh, now) {
  if (mediaMode === "preview3d" && skullLoaded) {
    skullGroup.visible = toggles.skull;
    skullGroup.position.set(0, 0, 0);
    skullGroup.scale.setScalar(Math.min(vw, vh) * 0.56);
    skullGroup.rotation.set(
      Math.sin(now * 0.0007) * 0.14,
      Math.sin(now * 0.001) * 0.55,
      0
    );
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
  const centerX = (bounds.minX + bounds.maxX) * 0.5;
  const centerY = (bounds.minY + bounds.maxY) * 0.5;

  const targetX = centerX - vw / 2;
  const targetY = vh / 2 - centerY + faceH * skullYOffset;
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

    const pitch = Math.asin(-Math.max(-1, Math.min(1, m[9]))) * (180 / Math.PI);
    const yaw = Math.atan2(m[8], m[10]) * (180 / Math.PI);
    const roll = Math.atan2(m[1], m[5]) * (180 / Math.PI);
    els.pitchLine.textContent = `PITCH: ${pitch.toFixed(1)}°`;
    els.rollLine.textContent = `ROLL: ${roll.toFixed(1)}°`;
    els.yawLine.textContent = `YAW: ${yaw.toFixed(1)}°`;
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

function updateHands3D(handRes, rect, mirror, vw, vh) {
  handRigs.forEach((rig, idx) => {
    const lms = handRes?.landmarks?.[idx];
    if (!lms || !toggles.hands || !toggles.bones) {
      rig.group.visible = false;
      return;
    }

    rig.group.visible = true;
    const pts3d = lms.map((lm) => map3D(lm, rect, mirror, vw, vh, 240));
    const pts2d = lms.map((lm) => map2D(lm, rect, mirror));
    const bounds = computeBounds(pts2d);
    const handSpan = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 80);
    const boneThickness = Math.max(14, handSpan * 0.145);

    rig.joints.forEach((jMesh, jIdx) => {
      const p = pts3d[jIdx];
      jMesh.position.set(p.x, p.y, p.z);
      const rScale = jIdx === 0 ? boneThickness * 1.15 : jIdx % 4 === 0 ? boneThickness * 0.72 : boneThickness * 0.85;
      jMesh.scale.setScalar(rScale);
    });

    rig.bones.forEach((bMesh, bIdx) => {
      const [aIdx, cIdx] = HAND_CONNECTIONS[bIdx];
      vA.set(pts3d[aIdx].x, pts3d[aIdx].y, pts3d[aIdx].z);
      vB.set(pts3d[cIdx].x, pts3d[cIdx].y, pts3d[cIdx].z);
      vMid.addVectors(vA, vB).multiplyScalar(0.5);
      vDir.subVectors(vB, vA);
      const len = Math.max(1, vDir.length());
      vDir.normalize();

      bMesh.position.copy(vMid);
      bMesh.quaternion.setFromUnitVectors(UP_VEC, vDir);
      bMesh.scale.set(boneThickness * 0.85, len, boneThickness * 0.85);
    });

    if (toggles.box) {
      drawCornerBox(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY);
      const label = handRes.handednesses?.[idx]?.[0]?.categoryName || "HAND";
      const wrist = pts2d[0];
      hudCtx.save();
      hudCtx.font = "11px 'Courier New', monospace";
      hudCtx.fillStyle = "rgba(255,255,255,0.86)";
      hudCtx.fillText(
        `${label.toUpperCase()} · X:${Math.round(wrist.x)} Y:${Math.round(wrist.y)} · LM:21`,
        bounds.minX - 16,
        bounds.minY - 22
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
    [1, 33, 263, 61, 291, 152].forEach((lmIdx) => {
      const p = pts[lmIdx];
      hudCtx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
    });
    hudCtx.restore();
  }

  if (toggles.mesh && !skullLoaded) {
    hudCtx.save();
    hudCtx.strokeStyle = THEMES[activeThemeKey].hud;
    hudCtx.lineWidth = 0.6;
    hudCtx.beginPath();
    for (const c of FaceLandmarker.FACE_LANDMARKS_TESSELATION) {
      const a = pts[c.start];
      const b = pts[c.end];
      hudCtx.moveTo(a.x, a.y);
      hudCtx.lineTo(b.x, b.y);
    }
    hudCtx.stroke();
    hudCtx.restore();
  }

  if (toggles.box) {
    drawCornerBox(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY);
  }
}

function loop(now) {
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

  if (mediaMode === "image" && staticImage) {
    rect = getCoverRect(staticImage.width, staticImage.height, vw, vh);
    bgCtx.save();
    if (toggles.xray) bgCtx.filter = "grayscale(1) contrast(1.42) brightness(0.56)";
    bgCtx.drawImage(staticImage, rect.x, rect.y, rect.w, rect.h);
    bgCtx.restore();
  } else if ((mediaMode === "webcam" || mediaMode === "video") && video.videoWidth > 0) {
    if (video.currentTime !== lastVideoTime && faceLandmarker && handLandmarker) {
      lastVideoTime = video.currentTime;
      lastFaceRes = faceLandmarker.detectForVideo(video, now);
      lastHandRes = handLandmarker.detectForVideo(video, now);
    }

    rect = getCoverRect(video.videoWidth, video.videoHeight, vw, vh);
    bgCtx.save();
    if (toggles.xray) bgCtx.filter = "grayscale(1) contrast(1.42) brightness(0.56)";
    if (mirror) {
      bgCtx.translate(vw, 0);
      bgCtx.scale(-1, 1);
      bgCtx.drawImage(video, vw - rect.x - rect.w, rect.y, rect.w, rect.h);
    } else {
      bgCtx.drawImage(video, rect.x, rect.y, rect.w, rect.h);
    }
    bgCtx.restore();
  }

  if (toggles.smoke) drawSmoke(vw, vh);

  updateSkull3D(lastFaceRes, rect || { x: 0, y: 0, w: vw, h: vh }, mirror, vw, vh, now);
  if (rect) {
    updateHands3D(lastHandRes, rect, mirror, vw, vh);
    drawFaceHud2D(lastFaceRes, rect, mirror);
  } else {
    handRigs.forEach((r) => { r.group.visible = false; });
  }

  renderer.render(scene, camera);

  // Composite all 3 layers if actively recording
  if (mediaRecorder && mediaRecorder.state === "recording") {
    recCtx.clearRect(0, 0, vw, vh);
    recCtx.drawImage(bgCanvas, 0, 0, vw, vh);
    recCtx.drawImage(glCanvas, 0, 0, vw, vh);
    recCtx.drawImage(hudCanvas, 0, 0, vw, vh);
  }

  const faceCount = lastFaceRes?.faceLandmarks?.length || 0;
  const handCount = lastHandRes?.landmarks?.length || 0;
  els.hudOverlay.classList.toggle("hidden", !toggles.hud);
  els.poseBox.classList.toggle("hidden", !toggles.pose);
  els.statsLine.classList.toggle("hidden", !toggles.stats);
  els.statsLine.textContent = `FPS: ${currentFps} · FACE: ${faceCount} · HAND: ${handCount}`;

  requestAnimationFrame(loop);
}

function applyTheme(themeKey) {
  activeThemeKey = themeKey;
  const t = THEMES[themeKey];
  skullXrayMat.uniforms.uColor.value.copy(t.main);
  skullXrayMat.uniforms.uRimColor.value.copy(t.rim);
  boneXrayMat.uniforms.uColor.value.copy(t.main);
  boneXrayMat.uniforms.uRimColor.value.copy(t.rim);
  skullWireMat.color.copy(t.rim);
  document.documentElement.style.setProperty("--accent", `#${t.rim.getHexString()}`);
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
  mediaRecorder.ondataavailable = (e) => {
    if (e.data.size > 0) recordedChunks.push(e.data);
  };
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

els.skullScaleSlider.addEventListener("input", () => {
  skullScaleMult = parseFloat(els.skullScaleSlider.value);
  els.skullScaleVal.textContent = `${skullScaleMult.toFixed(2)}x`;
});

els.skullYSlider.addEventListener("input", () => {
  skullYOffset = parseFloat(els.skullYSlider.value);
  els.skullYVal.textContent = skullYOffset.toFixed(2);
});

els.allOnBtn.addEventListener("click", () => {
  Object.keys(toggles).forEach((k) => { toggles[k] = true; });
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
  else if (e.key === "x" || e.key === "X") {
    toggles.xray = !toggles.xray;
    syncToggleButtons();
  } else if (e.key === "Escape") toggleHideUI(false);
});

resizeAll();
requestAnimationFrame(loop);
