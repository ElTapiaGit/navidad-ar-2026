<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Loader2,
  RotateCcw,
  Shuffle,
  SwitchCamera,
  TreePine,
  Users,
} from 'lucide-vue-next'
import type { AccessoryType, CameraFacingMode, CapturedPhoto } from '../types/ar'
import { loadChristmasAssets, type ChristmasAssets } from '../utils/assets'
import { StableFaceAccessoryAssigner } from '../utils/accessoryAssigner'
import { requestCameraStream, stopAllCameraTracks, stopMediaStream } from '../utils/camera'
import {
  computeVideoProjection,
  drawCornerTree,
  drawFaceAccessory2D,
  extractFacePose,
  SnowOverlaySystem,
  type SmoothedFacePose,
} from '../utils/canvasRenderer'
import { captureChristmasPhoto } from '../utils/photoCapture'

const props = withDefaults(
  defineProps<{
    paused?: boolean
  }>(),
  {
    paused: false,
  }
)

const emit = defineEmits<{
  (e: 'back'): void
  (e: 'capture', photo: CapturedPhoto): void
}>()

const MAX_FACES = 4
const WASM_CDN_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
const MODEL_ASSET_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task'

const facingMode = ref<CameraFacingMode>('user')
const showTree = ref(true)
const isLoading = ref(true)
const loadingStatus = ref('Preparando cámara navideña...')
const errorMessage = ref<string | null>(null)
const detectedFacesCount = ref(0)
const isCapturing = ref(false)
const showFlash = ref(false)
const isSwitchingCamera = ref(false)
const reshufflePulse = ref(false)

const isMirrored = computed(() => facingMode.value === 'user')

const viewportWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 390)
const viewportHeight = ref(typeof window !== 'undefined' ? window.innerHeight : 844)
const streamAspect = ref(16 / 9)
const isLandscape = computed(() => viewportWidth.value > viewportHeight.value)

const stageStyle = computed(() => {
  if (!isLandscape.value) {
    return { width: '100%', height: '100%' }
  }
  const rawAspect = streamAspect.value >= 1 ? streamAspect.value : 1 / Math.max(streamAspect.value, 0.01)
  const targetAspect = Math.min(16 / 9, Math.max(4 / 3, rawAspect))
  const vw = Math.max(viewportWidth.value, 1)
  const vh = Math.max(viewportHeight.value, 1)

  if (vw / vh >= targetAspect) {
    return {
      width: `${Math.round(vh * targetAspect)}px`,
      height: '100%',
    }
  }
  return {
    width: '100%',
    height: `${Math.round(vw / targetAspect)}px`,
  }
})

const viewportRef = ref<HTMLElement | null>(null)
const stageRef = ref<HTMLDivElement | null>(null)
const videoRef = ref<HTMLVideoElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)

// Runtime state
let faceLandmarker: FaceLandmarker | null = null
let activeStream: MediaStream | null = null
let assets: ChristmasAssets | null = null
let resizeObserver: ResizeObserver | null = null
let rafId: number | null = null
let pausedAtMs: number | null = null
let lastVideoTime = -1
let lastFrameMs = 0
let startFrameMs = 0
let viewWidth = 0
let viewHeight = 0
let isUnmounted = false

const assigner = new StableFaceAccessoryAssigner()
const poseByTrackId = new Map<number, SmoothedFacePose>()
const snow = new SnowOverlaySystem(58)

let latestFaces: Array<{
  trackId: number
  accessory: AccessoryType
  pose: SmoothedFacePose
}> = []

function updateViewportMetrics(): void {
  const vp = viewportRef.value
  if (vp) {
    const rect = vp.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      viewportWidth.value = Math.round(rect.width)
      viewportHeight.value = Math.round(rect.height)
    }
  } else if (typeof window !== 'undefined') {
    viewportWidth.value = window.innerWidth
    viewportHeight.value = window.innerHeight
  }
  nextTick(() => syncCanvasSize())
}

function handleVideoResize(): void {
  const videoEl = videoRef.value
  if (videoEl && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
    streamAspect.value = videoEl.videoWidth / videoEl.videoHeight
  }
  nextTick(() => syncCanvasSize())
}

