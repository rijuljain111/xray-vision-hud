# X-Ray Vision HUD 3D

[![Live App](https://img.shields.io/badge/Live%20Demo-xray--vision--hud.vercel.app-f472b6?style=for-the-badge&logo=vercel&logoColor=white)](https://xray-vision-hud.vercel.app)

> **Live App:** [https://xray-vision-hud.vercel.app](https://xray-vision-hud.vercel.app)

Real-time **full upper-body 3D X-ray skeleton** & **finger-frame X-ray window scanner** running **100% in the browser** with **Three.js WebGL** and **Google MediaPipe** (`FaceLandmarker`, `HandLandmarker` & `PoseLandmarker`)—no training, no giant datasets, and no API keys required.

## Features
- **Finger-Frame X-Ray Window (`Frame` / `F` key):** Bring **both thumbs & index fingers** together to create a live rectangular scanner box—only inside that box is your X-ray filter & 3D skeleton revealed (clipped in real time via WebGL `setScissor`). Outside the box stays your normal camera!
- **Full Upper-Body 3D Skeleton (`Torso/Arms`):** MediaPipe `PoseLandmarker` tracks shoulders, elbows, wrists, and hips to render **clavicles (collarbones), sternum, stacked spine vertebrae, curved 3D ribcage arches, humerus upper arms, and double forearm bones (radius + ulna)**.
- **Bold 3D Hand Bones (`Hands`):** Thick glowing hourglass phalanges, metacarpals, rounded joints, and carpal wrist cluster across all 21 hand keypoints (up to 2 hands).
- **3D Anatomical X-Ray Skull (`assets/skull.glb`):** High-detail 3D skull with custom **Fresnel X-ray GLSL shader** + subtle wireframe overlay, locked to head pose (`PITCH`, `ROLL`, `YAW`).
- **3D Tuning (`Tune`):** Switch phosphor themes (**Rose**, **Cyan**, **White**, **Green**), **Glow Intensity**, **Bone Thickness**, **Skull Scale**, and **Skull Y Offset**.
- **Built-in Recorder (`REC`):** Composites webcam + 3D WebGL + HUD into a downloadable `.webm` clip.

## Keyboard Shortcuts
- **`F`** — Toggle 2-hand **Frame** X-ray window mode
- **`X`** — Toggle X-ray camera filter
- **`H` / `Esc`** — Hide/show the bottom toolbar for clean screen recording

---

## Author
Built for **Rijul Jain** · [Portfolio](https://rijul-jain.vercel.app)
