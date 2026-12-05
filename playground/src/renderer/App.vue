<script setup lang="ts">
import { computed, ref } from 'vue'
import { MButton, MIcon, MIconButton, MSegmentedButton, useColorPalette, useTheme } from '@m3ui-vue/m3ui-vue'
import { MTitleBar, useElectronWindow } from '@m3ui-vue/electron'

const win = useElectronWindow()
const { theme, isDark } = useTheme()
const { palette, palettes, set } = useColorPalette()

// What MTitleBar takes as props (the controls mode itself comes from main: `pnpm dev` / `pnpm dev:custom`)
const color = ref('surface-container')
const titleAlign = ref<'start' | 'center'>('start')
const side = ref<'auto' | 'start' | 'end'>('auto')
const look = ref<'auto' | 'm3' | 'traffic-lights'>('auto')

const colors = [
  { value: 'surface', label: 'surface' },
  { value: 'surface-container', label: 'container' },
  { value: 'primary-container', label: 'primary' },
  { value: 'tertiary-container', label: 'tertiary' },
]
const themes = [
  { value: 'light', label: 'Light', icon: 'light_mode' },
  { value: 'dark', label: 'Dark', icon: 'dark_mode' },
  { value: 'system', label: 'System', icon: 'brightness_auto' },
]
const shown = computed(() => palettes.slice(0, 12))

const state = computed(() => [
  ['isElectron', win.isElectron],
  ['ready', win.ready.value],
  ['controls', win.controls.value],
  ['platform', win.platform.value || '—'],
  ['titleBarHeight', win.titleBarHeight.value],
  ['maximized', win.maximized.value],
  ['fullscreen', win.fullscreen.value],
  ['focused', win.focused.value],
])
</script>

<template>
  <div class="flex h-full flex-col bg-surface text-on-surface">
    <MTitleBar title="m3ui-vue · Electron" :color="color" :title-align="titleAlign" :side="side" :look="look">
      <template #start>
        <MIcon name="deployed_code" class="text-primary" :size="20" />
      </template>
      <template #end>
        <MIconButton :icon="isDark ? 'light_mode' : 'dark_mode'" size="xs" label="Toggle theme" @click="theme = isDark ? 'light' : 'dark'" />
      </template>
    </MTitleBar>

    <main class="grid min-h-0 flex-1 gap-4 overflow-auto p-6 md:grid-cols-2">
      <section class="flex flex-col gap-4 rounded-[1.5rem] bg-surface-container-low p-5">
        <h2 class="text-title-large">Theme</h2>
        <MSegmentedButton v-model="theme" :options="themes" />
        <div class="flex flex-wrap gap-2">
          <button
            v-for="p in shown"
            :key="p.id"
            type="button"
            class="size-9 rounded-full outline-offset-2"
            :class="palette === p.id && 'outline-2 outline-on-surface'"
            :style="{ background: p.seed }"
            :title="p.label"
            @click="set(p.id)"
          />
        </div>
        <p class="text-body-medium text-on-surface-variant">
          With native controls the system buttons recolor on every theme and palette change, during the transition too.
        </p>
      </section>

      <section class="flex flex-col gap-4 rounded-[1.5rem] bg-surface-container-low p-5">
        <h2 class="text-title-large">Title bar</h2>
        <label class="flex flex-col gap-1 text-label-large">Color
          <MSegmentedButton v-model="color" :options="colors" />
        </label>
        <label class="flex flex-col gap-1 text-label-large">Title
          <MSegmentedButton v-model="titleAlign" :options="[{ value: 'start', label: 'Start' }, { value: 'center', label: 'Center' }]" />
        </label>
        <template v-if="win.controls.value === 'custom'">
          <label class="flex flex-col gap-1 text-label-large">Controls side
            <MSegmentedButton v-model="side" :options="[{ value: 'auto', label: 'Auto' }, { value: 'start', label: 'Start' }, { value: 'end', label: 'End' }]" />
          </label>
          <label class="flex flex-col gap-1 text-label-large">Controls look
            <MSegmentedButton v-model="look" :options="[{ value: 'auto', label: 'Auto' }, { value: 'm3', label: 'M3' }, { value: 'traffic-lights', label: 'Traffic lights' }]" />
          </label>
        </template>
        <p v-else class="text-body-medium text-on-surface-variant">
          Native controls. Run <code>pnpm dev:custom</code> for frameless with M3 buttons or traffic lights.
        </p>
      </section>

      <section class="flex flex-col gap-3 rounded-[1.5rem] bg-surface-container-low p-5 md:col-span-2">
        <h2 class="text-title-large">useElectronWindow()</h2>
        <dl class="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
          <template v-for="[k, v] in state" :key="k">
            <div class="flex justify-between gap-2 rounded-lg px-2 py-1 odd:bg-surface-container">
              <dt class="text-label-large text-on-surface-variant">{{ k }}</dt>
              <dd class="font-mono text-body-medium">{{ v }}</dd>
            </div>
          </template>
        </dl>
        <div class="flex flex-wrap gap-2">
          <MButton variant="tonal" icon="minimize" @click="win.minimize()">Minimize</MButton>
          <MButton variant="tonal" :icon="win.maximized.value ? 'close_fullscreen' : 'open_in_full'" @click="win.toggleMaximize()">
            {{ win.maximized.value ? 'Restore' : 'Maximize' }}
          </MButton>
          <MButton variant="text" icon="close" @click="win.close()">Close</MButton>
        </div>
      </section>
    </main>
  </div>
</template>
