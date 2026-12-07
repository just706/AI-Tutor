<template>
  <nav class="course-nav" aria-label="课程页面">
    <RouterLink :to="{ query: { ...route.query, page: 'guide' } }" :aria-current="isGuide ? 'page' : undefined">知识讲解</RouterLink>
    <RouterLink :to="{ query: { ...route.query, page: 'demo' } }" :aria-current="!isGuide ? 'page' : undefined">互动演示</RouterLink>
  </nav>
  <article v-if="isGuide" class="course-guide">
    <p class="kicker">知识讲解 · {{ content.subject }}</p>
    <h2>{{ content.title }}</h2>
    <p>{{ content.intro }}</p>
    <h3>核心概念</h3>
    <p>{{ content.concept }}</p>
    <div class="formula">{{ content.formula }}</div>
    <h3>观察什么？</h3>
    <ol><li v-for="item in content.steps" :key="item">{{ item }}</li></ol>
    <h3>适用条件</h3><p>{{ content.limit }}</p>
    <RouterLink class="start" :to="{ query: { ...route.query, page: 'demo' } }">开始互动演示 →</RouterLink>
  </article>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
const props=defineProps<{ kind: 'gravity-energy' | 'linear-function' | 'array-insertion' | 'cpu-add' | 'memory-read-write' }>()
const route=useRoute()
const isGuide=computed(()=>route.query.page!=='demo')
const guides={
 'gravity-energy': {subject:'物理',title:'重力势能与高度',intro:'重力势能描述物体由于处于一定高度而具有的势能，其数值取决于所选的参考零点。',concept:'在重力加速度近似不变的条件下，质量固定时，高度越高，重力势能越大。',formula:'E = mgh',steps:['先选定参考零点和物体质量。','改变相对高度，比较重力势能。','尝试把高度加倍，观察数值如何变化。'],limit:'本实验以地面位置为零点，取 g = 9.8 N/kg，适用于近地面且重力加速度近似不变的情况。'},
 'linear-function': {subject:'数学',title:'一次函数的图像',intro:'一次函数可写为 y = kx + b，其中 k 和 b 决定直线的位置和方向。',concept:'斜率 k 表示 x 每增加 1 时 y 的变化量；截距 b 是直线与 y 轴交点的纵坐标。',formula:'y = kx + b',steps:['固定 b，改变 k，观察直线的倾斜程度和方向。','固定 k，改变 b，观察直线与 y 轴的交点。','选取一个 x 值，将参数代入公式核对 y。'],limit:'当 k ≠ 0 时，y = kx + b 是一次函数；k = 0 时图像是水平直线，对应常函数。'},
 'array-insertion': {subject:'数据结构',title:'顺序数组中的插入',intro:'在顺序存储的数组中插入元素时，需要先为新元素腾出位置。',concept:'从最后一个元素开始，将插入位置及其后面的元素依次向右移动一格，然后把新元素放入空位。',formula:'移动次数 = 原长度 − 插入索引',steps:['选择从 0 开始的插入索引。','从末尾向前移动元素，避免覆盖尚未移动的值。','放入新元素，并比较不同插入位置的移动次数。'],limit:'公式假设索引合法且容量充足；末尾插入无需移动原有元素。扩容可能产生额外成本。'},
 'memory-read-write': {subject:'计算机组成',title:'CPU 如何读写存储器',intro:'存储器由可通过地址定位的存储单元组成，每个单元保存数据。',concept:'读取时，CPU 指定地址并取得该单元的数据；写入时，CPU 指定地址和新数据，更新该单元。',formula:'地址 → 存储单元 → 数据',steps:['选择一个地址，观察该单元中的数据。','执行读取，逐步查看地址和数据的流向。','向同一地址写入新值，再读取验证。'],limit:'这是简化的教学模型，不展示真实总线时序和控制信号。地址使用两位二进制，数据用十进制显示；实际均以二进制编码。'},
 'cpu-add': {subject:'计算机组成',title:'CPU 如何执行加法指令',intro:'CPU 通过取指、译码、读取操作数、执行和写回等步骤完成指令。',concept:'控制单元协调数据流动，寄存器保存操作数，算术逻辑单元（ALU）执行加法并将结果写回。',formula:'ADD R1, R2：R1 ← R1 + R2',steps:['从内存取出指令并进行译码。','读取 R1、R2 的值并交给 ALU。','执行加法，将结果写回 R1。'],limit:'这是教学用的简化模型；演示使用 8 位无符号整数，结果超过 255 时按 256 取余，不代表完整的真实微架构。'}
}
const content=computed(()=>guides[props.kind])
</script>
<style scoped>
.course-nav{display:flex;gap:8px;margin:20px 0;padding:6px;background:#eaf1ed;border-radius:12px}.course-nav a{position:relative;flex:1;text-align:center;padding:14px;text-decoration:none;border-radius:8px;color:#54716a;font-weight:700}.course-nav a[aria-current="page"]{background:white;color:#176e5d}.course-nav a[aria-current="page"]::after{content:"";position:absolute;inset:auto 22% 4px;border-bottom:3px solid #218866}.course-nav a:focus-visible,.start:focus-visible{outline:3px solid #b75f20;outline-offset:3px}.course-guide{padding:clamp(24px,4vw,44px);background:#fff;border:1px solid #d6e7e0;border-radius:18px;line-height:1.9;color:#253c36}.course-guide h2{font-size:28px}.course-guide h3{margin-top:28px}.course-guide li{margin:8px 0}.kicker{color:#258779;font-size:13px;font-weight:700}.formula{padding:18px;border-radius:10px;background:#f0f7f3;color:#176e5d;font-weight:700}.start{display:inline-block;margin-top:18px;padding:10px 18px;background:#167b67;color:white;text-decoration:none;border-radius:10px}
</style>