function syncCanvasSize(): void {
  const container = stageRef.value ?? viewportRef.value
  const canvas = canvasRef.value
  if (!container || !canvas) return

  const rect = container.getBoundingClientRect()
  const w = Math.max(Math.round(rect.width), 1)
  const h = Math.max(Math.round(rect.height), 1)
  const dpr = Math.min(window.devicePixelRatio || 1, 2)

  if (viewWidth !== w || viewHeight !== h) {
    poseByTrackId.clear()
  }

  viewWidth = w
  viewHeight = h

  const targetPixelW = Math.round(w * dpr)
  const targetPixelH = Math.round(h * dpr)
  if (canvas.width !== targetPixelW || canvas.height !== targetPixelH) {
    canvas.width = targetPixelW
    canvas.height = targetPixelH
  }

  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  snow.resize(w, h)
}

async function initFaceLandmarker(): Promise<void> {
  if (faceLandmarker) return
  loadingStatus.value = 'Cargando detector facial...'
  const vision = await FilesetResolver.forVisionTasks(WASM_CDN_URL)

  try {
    faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: MODEL_ASSET_URL,
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numFaces: MAX_FACES,
      minFaceDetectionConfidence: 0.45,
      minFacePresenceConfidence: 0.45,
      minTrackingConfidence: 0.45,
    })
  } catch {
    faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: MODEL_ASSET_URL,
        delegate: 'CPU',
      },
      runningMode: 'VIDEO',
      numFaces: MAX_FACES,
      minFaceDetectionConfidence: 0.45,
      minFacePresenceConfidence: 0.45,
      minTrackingConfidence: 0.45,
    })
  }
}

async function startCamera(targetFacing: CameraFacingMode): Promise<void> {
  stopMediaStream(activeStream)
  activeStream = null

  if (videoRef.value) {
    const existing = videoRef.value.srcObject
    if (existing instanceof MediaStream) {
      stopMediaStream(existing)
    }
    videoRef.value.pause()
    videoRef.value.srcObject = null
  }

  loadingStatus.value =
    targetFacing === 'user' ? 'Activando cámara frontal...' : 'Activando cámara trasera...'

  const stream = await requestCameraStream(targetFacing)
  if (isUnmounted) {
    stopMediaStream(stream)
    return
  }

  activeStream = stream
  const videoEl = videoRef.value
  if (!videoEl) {
    stopMediaStream(stream)
    throw new Error('Elemento de video no disponible.')
  }

  videoEl.srcObject = stream
  await videoEl.play()
  lastVideoTime = -1
  handleVideoResize()
}

function pauseLoop(): void {
  if (pausedAtMs === null) {
    pausedAtMs = performance.now()
  }
  if (rafId !== null) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
}

function resumeLoop(): void {
  if (isUnmounted || isLoading.value || props.paused || isCapturing.value) return
  if (pausedAtMs !== null) {
    assigner.shiftTimestamps(performance.now() - pausedAtMs)
    pausedAtMs = null
  }
  if (rafId === null) {
    lastFrameMs = 0
    rafId = requestAnimationFrame(renderFrame)
  }
}

