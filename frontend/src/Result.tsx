// Result phase: preview and final video side by side, each knowing if the clips changed since.
import { fileUrl, type ReviewItem, type StepRun } from './api/client'
import { isStale } from './labels'
import { VideoPlayer } from './Player'
import { QcIssues, ReviewActions } from './Review'
import { ago } from './ui'

function State({ run, stale }: { run?: StepRun; stale: boolean }) {
  if (run?.status !== 'done' && !stale)
    return <span className="badge badge-ghost badge-sm">Not made</span>
  return stale ? (
    <span className="badge badge-warning badge-sm">Out of date</span>
  ) : (
    <span className="badge badge-success badge-sm">Up to date</span>
  )
}

function VideoCard({
  projectId,
  run,
  title,
  file,
  stale,
  busy,
  regenerate,
  extra,
}: {
  projectId: string
  run?: StepRun
  title: string
  file: string
  stale: boolean
  busy: boolean
  regenerate: () => void
  extra?: React.ReactNode
}) {
  // An out-of-date file is still on disk, so it can be watched while the new one is made
  const made = !!run?.finished_at && (run.status === 'done' || stale)
  return (
    <div className="space-y-3 rounded-box border border-base-300 bg-base-100 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="font-semibold">{title}</h3>
          <State run={run} stale={stale} />
        </div>
        {run?.finished_at && made && (
          <span className="text-xs text-base-content/60">made {ago(run.finished_at)}</span>
        )}
      </div>
      {made ? (
        <VideoPlayer
          src={`${fileUrl(projectId, file)}?v=${run?.finished_at}`}
          label={title}
          className={stale ? 'opacity-60' : ''}
        />
      ) : (
        <div className="grid aspect-[9/16] max-h-[40vh] place-items-center rounded-box bg-base-200 text-sm text-base-content/50">
          Not made yet
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={`btn btn-sm ${stale ? 'btn-warning' : 'btn-ghost'}`}
          disabled={busy}
          onClick={regenerate}
        >
          Regenerate {title.toLowerCase()}
        </button>
        {extra}
      </div>
    </div>
  )
}

export function ResultPanel({
  projectId,
  projectName,
  edit,
  preview,
  render,
  busy,
  inReview,
  approved,
  onRun,
  onReviewed,
}: {
  projectId: string
  projectName: string
  edit?: StepRun
  preview?: StepRun
  render?: StepRun
  busy: boolean
  inReview?: ReviewItem
  approved: boolean
  onRun: (start: string, end: string) => void
  onReviewed: () => void
}) {
  const previewStale = isStale(preview, edit, !!preview?.finished_at)
  const renderStale = isStale(render, edit, !!render?.finished_at)
  const rendered = render?.status === 'done'
  const stale = previewStale || renderStale

  return (
    <section aria-label="Result" className="space-y-4">
      <div className="stats stats-vertical w-full border border-base-300 sm:stats-horizontal">
        <div className="stat py-3">
          <div className="stat-title">Preview</div>
          <div className="stat-value text-lg">
            <State run={preview} stale={previewStale} />
          </div>
        </div>
        <div className="stat py-3">
          <div className="stat-title">Final video</div>
          <div className="stat-value text-lg">
            <State run={render} stale={renderStale} />
          </div>
        </div>
        <div className="stat py-3">
          <div className="stat-title">Review</div>
          <div className="stat-value text-lg">
            {!rendered ? (
              <span className="badge badge-ghost badge-sm">Nothing to review</span>
            ) : renderStale ? (
              <span className="badge badge-warning badge-sm">Re-render first</span>
            ) : inReview ? (
              <span className="badge badge-warning badge-sm">Awaiting you</span>
            ) : approved ? (
              <span className="badge badge-success badge-sm">Approved</span>
            ) : null}
          </div>
        </div>
      </div>

      {stale && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-box border border-warning/50 bg-warning/10 p-3"
        >
          <p className="text-sm">
            <span className="font-semibold">Out of date.</span> The clips changed after{' '}
            {previewStale && renderStale
              ? 'these were'
              : previewStale
                ? 'the preview was'
                : 'the final video was'}{' '}
            made. The old file stays below until you regenerate.
          </p>
          {previewStale && renderStale && (
            <button
              type="button"
              className="btn btn-warning btn-sm"
              disabled={busy}
              onClick={() => onRun('preview', 'render')}
            >
              Regenerate both
            </button>
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <VideoCard
          projectId={projectId}
          run={preview}
          title="Preview"
          file="preview.mp4"
          stale={previewStale}
          busy={busy}
          regenerate={() => onRun('preview', 'preview')}
        />
        <VideoCard
          projectId={projectId}
          run={render}
          title="Final video"
          file="render.mp4"
          stale={renderStale}
          busy={busy}
          regenerate={() => onRun('render', 'render')}
          extra={
            rendered && (
              <a
                href={`${fileUrl(projectId, 'render.mp4')}?v=${render?.finished_at}`}
                download={`${projectName}.mp4`}
                className="btn btn-outline btn-sm"
              >
                Download
              </a>
            )
          }
        />
      </div>

      {rendered && (
        <div
          className={`space-y-3 rounded-box border p-4 ${
            inReview && !renderStale ? 'border-warning/40' : 'border-base-300'
          }`}
        >
          <h3 className="font-semibold">Review</h3>
          {renderStale ? (
            <p className="text-sm text-base-content/70">
              Regenerate the final video before approving it: the version above is not what the
              clips say now.
            </p>
          ) : inReview ? (
            <>
              <QcIssues item={inReview} />
              <ReviewActions projectId={projectId} onDone={onReviewed} />
            </>
          ) : (
            <p className="text-sm text-base-content/70">
              {approved ? 'Approved: ready to download.' : 'Nothing waiting for review.'}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
