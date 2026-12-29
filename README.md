# Virtual Surface Keyboard (Windows + Android XR)

Monorepo para un teclado virtual proyectado sobre una superficie plana (como un escritorio), controlado mediante seguimiento de manos por cámara tanto en **Windows** como en **Android XR**.

## Estructura del proyecto

```text
virtual-keyboard/
├── .gitignore
├── shared/
│   └── layouts/
│       └── keyboard-layouts.json   # Layouts compartidos: QWERTY US (por defecto) y QWERTY ES (Ñ)
├── windows-app/                    # Electron + React + TypeScript + MediaPipe Hand Landmarker
│   ├── electron/
│   │   ├── main.cjs                # Ventana Electron, permisos de cámara y Always-on-Top
│   │   ├── preload.cjs             # Puente IPC seguro
│   │   └── keyInjector.cjs         # Inyección nativa de teclas en Windows (SendInput Unicode/VK)
│   └── src/
│       ├── components/
│       │   ├── SurfaceProjectionView.tsx   # Proyección en perspectiva sobre la cámara frontal + calibración 4 esquinas
│       │   └── FlatKeyboardPreview.tsx     # Vista 2D sincronizada del teclado
│       ├── hooks/useHandTracker.ts         # MediaPipe Hand Landmarker (GPU/CPU)
│       └── utils/
│           ├── homography.ts               # Matriz de homografía 2D (superficie plana <-> cámara)
│           ├── keyboardGeometry.ts         # Geometría y hit-testing de teclas
│           ├── tapDetector.ts              # Detección de pulsaciones (Desk Tap / Dwell / Pinch)
│           └── sound.ts                    # Feedback sonoro sintetizado (Web Audio)
└── android-xr/                     # Kotlin + Jetpack Compose for XR + ARCore
    └── app/src/main/java/com/virtualkeyboard/xr/
        ├── MainActivity.kt                 # Subspace + SpatialPanel movible (con fallback 2D)
        ├── model/KeyboardModels.kt         # Carga shared/layouts/keyboard-layouts.json
        ├── xr/SurfaceHandController.kt     # Detección de planos horizontales y toque de dedos 3D
        └── ui/VirtualKeyboardPanel.kt      # UI Compose del teclado espacial
```

## Cómo funciona en cada plataforma

### 1. Windows (`windows-app/`)
Al usar la cámara frontal de la laptop:
- **Proyección visual en perspectiva sobre la cámara**: Dibuja el teclado virtual en perspectiva real (mediante homografía 2D) sobre la vista de la cámara para que veas exactamente dónde colocar los dedos sobre tu escritorio.
- **Calibración de 4 esquinas (`Calibrate Surface`)**: Arrastra las esquinas `TL`, `TR`, `BR`, `BL` para adaptar la proyección al ángulo real de tu cámara y tu mesa.
- **3 modos de detección**:
  - `Desk Tap` (por defecto): detecta el golpe/desaceleración del dedo al tocar la mesa.
  - `Dwell`: mantén el dedo sobre una tecla unos milisegundos (muy fiable si el ángulo de cámara es muy plano).
  - `Pinch`: pellizco pulgar-índice sobre la tecla.
- **Salida de texto**:
  - Área de texto integrada con botón de copiar.
  - **Inyección de teclas al sistema Windows** (en modo Electron): activa *Inject keystrokes into Windows* + *Always on top window* para escribir directamente en Notepad, Word o el navegador usando `SendInput` nativo (soporta Unicode completo, incluyendo `ñ`, `Ñ`, `¿`, `¡`).
- **Idiomas**: QWERTY Inglés (US) por defecto, con cambio en un clic a QWERTY Español (ES con `Ñ`).

#### Ejecutar en Windows
```powershell
cd windows-app
npm install

# Modo navegador rápido (solo área de texto integrada)
npm run dev

# Modo app de escritorio Electron (incluye inyección de teclas a Windows y Always-on-Top)
npm run electron:dev
```

### 2. Android XR (`android-xr/`)
Pensada para lentes con Android XR:
- Renderiza el teclado dentro de un `SpatialPanel` movible (`SubspaceModifier.movable(enabled = true)`) para que el usuario pueda colocarlo/proyectarlo directamente sobre un escritorio o superficie plana.
- Usa **ARCore for Jetpack XR** (`Plane` horizontal + `Hand` tracking de `INDEX_TIP` y `MIDDLE_TIP`) para proyectar la posición 3D de los dedos sobre el plano del teclado y disparar teclas al tocar la superficie física.
- Comparte exactamente el mismo archivo `shared/layouts/keyboard-layouts.json` (incluido como asset desde `app/build.gradle.kts`).
- Incluye fallback 2D automático si se abre en un emulador o dispositivo Android estándar sin capacidades espaciales.

#### Abrir y compilar en Android Studio
1. Abre la carpeta `android-xr/` en **Android Studio** (Meerkat o superior con soporte para Android XR Emulator).
2. Sincroniza Gradle y ejecuta el módulo `:app` en un emulador **Android XR** o lentes compatibles.
