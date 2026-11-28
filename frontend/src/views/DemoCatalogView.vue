<template>
  <main class="demo-catalog">
    <header><p>动手学习</p><h1>互动演示</h1><span>通过预测、操作和练习探索知识。</span></header>
    <p v-if="loading" role="status">正在加载课程…</p>
    <div v-else-if="error" role="alert" class="notice">{{ error }} <button type="button" @click="load">重新加载</button></div>
    <p v-else-if="!courses.length">暂无可用的互动课程。</p>
    <div v-else class="course-grid">
      <article v-for="course in courses" :key="course.slug" class="course-card">
        <span class="badge">{{ course.subject === 'physics' ? '物理' : course.subject === 'math' ? '数学' : course.subject === 'computer-science' ? '数据结构' : course.subject }}</span>
        <h2>{{ course.title }}</h2><p>{{ course.summary }}</p>
        <RouterLink v-if="course.slug === 'gravity-energy' && course.template === 'gravity-energy'" :to="{ name: 'gravityDemo' }">开始学习 →</RouterLink>
        <RouterLink v-else-if="course.slug === 'linear-function' && course.template === 'linear-function'" :to="{ name: 'linearDemo' }">开始学习 →</RouterLink>
        <RouterLink v-else-if="course.slug === 'array-insertion' && course.template === 'array-insertion'" :to="{ name: 'arrayDemo' }">开始学习 →</RouterLink>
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
header p { color: var(--color-primary); font-weight: 700; } header h1 { font-size: 32px; margin: 8px 0; } header span { color: var(--color-muted); }
.course-grid { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,280px),1fr)); gap: 20px; margin-top: 28px; }
.course-card { border: 1px solid var(--color-border); background: var(--color-surface); border-radius: var(--panel-radius); padding: var(--panel-padding); box-shadow: var(--shadow-soft); }
.course-card h2 { font-size: 21px; } .course-card p { color: var(--color-muted); line-height: 1.7; min-height: 3em; }
.course-card a, .notice button { color: var(--color-primary); font-weight: 700; } .badge { color: var(--color-primary); font-size: 13px; }
.notice { margin-top: 24px; } .notice button { background: none; border: 0; text-decoration: underline; cursor: pointer; }
</style>
