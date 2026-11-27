import { ApiError } from '../../api/http'
import type { DemoAttempt, DemoCourse, DemoProgress, DemoState } from './types'

const path = (slug: string) => `/demos/${encodeURIComponent(slug)}`
async function requestDemo<T>(token: string, method: string, url: string, data?: unknown): Promise<T> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 15000)
  try {
    const response = await fetch(`${import.meta.env.VITE_API_BASE_URL || '/api'}${url}`, {
      method, signal: controller.signal, headers: { Authorization: `Bearer ${token}`, ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(data === undefined ? {} : { body: JSON.stringify(data) })
    })
    const result = await response.json() as { code: number; message?: string; data: T }
    if (!response.ok || result.code !== 200) throw new ApiError(result.code || response.status, result.message || '请求失败')
    return result.data
  } finally { clearTimeout(timeout) }
}

export const listDemos = (token: string) => requestDemo<DemoCourse[]>(token, 'GET', '/demos')
export const getDemo = (token: string, slug: string) => requestDemo<DemoCourse>(token, 'GET', path(slug))
export const getDemoProgress = (token: string, slug: string) => requestDemo<DemoProgress>(token, 'GET', `${path(slug)}/progress`)
export const saveDemoProgress = (token: string, slug: string, contentVersion: string, revision: number, state: DemoState) =>
  requestDemo<DemoProgress>(token, 'PUT', `${path(slug)}/progress`, { contentVersion, stateVersion: 1, revision, state })
export const submitDemoAttempt = (token: string, slug: string, data: { contentVersion: string; questionId: string; answer: string; requestId: string }) =>
  requestDemo<DemoAttempt>(token, 'POST', `${path(slug)}/attempts`, data)
