<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { AppScreen, CapturedPhoto } from './types/ar'
import { stopAllCameraTracks } from './utils/camera'
import { revokeCapturedPhotoUrl } from './utils/photoCapture'
import WelcomeScreen from './components/WelcomeScreen.vue'
import ChristmasCamera from './components/ChristmasCamera.vue'
import PhotoPreviewModal from './components/PhotoPreviewModal.vue'

function resolveRecipientName(): string {
  try {
    const params = new URLSearchParams(window.location.search)
    const raw = params.get('para')?.trim()
    if (!raw) return 'Familia'
    return raw.slice(0, 40)
  } catch {
    return 'Familia'
  }
}

const recipientName = ref<string>(resolveRecipientName())
const screen = ref<AppScreen>('welcome')
const capturedPhoto = ref<CapturedPhoto | null>(null)

function clearCapturedPhoto(): void {
  if (capturedPhoto.value) {
    revokeCapturedPhotoUrl(capturedPhoto.value)
    capturedPhoto.value = null
  }
}

function openCamera(): void {
  stopAllCameraTracks(document)
  clearCapturedPhoto()
  screen.value = 'camera'
}

function returnHome(): void {
  stopAllCameraTracks(document)
  clearCapturedPhoto()
  screen.value = 'welcome'
}

function handlePhotoCaptured(photo: CapturedPhoto): void {
  clearCapturedPhoto()
  capturedPhoto.value = photo
}

function handleClosePreview(): void {
  clearCapturedPhoto()
}

function handlePageHide(): void {
  stopAllCameraTracks(document)
}

onMounted(() => {
  window.addEventListener('pagehide', handlePageHide)
  window.addEventListener('beforeunload', handlePageHide)
})

onBeforeUnmount(() => {
  window.removeEventListener('pagehide', handlePageHide)
  window.removeEventListener('beforeunload', handlePageHide)
  clearCapturedPhoto()
  stopAllCameraTracks(document)
})
</script>

<template>
  <div class="min-h-[100dvh] w-full">
    <WelcomeScreen
      v-if="screen === 'welcome'"
      :recipient-name="recipientName"
      @start="openCamera"
    />

    <ChristmasCamera
      v-else
      :paused="Boolean(capturedPhoto)"
      @back="returnHome"
      @capture="handlePhotoCaptured"
    />

    <PhotoPreviewModal
      v-if="capturedPhoto"
      :photo="capturedPhoto"
      @close="handleClosePreview"
    />
  </div>
</template>
