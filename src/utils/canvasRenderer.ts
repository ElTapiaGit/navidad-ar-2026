import type { NormalizedLandmark } from '@mediapipe/tasks-vision'
import type { AccessoryType } from '../types/ar'
import { isImageReady, type ChristmasAssets } from './assets'

export interface Point2D {
  x: number
  y: number
}

export interface VideoProjectionMetrics {
  renderW: number
  renderH: number
  offsetX: number
  offsetY: number
  mirror: boolean
}

export interface SmoothedFacePose {
  forehead: Point2D
  brows: Point2D
  nose: Point2D
  center: Point2D
  faceWidth: number
  angle: number
  oval: Point2D[]
}

/**
 * MediaPipe Face Mesh canonical outer face oval landmark indices.
 */
const FACE_OVAL_INDICES = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377,
  152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
] as const

export function computeVideoProjection(
  videoW: number,
  videoH: number,
  viewW: number,
  viewH: number,
  mirror: boolean
): VideoProjectionMetrics {
  const videoAspect = videoW / Math.max(videoH, 1)
  const viewAspect = viewW / Math.max(viewH, 1)

  let renderW = viewW
  let renderH = viewH
  let offsetX = 0
  let offsetY = 0

  if (videoAspect > viewAspect) {
    renderH = viewH
    renderW = viewH * videoAspect
    offsetX = (renderW - viewW) / 2
  } else {
    renderW = viewW
    renderH = viewW / videoAspect
    offsetY = (renderH - viewH) / 2
  }

  return { renderW, renderH, offsetX, offsetY, mirror }
}

export function projectLandmark(
  lm: NormalizedLandmark,
  metrics: VideoProjectionMetrics
): Point2D {
  const nx = metrics.mirror ? 1 - lm.x : lm.x
  return {
    x: nx * metrics.renderW - metrics.offsetX,
    y: lm.y * metrics.renderH - metrics.offsetY,
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a
  while (diff > Math.PI) diff -= Math.PI * 2
  while (diff < -Math.PI) diff += Math.PI * 2
  return a + diff * t
}

function lerpPoint(a: Point2D, b: Point2D, t: number): Point2D {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
  }
}

/**
 * Extracts key face pose geometry from MediaPipe landmarks:
 * - Forehead: landmark 10
 * - Nose tip: landmark 1
 * - Eye roll angle: landmarks 33 (right eye outer) & 263 (left eye outer)
 * - Face width: landmarks 234 (left temple) to 454 (right temple)
 * - Eyebrow center: landmark 9 (glabella)
 */
export function extractFacePose(
  landmarks: NormalizedLandmark[],
  metrics: VideoProjectionMetrics,
  previous?: SmoothedFacePose
): SmoothedFacePose {
  const pForehead = projectLandmark(landmarks[10], metrics)
  const pNose = projectLandmark(landmarks[1], metrics)
  const pBrows = projectLandmark(landmarks[9], metrics)
  const pEye33 = projectLandmark(landmarks[33], metrics)
  const pEye263 = projectLandmark(landmarks[263], metrics)
  const pTemple234 = projectLandmark(landmarks[234], metrics)
  const pTemple454 = projectLandmark(landmarks[454], metrics)
  const pChin = projectLandmark(landmarks[152], metrics)

  // Ensure screen-left eye -> screen-right eye ordering in both mirrored and normal views
  const leftScreenEye = metrics.mirror ? pEye263 : pEye33
  const rightScreenEye = metrics.mirror ? pEye33 : pEye263
  const angle = Math.atan2(
    rightScreenEye.y - leftScreenEye.y,
    rightScreenEye.x - leftScreenEye.x
  )

  const templeWidth = Math.hypot(
    pTemple454.x - pTemple234.x,
    pTemple454.y - pTemple234.y
  )
  const faceHeight = Math.hypot(pChin.x - pForehead.x, pChin.y - pForehead.y)
  // Keep accessories proportional even if the person turns slightly in profile
  const faceWidth = Math.max(templeWidth, faceHeight * 0.64)

  const center: Point2D = {
    x: (pTemple234.x + pTemple454.x) * 0.5,
    y: (pForehead.y + pChin.y) * 0.5,
  }

  const oval = FACE_OVAL_INDICES.map((idx) => projectLandmark(landmarks[idx], metrics))

  if (!previous) {
    return {
      forehead: pForehead,
      brows: pBrows,
      nose: pNose,
      center,
      faceWidth,
      angle,
      oval,
    }
  }

  const smooth = 0.45
  return {
    forehead: lerpPoint(previous.forehead, pForehead, smooth),
    brows: lerpPoint(previous.brows, pBrows, smooth),
    nose: lerpPoint(previous.nose, pNose, smooth),
    center: lerpPoint(previous.center, center, smooth),
    faceWidth: lerp(previous.faceWidth, faceWidth, smooth),
    angle: lerpAngle(previous.angle, angle, smooth),
    oval: oval.map((pt, i) =>
      previous.oval[i] ? lerpPoint(previous.oval[i], pt, smooth) : pt
    ),
  }
}

function drawRotatedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  anchor: Point2D,
  angle: number,
  drawW: number,
  offsetXRatio: number,
  offsetYRatio: number
): void {
  if (!isImageReady(img) || drawW <= 1) return
  const aspect = img.naturalHeight / img.naturalWidth
  const drawH = drawW * aspect

  ctx.save()
  ctx.translate(anchor.x, anchor.y)
  ctx.rotate(angle)
  ctx.drawImage(img, -drawW * offsetXRatio, -drawH * offsetYRatio, drawW, drawH)
  ctx.restore()
}

function drawGrinchFaceTint(
  ctx: CanvasRenderingContext2D,
  pose: SmoothedFacePose
): void {
  if (pose.oval.length < 3) return

  ctx.save()
  ctx.beginPath()
  ctx.moveTo(pose.oval[0].x, pose.oval[0].y)
  for (let i = 1; i < pose.oval.length; i++) {
    ctx.lineTo(pose.oval[i].x, pose.oval[i].y)
  }
  ctx.closePath()

  const grad = ctx.createRadialGradient(
    pose.center.x,
    pose.center.y,
    pose.faceWidth * 0.1,
    pose.center.x,
    pose.center.y,
    pose.faceWidth * 0.85
  )
  grad.addColorStop(0, 'rgba(84, 188, 56, 0.30)')
  grad.addColorStop(0.75, 'rgba(66, 162, 40, 0.22)')
  grad.addColorStop(1, 'rgba(52, 136, 30, 0.08)')

  ctx.fillStyle = grad
  ctx.fill()
  ctx.restore()
}