function renderFrame(nowMs: number): void {
  if (isUnmounted || props.paused || isCapturing.value) {
    rafId = null
    return
  }
  rafId = requestAnimationFrame(renderFrame)

  if (startFrameMs === 0) {
    startFrameMs = nowMs
    lastFrameMs = nowMs
  }
  if (lastFrameMs === 0) {
    lastFrameMs = nowMs
  }
  const dtSeconds = (nowMs - lastFrameMs) / 1000
  const elapsedSeconds = (nowMs - startFrameMs) / 1000
  lastFrameMs = nowMs

  const canvas = canvasRef.value
  const videoEl = videoRef.value
  if (!canvas || !assets) return

  if (viewWidth <= 0 || viewHeight <= 0) {
    syncCanvasSize()
  }

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  // Detect faces whenever a fresh video frame arrives
  if (
    faceLandmarker &&
    videoEl &&
    videoEl.readyState >= 2 &&
    videoEl.videoWidth > 0 &&
    videoEl.videoHeight > 0 &&
    videoEl.currentTime !== lastVideoTime
  ) {
    lastVideoTime = videoEl.currentTime
    const result = faceLandmarker.detectForVideo(videoEl, nowMs)
    const faces = result.faceLandmarks ?? []
    const mirror = isMirrored.value

    const metrics = computeVideoProjection(
      videoEl.videoWidth,
      videoEl.videoHeight,
      viewWidth,
      viewHeight,
      mirror
    )

    const detections = faces.map((landmarks, idx) => {
      const leftTemple = landmarks[234]
      const rightTemple = landmarks[454]
      const cxRaw = (leftTemple.x + rightTemple.x) * 0.5
      const cyRaw = (leftTemple.y + rightTemple.y) * 0.5
      return {
        index: idx,
        cx: mirror ? 1 - cxRaw : cxRaw,
        cy: cyRaw,
      }
    })

    const assignments = assigner.update(detections, nowMs)
    detectedFacesCount.value = faces.length

    const activeIds = new Set<number>()
    const nextFaces: typeof latestFaces = []

    faces.forEach((landmarks, idx) => {
      const assignment = assignments.get(idx)
      if (!assignment) return
      activeIds.add(assignment.id)

      const previousPose = poseByTrackId.get(assignment.id)
      const pose = extractFacePose(landmarks, metrics, previousPose)
      poseByTrackId.set(assignment.id, pose)

      nextFaces.push({
        trackId: assignment.id,
        accessory: assignment.accessory,
        pose,
      })
    })

    // Prune smoothed poses for tracks that left the frame
    for (const trackId of poseByTrackId.keys()) {
      if (!activeIds.has(trackId)) {
        poseByTrackId.delete(trackId)
      }
    }

    latestFaces = nextFaces
  }

  // Clear transparent 2D overlay
  ctx.clearRect(0, 0, viewWidth, viewHeight)

  // 1. Subtle falling snow particles
  snow.updateAndDraw(ctx, dtSeconds, elapsedSeconds)

  // 2. PNG accessories anchored per detected face
  for (let i = 0; i < latestFaces.length; i++) {
    const face = latestFaces[i]
    drawFaceAccessory2D(ctx, face.accessory, face.pose, assets)
  }

  // 3. Optional corner Christmas tree seated discreetly above bottom controls/banner
  if (showTree.value) {
    const bottomOffset = isLandscape.value
      ? Math.max(viewHeight * 0.095, 36)
      : Math.max(viewHeight * 0.115, 108)
    drawCornerTree(ctx, assets.tree, viewWidth, viewHeight, bottomOffset)
  }
}

async function initializeCamera(): Promise<void> {
  isLoading.value = true
  errorMessage.value = null

  try {
    updateViewportMetrics()
    const [loadedAssets] = await Promise.all([
      loadChristmasAssets(),
      initFaceLandmarker(),
      startCamera(facingMode.value),
    ])
    if (isUnmounted) return

    assets = loadedAssets
    isLoading.value = false

    window.addEventListener('resize', updateViewportMetrics)
    window.addEventListener('orientationchange', updateViewportMetrics)

    const videoEl = videoRef.value
    if (videoEl) {
      videoEl.addEventListener('resize', handleVideoResize)
      videoEl.addEventListener('loadedmetadata', handleVideoResize)
    }

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        updateViewportMetrics()
      })
      if (viewportRef.value) resizeObserver.observe(viewportRef.value)
      if (stageRef.value) resizeObserver.observe(stageRef.value)
    }

    if (rafId === null && !props.paused) {
      startFrameMs = 0
      lastFrameMs = 0
      pausedAtMs = null
      rafId = requestAnimationFrame(renderFrame)
    }
  } catch (err) {
    if (isUnmounted) return
    isLoading.value = false
    errorMessage.value =
      err instanceof Error
        ? err.message
        : 'No se pudo iniciar la cámara. Verifica los permisos del navegador.'
  }
}

async function handleSwitchCamera(): Promise<void> {
  if (isSwitchingCamera.value || isLoading.value) return
  isSwitchingCamera.value = true
  errorMessage.value = null

  const nextFacing: CameraFacingMode =
    facingMode.value === 'user' ? 'environment' : 'user'

  try {
    assigner.reset()
    poseByTrackId.clear()
    latestFaces = []
    detectedFacesCount.value = 0

    facingMode.value = nextFacing
    await startCamera(nextFacing)
  } catch (err) {
    errorMessage.value =
      err instanceof Error
        ? err.message
        : 'No se pudo cambiar de cámara en este dispositivo.'
  } finally {
    isSwitchingCamera.value = false
  }
}

function handleReshuffle(): void {
  assigner.reshuffle(performance.now())
  reshufflePulse.value = true
  window.setTimeout(() => {
    reshufflePulse.value = false
  }, 300)
}

function handleToggleTree(): void {
  showTree.value = !showTree.value
}

