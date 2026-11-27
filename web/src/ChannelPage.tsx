import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import {
  api,
  errorMessage,
  usePosts,
  useQueue,
  type Autopilot,
  type Niche,
  type NicheIn,
} from './api/client'
import { STATUS_TONE, when } from './labels'
import { PostList } from './Posts'
import { Card, Empty } from './ui'

/** The one channel: what it is about (niches), how Autopilot fills it, and what went out. */
export function ChannelPage() {
  const queue = useQueue()
  const [posts, reloadPosts] = usePosts()
  // Autopilot's pool changes when a run starts or ends, which is when the queue changes
  const queueKey = queue.map((q) => `${q.project_id}:${q.step}:${q.status}`).join()
  const [niches, setNiches] = useState(0)

  return (
    <>
      <h1 className="text-2xl font-bold">Channel</h1>
      <div className="grid gap-6 lg:grid-cols-2">
        <NichesPanel onChange={() => setNiches((n) => n + 1)} />
        <AutopilotPanel refreshKey={`${queueKey}-${niches}`} />
      </div>
      <Card id="posts-title" title="Posts">
        {posts?.length ? (
          <PostList posts={posts} onChange={reloadPosts} showProject />
        ) : (
          <Empty>No posts yet.</Empty>
        )}
      </Card>
    </>
  )
}

const BLANK: NicheIn = { theme: '', kind: 'reel', style: 'auto' }

/** Themes Autopilot takes turns between, top to bottom, each with its video format. */
function NichesPanel({ onChange }: { onChange: () => void }) {
  const [niches, setNiches] = useState<Niche[]>()
  const [explainerStyles, setExplainerStyles] = useState<Record<string, string>>({})
  const [anicraftStyles, setAnicraftStyles] = useState<Record<string, string>>({})
  const [editing, setEditing] = useState<string>() // niche id, or 'new'
  const [draft, setDraft] = useState<NicheIn>(BLANK)
  const [message, setMessage] = useState('')

  const load = () => api.GET('/api/v1/niches').then(({ data }) => setNiches(data))
  useEffect(() => {
    load()
    api.GET('/api/v1/explainer-styles').then(({ data }) => setExplainerStyles(data ?? {}))
    api.GET('/api/v1/anicraft-styles').then(({ data }) => setAnicraftStyles(data ?? {}))
  }, [])

  const done = (error: unknown) => {
    if (error) return setMessage(errorMessage(error))
    setEditing(undefined)
    setMessage('')
    load()
    onChange()
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const { error } =
      editing === 'new'
        ? await api.POST('/api/v1/niches', { body: draft })
        : await api.PUT('/api/v1/niches/{niche_id}', {
            params: { path: { niche_id: editing ?? '' } },
            body: draft,
          })
    done(error)
  }

  const remove = async (n: Niche) => {
    if (!confirm(`Delete niche "${n.theme}"? Its videos stay.`)) return
    const { error } = await api.DELETE('/api/v1/niches/{niche_id}', {
      params: { path: { niche_id: n.id } },
    })
    done(error)
  }

  const edit = (id: string, from: NicheIn) => {
    setEditing(id)
    setDraft({ theme: from.theme, kind: from.kind, style: from.style })
  }

  const styles = draft.kind === 'anicraft' ? anicraftStyles : explainerStyles
  const onKindChange = (kind: NicheIn['kind']) => {
    setDraft({
      ...draft,
      kind,
      style: kind === 'anicraft' ? '2d-flat' : 'auto',
    })
  }

  const form = (
    <form onSubmit={save} className="space-y-2" aria-label="Niche">
      <label htmlFor="niche-theme" className="sr-only">
        Theme
      </label>
      <textarea
        id="niche-theme"
        className="textarea w-full"
        rows={2}
        placeholder="e.g. Odd borders and the history behind them"
        value={draft.theme}
        onChange={(e) => setDraft({ ...draft, theme: e.target.value })}
        required
      />
      <div className="join w-full">
        <label htmlFor="niche-kind" className="sr-only">
          Format
        </label>
        <select
          id="niche-kind"
          className="select join-item"
          value={draft.kind}
          onChange={(e) => onKindChange(e.target.value as NicheIn['kind'])}
        >
          <option value="reel">Reel (footage)</option>
          <option value="explainer">Explainer (animated)</option>
          <option value="anicraft">Anicraft (2D SVG)</option>
        </select>
        {(draft.kind === 'explainer' || draft.kind === 'anicraft') && (
          <>
            <label htmlFor="niche-style" className="sr-only">
              Style
            </label>
            <select
              id="niche-style"
              className="select join-item"
              value={draft.style}
              onChange={(e) => setDraft({ ...draft, style: e.target.value })}
            >
              {Object.keys(styles).map((key) => (
                <option key={key} value={key}>
                  {key}
                </option>
              ))}
            </select>
          </>
        )}
        <button type="submit" className="btn btn-primary join-item">
          Save
        </button>
        <button type="button" className="btn join-item" onClick={() => setEditing(undefined)}>
          Cancel
        </button>
      </div>
    </form>
  )

  return (
    <Card
      id="niches-title"
      title="Niches"
      actions={
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => edit('new', BLANK)}
          disabled={editing !== undefined}
        >
          Add niche
        </button>
      }
    >
      <p className="text-sm text-base-content/60">
        Autopilot makes each video for the next niche in this order.
      </p>
      {!niches ? (
        <span className="loading loading-spinner" aria-label="Loading" />
      ) : niches.length === 0 && editing !== 'new' ? (
        <Empty>No niches: Autopilot has nothing to make.</Empty>
      ) : (
        <ol className="list">
          {niches.map((n) =>
            editing === n.id ? (
              <li key={n.id} className="py-2">
                {form}
              </li>
            ) : (
              <li key={n.id} className="list-row items-center px-0">
                <div className="list-col-grow min-w-0">
                  <div>{n.theme}</div>
                  <div className="text-xs text-base-content/60">
                    {n.kind === 'reel' ? 'reel' : `${n.kind} · ${n.style}`}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => edit(n.id, n as NicheIn)}
                  disabled={editing !== undefined}
                >
                  Edit<span className="sr-only"> {n.theme}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => remove(n)}
                  disabled={editing !== undefined}
                >
                  Delete<span className="sr-only"> {n.theme}</span>
                </button>
              </li>
            ),
          )}
        </ol>
      )}
      {editing === 'new' && form}
      {message && (
        <p role="alert" className="text-sm text-error">
          {message}
        </p>
      )}
    </Card>
  )
}

