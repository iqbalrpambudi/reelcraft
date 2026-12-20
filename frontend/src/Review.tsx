import { useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage, fileUrl, useFileSize, type ReviewItem } from './api/client'
import { VideoPlayer } from './Player'
import { SEVERITY_TONE, STEP_LABEL, when } from './labels'
import { toast } from './ui'

/** A rendered video waiting for approval, as listed in the Studio's Review tab. */
export function ReviewEntry({ item, onDone }: { item: ReviewItem; onDone: () => void }) {
  const src = `${fileUrl(item.project_id, 'render.mp4')}?v=${item.since ?? ''}`
  const size = useFileSize(src)
  return (
    <li className="flex min-w-0 gap-4 rounded-box bg-base-100 p-4">
      <VideoPlayer src={src} label={`Video ${item.name}`} />
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="min-w-0 space-y-2">
          <Link
            to={`/projects/${item.project_id}?step=render`}
            className="link block truncate text-lg font-semibold"
          >
            {item.name}
          </Link>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 pt-1 text-xs text-base-content/60">
            <span className="badge badge-warning badge-soft badge-sm">Needs review</span>
            {size && <span className="badge badge-ghost badge-sm">{size}</span>}
            {item.since && <span className="ml-1">{when(item.since)}</span>}
          </div>
        </div>
        <QcIssues item={item} />
        <ReviewActions projectId={item.project_id} onDone={onDone} />
      </div>
    </li>
  )
}

export function QcIssues({ item }: { item: ReviewItem }) {
  if (item.issues.length === 0) return null
  return (
    <ul className="space-y-1 text-sm" aria-label="QC findings">
      {item.issues.map((issue, k) => (
        <li key={k} className="flex items-baseline gap-2">
          <span className={`badge badge-xs ${SEVERITY_TONE[issue.severity] ?? ''}`}>
            {issue.severity}
          </span>
          {issue.message}
        </li>
      ))}
    </ul>
  )
}

/** Approve the render, or send it back with a note for the script. */
export function ReviewActions({ projectId, onDone }: { projectId: string; onDone: () => void }) {
  const [note, setNote] = useState('')
  const path = { project_id: projectId }

  const act = async (call: Promise<{ error?: unknown }>, done: string) => {
    const { error } = await call
    if (error) return toast(errorMessage(error), 'error')
    setNote('')
    toast(done)
    onDone()
  }

  const approve = () =>
    act(
      api.POST('/api/v1/projects/{project_id}/review/approve', {
        params: { path },
      }),
      'Approved: ready to download.',
    )

  const reject = (e: React.FormEvent) => {
    e.preventDefault()
    act(
      api.POST('/api/v1/projects/{project_id}/review/reject', {
        params: { path },
        body: { note },
      }),
      'Sent back: the script is being made again.',
    )
  }

  return (
    <form onSubmit={reject} className="space-y-2">
      <label htmlFor={`note-${projectId}`} className="sr-only">
        What to fix
      </label>
      <textarea
        id={`note-${projectId}`}
        className="textarea w-full"
        rows={2}
        placeholder="What to fix, e.g. a sharper hook, drop the blurry clip"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-success btn-sm" onClick={approve}>
          Approve
        </button>
        <button type="submit" className="btn btn-sm" disabled={!note.trim()}>
          Make again with this note
        </button>
      </div>
    </form>
  )
}

/** Why a step failed, with a retry. */
export function FailedNote({
  step,
  error,
  onRetry,
}: {
  step: string
  error: string
  onRetry?: () => void
}) {
  return (
    <div role="alert" className="alert alert-error alert-soft items-start">
      <div className="min-w-0 flex-1 text-sm whitespace-pre-wrap">
        <span className="font-semibold">{STEP_LABEL[step] ?? step} failed: </span>
        {error}
      </div>
      {onRetry && (
        <button type="button" className="btn btn-sm" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  )
}
