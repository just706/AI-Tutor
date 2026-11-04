<template>
  <div v-if="message.streamState" class="stream-status" :class="message.streamState" role="status">
    <span v-if="message.streamState === 'streaming'" class="stream-dot" aria-hidden="true" />
    {{ message.streamStatus }}
  </div>
</template>

<script setup lang="ts">
import type { ChatMessage } from '../types/domain'
defineProps<{ message: ChatMessage }>()
</script>

<style scoped>
.stream-status { display: flex; align-items: center; gap: 8px; margin: 8px 0; color: #64748b; font-size: 13px; }
.stream-status.interrupted { color: #b45309; }
.stream-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; animation: pulse 1s ease-in-out infinite; }
@keyframes pulse { 50% { opacity: .3; } }
@media (prefers-reduced-motion: reduce) { .stream-dot { animation: none; } }
</style>
