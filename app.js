/* ==========================================
   HAND MAGIC - Main Application
   ========================================== */

(function () {
  'use strict';

  /* ===== DOM References ===== */
  const loadingOverlay = document.getElementById('loading-overlay');
  const loadingStatus = document.getElementById('loading-status');
  const videoEl = document.getElementById('input-video');
  const cameraCanvas = document.getElementById('camera-canvas');
  const fxCanvas = document.getElementById('fx-canvas');
  const cameraCtx = cameraCanvas.getContext('2d');
  const fxCtx = fxCanvas.getContext('2d');

  const fpsCounter = document.getElementById('fps-counter');
  const handsDetected = document.getElementById('hands-detected');
  const gestureHint = document.getElementById('gesture-hint');

  const btnToggleCamera = document.getElementById('btn-toggle-camera');
  const btnFullscreen = document.getElementById('btn-fullscreen');
  const btnCollapsePanel = document.getElementById('btn-collapse-panel');
  const btnClear = document.getElementById('btn-clear');

  const effectGrid = document.getElementById('effect-grid');
  const colorPalette = document.getElementById('color-palette');
  const controlPanel = document.getElementById('control-panel');

  const sliderIntensity = document.getElementById('slider-intensity');
  const sliderTrail = document.getElementById('slider-trail');
  const sliderSize = document.getElementById('slider-size');

  /* ===== State ===== */
  const state = {
    effectMode: 'particles',
    palette: 'cosmic',
    intensity: 5,
    trailLength: 6,
    particleSize: 5,
    cameraVisible: true,
    panelCollapsed: false,
    handsPresent: false,
    handLostTimeout: null,
    lastLandmarks: null
  };

  /* ===== Systems ===== */
  const particleSystem = new ParticleSystem();
  let bgRenderer;

  /* ===== FPS Tracking ===== */
  let frameCount = 0;
  let lastFpsTime = performance.now();
  let currentFps = 0;

  function updateFps() {
    frameCount++;
    const now = performance.now();
    if (now - lastFpsTime >= 1000) {
      currentFps = frameCount;
      frameCount = 0;
      lastFpsTime = now;
      fpsCounter.textContent = `${currentFps} FPS`;
    }
  }

  /* ===== Canvas Sizing ===== */
  function resizeCanvases() {
    const container = document.getElementById('canvas-container');
    const w = container.clientWidth;
    const h = container.clientHeight;

    cameraCanvas.width = w;
    cameraCanvas.height = h;
    fxCanvas.width = w;
    fxCanvas.height = h;

    if (bgRenderer) {
      bgRenderer.resize(w, h);
    }
  }

  window.addEventListener('resize', resizeCanvases);

  /* ===== MediaPipe Hands Setup ===== */
  function initHands() {
    loadingStatus.textContent = 'Loading hand tracking model...';

    const hands = new Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
    });

    hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 1,
      minDetectionConfidence: 0.6,
      minTrackingConfidence: 0.5
    });

    hands.onResults(onHandResults);

    loadingStatus.textContent = 'Accessing camera...';

    const camera = new Camera(videoEl, {
      onFrame: async () => {
        await hands.send({ image: videoEl });
      },
      width: 1280,
      height: 720
    });

    camera.start().then(() => {
      loadingStatus.textContent = 'Ready!';
      setTimeout(() => {
        loadingOverlay.classList.add('hidden');
      }, 500);
    }).catch((err) => {
      loadingStatus.textContent = 'Camera access denied. Please allow camera permissions.';
      console.error('Camera error:', err);
    });
  }

  /* ===== Hand Results Callback ===== */
  function onHandResults(results) {
    const w = cameraCanvas.width;
    const h = cameraCanvas.height;

    // Draw camera feed (mirrored)
    cameraCtx.save();
    cameraCtx.clearRect(0, 0, w, h);
    cameraCtx.translate(w, 0);
    cameraCtx.scale(-1, 1);
    cameraCtx.drawImage(results.image, 0, 0, w, h);
    cameraCtx.restore();

    // Process hand landmarks
    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
      if (!state.handsPresent) {
        state.handsPresent = true;
        handsDetected.textContent = `${results.multiHandLandmarks.length} Hand${results.multiHandLandmarks.length > 1 ? 's' : ''}`;
        handsDetected.classList.add('active');
        gestureHint.classList.add('hidden');
      }

      if (state.handLostTimeout) {
        clearTimeout(state.handLostTimeout);
        state.handLostTimeout = null;
      }

      handsDetected.textContent = `${results.multiHandLandmarks.length} Hand${results.multiHandLandmarks.length > 1 ? 's' : ''}`;

      for (const landmarks of results.multiHandLandmarks) {
        // Mirror X coordinates to match the mirrored camera feed
        const mirroredLandmarks = landmarks.map(lm => ({
          x: 1 - lm.x,
          y: lm.y,
          z: lm.z
        }));

        state.lastLandmarks = mirroredLandmarks;

        // Apply current effect
        const settings = {
          palette: state.palette,
          intensity: state.intensity,
          trailLength: state.trailLength,
          particleSize: state.particleSize * 0.4
        };

        if (EffectRenderers[state.effectMode]) {
          EffectRenderers[state.effectMode](particleSystem, mirroredLandmarks, w, h, settings);
        }

        // Draw hand skeleton (subtle)
        if (state.cameraVisible) {
          drawHandSkeleton(fxCtx, mirroredLandmarks, w, h);
        }
      }
    } else {
      if (state.handsPresent && !state.handLostTimeout) {
        state.handLostTimeout = setTimeout(() => {
          state.handsPresent = false;
          handsDetected.textContent = 'No Hands';
          handsDetected.classList.remove('active');
          gestureHint.classList.remove('hidden');
          state.lastLandmarks = null;
        }, 1000);
      }
    }
  }

  /* ===== Draw Hand Skeleton ===== */
  function drawHandSkeleton(ctx, landmarks, w, h) {
    const connections = [
      [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
      [0, 5], [5, 6], [6, 7], [7, 8],       // Index
      [0, 9], [9, 10], [10, 11], [11, 12],   // Middle
      [0, 13], [13, 14], [14, 15], [15, 16], // Ring
      [0, 17], [17, 18], [18, 19], [19, 20], // Pinky
      [5, 9], [9, 13], [13, 17]              // Palm
    ];

    ctx.save();
    ctx.globalAlpha = 0.15;

    // Draw connections
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.4)';
    ctx.lineWidth = 1.5;
    for (const [a, b] of connections) {
      ctx.beginPath();
      ctx.moveTo(landmarks[a].x * w, landmarks[a].y * h);
      ctx.lineTo(landmarks[b].x * w, landmarks[b].y * h);
      ctx.stroke();
    }

    // Draw joints
    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      const isTip = FINGER_TIPS.includes(i);
      const radius = isTip ? 4 : 2;

      ctx.beginPath();
      ctx.arc(lm.x * w, lm.y * h, radius, 0, Math.PI * 2);
      ctx.fillStyle = isTip ? 'rgba(168, 85, 247, 0.6)' : 'rgba(255, 255, 255, 0.3)';
      ctx.fill();
    }

    ctx.restore();
  }

  /* ===== Animation Loop ===== */
  function animate() {
    requestAnimationFrame(animate);
    updateFps();

    const w = fxCanvas.width;
    const h = fxCanvas.height;

    // Background fade (creates trail effect)
    bgRenderer.render(state.effectMode, 0.08 + (1 - state.trailLength / 10) * 0.15);

    // Update and draw particles
    particleSystem.update();
    particleSystem.draw(fxCtx);
  }

  /* ===== UI Event Handlers ===== */

  // Effect mode buttons
  effectGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('.effect-btn');
    if (!btn) return;

    effectGrid.querySelectorAll('.effect-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.effectMode = btn.dataset.mode;

    // Auto-select matching color palette for some effects
    if (btn.dataset.mode === 'fire') {
      selectPalette('fire');
    } else if (btn.dataset.mode === 'lightning') {
      selectPalette('ice');
    }
  });

  // Color palette
  colorPalette.addEventListener('click', (e) => {
    const swatch = e.target.closest('.color-swatch');
    if (!swatch) return;
    selectPalette(swatch.dataset.palette);
  });

  function selectPalette(palette) {
    colorPalette.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('active'));
    const target = colorPalette.querySelector(`[data-palette="${palette}"]`);
    if (target) target.classList.add('active');
    state.palette = palette;
  }

  // Sliders
  sliderIntensity.addEventListener('input', (e) => {
    state.intensity = parseInt(e.target.value);
  });

  sliderTrail.addEventListener('input', (e) => {
    state.trailLength = parseInt(e.target.value);
  });

  sliderSize.addEventListener('input', (e) => {
    state.particleSize = parseInt(e.target.value);
  });

  // Toggle camera
  btnToggleCamera.addEventListener('click', () => {
    state.cameraVisible = !state.cameraVisible;
    if (state.cameraVisible) {
      cameraCanvas.classList.remove('hidden');
      cameraCanvas.classList.add('visible');
    } else {
      cameraCanvas.classList.remove('visible');
      cameraCanvas.classList.add('hidden');
    }
  });

  // Fullscreen
  btnFullscreen.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => { });
    } else {
      document.exitFullscreen();
    }
  });

  // Collapse panel
  btnCollapsePanel.addEventListener('click', () => {
    state.panelCollapsed = !state.panelCollapsed;
    controlPanel.classList.toggle('collapsed', state.panelCollapsed);
    btnCollapsePanel.textContent = state.panelCollapsed ? '▴' : '▾';
  });

  // Clear canvas
  btnClear.addEventListener('click', () => {
    particleSystem.clear();
    fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
  });

  /* ===== Keyboard Shortcuts ===== */
  document.addEventListener('keydown', (e) => {
    switch (e.key) {
      case '1': selectEffect('particles'); break;
      case '2': selectEffect('fire'); break;
      case '3': selectEffect('aurora'); break;
      case '4': selectEffect('lightning'); break;
      case '5': selectEffect('constellation'); break;
      case '6': selectEffect('neon'); break;
      case 'c': btnToggleCamera.click(); break;
      case 'f': btnFullscreen.click(); break;
      case ' ':
        e.preventDefault();
        btnClear.click();
        break;
    }
  });

  function selectEffect(mode) {
    const btn = effectGrid.querySelector(`[data-mode="${mode}"]`);
    if (btn) btn.click();
  }

  /* ===== Initialize ===== */
  function init() {
    resizeCanvases();
    bgRenderer = new BackgroundRenderer(fxCtx, fxCanvas.width, fxCanvas.height);
    initHands();
    animate();
  }

  // Start when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
