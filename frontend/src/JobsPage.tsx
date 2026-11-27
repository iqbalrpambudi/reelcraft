import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, useQueue, type Job } from './api/client'
import { STATUS_LABEL, STATUS_TONE, STEP_LABEL, when } from './labels'
import { Card, Empty } from './ui'

const took = (job: Job) => {
  if (!job.finished_at) return ''
  const sec = (Date.parse(job.finished_at) - Date.parse(job.started_at)) / 1000
  return sec < 60 ? `${Math.round(sec)}s` : `${Math.round(sec / 60)} min`
}

export function JobsPage() {
  const queue = useQueue()
  const [jobs, setJobs] = useState<Job[]>()
  const queueKey = queue.map((q) => `${q.project_id}:${q.step}:${q.status}`).join()

  // History changes when something starts or ends, which is when the queue changes
  useEffect(() => {
    api.GET('/api/v1/jobs').then(({ data }) => setJobs(data))
  }, [queueKey])

  return (
    <>
      <h1 className="text-2xl font-bold">Jobs</h1>
      <Card id="queue-title" title="Queue">
        {queue.length === 0 ? (
          <Empty>Nothing running or waiting.</Empty>
        ) : (
          <ol className="list">
            {queue.map((q) => (
              <li key={`${q.project_id}-${q.step}`} className="list-row items-center px-0">
                <div className="list-col-grow min-w-0">
                  <Link
                    to={`/projects/${q.project_id}?step=${q.step}`}
                    className="link link-hover font-medium"
                  >
                    {q.project_name}
                  </Link>
                  <span className="text-base-content/60"> · {STEP_LABEL[q.step] ?? q.step}</span>
                  {q.message && <div className="text-xs text-base-content/60">{q.message}</div>}
                  {q.status === 'running' && (
                    <progress
                      className="progress progress-primary mt-1"
                      max={100}
                      value={q.progress}
                      aria-label={`Progress ${q.step}`}
                    />
                  )}
                </div>
                <span className={`badge badge-sm ${STATUS_TONE[q.status] ?? 'badge-ghost'}`}>
                  {STATUS_LABEL[q.status] ?? q.status}
                  {q.status === 'running' && ` ${q.progress}%`}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Card>

      <Card id="history-title" title="History">
        {!jobs ? (
          <span className="loading loading-spinner" aria-label="Loading" />
        ) : jobs.length === 0 ? (
          <Empty>No runs yet.</Empty>
        ) : (
          <ol className="list">
            {jobs.map((j) => (
              <li key={j.id} className="list-row items-center px-0">
                <div className="list-col-grow min-w-0">
                  <Link
                    to={`/projects/${j.project_id}?step=${j.step ?? j.steps[0]}`}
                    className="link link-hover font-medium"
                  >
                    {j.project_name}
                  </Link>
                  <span className="text-sm text-base-content/60">
                    {' '}
                    ·{' '}
                    {j.steps
                      .map((st) => STEP_LABEL[st] ?? st)
                      .filter((_, i, all) => i === 0 || i === all.length - 1)
                      .join(' → ')}
                  </span>
                  {j.error && (
                    <div className="text-xs text-error">
                      {STEP_LABEL[j.step ?? ''] ?? j.step}: {j.error}
                    </div>
                  )}
                </div>
                <div className="grid justify-items-end gap-1 text-xs">
                  <span className={`badge badge-sm ${STATUS_TONE[j.status] ?? 'badge-ghost'}`}>
                    {STATUS_LABEL[j.status] ?? j.status}
                  </span>
                  <span className="text-base-content/60">
                    {when(j.started_at)} {took(j) && `· ${took(j)}`}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </>
  )
}