async function handleCapture(): Promise<void> {
  if (isCapturing.value || isLoading.value) return
  isCapturing.value = true
  pauseLoop()

  showFlash.value = true
  window.setTimeout(() => {
    showFlash.value = false
  }, 150)

  let capturedOk = false

  try {
    // Yield a frame so the browser paints the flash and spinner before compositing
    await nextTick()
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    })
    if (isUnmounted) return

    const photo = await captureChristmasPhoto({
      video: videoRef.value,
      overlayCanvas: canvasRef.value,
      mirrorVideo: isMirrored.value,
    })
    capturedOk = true
    emit('capture', photo)
  } catch (err) {
    errorMessage.value =
      err instanceof Error ? err.message : 'No se pudo capturar la fotografía.'
  } finally {
    isCapturing.value = false
    if (!capturedOk && !props.paused && !isUnmounted) {
      resumeLoop()
    }
  }
}

watch(
  () => props.paused,
  (isPaused) => {
    if (isPaused) {
      pauseLoop()
    } else {
      resumeLoop()
    }
  }
)

function cleanupAll(): void {
  if (rafId !== null) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
  pausedAtMs = null
  window.removeEventListener('resize', updateViewportMetrics)
  window.removeEventListener('orientationchange', updateViewportMetrics)

  if (videoRef.value) {
    videoRef.value.removeEventListener('resize', handleVideoResize)
    videoRef.value.removeEventListener('loadedmetadata', handleVideoResize)
  }

  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }

  if (faceLandmarker) {
    try {
      faceLandmarker.close()
    } catch {
      // Ignore cleanup errors
    }
    faceLandmarker = null
  }

  stopMediaStream(activeStream)
  activeStream = null
  stopAllCameraTracks(document)

  assigner.reset()
  poseByTrackId.clear()
  latestFaces = []
}

function handleBack(): void {
  cleanupAll()
  emit('back')
}

onMounted(() => {
  initializeCamera()
})

onBeforeUnmount(() => {
  isUnmounted = true
  cleanupAll()
})
</script>