function drawGrinchBadge(
  ctx: CanvasRenderingContext2D,
  pose: SmoothedFacePose
): void {
  // Position cleanly above the green hair tufts along the head's upward normal
  const upX = Math.sin(pose.angle)
  const upY = -Math.cos(pose.angle)
  const lift = pose.faceWidth * 0.78

  const bx = pose.forehead.x + upX * lift
  const by = pose.forehead.y + upY * lift

  const fontSize = Math.max(12, Math.min(26, pose.faceWidth * 0.135))
  const label = 'EL GRINCH'

  ctx.save()
  ctx.translate(bx, by)
  // Subtle clamped tilt for effortless readability
  ctx.rotate(Math.max(-0.22, Math.min(0.22, pose.angle * 0.5)))

  ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif`
  const textW = ctx.measureText(label).width
  const padX = fontSize * 0.78
  const padY = fontSize * 0.42
  const pillW = textW + padX * 2
  const pillH = fontSize + padY * 2
  const radius = pillH / 2

  const x = -pillW / 2
  const y = -pillH / 2

  ctx.shadowColor = 'rgba(15, 23, 42, 0.22)'
  ctx.shadowBlur = 10
  ctx.shadowOffsetY = 3

  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + pillW - radius, y)
  ctx.quadraticCurveTo(x + pillW, y, x + pillW, y + radius)
  ctx.lineTo(x + pillW, y + pillH - radius)
  ctx.quadraticCurveTo(x + pillW, y + pillH, x + pillW - radius, y + pillH)
  ctx.lineTo(x + radius, y + pillH)
  ctx.quadraticCurveTo(x, y + pillH, x, y + pillH - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()

  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)'
  ctx.fill()

  ctx.shadowColor = 'transparent'
  ctx.lineWidth = Math.max(2, fontSize * 0.12)
  ctx.strokeStyle = '#2d7a1f'
  ctx.stroke()

  ctx.fillStyle = '#185418'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, 0, 1)

  ctx.restore()
}

/**
 * Draws the assigned transparent PNG accessory onto a single tracked face.
 */
export function drawFaceAccessory2D(
  ctx: CanvasRenderingContext2D,
  accessory: AccessoryType,
  pose: SmoothedFacePose,
  assets: ChristmasAssets
): void {
  const fw = pose.faceWidth

  switch (accessory) {
    case 'santa': {
      drawRotatedImage(ctx, assets.santaHat, pose.forehead, pose.angle, fw * 1.48, 0.48, 0.80)
      break
    }

    case 'reno': {
      drawRotatedImage(ctx, assets.reindeer, pose.forehead, pose.angle, fw * 1.62, 0.50, 0.84)
      drawRotatedImage(ctx, assets.redNose, pose.nose, pose.angle, fw * 0.34, 0.50, 0.50)
      break
    }

    case 'duende': {
      drawRotatedImage(ctx, assets.elfHat, pose.forehead, pose.angle, fw * 1.48, 0.52, 0.76)
      break
    }

    case 'grinch': {
      drawGrinchFaceTint(ctx, pose)
      drawRotatedImage(ctx, assets.grinchBrows, pose.brows, pose.angle, fw * 0.88, 0.50, 0.56)
      drawRotatedImage(ctx, assets.grinchHair, pose.forehead, pose.angle, fw * 1.18, 0.50, 0.82)
      drawGrinchBadge(ctx, pose)
      break
    }
  }
}

/**
 * Draws the festive Christmas tree discreetly anchored in the bottom-right corner.
 */
export function drawCornerTree(
  ctx: CanvasRenderingContext2D,
  treeImg: HTMLImageElement,
  viewW: number,
  viewH: number,
  bottomMarginPx: number
): void {
  if (!isImageReady(treeImg)) return

  const aspect = treeImg.naturalWidth / treeImg.naturalHeight
  const isLandscape = viewW > viewH
  const targetH = isLandscape
    ? Math.min(viewH * 0.30, viewW * 0.22, 220)
    : Math.min(viewH * 0.28, viewW * 0.46, 260)
  const targetW = targetH * aspect

  const marginRight = Math.max(10, viewW * 0.025)
  const x = viewW - targetW - marginRight
  const y = viewH - targetH - bottomMarginPx

  ctx.save()
  ctx.shadowColor = 'rgba(15, 23, 42, 0.28)'
  ctx.shadowBlur = 14
  ctx.shadowOffsetY = 4
  ctx.drawImage(treeImg, x, y, targetW, targetH)
  ctx.restore()
}

interface Snowflake {
  x: number
  y: number
  r: number
  speedY: number
  driftAmp: number
  driftFreq: number
  phase: number
  opacity: number
}

/**
 * Lightweight 2D falling snow particle system.
 */
export class SnowOverlaySystem {
  private flakes: Snowflake[] = []
  private width = 0
  private height = 0

  constructor(private readonly count = 56) {}

  public resize(width: number, height: number): void {
    const prevW = this.width
    const prevH = this.height
    const firstInit = this.flakes.length === 0
    this.width = Math.max(width, 1)
    this.height = Math.max(height, 1)

    if (firstInit) {
      this.flakes = Array.from({ length: this.count }, () => this.createFlake(true))
    } else if (prevW > 0 && prevH > 0 && (prevW !== this.width || prevH !== this.height)) {
      const scaleX = this.width / prevW
      const scaleY = this.height / prevH
      for (let i = 0; i < this.flakes.length; i++) {
        this.flakes[i].x *= scaleX
        this.flakes[i].y *= scaleY
      }
    }
  }

  private createFlake(randomY: boolean): Snowflake {
    const r = 1.6 + Math.random() * 3.1
    return {
      x: Math.random() * this.width,
      y: randomY ? Math.random() * this.height : -r * 2 - Math.random() * 24,
      r,
      speedY: 24 + r * 14 + Math.random() * 18,
      driftAmp: 8 + Math.random() * 16,
      driftFreq: 0.7 + Math.random() * 1.1,
      phase: Math.random() * Math.PI * 2,
      opacity: 0.35 + Math.random() * 0.5,
    }
  }

  public updateAndDraw(
    ctx: CanvasRenderingContext2D,
    dtSeconds: number,
    elapsedSeconds: number
  ): void {
    if (this.width <= 0 || this.height <= 0) return
    const dt = Math.min(dtSeconds, 0.08)

    ctx.save()
    for (let i = 0; i < this.flakes.length; i++) {
      const f = this.flakes[i]
      f.y += f.speedY * dt
      const swayX = f.x + Math.sin(elapsedSeconds * f.driftFreq + f.phase) * f.driftAmp

      if (f.y - f.r > this.height) {
        this.flakes[i] = this.createFlake(false)
        continue
      }

      ctx.beginPath()
      ctx.arc(swayX, f.y, f.r, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(255, 255, 255, ${f.opacity.toFixed(2)})`
      ctx.fill()
    }
    ctx.restore()
  }
}