const POOL_STATE: Record<string, string> = {
  producing: 'producing',
  review: 'waiting for your review',
  ready: 'approved, waiting for a slot',
  failed: 'failed',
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
    setMessage('Finding an idea and footage...')
    const { error } = await api.POST('/api/v1/autopilot/produce')
    setBusy(false)
    setMessage(error ? errorMessage(error) : 'New video queued.')
    load()
  }

  return (
    <Card
      id="autopilot-title"
      title="Autopilot"
      actions={
        <button type="button" className="btn btn-sm" onClick={produce} disabled={busy}>
          Make a video now
        </button>
      }
    >
      {status && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className={`badge ${status.enabled ? 'badge-success' : 'badge-ghost'}`}>
              {status.enabled ? 'On' : 'Off'}
            </span>
            <span>
              {status.platforms.length
                ? `posts to ${status.platforms.join(', ')}`
                : 'no account connected'}
            </span>
            <Link to="/settings?tab=Channel" className="link ml-auto">
              schedule
            </Link>
          </div>
          <div className="stats stats-vertical border border-base-300 sm:stats-horizontal">
            <div className="stat py-3">
              <div className="stat-title">Pool</div>
              <div className="stat-value text-2xl">
                {status.pool.length}/{status.pool_size}
              </div>
            </div>
            {status.next_niche && (
              <div className="stat py-3">
                <div className="stat-title">Next niche</div>
                <div className="stat-desc whitespace-normal text-sm">{status.next_niche}</div>
              </div>
            )}
            {status.enabled && status.next_production && (
              <div className="stat py-3">
                <div className="stat-title">Next production</div>
                <div className="stat-value text-base">{when(status.next_production)}</div>
              </div>
            )}
          </div>
          {status.free_slots.length > 0 && (
            <p className="text-xs text-base-content/60">
              Free slots: {status.free_slots.slice(0, 3).map(when).join(', ')}
            </p>
          )}
          {status.pool.length > 0 && (
            <ol className="list">
              {status.pool.map((item) => (
                <li key={item.project_id} className="list-row items-center px-0">
                  <Link
                    to={`/projects/${item.project_id}`}
                    className="list-col-grow link link-hover"
                  >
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
