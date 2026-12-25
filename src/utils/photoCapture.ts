import type { CapturedPhoto } from '../types/ar'

export interface CapturePhotoOptions {
  video: HTMLVideoElement | null
  overlayCanvas: HTMLCanvasElement | null
  mirrorVideo: boolean
}

/**
 * Draws a source media element with exact CSS `object-cover` framing
 * so the captured photo never stretches or deforms on mobile or desktop.
 */
function drawCover(
  ctx: CanvasRenderingContext2D,
  source: HTMLVideoElement | HTMLCanvasElement,
  srcWidth: number,
  srcHeight: number,
  destWidth: number,
  destHeight: number,
  mirror = false
): void {
  if (srcWidth <= 0 || srcHeight <= 0) return

  const srcAspect = srcWidth / srcHeight
  const destAspect = destWidth / destHeight

  let sx = 0
  let sy = 0
  let sWidth = srcWidth
  let sHeight = srcHeight

  if (srcAspect > destAspect) {
    sWidth = srcHeight * destAspect
    sx = (srcWidth - sWidth) / 2
  } else {
    sHeight = srcWidth / destAspect
    sy = (srcHeight - sHeight) / 2
  }

  ctx.save()
  if (mirror) {
    ctx.translate(destWidth, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(source, sx, sy, sWidth, sHeight, 0, 0, destWidth, destHeight)
  ctx.restore()
}

/**
 * Composites the final Christmas photo on a high-resolution 2D canvas:
 * 1. Live camera <video> (respecting horizontal mirror on front camera)
 * 2. 2D overlay <canvas> (PNG accessories + falling snow + corner tree if enabled)
 * 3. Elegant bottom footer reading "Feliz Navidad 2026"
 */
export async function captureChristmasPhoto(
  options: CapturePhotoOptions
): Promise<CapturedPhoto> {
  const { video, overlayCanvas, mirrorVideo } = options

  // Derive output aspect directly from the synchronized overlayCanvas so video and
  // overlay align 1:1 without artificial vertical clamping in landscape mode.
  let aspect: number
  if (overlayCanvas && overlayCanvas.width > 0 && overlayCanvas.height > 0) {
    aspect = overlayCanvas.width / overlayCanvas.height
  } else {
    aspect = Math.max(window.innerWidth, 1) / Math.max(window.innerHeight, 1)
  }

  const isLandscape = aspect >= 1
  const targetLongEdge = 1280
  let outWidth: number
  let outHeight: number

  if (!isLandscape) {
    outHeight = targetLongEdge
    outWidth = Math.round(targetLongEdge * aspect)
  } else {
    outWidth = targetLongEdge
    outHeight = Math.round(targetLongEdge / aspect)
  }

  const canvas = document.createElement('canvas')
  canvas.width = outWidth
  canvas.height = outHeight

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo 2D para capturar la foto.')
  }

  ctx.fillStyle = '#0f172a'
  ctx.fillRect(0, 0, outWidth, outHeight)

  // 1. Draw camera frame with exact object-cover aspect ratio
  if (video && video.videoWidth > 0 && video.videoHeight > 0) {
    drawCover(ctx, video, video.videoWidth, video.videoHeight, outWidth, outHeight, mirrorVideo)
  }

  // 2. Draw synchronized 2D overlay canvas (PNG accessories + snow + optional tree)
  if (overlayCanvas && overlayCanvas.width > 0 && overlayCanvas.height > 0) {
    drawCover(
      ctx,
      overlayCanvas,
      overlayCanvas.width,
      overlayCanvas.height,
      outWidth,
      outHeight,
      false
    )
  }

  // 3. Draw elegant bottom strip with "Feliz Navidad 2026"
  const bannerHeight = Math.round(
    Math.max(outHeight * 0.088, isLandscape ? 58 : 96)
  )
  const bannerY = outHeight - bannerHeight

  const fadeHeight = Math.round(bannerHeight * 0.45)
  const fadeGrad = ctx.createLinearGradient(0, bannerY - fadeHeight, 0, bannerY)
  fadeGrad.addColorStop(0, 'rgba(15, 23, 42, 0)')
  fadeGrad.addColorStop(1, 'rgba(15, 23, 42, 0.24)')
  ctx.fillStyle = fadeGrad
  ctx.fillRect(0, bannerY - fadeHeight, outWidth, fadeHeight)

  ctx.fillStyle = 'rgba(250, 249, 246, 0.96)'
  ctx.fillRect(0, bannerY, outWidth, bannerHeight)

  const accentHeight = Math.max(3, Math.round(outHeight * 0.0025))
  ctx.fillStyle = '#c88d1d'
  ctx.fillRect(0, bannerY, outWidth, accentHeight)

  const label = 'Feliz Navidad 2026'
  const fontSize = Math.round(bannerHeight * 0.37)
  ctx.font = `600 ${fontSize}px "Fraunces", Georgia, serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#14432e'
  ctx.fillText(label, outWidth / 2, bannerY + bannerHeight * 0.54)

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result)
        else reject(new Error('No se pudo generar la imagen capturada.'))
      },
      'image/jpeg',
      0.9
    )
  })

  const dataUrl = URL.createObjectURL(blob)
  const fileName = 'feliz-navidad-2026.jpg'

  return { dataUrl, blob, fileName }
}

export function revokeCapturedPhotoUrl(photo: CapturedPhoto | null | undefined): void {
  if (!photo?.dataUrl) return
  if (photo.dataUrl.startsWith('blob:')) {
    URL.revokeObjectURL(photo.dataUrl)
  }
}

export function downloadCapturedPhoto(photo: CapturedPhoto): void {
  const link = document.createElement('a')
  link.href = photo.dataUrl
  link.download = photo.fileName
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

export function canUseWebShareFile(photo: CapturedPhoto): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false
  }
  try {
    const mimeType = photo.blob.type || 'image/jpeg'
  const file = new File([photo.blob], photo.fileName, { type: mimeType })
    if (typeof navigator.canShare === 'function') {
      return navigator.canShare({ files: [file] })
    }
    return true
  } catch {
    return false
  }
}

export async function shareCapturedPhoto(
  photo: CapturedPhoto
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return 'unsupported'
  }

  const mimeType = photo.blob.type || 'image/jpeg'
  const file = new File([photo.blob], photo.fileName, { type: mimeType })

  try {
    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      await navigator.share({
        title: 'Feliz Navidad 2026',
        text: 'Feliz Navidad 2026',
        files: [file],
      })
      return 'shared'
    }

    await navigator.share({
      title: 'Feliz Navidad 2026',
      text: 'Feliz Navidad 2026',
    })
    return 'shared'
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled'
    }
    return 'unsupported'
  }
}
