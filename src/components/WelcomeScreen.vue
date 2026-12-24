<script setup lang="ts">
import {
  Camera,
  ShieldCheck,
  Shuffle,
  Snowflake,
  Sparkles,
  Users,
} from 'lucide-vue-next'

defineProps<{
  recipientName: string
}>()

const emit = defineEmits<{
  (e: 'start'): void
}>()
</script>

<template>
  <main class="relative flex min-h-[100dvh] w-full flex-col justify-between overflow-hidden bg-[#f6f5f1] px-5 py-7 text-slate-900">
    <!-- Subtle warm holiday light washes -->
    <div
      aria-hidden="true"
      class="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-pine-100/75 blur-3xl"
    />
    <div
      aria-hidden="true"
      class="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-gold-100/80 blur-3xl"
    />

    <div class="relative mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-7">
      <!-- Greeting header -->
      <header class="space-y-4 text-center">
        <div class="mx-auto inline-flex items-center gap-2 rounded-full border border-pine-700/15 bg-white px-4 py-1.5 text-xs font-semibold tracking-wide text-pine-800 shadow-sm">
          <Sparkles class="h-3.5 w-3.5 text-gold-500" />
          <span>NAVIDAD 2026</span>
        </div>

        <div class="space-y-2">
          <p class="text-sm font-medium text-slate-500">Para</p>
          <h1 class="font-display text-4xl font-bold leading-tight tracking-tight text-slate-900">
            Feliz Navidad,
            <span class="block text-pine-800">{{ recipientName }}</span>
          </h1>
          <p class="mx-auto max-w-xs text-sm leading-relaxed text-slate-600">
            Reúne a tus seres queridos frente a la cámara, pruébense los gorros navideños y descubran quién será el Grinch.
          </p>
        </div>
      </header>

      <!-- Warm feature card + single primary CTA -->
      <section class="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm">
        <ul class="grid grid-cols-3 gap-2.5 text-center">
          <li class="rounded-2xl bg-[#f8f7f3] px-2.5 py-3">
            <Users class="mx-auto h-5 w-5 text-pine-700" />
            <p class="mt-1.5 text-[11px] font-semibold text-slate-800">Hasta 4 rostros</p>
          </li>
          <li class="rounded-2xl bg-[#f8f7f3] px-2.5 py-3">
            <Shuffle class="mx-auto h-5 w-5 text-crimson-600" />
            <p class="mt-1.5 text-[11px] font-semibold text-slate-800">1 Grinch al azar</p>
          </li>
          <li class="rounded-2xl bg-[#f8f7f3] px-2.5 py-3">
            <Snowflake class="mx-auto h-5 w-5 text-gold-600" />
            <p class="mt-1.5 text-[11px] font-semibold text-slate-800">Nieve y árbol</p>
          </li>
        </ul>

        <button
          type="button"
          class="mt-5 inline-flex w-full items-center justify-center gap-2.5 rounded-2xl bg-pine-700 px-5 py-4 text-base font-bold text-white shadow-md transition hover:bg-pine-800 active:scale-[0.985]"
          @click="emit('start')"
        >
          <Camera class="h-5 w-5" />
          <span>Abrir Cámara Navideña</span>
        </button>
      </section>
    </div>

    <!-- Clean privacy footer -->
    <footer class="relative mx-auto mt-6 flex w-full max-w-md items-center justify-center gap-1.5 text-center text-[11px] font-medium text-slate-500">
      <ShieldCheck class="h-3.5 w-3.5 shrink-0 text-pine-700" />
      <span>Todo funciona en tu dispositivo. Tus fotos nunca se suben a servidores.</span>
    </footer>
  </main>
</template>
