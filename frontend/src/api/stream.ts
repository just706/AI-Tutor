import { ApiError, TOKEN_KEY } from './http'

export interface StreamOptions {
  onDelta: (text: string) => void
  onStatus: (message: string) => void
  signal?: AbortSignal
}

// 按 SSE 事件边界解析；UTF-8 字符、换行和 JSON 都可能横跨网络分片。
export async function readChatStream<T>(response: Response, options: StreamOptions): Promise<T> {
  if (!response.ok || !response.headers.get('content-type')?.includes('text/event-stream')) {
    const body = await response.json().catch(() => null)
    const code = body?.code || response.status || 500
    if (code === 401) localStorage.removeItem(TOKEN_KEY)
    throw new ApiError(code, body?.message || '无法建立回答连接，请稍后重试')
  }
  if (!response.body) throw new ApiError(500, '浏览器无法读取流式回答')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      if (buffer.length > 1_048_576) throw new ApiError(500, '回答数据超出限制')
      let boundary: RegExpExecArray | null
      while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
        const block = buffer.slice(0, boundary.index)
        buffer = buffer.slice(boundary.index + boundary[0].length)
        let event = 'message'
        const data: string[] = []
        for (const line of block.split(/\r?\n/)) {
          if (line.startsWith('event:')) event = line.slice(6).trim()
          if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''))
        }
        if (!data.length) continue
        const payload = JSON.parse(data.join('\n'))
        if (event === 'error') {
          if (payload.code === 401) localStorage.removeItem(TOKEN_KEY)
          throw new ApiError(payload.code || 500, payload.message || '回答生成失败')
        }
        if (event === 'done') {
          if (typeof payload?.answer !== 'string') throw new ApiError(500, '回答格式无效')
          return payload as T
        }
        if (event === 'delta' && typeof payload.text === 'string') options.onDelta(payload.text)
        if (event === 'status' && typeof payload.message === 'string') options.onStatus(payload.message)
      }
      if (done) throw new ApiError(500, '回答连接已中断，请检查会话记录后重试')
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export async function requestStream<T>(url: string, data: unknown, options: StreamOptions): Promise<T> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  options.signal?.addEventListener('abort', abort, { once: true })
  if (options.signal?.aborted) abort()
  const timeout = setTimeout(abort, 120000)
  try {
    const token = localStorage.getItem(TOKEN_KEY)
    const response = await fetch((import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '') + url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(data),
      signal: controller.signal
    })
    return await readChatStream<T>(response, options)
  } finally {
    clearTimeout(timeout)
    options.signal?.removeEventListener('abort', abort)
  }
}
