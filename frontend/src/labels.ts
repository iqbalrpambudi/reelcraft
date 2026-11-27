import type { Theme } from './api/client'

// Shown in the UI for the pipeline's step and status names
export const STEP_LABEL: Record<string, string> = {
  ingest: 'Ingest media',
  analyze: 'Scene analysis',
  tag: 'AI description',
  script: 'Script',
  voice: 'Voice',
  edit: 'Assemble clips',
  preview: 'Preview',
  render: 'Render',
  // explainer projects
  storyboard: 'Storyboard (AI)',
  stills: 'Stills & approval',
}
export const STATUS_LABEL: Record<string, string> = {
  pending: 'not run',
  reserved: 'reserved',
  queued: 'queued',
  running: 'running',
  done: 'done',
  failed: 'failed',
  cancelled: 'cancelled',
}

// Steps with a quality gate, per kind of project (pipeline/qc GATES)
export const QC_STEPS: Record<string, string[]> = {
  reel: ['script', 'voice', 'edit', 'render'],
  explainer: ['stills', 'render'],
}

// daisyUI badge color per QC severity
export const SEVERITY_TONE: Record<string, string> = {
  blocker: 'badge-error',
  major: 'badge-warning',
  minor: 'badge-ghost',
}

// daisyUI badge color per status, shared by steps, jobs and posts
export const STATUS_TONE: Record<string, string> = {
  reserved: 'badge-info',
  queued: 'badge-info',
  running: 'badge-primary',
  uploading: 'badge-primary',
  producing: 'badge-primary',
  done: 'badge-success',
  ready: 'badge-success',
  review: 'badge-warning',
  failed: 'badge-error',
}

// m:ss, for durations shown in the panels
export const formatTime = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`

// Short local date and time, for jobs, slots and posts
export const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    dateStyle: 'short',
    timeStyle: 'short',
  })

export const ENGINE_LABEL: Record<Theme['engine'], string> = {
  remotion: 'Remotion',
  anicraft: 'Anicraft',
}

/** "2D · Paper cut · Remotion" for an explainer theme key. */
export const themeLabel = (themes: Theme[], key: string) => {
  const t = themes.find((x) => x.key === key)
  return t ? `${t.dimension.toUpperCase()} · ${t.label} · ${ENGINE_LABEL[t.engine]}` : key
}
