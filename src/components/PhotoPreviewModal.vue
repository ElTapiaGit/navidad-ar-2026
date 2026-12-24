<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, Download, RotateCcw, Share2, X } from 'lucide-vue-next'
import type { CapturedPhoto } from '../types/ar'
import {
  canUseWebShareFile,
  downloadCapturedPhoto,
  shareCapturedPhoto,
} from '../utils/photoCapture'

const props = defineProps<{
  photo: CapturedPhoto
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const downloaded = ref(false)
const shareFeedback = ref<string | null>(null)
const isSharing = ref(false)

const supportsShare = computed(() => canUseWebShareFile(props.photo))

function handleDownload(): void {
  downloadCapturedPhoto(props.photo)
  downloaded.value = true
  window.setTimeout(() => {
    downloaded.value = false
  }, 2200)
}

async function handleShare(): Promise<void> {
  if (isSharing.value) return
  isSharing.value = true
  shareFeedback.value = null

  const status = await shareCapturedPhoto(props.photo)
  if (status === 'shared') {
    shareFeedback.value = 'Foto compartida'
  } else if (status === 'unsupported') {
    handleDownload()
    shareFeedback.value = 'Tu navegador no soporta compartir archivos; se descargó la foto.'
  }

  isSharing.value = false
}
</script>

<template>
  <div
    role="dialog"
    aria-modal="true"
    aria-label="Vista previa de foto navideña"
    class="fixed inset-0 z-50 flex flex-col bg-slate-950/85 p-4 backdrop-blur-md"
  >
    <!-- Top bar -->
    <div class="safe-top mx-auto flex w-full max-w-md items-center justify-between pb-3">
      <span class="text-sm font-semibold text-white">Vista previa</span>
      <button
        type="button"
        aria-label="Cerrar vista previa"
        class="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-white/90 text-slate-900 shadow transition active:scale-95"
        @click="emit('close')"
      >
        <X class="h-4 w-4" />
      </button>
    </div>

    <!-- Preview image -->
    <div class="mx-auto flex min-h-0 w-full max-w-md flex-1 items-center justify-center overflow-hidden">
      <img
        :src="photo.dataUrl"
        alt="Foto navideña 2026"
        class="max-h-full max-w-full rounded-2xl border border-white/20 object-contain shadow-2xl"
      />
    </div>

    <!-- Feedback message -->
    <p
      v-if="shareFeedback"
      class="mx-auto mt-2 max-w-md text-center text-xs font-medium text-white/90"
    >
      {{ shareFeedback }}
    </p>

    <!-- Action buttons -->
    <div class="safe-bottom mx-auto mt-4 flex w-full max-w-md flex-col gap-2.5">
      <div class="grid gap-2.5" :class="supportsShare ? 'grid-cols-2' : 'grid-cols-1'">
        <button
          type="button"
          class="inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-4 py-3.5 text-sm font-bold text-slate-900 shadow-lg transition active:scale-[0.98]"
          @click="handleDownload"
        >
          <Check v-if="downloaded" class="h-4 w-4 text-pine-700" />
          <Download v-else class="h-4 w-4 text-pine-700" />
          <span>{{ downloaded ? 'Descargada' : 'Descargar Foto' }}</span>
        </button>

        <button
          v-if="supportsShare"
          type="button"
          :disabled="isSharing"
          class="inline-flex items-center justify-center gap-2 rounded-2xl bg-pine-700 px-4 py-3.5 text-sm font-bold text-white shadow-lg transition active:scale-[0.98] disabled:opacity-60"
          @click="handleShare"
        >
          <Share2 class="h-4 w-4" />
          <span>Compartir</span>
        </button>
      </div>

      <button
        type="button"
        class="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/25 bg-white/15 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur-sm transition active:scale-[0.98]"
        @click="emit('close')"
      >
        <RotateCcw class="h-3.5 w-3.5" />
        <span>Tomar otra foto</span>
      </button>
    </div>
  </div>
</template>
