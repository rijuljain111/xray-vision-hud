import {
  FaceLandmarker,
  FilesetResolver,
  HandLandmarker,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs";

const video = document.getElementById("webcam");
const canvas = document.getElementById("outputCanvas");
const ctx = canvas.getContext("2d");

const els = {
  startOverlay: document.getElementById("startOverlay"),
  startWebcamBtn: document.getElementById("startWebcamBtn"),
  uploadMediaBtn: document.getElementById("uploadMediaBtn"),
  mediaInput: document.getElementById("mediaInput"),
  startNote: document.getElementById("startNote"),
  hudOverlay: document.getElementById("hudOverlay"),
  poseBox: document.getElementById("poseBox"),
  modelStatus: document.getElementById("modelStatus"),
  statsLine: document.getElementById("statsLine"),
  pitchLine: document.getElementById("pitchLine"),
  rollLine: document.getElementById("rollLine"),
  yawLine: document.getElementById("yawLine"),
  toolbar: document.getElementById("toolbar"),
  allOnBtn: document.getElementById("allOnBtn"),
  clearBtn: document.getElementById("clearBtn"),
  switchSourceBtn: document.getElementById("switchSourceBtn"),
  recBtn: document.getElementById("recBtn"),
  recLabel: document.getElementById("recLabel"),
  hideUiBtn: document.getElementById("hideUiBtn"),
  toast: document.getElementById("toast"),
};

// Feature toggles
const toggles = {
  xray: true,
  smoke: true,
  face: true,
  mesh: true,
  box: true,
  hands: true,
  bones: true,
  pose: true,
  stats: true,
  hud: true,
  flip: true,
};

// Anatomical hand bone connections (21 MediaPipe landmarks)
const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],       // Index
  [0, 9], [9, 10], [10, 11], [11, 12],  // Middle
  [0, 13], [13, 14], [14, 15], [15, 16],// Ring
  [0, 17], [17, 18], [18, 19], [19, 20],// Pinky
  [5, 9], [9, 13], [13, 17],            // Palm arch / metacarpals
];

// Ambient floating smoke particles
const particles = Array.from({ length: 34 }, () => ({
  x: Math.random(),
  y: Math.random(),
  r: 22 + Math.random() * 58,
  vx: (Math.random() - 0.5) * 0.00028,
  vy: -0.0002 - Math.random() * 0.00045,
  alpha: 0.025 + Math.random() * 0.045,
}));

let faceLandmarker = null;
let handLandmarker = null;
let mediaMode = "none"; // "none" | "webcam" | "video" | "image"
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

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
    numFaces: 2,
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

function mapPt(lm, rect, mirror) {
  const nx = mirror ? 1 - lm.x : lm.x;
  return {
    x: rect.x + nx * rect.w,
    y: rect.y + lm.y * rect.h,
  };
}

