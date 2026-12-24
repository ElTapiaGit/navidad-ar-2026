/**
 * Stops every MediaStreamTrack on a given MediaStream and releases references.
 */
export function stopMediaStream(stream: MediaStream | null | undefined): void {
  if (!stream) return
  try {
    const tracks = stream.getTracks()
    for (const track of tracks) {
      try {
        track.stop()
      } catch {
        // Ignore individual track stop errors on older mobile browsers
      }
    }
  } catch {
    // Ignore errors when stream is already inactive
  }
}

/**
 * Stops all active MediaStreamTrack instances attached to any <video> elements
 * inside the provided root (or the entire document by default).
 * Crucial on Android/iOS to avoid camera hardware locks across mode switches.
 */
export function stopAllCameraTracks(root: ParentNode = document): void {
  const videos = root.querySelectorAll('video')
  videos.forEach((video) => {
    const srcObject = video.srcObject
    if (srcObject instanceof MediaStream) {
      stopMediaStream(srcObject)
    }
    try {
      video.pause()
      video.srcObject = null
      video.removeAttribute('src')
      video.load()
    } catch {
      // Ignore cleanup errors on detached video nodes
    }
  })
}

/**
 * Requests a mobile-friendly camera stream with graceful fallback if exact
 * facingMode constraints fail (for example, on desktops with a single webcam).
 */
export async function requestCameraStream(
  facingMode: 'user' | 'environment'
): Promise<MediaStream> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error(
      'Tu navegador no soporta acceso a la cámara. Abre esta página en HTTPS desde Safari o Chrome.'
    )
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    })
  } catch {
    return await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: false,
    })
  }
}