<template>
  <section
    ref="viewportRef"
    class="ar-viewport flex select-none items-center justify-center bg-slate-950"
  >
    <!-- Camera photographic stage (full-screen in portrait; natural 4:3–16:9 centered in landscape) -->
    <div
      ref="stageRef"
      :style="stageStyle"
      class="relative max-h-full max-w-full overflow-hidden bg-slate-950"
    >
      <!-- Live camera video (object-cover prevents aspect-ratio distortion) -->
      <video
        ref="videoRef"
        playsinline
        autoplay
        muted
        class="absolute inset-0 h-full w-full object-cover transition-transform duration-150"
        :class="isMirrored ? '-scale-x-100' : ''"
      />

      <!-- Synchronized 2D Canvas overlay (never CSS-mirrored so "EL GRINCH" stays readable) -->
      <canvas
        ref="canvasRef"
        class="pointer-events-none absolute inset-0 h-full w-full"
      />

      <!-- Brief shutter flash overlay -->
      <div
        aria-hidden="true"
        class="pointer-events-none absolute inset-0 z-[25] bg-white transition-opacity duration-150"
        :class="showFlash ? 'opacity-75' : 'opacity-0'"
      />
    </div>

    <!-- PORTRAIT Top floating controls (unchanged) -->
    <header
      v-if="!isLandscape"
      class="safe-top pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-4"
    >
      <button
        type="button"
        class="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/75 bg-white/90 px-3.5 py-2 text-sm font-semibold text-slate-900 shadow-lg backdrop-blur-md transition active:scale-95"
        @click="handleBack"
      >
        <ArrowLeft class="h-4 w-4 text-slate-800" />
        <span>Inicio</span>
      </button>

      <!-- Live detected faces badge -->
      <div
        v-if="!isLoading && !errorMessage"
        class="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/75 bg-white/90 px-3.5 py-2 text-xs font-semibold text-slate-900 shadow-lg backdrop-blur-md"
      >
        <Users class="h-3.5 w-3.5 text-pine-700" />
        <span v-if="detectedFacesCount === 0">Buscando rostros</span>
        <span v-else-if="detectedFacesCount === 1">1 rostro</span>
        <span v-else>{{ detectedFacesCount }} rostros &middot; 1 Grinch</span>
      </div>

      <!-- Camera flip button -->
      <button
        type="button"
        :disabled="isSwitchingCamera || isLoading"
        aria-label="Cambiar cámara frontal o trasera"
        class="pointer-events-auto inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/75 bg-white/90 text-slate-900 shadow-lg backdrop-blur-md transition active:scale-95 disabled:opacity-50"
        @click="handleSwitchCamera"
      >
        <SwitchCamera class="h-5 w-5" />
      </button>
    </header>

    <!-- LANDSCAPE Left-side floating header (safe-area aware, leaves frame clear) -->
    <div
      v-else
      class="safe-left pointer-events-none absolute left-0 top-3 z-20 flex flex-col items-start gap-2"
    >
      <button
        type="button"
        class="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/75 bg-white/90 px-3 py-1.5 text-xs font-semibold text-slate-900 shadow-lg backdrop-blur-md transition active:scale-95"
        @click="handleBack"
      >
        <ArrowLeft class="h-4 w-4 text-slate-800" />
        <span>Inicio</span>
      </button>

      <div
        v-if="!isLoading && !errorMessage"
        class="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/75 bg-white/90 px-3 py-1.5 text-[11px] font-semibold text-slate-900 shadow-lg backdrop-blur-md"
      >
        <Users class="h-3.5 w-3.5 text-pine-700" />
        <span v-if="detectedFacesCount === 0">Buscando</span>
        <span v-else-if="detectedFacesCount === 1">1 rostro</span>
        <span v-else>{{ detectedFacesCount }} &middot; 1 Grinch</span>
      </div>
    </div>

    <!-- Loading overlay -->
    <div
      v-if="isLoading"
      class="absolute inset-0 z-30 flex items-center justify-center bg-slate-900/55 px-6 backdrop-blur-sm"
    >
      <div class="w-full max-w-xs rounded-3xl border border-white/70 bg-white/95 p-6 text-center shadow-2xl">
        <Loader2 class="mx-auto h-8 w-8 animate-spin text-pine-700" />
        <p class="mt-3 text-base font-semibold text-slate-900">Cámara Navideña</p>
        <p class="mt-1 text-xs leading-relaxed text-slate-600">{{ loadingStatus }}</p>
      </div>
    </div>

    <!-- Error state -->
    <div
      v-if="errorMessage && !isLoading"
      class="absolute inset-0 z-30 flex items-center justify-center bg-slate-900/60 px-6 backdrop-blur-sm"
    >
      <div class="w-full max-w-sm rounded-3xl border border-white/70 bg-white p-6 text-center shadow-2xl">
        <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-crimson-50 text-crimson-600">
          <AlertCircle class="h-6 w-6" />
        </div>
        <h2 class="mt-3 text-base font-bold text-slate-900">No se pudo activar la cámara</h2>
        <p class="mt-1.5 text-sm leading-relaxed text-slate-600">{{ errorMessage }}</p>
        <button
          type="button"
          class="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-pine-700 px-4 py-3 text-sm font-semibold text-white transition active:scale-[0.98]"
          @click="initializeCamera"
        >
          <RotateCcw class="h-4 w-4" />
          <span>Reintentar</span>
        </button>
      </div>
    </div>

    <!-- PORTRAIT Bottom floating controls (unchanged) -->
    <footer
      v-if="!isLandscape && !isLoading && !errorMessage"
      class="safe-bottom pointer-events-none absolute inset-x-0 bottom-0 z-20 px-4"
    >
      <div class="mx-auto grid max-w-md grid-cols-3 items-center">
        <!-- Re-sortear button -->
        <div class="pointer-events-auto flex justify-start">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-full border border-white/75 bg-white/90 px-3.5 py-2.5 text-xs font-semibold text-slate-900 shadow-lg backdrop-blur-md transition active:scale-95"
            :class="reshufflePulse ? 'scale-105 bg-pine-50 text-pine-900' : ''"
            @click="handleReshuffle"
          >
            <Shuffle class="h-4 w-4 text-crimson-600" />
            <span>Re-sortear</span>
          </button>
        </div>

        <!-- Circular shutter button -->
        <div class="pointer-events-auto relative flex flex-col items-center justify-center">
          <span
            v-if="isCapturing"
            class="pointer-events-none absolute -top-10 whitespace-nowrap rounded-full border border-white/75 bg-white/95 px-3 py-1 text-[11px] font-semibold text-slate-900 shadow-md backdrop-blur-md"
          >
            Preparando foto...
          </span>
          <button
            type="button"
            :disabled="isCapturing"
            aria-label="Tomar foto navideña"
            class="group relative flex h-[74px] w-[74px] items-center justify-center rounded-full border-[4px] border-white bg-white/30 shadow-xl backdrop-blur-sm transition active:scale-90"
            @click="handleCapture"
          >
            <span class="flex h-[58px] w-[58px] items-center justify-center rounded-full bg-white text-slate-900 shadow-inner transition group-active:scale-95">
              <Loader2 v-if="isCapturing" class="h-6 w-6 animate-spin text-pine-800" />
              <Camera v-else class="h-6 w-6 text-pine-800" />
            </span>
          </button>
        </div>

        <!-- Corner tree toggle button -->
        <div class="pointer-events-auto flex justify-end">
          <button
            type="button"
            :aria-pressed="showTree"
            class="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2.5 text-xs font-semibold shadow-lg backdrop-blur-md transition active:scale-95"
            :class="
              showTree
                ? 'border-pine-600/40 bg-pine-700/95 text-white'
                : 'border-white/75 bg-white/90 text-slate-700'
            "
            @click="handleToggleTree"
          >
            <TreePine class="h-4 w-4" :class="showTree ? 'text-white' : 'text-pine-700'" />
            <span>Árbol</span>
          </button>
        </div>
      </div>
    </footer>

    <!-- LANDSCAPE Right-side vertical control rail (safe-area aware) -->
    <aside
      v-if="isLandscape && !isLoading && !errorMessage"
      class="safe-right pointer-events-none absolute inset-y-0 right-0 z-20 flex flex-col items-center justify-center gap-2.5 py-3"
    >
      <!-- Camera flip -->
      <button
        type="button"
        :disabled="isSwitchingCamera || isLoading"
        aria-label="Cambiar cámara frontal o trasera"
        class="pointer-events-auto inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/75 bg-white/90 text-slate-900 shadow-lg backdrop-blur-md transition active:scale-95 disabled:opacity-50"
        @click="handleSwitchCamera"
      >
        <SwitchCamera class="h-5 w-5" />
      </button>

      <!-- Re-sortear -->
      <button
        type="button"
        aria-label="Re-sortear gorros"
        class="pointer-events-auto inline-flex items-center gap-1 rounded-full border border-white/75 bg-white/90 px-3 py-2 text-[11px] font-semibold text-slate-900 shadow-lg backdrop-blur-md transition active:scale-95"
        :class="reshufflePulse ? 'scale-105 bg-pine-50 text-pine-900' : ''"
        @click="handleReshuffle"
      >
        <Shuffle class="h-3.5 w-3.5 text-crimson-600" />
        <span>Sortear</span>
      </button>

      <!-- Circular shutter button -->
      <div class="pointer-events-auto relative flex items-center justify-center">
        <span
          v-if="isCapturing"
          class="pointer-events-none absolute right-full mr-3 whitespace-nowrap rounded-full border border-white/75 bg-white/95 px-3 py-1 text-[11px] font-semibold text-slate-900 shadow-md backdrop-blur-md"
        >
          Preparando foto...
        </span>
        <button
          type="button"
          :disabled="isCapturing"
          aria-label="Tomar foto navideña"
          class="group relative flex h-[68px] w-[68px] items-center justify-center rounded-full border-[4px] border-white bg-white/30 shadow-xl backdrop-blur-sm transition active:scale-90"
          @click="handleCapture"
        >
          <span class="flex h-[52px] w-[52px] items-center justify-center rounded-full bg-white text-slate-900 shadow-inner transition group-active:scale-95">
            <Loader2 v-if="isCapturing" class="h-6 w-6 animate-spin text-pine-800" />
            <Camera v-else class="h-6 w-6 text-pine-800" />
          </span>
        </button>
      </div>

      <!-- Corner tree toggle -->
      <button
        type="button"
        :aria-pressed="showTree"
        class="pointer-events-auto inline-flex items-center gap-1 rounded-full border px-3 py-2 text-[11px] font-semibold shadow-lg backdrop-blur-md transition active:scale-95"
        :class="
          showTree
            ? 'border-pine-600/40 bg-pine-700/95 text-white'
            : 'border-white/75 bg-white/90 text-slate-700'
        "
        @click="handleToggleTree"
      >
        <TreePine class="h-3.5 w-3.5" :class="showTree ? 'text-white' : 'text-pine-700'" />
        <span>Árbol</span>
      </button>
    </aside>
  </section>
</template>
