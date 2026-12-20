import type { StepRun } from './api/client'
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

// What the owner sees: five phases over the eight pipeline steps
export type Phase = {
  key: string
  label: string
  steps: string[]
  hint: string // what to do here, shown above the phase's panels
  action: string // the button that runs the phase's steps
}
export const PHASES: Phase[] = [
  {
    key: 'footage',
    label: 'Footage',
    steps: ['ingest'],
    hint: 'Pick the clips this video is made from out of the Media pool, or paste a URL or upload a file.',
    action: 'Download footage',
  },
  {
    key: 'analysis',
    label: 'Analysis',
    steps: ['analyze', 'tag'],
    hint: 'Automatic: footage is cut into scenes and AI describes each one so the script can match them.',
    action: 'Analyze scenes',
  },
  {
    key: 'script',
    label: 'Script',
    steps: ['script'],
    hint: 'Give a topic (or let AI pick one), then write the script. Edit it freely; QC checks the 2-second hook.',
    action: 'Write script',
  },
  {
    key: 'assemble',
    label: 'Voice & clips',
    steps: ['voice', 'edit'],
    hint: 'The narration is voiced and every sentence gets a clip. Reorder clips or fix a crop, then preview.',
    action: 'Voice and assemble',
  },
  {
    key: 'result',
    label: 'Result',
    steps: ['preview', 'render'],
    hint: 'Watch the preview, render the final video, then approve it or send it back with a note.',
    action: 'Render final video',
  },
]
export const phaseOf = (step: string) => PHASES.find((p) => p.steps.includes(step)) ?? PHASES[0]

// Steps with a quality gate (pipeline/qc GATES)
export const QC_STEPS = ['script', 'voice', 'edit', 'render']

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
  done: 'badge-success',
  ready: 'badge-success',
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

const BUSY_STATUS = ['reserved', 'queued', 'running']

/** Output made before, but the step behind it has changed since: pending again, or older than its input. */
export function isStale(
  run: StepRun | undefined,
  upstream: StepRun | undefined,
  hasOutput: boolean,
) {
  if (!run || !hasOutput || BUSY_STATUS.includes(run.status)) return false
  if (run.status === 'pending') return true
  return (
    run.status === 'done' &&
    !!upstream?.finished_at &&
    !!run.finished_at &&
    Date.parse(upstream.finished_at) > Date.parse(run.finished_at)
  )
}
