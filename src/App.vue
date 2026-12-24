<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { AppScreen, CapturedPhoto } from './types/ar'
import { stopAllCameraTracks } from './utils/camera'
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

function openCamera(): void {
  stopAllCameraTracks(document)
  capturedPhoto.value = null
  screen.value = 'camera'
}

function returnHome(): void {
  stopAllCameraTracks(document)
  capturedPhoto.value = null
  screen.value = 'welcome'
}

function handlePhotoCaptured(photo: CapturedPhoto): void {
  capturedPhoto.value = photo
}

function handleClosePreview(): void {
  capturedPhoto.value = null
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
