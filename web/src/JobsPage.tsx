import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage, usePosts, useQueue, type Autopilot, type Job } from './api/client'
import { STATUS_LABEL, STATUS_TONE, STEP_LABEL } from './labels'
import { PostList } from './Posts'
import { Card, Empty } from './ui'

const when = (iso: string) =>
  new Date(iso).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })

const took = (job: Job) => {
  if (!job.finished_at) return ''
  const sec = (Date.parse(job.finished_at) - Date.parse(job.started_at)) / 1000
  return sec < 60 ? `${Math.round(sec)} dtk` : `${Math.round(sec / 60)} mnt`
}

export function JobsPage() {
  const queue = useQueue()
  const [posts, reloadPosts] = usePosts()
  const [jobs, setJobs] = useState<Job[]>()
  const queueKey = queue.map((q) => `${q.project_id}:${q.step}:${q.status}`).join()

  // History changes when something starts or ends, which is when the queue changes
  useEffect(() => {
    api.GET('/api/v1/jobs').then(({ data }) => setJobs(data))
  }, [queueKey])

  return (
    <>
      <h1 className="text-2xl font-bold">Jobs</h1>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card id="queue-title" title="Antrean">
          {queue.length === 0 ? (
            <Empty>Tidak ada yang berjalan atau menunggu.</Empty>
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

        <AutopilotPanel refreshKey={queueKey} />
      </div>

      <Card id="posts-title" title="Posting">
        {posts?.length ? (
          <PostList posts={posts} onChange={reloadPosts} showProject />
        ) : (
          <Empty>Belum ada posting.</Empty>
        )}
      </Card>

      <Card id="history-title" title="Riwayat">
        {!jobs ? (
          <span className="loading loading-spinner" aria-label="Memuat" />
        ) : jobs.length === 0 ? (
          <Empty>Belum ada run.</Empty>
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

const POOL_STATE: Record<string, string> = {
  producing: 'diproduksi',
  ready: 'siap, menunggu slot',
  failed: 'gagal',
}

function AutopilotPanel({ refreshKey }: { refreshKey: string }) {
  const [status, setStatus] = useState<Autopilot>()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const load = () =>
    api.GET('/api/v1/autopilot').then(({ data, error }) => {
      setStatus(data)
      if (error) setMessage(errorMessage(error))
    })
  useEffect(() => {
    load()
  }, [refreshKey])

  const produce = async () => {
    setBusy(true)
    setMessage('Mencari ide dan footage...')
    const { error } = await api.POST('/api/v1/autopilot/produce')
    setBusy(false)
    setMessage(error ? errorMessage(error) : 'Video baru masuk antrean.')
    load()
  }

  return (
    <Card
      id="autopilot-title"
      title="Autopilot"
      actions={
        <button type="button" className="btn btn-sm" onClick={produce} disabled={busy}>
          Buat video sekarang
        </button>
      }
    >
      {status && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className={`badge ${status.enabled ? 'badge-success' : 'badge-ghost'}`}>
              {status.enabled ? 'Aktif' : 'Mati'}
            </span>
            <span>
              {status.platforms.length
                ? `posting ke ${status.platforms.join(', ')}`
                : 'belum ada akun terhubung'}
            </span>
            <Link to="/settings" className="link ml-auto">
              atur
            </Link>
          </div>
          <div className="stats stats-vertical border border-base-300 sm:stats-horizontal">
            <div className="stat py-3">
              <div className="stat-title">Pool</div>
              <div className="stat-value text-2xl">
                {status.pool.length}/{status.pool_size}
              </div>
            </div>
            {status.enabled && status.next_production && (
              <div className="stat py-3">
                <div className="stat-title">Produksi berikutnya</div>
                <div className="stat-value text-base">{when(status.next_production)}</div>
              </div>
            )}
          </div>
          {status.free_slots.length > 0 && (
            <p className="text-xs text-base-content/60">
              Slot kosong: {status.free_slots.slice(0, 3).map(when).join(', ')}
            </p>
          )}
          {status.pool.length > 0 && (
            <ol className="list">
              {status.pool.map((item) => (
                <li key={item.project_id} className="list-row items-center px-0">
                  <Link to={`/projects/${item.project_id}`} className="list-col-grow link link-hover">
                    {item.name}
                  </Link>
                  <span className={`badge badge-sm ${STATUS_TONE[item.state] ?? 'badge-ghost'}`}>
                    {POOL_STATE[item.state]}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </Card>
  )
}
