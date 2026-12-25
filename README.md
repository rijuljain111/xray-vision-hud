# X-Ray Vision HUD 3D

[![Live App](https://img.shields.io/badge/Live%20Demo-xray--vision--hud.vercel.app-f472b6?style=for-the-badge&logo=vercel&logoColor=white)](https://xray-vision-hud.vercel.app)

> **Live App:** [https://xray-vision-hud.vercel.app](https://xray-vision-hud.vercel.app)

Real-time **3D anatomical X-ray skull** & sculpted **skeletal hand bone** AR overlay running **100% in the browser** with **Three.js WebGL** and **Google MediaPipe** (`FaceLandmarker` & `HandLandmarker`)—no training, no giant datasets, and no API keys required.

## Features
- **3D Anatomical X-Ray Skull (`assets/skull.glb`):** High-detail 3D skull mesh with a custom **Fresnel X-ray GLSL shader** + subtle wireframe overlay, locked to MediaPipe's live head-pose matrix (`PITCH`, `ROLL`, `YAW`).
- **Sculpted 3D Hand Bones:** Tapered hourglass bone shafts (`LatheGeometry`) and rounded joints across all 21 hand landmarks (up to 2 hands) with live coordinate telemetry.
- **No-Camera 3D Preview:** Click **Preview 3D Skull Only** to inspect the glowing 3D skull right away, or use your **Live Webcam** / **Upload Photo or Video**.
- **3D X-Ray Tuning (`Tune`):** Switch phosphor themes (**Rose**, **Cyan**, **White**, **Green**) and adjust Glow Intensity, Skull Scale, and Skull Y Offset.
- **Recording & Clean Screen Capture:** Built-in **`REC`** button (composites webcam + 3D WebGL + HUD into a `.webm` download) and **`Hide` (`H`)** mode.

## Keyboard Shortcuts
- **`X`** — Toggle X-ray camera filter
- **`H` / `Esc`** — Hide/show the bottom toolbar for clean screen recording

## Tech & Size
- Static HTML/CSS/JS (`index.html`, `style.css`, `script.js`) + `assets/skull.glb` (`13.05 MB`).
- MediaPipe Face & Hand models (~12 MB) load once and are cached in the browser.

---

## Author
Built for **Rijul Jain** · [Portfolio](https://rijul-jain.vercel.app)