function drawCornerBox(minX, minY, maxX, maxY, color = "rgba(255,255,255,0.88)") {
  const pad = 16;
  const x1 = minX - pad;
  const y1 = minY - pad;
  const x2 = maxX + pad;
  const y2 = maxY + pad;
  const len = Math.min(26, (x2 - x1) * 0.22, (y2 - y1) * 0.22);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  // TL
  ctx.moveTo(x1, y1 + len); ctx.lineTo(x1, y1); ctx.lineTo(x1 + len, y1);
  // TR
  ctx.moveTo(x2 - len, y1); ctx.lineTo(x2, y1); ctx.lineTo(x2, y1 + len);
  // BL
  ctx.moveTo(x1, y2 - len); ctx.lineTo(x1, y2); ctx.lineTo(x1 + len, y2);
  // BR
  ctx.moveTo(x2 - len, y2); ctx.lineTo(x2, y2); ctx.lineTo(x2, y2 - len);
  ctx.stroke();
  ctx.restore();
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

function drawConnections(landmarks, connections, rect, mirror, style) {
  ctx.save();
  ctx.strokeStyle = style.stroke;
  ctx.lineWidth = style.width;
  if (style.glow) {
    ctx.shadowColor = style.glow;
    ctx.shadowBlur = style.blur || 10;
  }
  ctx.beginPath();
  for (const c of connections) {
    const a = mapPt(landmarks[c.start], rect, mirror);
    const b = mapPt(landmarks[c.end], rect, mirror);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawFaceOverlay(faceRes, rect, mirror) {
  if (!faceRes?.faceLandmarks?.length) return;

  faceRes.faceLandmarks.forEach((lms, idx) => {
    const pts = lms.map((lm) => mapPt(lm, rect, mirror));
    const bounds = computeBounds(pts);

    if (toggles.mesh) {
      drawConnections(lms, FaceLandmarker.FACE_LANDMARKS_TESSELATION, rect, mirror, {
        stroke: "rgba(255, 255, 255, 0.24)",
        width: 0.7,
        glow: "rgba(244, 114, 182, 0.35)",
        blur: 6,
      });
    }

    if (toggles.face) {
      // Glowing X-ray skull contour lines (oval, eyes, brows, lips)
      drawConnections(lms, FaceLandmarker.FACE_LANDMARKS_FACE_OVAL, rect, mirror, {
        stroke: "rgba(255, 255, 255, 0.9)",
        width: 1.8,
        glow: "rgba(244, 114, 182, 0.75)",
        blur: 14,
      });
      drawConnections(lms, FaceLandmarker.FACE_LANDMARKS_LEFT_EYE, rect, mirror, {
        stroke: "rgba(255, 255, 255, 0.95)",
        width: 1.5,
        glow: "rgba(244, 114, 182, 0.7)",
        blur: 10,
      });
      drawConnections(lms, FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE, rect, mirror, {
        stroke: "rgba(255, 255, 255, 0.95)",
        width: 1.5,
        glow: "rgba(244, 114, 182, 0.7)",
        blur: 10,
      });
      drawConnections(lms, FaceLandmarker.FACE_LANDMARKS_LIPS, rect, mirror, {
        stroke: "rgba(255, 255, 255, 0.82)",
        width: 1.3,
      });

      // Axis crosshair through nose bridge + small landmark squares
      const nose = pts[1];
      ctx.save();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bounds.minX - 10, nose.y);
      ctx.lineTo(bounds.maxX + 10, nose.y);
      ctx.moveTo(nose.x, bounds.minY - 10);
      ctx.lineTo(nose.x, bounds.maxY + 10);
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      [1, 33, 263, 61, 291, 152].forEach((lmIdx) => {
        const p = pts[lmIdx];
        ctx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
      });
      ctx.restore();
    }

    if (toggles.box) {
      drawCornerBox(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY, "rgba(255,255,255,0.82)");
    }

    if (idx === 0 && faceRes.facialTransformationMatrixes?.[0]?.data) {
      const m = faceRes.facialTransformationMatrixes[0].data;
      const pitch = Math.asin(-Math.max(-1, Math.min(1, m[9]))) * (180 / Math.PI);
      const yaw = Math.atan2(m[8], m[10]) * (180 / Math.PI);
      const roll = Math.atan2(m[1], m[5]) * (180 / Math.PI);
      els.pitchLine.textContent = `PITCH: ${pitch.toFixed(1)}°`;
      els.rollLine.textContent = `ROLL: ${roll.toFixed(1)}°`;
      els.yawLine.textContent = `YAW: ${yaw.toFixed(1)}°`;
    }
  });
}

function drawHandOverlay(handRes, rect, mirror) {
  if (!handRes?.landmarks?.length) return;

  handRes.landmarks.forEach((lms, idx) => {
    const pts = lms.map((lm) => mapPt(lm, rect, mirror));
    const bounds = computeBounds(pts);

    if (toggles.bones) {
      // Soft outer X-ray bone shaft
      ctx.save();
      ctx.strokeStyle = "rgba(244, 114, 182, 0.35)";
      ctx.lineWidth = 10;
      ctx.lineCap = "round";
      ctx.shadowColor = "rgba(244, 114, 182, 0.7)";
      ctx.shadowBlur = 16;
      ctx.beginPath();
      for (const [a, b] of HAND_CONNECTIONS) {
        ctx.moveTo(pts[a].x, pts[a].y);
        ctx.lineTo(pts[b].x, pts[b].y);
      }
      ctx.stroke();

      // Crisp inner glowing white bone marrow/core
      ctx.strokeStyle = "rgba(255, 255, 255, 0.96)";
      ctx.lineWidth = 3.2;
      ctx.shadowBlur = 8;
      ctx.shadowColor = "rgba(255, 255, 255, 0.9)";
      ctx.beginPath();
      for (const [a, b] of HAND_CONNECTIONS) {
        ctx.moveTo(pts[a].x, pts[a].y);
        ctx.lineTo(pts[b].x, pts[b].y);
      }
      ctx.stroke();

      // Joint epiphyses dots
      ctx.fillStyle = "#ffffff";
      pts.forEach((p, j) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, j % 4 === 0 ? 4.2 : 3.2, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    if (toggles.box) {
      drawCornerBox(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY, "rgba(255,255,255,0.88)");
      const label = handRes.handednesses?.[idx]?.[0]?.categoryName || "HAND";
      const wrist = pts[0];
      ctx.save();
      ctx.font = "11px 'Courier New', monospace";
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.fillText(
        `${label.toUpperCase()} · X:${Math.round(wrist.x)} Y:${Math.round(wrist.y)} · LM:21`,
        bounds.minX - 16,
        bounds.minY - 22
      );
      ctx.restore();
    }
  });
}

function drawSmoke(vw, vh) {
  ctx.save();
  for (const p of particles) {
    p.x += p.vx;
    p.y += p.vy;
    if (p.y < -0.15) {
      p.y = 1.15;
      p.x = Math.random();
    }
    if (p.x < -0.1) p.x = 1.1;
    if (p.x > 1.1) p.x = -0.1;

    const gx = p.x * vw;
    const gy = p.y * vh;
    const grad = ctx.createRadialGradient(gx, gy, 0, gx, gy, p.r);
    grad.addColorStop(0, `rgba(244, 114, 182, ${p.alpha})`);
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(gx, gy, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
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
  ctx.fillStyle = "#050508";
  ctx.fillRect(0, 0, vw, vh);

  const mirror = toggles.flip && mediaMode === "webcam";
  let rect = null;

  if (mediaMode === "image" && staticImage) {
    rect = getCoverRect(staticImage.width, staticImage.height, vw, vh);
    ctx.save();
    if (toggles.xray) ctx.filter = "grayscale(1) contrast(1.4) brightness(0.66)";
    ctx.drawImage(staticImage, rect.x, rect.y, rect.w, rect.h);
    ctx.restore();
  } else if ((mediaMode === "webcam" || mediaMode === "video") && video.videoWidth > 0) {
    if (video.currentTime !== lastVideoTime && faceLandmarker && handLandmarker) {
      lastVideoTime = video.currentTime;
      lastFaceRes = faceLandmarker.detectForVideo(video, now);
      lastHandRes = handLandmarker.detectForVideo(video, now);
    }

    rect = getCoverRect(video.videoWidth, video.videoHeight, vw, vh);
    ctx.save();
    if (toggles.xray) ctx.filter = "grayscale(1) contrast(1.4) brightness(0.66)";
    if (mirror) {
      ctx.translate(vw, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, vw - rect.x - rect.w, rect.y, rect.w, rect.h);
    } else {
      ctx.drawImage(video, rect.x, rect.y, rect.w, rect.h);
    }
    ctx.restore();
  }

  if (toggles.smoke) drawSmoke(vw, vh);

  if (rect) {
    if (toggles.face || toggles.mesh) drawFaceOverlay(lastFaceRes, rect, mirror);
    if (toggles.hands) drawHandOverlay(lastHandRes, rect, mirror);
  }

  const faceCount = lastFaceRes?.faceLandmarks?.length || 0;
  const handCount = lastHandRes?.landmarks?.length || 0;
  els.hudOverlay.classList.toggle("hidden", !toggles.hud);
  els.poseBox.classList.toggle("hidden", !toggles.pose);
  els.statsLine.classList.toggle("hidden", !toggles.stats);
  els.statsLine.textContent = `FPS: ${currentFps} · FACE: ${faceCount} · HAND: ${handCount}`;

  requestAnimationFrame(loop);
}

function syncToggleButtons() {
  document.querySelectorAll("[data-toggle]").forEach((btn) => {
    const key = btn.dataset.toggle;
    btn.classList.toggle("active", Boolean(toggles[key]));
  });
}

function toggleRecording() {
  if (mediaRecorder && mediaRecorder.state === "recording") {
    mediaRecorder.stop();
    return;
  }
  const stream = canvas.captureStream(30);
  recordedChunks = [];
  mediaRecorder = new MediaRecorder(stream, { mimeType: "video/webm" });
  mediaRecorder.ondataavailable = (e) => {
    if (e.data.size > 0) recordedChunks.push(e.data);
  };
  mediaRecorder.onstop = () => {
    const blob = new Blob(recordedChunks, { type: "video/webm" });
    const link = document.createElement("a");
    link.download = "xray-vision-hud.webm";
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
    els.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 2800);
  } else {
    els.toast.classList.add("hidden");
  }
}

// Event Listeners
window.addEventListener("resize", resizeCanvas);
els.startWebcamBtn.addEventListener("click", startWebcam);
els.uploadMediaBtn.addEventListener("click", () => els.mediaInput.click());
els.switchSourceBtn.addEventListener("click", () => els.mediaInput.click());
els.mediaInput.addEventListener("change", (e) => handleMediaFile(e.target.files?.[0]));

document.querySelectorAll("[data-toggle]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const key = btn.dataset.toggle;
    toggles[key] = !toggles[key];
    syncToggleButtons();
  });
});

els.allOnBtn.addEventListener("click", () => {
  Object.keys(toggles).forEach((k) => { toggles[k] = true; });
  syncToggleButtons();
});

els.clearBtn.addEventListener("click", () => {
  Object.keys(toggles).forEach((k) => {
    toggles[k] = k === "hud" || k === "flip";
  });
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

resizeCanvas();
requestAnimationFrame(loop);
