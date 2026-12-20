import { useEffect, useState } from 'react'
import createClient from 'openapi-fetch'
import type { components, paths } from './schema'

// Same origin: served by `reelcraft serve`, or proxied by Vite in development
export const api = createClient<paths>()

type Schemas = components['schemas']
export type Project = Schemas['ProjectOut']
export type ProjectSummary = Schemas['ProjectSummary']
export type Media = Schemas['MediaOut']
export type Scene = Schemas['SceneOut']
export type StepRun = Schemas['StepRunOut']
export type SettingItem = Schemas['SettingOut']
export type AICheck = Schemas['AICheck']
export type Timeline = Schemas['Timeline']
export type FramingIn = Schemas['FramingIn']
export type ActiveStep = Schemas['ActiveStep']
export type Job = Schemas['JobOut']
export type Found = Schemas['FoundOut']
export type FinderSource = Schemas['SourceOut']
export type FinderStatus = Schemas['StatusOut']
export type ReviewItem = Schemas['ReviewItem']
export type QcReport = Schemas['ReportOut']
export type AIProvider = Schemas['ProviderInfo']

/** URL of a file inside a project's data dir (thumbnails, media, renders). */
export const fileUrl = (projectId: string, path: string) =>
  `/api/v1/projects/${projectId}/files/${path}`

/** Our handler returns `detail` as a string; FastAPI validation errors return a list. */
export function errorMessage(error: unknown): string {
  const detail = (error as { detail?: unknown } | undefined)?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) return detail.map((d: { msg: string }) => d.msg).join(', ')
  return 'Something went wrong'
}

const QUEUE_POLL_MS = 3000

/** Steps running or waiting across all projects, refreshed every few seconds. */
export function useQueue(): ActiveStep[] {
  const [queue, setQueue] = useState<ActiveStep[]>([])
  useEffect(() => {
    let alive = true
    const load = () =>
      api.GET('/api/v1/queue').then(({ data }) => {
        if (alive && data) setQueue(data)
      })
    load()
    const timer = setInterval(load, QUEUE_POLL_MS)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [])
  return queue
}

/** Items waiting for a decision; refetched whenever a run starts or ends. */
export function useReview(): [ReviewItem[] | undefined, () => void] {
  const queue = useQueue()
  const queueKey = queue.map((q) => `${q.project_id}:${q.step}:${q.status}`).join()
  const [items, setItems] = useState<ReviewItem[]>()
  const [reloads, setReloads] = useState(0)
  useEffect(() => {
    api.GET('/api/v1/review').then(({ data }) => setItems(data))
  }, [queueKey, reloads])
  return [items, () => setReloads((n) => n + 1)]
}

/** "12.3 MB" for a served file, from a HEAD request; undefined until known. */
export function useFileSize(url: string) {
  const [size, setSize] = useState<string>()
  useEffect(() => {
    let live = true
    fetch(url, { method: 'HEAD' })
      .then((r) => Number(r.headers.get('content-length')))
      .then((n) => {
        if (live && n > 0)
          setSize(n < 1e6 ? `${Math.round(n / 1e3)} KB` : `${(n / 1e6).toFixed(1)} MB`)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [url])
  return size
}
