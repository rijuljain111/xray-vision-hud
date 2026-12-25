# X-Ray Vision HUD

[![Live App](https://img.shields.io/badge/Live%20Demo-xray--vision--hud.vercel.app-f472b6?style=for-the-badge&logo=vercel&logoColor=white)](https://xray-vision-hud.vercel.app)

> **Live App:** [https://xray-vision-hud.vercel.app](https://xray-vision-hud.vercel.app)

Real-time webcam AR face mesh, head pose, and skeletal hand X-ray overlay running **100% in the browser** using Google MediaPipe (`FaceLandmarker` & `HandLandmarker`). No training, no dataset downloads, and no API keys required.

## Features
- **Live Webcam or Media Upload:** Works directly with your webcam, or upload any photo/video.
- **Face Tracking & Mesh:** 478-point MediaPipe wireframe, skull contours, crosshairs, and corner-bracket box.
- **Hand Tracking & Bones:** 21-keypoint glowing X-ray bone overlay for up to 2 hands with live coordinates.
- **Head Pose Telemetry:** Real-time `PITCH`, `ROLL`, and `YAW` angles.
- **Floating Toolbar:** Toggle `Xray`, `Smoke`, `Face`, `Mesh`, `Box`, `Hands`, `Bones`, `Pitch/Roll`, `Stats`, `HUD`, `Flip`, `ALL`, `Clear`, `Media`, **`REC`** (downloads a `.webm` clip), and **`Hide`**.

## Keyboard Shortcuts
- **`X`** — Toggle X-ray filter
- **`H` / `Esc`** — Hide/show the bottom toolbar for clean screen recording

## How It Works
- Pure static frontend (`index.html`, `style.css`, `script.js`).
- Loads pretrained MediaPipe Face & Hand models (~12 MB total, cached by the browser after first launch) via `@mediapipe/tasks-vision`.
- Everything runs locally on your device—no video or image data ever leaves your browser.

---

## Author
Built for **Rijul Jain** · [Portfolio](https://rijul-jain.vercel.app)
