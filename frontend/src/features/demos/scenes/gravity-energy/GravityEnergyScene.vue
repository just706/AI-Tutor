<template>
  <figure class="gravity-scene" aria-labelledby="gravity-scene-caption">
    <div ref="host" v-show="available" class="gravity-scene__canvas" aria-hidden="true" />
    <div v-if="!available" class="gravity-scene__fallback" aria-hidden="true">
      <svg viewBox="0 0 420 250" role="presentation">
        <defs>
          <linearGradient id="gravity-fallback-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#e8f4ff" />
            <stop offset="1" stop-color="#faf8ef" />
          </linearGradient>
        </defs>
        <rect width="420" height="250" rx="16" fill="url(#gravity-fallback-sky)" />
        <path d="M50 209 H372" stroke="#799082" stroke-width="3" />
        <path d="M104 36 V208" stroke="#8aa8a2" stroke-width="2" stroke-dasharray="5 5" />
        <circle cx="210" :cy="fallbackBallY" r="19" fill="#ee8757" stroke="#ae492d" stroke-width="3" />
        <line x1="250" :y1="fallbackBallY" x2="250" y2="209" stroke="#467f82" stroke-width="2" stroke-dasharray="4 4" />
        <text x="270" :y="Math.min(fallbackBallY + 5, 196)" fill="#305e61" font-size="16">{{ height.toFixed(1) }} m</text>
        <text x="58" y="231" fill="#597467" font-size="13">地面 · 物体放在地面时为零势能</text>
      </svg>
    </div>
    <figcaption id="gravity-scene-caption" class="gravity-scene__caption">
      质量 1 kg 的物体相对地面上升 {{ height.toFixed(1) }} 米，重力势能为 {{ energy.toFixed(1) }} 焦耳。
      <span v-if="!available">当前显示二维示意图。</span>
    </figcaption>
  </figure>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
// Three.js 的运行时已是项目依赖，但当前项目未安装该库的独立类型包。
// @ts-ignore
import * as THREE from 'three'
import { energyJoules, normalizeHeight } from './physics'

const props = defineProps<{ heightM: number }>()
const host = ref<HTMLElement | null>(null)
const available = ref(false)
const height = computed(() => normalizeHeight(props.heightM))
const energy = computed(() => energyJoules(height.value))
const fallbackBallY = computed(() => 190 - height.value * 29)

let renderer: any = null
let scene: any = null
let camera: any = null
let ball: any = null
let resizeObserver: ResizeObserver | null = null
let contextLostHandler: ((event: Event) => void) | null = null
let pendingFrame: number | null = null

// 只在参数或容器尺寸变化时绘制，避免持续占用 GPU 和不必要的动画。
function render() {
  if (!renderer || !camera || !scene || !host.value) return
  const width = host.value.clientWidth
  const heightPx = host.value.clientHeight
  if (!width || !heightPx) return
  camera.aspect = width / heightPx
  camera.updateProjectionMatrix()
  renderer.setSize(width, heightPx, false)
  renderer.render(scene, camera)
}

function disposeScene() {
  window.removeEventListener('resize', render)
  if (pendingFrame !== null) cancelAnimationFrame(pendingFrame)
  pendingFrame = null
  resizeObserver?.disconnect()
  resizeObserver = null
  if (renderer?.domElement && contextLostHandler) {
    renderer.domElement.removeEventListener('webglcontextlost', contextLostHandler)
  }
  scene?.traverse((object: any) => {
    object.geometry?.dispose()
    const materials = Array.isArray(object.material) ? object.material : [object.material]
    materials.forEach((material: any) => material?.dispose())
  })
  if (renderer) {
    renderer.dispose()
    renderer.domElement.remove()
  }
  renderer = null
  scene = null
  camera = null
  ball = null
  contextLostHandler = null
}

onMounted(() => {
  if (!host.value) return
  try {
    scene = new THREE.Scene()
    scene.background = new THREE.Color('#eef6f4')
    camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100)
    camera.position.set(7.5, 6.5, 10)
    camera.lookAt(0, 2.6, 0)
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    host.value.appendChild(renderer.domElement)

    scene.add(new THREE.HemisphereLight('#ffffff', '#8da99b', 2.2))
    const sun = new THREE.DirectionalLight('#fff3df', 1.6)
    sun.position.set(5, 9, 6)
    scene.add(sun)

    const platform = new THREE.Mesh(
      new THREE.BoxGeometry(5.5, 0.2, 3.5),
      new THREE.MeshStandardMaterial({ color: '#b7d4c3', roughness: 0.9 })
    )
    platform.position.y = -0.1
    scene.add(platform)

    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 5.6, 0.055),
      new THREE.MeshStandardMaterial({ color: '#7faaa1' })
    )
    post.position.set(-1.4, 2.8, 0)
    scene.add(post)

    for (let level = 0; level <= 5; level++) {
      const tick = new THREE.Mesh(
        new THREE.BoxGeometry(0.23, 0.035, 0.06),
        new THREE.MeshStandardMaterial({ color: '#53857c' })
      )
      tick.position.set(-1.4, level, 0)
      scene.add(tick)
    }

    ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 28, 20),
      new THREE.MeshStandardMaterial({ color: '#e9774e', roughness: 0.4, metalness: 0.05 })
    )
    ball.position.y = height.value + 0.3
    scene.add(ball)

    contextLostHandler = (event: Event) => {
      event.preventDefault()
      available.value = false
      disposeScene()
    }
    renderer.domElement.addEventListener('webglcontextlost', contextLostHandler)
    available.value = true
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(render)
      resizeObserver.observe(host.value)
    } else {
      window.addEventListener('resize', render)
    }
    // v-show 在下一次 DOM 更新后才占据空间。
    pendingFrame = requestAnimationFrame(() => {
      pendingFrame = null
      render()
    })
  } catch {
    disposeScene()
    available.value = false
  }
})

watch(height, () => {
  if (!ball) return
  ball.position.y = height.value + 0.3
  render()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', render)
  disposeScene()
})
</script>

<style scoped>
.gravity-scene { margin: 0; }
.gravity-scene__canvas, .gravity-scene__fallback {
  width: 100%;
  height: clamp(220px, 37vw, 360px);
  overflow: hidden;
  border: 1px solid #d6e7df;
  border-radius: 16px;
  background: #eef6f4;
}
.gravity-scene__canvas :deep(canvas) { display: block; width: 100%; height: 100%; }
.gravity-scene__fallback svg { width: 100%; height: 100%; display: block; }
.gravity-scene__caption { margin-top: 10px; color: #49655b; font-size: 0.9rem; line-height: 1.6; }
</style>
