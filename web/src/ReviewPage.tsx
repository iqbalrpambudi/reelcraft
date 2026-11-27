import { useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage, fileUrl, useReview, type ReviewItem } from './api/client'
import { SEVERITY_TONE, STEP_LABEL, when } from './labels'
import { Card, Empty } from './ui'

const SECTIONS: { reason: ReviewItem['reason']; title: string; empty: string }[] = [
  { reason: 'post', title: 'Ready to post', empty: 'No Autopilot video waiting for approval.' },
  { reason: 'stills', title: 'Stills to approve', empty: 'No storyboard waiting at its stills.' },
  { reason: 'failed', title: 'Failed', empty: 'Nothing failed.' },
]

/** The owner's one place to decide: approve or reject videos, approve stills, see failures. */
export function ReviewPage() {
  const [items, reload] = useReview()
  return (
    <>
      <h1 className="text-2xl font-bold">Review</h1>
      {!items ? (
        <span className="loading loading-spinner" aria-label="Loading" />
      ) : (
        SECTIONS.map(({ reason, title, empty }) => {
          const here = items.filter((i) => i.reason === reason)
          return (
            <Card key={reason} id={`review-${reason}`} title={`${title} (${here.length})`}>
              {here.length === 0 ? (
                <Empty>{empty}</Empty>
              ) : (
                <ul className="grid gap-4">
                  {here.map((item) => (
                    <ReviewEntry key={item.project_id} item={item} onDone={reload} />
                  ))}
                </ul>
              )}
            </Card>
          )
        })
      )}
    </>
  )
}

function ReviewEntry({ item, onDone }: { item: ReviewItem; onDone: () => void }) {
  const [note, setNote] = useState('')
  const [message, setMessage] = useState('')
  const path = { project_id: item.project_id }
  const version = item.since ?? ''

  const act = async (call: Promise<{ error?: unknown }>, done: string) => {
    const { error } = await call
    if (error) return setMessage(errorMessage(error))
    setNote('')
    setMessage(done)
    onDone()
  }

  const approve = () =>
    item.reason === 'stills'
      ? act(
          api.POST('/api/v1/projects/{project_id}/explainer/approve', { params: { path } }),
          'Approved: voice-over and render are queued.',
        )
      : act(
          api.POST('/api/v1/projects/{project_id}/review/approve', { params: { path } }),
          'Approved: it takes the next free slot.',
        )

  const reject = (e: React.FormEvent) => {
    e.preventDefault()
    act(
      api.POST('/api/v1/projects/{project_id}/review/reject', { params: { path }, body: { note } }),
      'Sent back to be made again.',
    )
  }

  const retry = () =>
    act(
      api.POST('/api/v1/projects/{project_id}/run', {
        params: { path },
        body: { start: item.step, end: null },
      }),
      'Running again.',
    )

  return (
    <li className="grid gap-4 rounded-box border border-base-300 p-4 md:grid-cols-[12rem_1fr]">
      {item.reason === 'post' && (
        <video
          controls
          preload="metadata"
          className="max-h-80 w-full rounded-box bg-black"
          src={`${fileUrl(item.project_id, 'render.mp4')}?v=${version}`}
          aria-label={`Video ${item.name}`}
        />
      )}
      {item.reason === 'stills' && (
        <img
          src={`${fileUrl(item.project_id, 'stills/contact-sheet.png')}?v=${version}`}
          alt={`Key frames of ${item.name}`}
          className="w-full rounded-box bg-base-300"
        />
      )}
      <div className={`min-w-0 space-y-3 ${item.reason === 'failed' ? 'md:col-span-2' : ''}`}>
        <div>
          <Link
            to={`/projects/${item.project_id}?step=${item.step}`}
            className="link font-semibold"
          >
            {item.name}
          </Link>
          <div className="text-xs text-base-content/60">
            {[item.kind, item.autopilot ? 'Autopilot' : 'manual', item.niche]
              .filter(Boolean)
              .join(' · ')}
            {item.since && ` · ${when(item.since)}`}
          </div>
        </div>
        {item.detail && (
          <p className="alert alert-error alert-soft text-sm whitespace-pre-wrap">
            {STEP_LABEL[item.step] ?? item.step}: {item.detail}
          </p>
        )}
        {item.issues.length > 0 && (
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
        )}
        <form onSubmit={reject} className="space-y-2">
          <label htmlFor={`note-${item.project_id}`} className="sr-only">
            What to fix
          </label>
          <textarea
            id={`note-${item.project_id}`}
            className="textarea w-full"
            rows={2}
            placeholder="What to fix, e.g. a sharper hook, drop the blurry clip"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            {item.reason === 'failed' ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={retry}>
                Retry {STEP_LABEL[item.step] ?? item.step}
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" onClick={approve}>
                {item.reason === 'stills' ? 'Approve & render' : 'Approve for a slot'}
              </button>
            )}
            <button type="submit" className="btn btn-sm" disabled={!note.trim()}>
              Make again with this note
            </button>
          </div>
        </form>
        {message && (
          <p role="status" className="text-sm">
            {message}
          </p>
        )}
      </div>
    </li>
  )
}
