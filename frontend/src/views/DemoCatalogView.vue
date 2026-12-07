<template>
  <main class="demo-catalog">
    <header><p>动手学习</p><h1>互动演示</h1><span>通过预测、操作和练习探索知识。</span></header>
    <p v-if="loading" role="status">正在加载课程…</p>
    <div v-else-if="error" role="alert" class="notice">{{ error }} <button type="button" @click="load">重新加载</button></div>
    <div class="course-grid">
      <article class="course-card"><span class="badge">数据结构</span><h2>二分查找：为什么每次都能排除一半？</h2><p>预测查找方向，逐步缩小范围，比较查找次数。</p><RouterLink :to="{ name: 'binarySearchDemo' }">开始学习 →</RouterLink></article>
      <article class="course-card"><span class="badge">计算机组成</span><h2>CPU 如何执行 ADD 指令？</h2><p>修改寄存器，逐步观察一条加法指令的执行过程。</p><RouterLink :to="{ name: 'cpuDemo' }">开始学习 →</RouterLink></article>
      <article v-for="course in courses" :key="course.slug" class="course-card">
        <span class="badge">{{ course.subject === 'computer-architecture' ? '计算机组成' : course.subject === 'physics' ? '物理' : course.subject === 'math' ? '数学' : course.subject === 'computer-science' ? '数据结构' : course.subject }}</span>
        <h2>{{ course.title }}</h2><p>{{ course.summary }}</p>
        <RouterLink v-if="course.slug === 'gravity-energy' && course.template === 'gravity-energy'" :to="{ name: 'gravityDemo' }">开始学习 →</RouterLink>
        <RouterLink v-else-if="course.slug === 'linear-function' && course.template === 'linear-function'" :to="{ name: 'linearDemo' }">开始学习 →</RouterLink>
        <RouterLink v-else-if="course.slug === 'array-insertion' && course.template === 'array-insertion'" :to="{ name: 'arrayDemo' }">开始学习 →</RouterLink>
        <RouterLink v-else-if="course.slug === 'memory-read-write' && course.template === 'memory-read-write'" :to="{ name: 'memoryDemo' }">开始学习 →</RouterLink>
        <span v-else>该课程暂不可用</span>
      </article>
    </div>
  </main>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { listDemos } from '../features/demos/api'
import { TOKEN_KEY } from '../api/http'
import type { DemoCourse } from '../features/demos/types'
const courses = ref<DemoCourse[]>([])
const loading = ref(true)
const error = ref('')
async function load() {
  loading.value = true
  error.value = ''
  const token = localStorage.getItem(TOKEN_KEY)
  try {
    if (!token) throw new Error('account missing')
    const result = await listDemos(token)
    if (localStorage.getItem(TOKEN_KEY) !== token) throw new Error('account changed')
    courses.value = result
  }
  catch { error.value = '课程暂时无法加载，请检查网络后重试。' }
  finally { loading.value = false }
}
onMounted(load)
</script>
<style scoped>
.demo-catalog { width: min(1280px,100%); margin: auto; padding: 6px 0 40px; }
header { padding: clamp(24px, 4vw, 42px); border: 1px solid #dbe8e5; border-radius: 22px; background: radial-gradient(circle at 90% 10%, #d6eee7, transparent 38%), linear-gradient(120deg, #fffefb 38%, #edf7f2); }
header p { margin: 0; color: var(--color-primary); font-size: 13px; font-weight: 700; letter-spacing: .08em; } header h1 { font-size: clamp(28px, 3vw, 36px); margin: 10px 0; } header span { color: var(--color-muted); line-height: 1.7; }
.course-grid { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,280px),1fr)); gap: 20px; margin-top: 28px; }
.course-card { display: flex; flex-direction: column; align-items: flex-start; border: 1px solid var(--color-border); background: var(--color-surface); border-radius: 18px; padding: 24px; box-shadow: 0 3px 12px rgba(30,65,58,.04); transition: transform .18s ease, border-color .18s ease, box-shadow .18s ease; }
.course-card:hover, .course-card:focus-within { transform: translateY(-3px); border-color: var(--color-primary); box-shadow: 0 12px 28px rgba(30,65,58,.1); }
.course-card h2 { font-size: 21px; } .course-card p { color: var(--color-muted); line-height: 1.7; min-height: 3em; }
.course-card a, .notice button { color: var(--color-primary); font-weight: 700; } .course-card a { margin-top: auto; padding: 10px 0; } .badge { padding: 6px 10px; border-radius: 8px; color: var(--color-primary); background: var(--color-primary-soft); font-size: 13px; font-weight: 700; }
.course-card a:focus-visible, .notice button:focus-visible { outline: 3px solid var(--color-accent); outline-offset: 3px; }
.notice { margin-top: 24px; } .notice button { background: none; border: 0; text-decoration: underline; cursor: pointer; }
@media (prefers-reduced-motion: reduce) { .course-card { transition: none; } .course-card:hover, .course-card:focus-within { transform: none; } }
</style>
