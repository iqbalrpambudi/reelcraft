import { useEffect, useState } from 'react'
import {
  api,
  errorMessage,
  type FinderSource,
  type FinderStatus,
  type Found,
} from './api/client'
import { formatTime } from './labels'
import { ask, Card, Empty } from './ui'

type Tab = 'new' | 'candidate' | 'rejected' | 'error'
const TABS: [Tab, string][] = [
  ['new', 'New'],
  ['candidate', 'Candidates'],
  ['rejected', 'Rejected'],
  ['error', 'Errors'],
]
const PLATFORM_LABEL: Record<string, string> = { bilibili: 'Bilibili', tiktok: 'TikTok' }
const POLL_MS = 3000

/** The platform's own player for a video, so it can be watched without downloading it. */
function embedUrl(r: Found): string | undefined {
  const tiktok = /tiktok\.com\/.+\/video\/(\d+)/.exec(r.url)
  if (tiktok) return `https://www.tiktok.com/embed/v2/${tiktok[1]}`
  const bili = /bilibili\.com\/video\/(?:av(\d+)|(BV\w+))/.exec(r.url)
  if (bili)
    return `https://player.bilibili.com/player.html?${bili[1] ? `aid=${bili[1]}` : `bvid=${bili[2]}`}&autoplay=0`
  return undefined
}

/** The Media pool: videos found by searching the same keywords or accounts again and again,
 * marked once, and never shown a second time. Candidates are what a project's Footage step
 * picks from. */
export function FinderPage() {
  const [status, setStatus] = useState<FinderStatus>()
  const [tab, setTab] = useState<Tab>('new')
  const [reloads, setReloads] = useState(0)
  const reload = () => setReloads((n) => n + 1)

  useEffect(() => {
    api.GET('/api/v1/finder/status').then(({ data }) => setStatus(data))
  }, [])

  // While a search runs its rows arrive one by one: refresh the status and the list together
  const running = !!status?.running
  useEffect(() => {
    if (!running) return
    const timer = setInterval(
      () =>
        api.GET('/api/v1/finder/status').then(({ data }) => {
          setStatus(data)
          reload()
        }),
      POLL_MS,
    )
    return () => clearInterval(timer)
  }, [running])

  const watch = () => setStatus({ running: true, message: '', added: 0 })

  return (
    <>
      <h1 className="text-2xl font-bold">Media pool</h1>
      <div className="grid gap-6 lg:grid-cols-2">
        <SourcesPanel status={status} onSearch={watch} onChange={reload} refreshKey={reloads} />
        <UrlsPanel running={!!status?.running} onAdded={watch} />
      </div>
      <FootagePanel tab={tab} onTab={setTab} reloads={reloads} onChange={reload} status={status} />
    </>
  )
}

function SourcesPanel({
  status,
  onSearch,
  onChange,
  refreshKey,
}: {
  status?: FinderStatus
  onSearch: () => void
  onChange: () => void
  refreshKey: number
}) {
  const [sources, setSources] = useState<FinderSource[]>()
  const [platform, setPlatform] = useState<'bilibili' | 'tiktok'>('tiktok')
  const [target, setTarget] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    api.GET('/api/v1/finder/sources').then(({ data }) => setSources(data))
  }, [refreshKey])

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    const { error } = await api.POST('/api/v1/finder/sources', { body: { platform, target } })
    if (error) return setMessage(errorMessage(error))
    setTarget('')
    setMessage('')
    onChange()
  }

  const search = async (id: string) => {
    const { error } = await api.POST('/api/v1/finder/sources/{source_id}/search', {
      params: { path: { source_id: id } },
    })
    if (error) return setMessage(errorMessage(error))
    setMessage('')
    onSearch()
  }

  const remove = async (s: FinderSource) => {
    if (!(await ask(`Remove "${s.target}"? Its videos and marks stay.`, 'Remove'))) return
    await api.DELETE('/api/v1/finder/sources/{source_id}', {
      params: { path: { source_id: s.id } },
    })
    onChange()
  }

  return (
    <Card id="sources-title" title="Sources">
      <form onSubmit={add} className="join w-full" aria-label="Add source">
        <label htmlFor="source-platform" className="sr-only">
          Platform
        </label>
        <select
          id="source-platform"
          className="select join-item w-40"
          value={platform}
          onChange={(e) => setPlatform(e.target.value as 'bilibili' | 'tiktok')}
        >
          <option value="tiktok">TikTok account</option>
          <option value="bilibili">Bilibili keyword (cannot download yet)</option>
        </select>
        <label htmlFor="source-target" className="sr-only">
          Keyword or account
        </label>
        <input
          id="source-target"
          className="input join-item w-full"
          placeholder={platform === 'bilibili' ? '竹编 手工 全过程' : '@craftstudio52'}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          required
        />
        <button type="submit" className="btn btn-primary join-item">
          Add
        </button>
      </form>
      <p className="text-xs text-base-content/60">
        TikTok can only be listed per account; it has no keyword search here. Bilibili is searched
        slowly on purpose, and its videos fail to download from here (HTTP 403), so use TikTok.
      </p>
      {!sources ? (
        <span className="loading loading-spinner" aria-label="Loading" />
      ) : sources.length === 0 ? (
        <Empty>No sources yet.</Empty>
      ) : (
        <ul className="list">
          {sources.map((s) => (
            <li key={s.id} className="list-row items-center px-0">
              <div className="list-col-grow min-w-0">
                <div className="truncate">{s.target}</div>
                <div className="text-xs text-base-content/60">
                  {PLATFORM_LABEL[s.platform]} · looked at {s.cursor} results
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => search(s.id)}
                disabled={status?.running}
              >
                Search more<span className="sr-only"> {s.target}</span>
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(s)}>
                Remove<span className="sr-only"> {s.target}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {message && (
        <p role="alert" className="alert alert-error alert-soft text-sm">
          {message}
        </p>
      )}
    </Card>
  )
}

function UrlsPanel({ running, onAdded }: { running: boolean; onAdded: () => void }) {
  const [text, setText] = useState('')
  const [message, setMessage] = useState('')

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    const urls = text.split(/\s+/).filter(Boolean)
    const { error } = await api.POST('/api/v1/finder/urls', { body: { urls } })
    if (error) return setMessage(errorMessage(error))
    setText('')
    setMessage('')
    onAdded()
  }

  return (
    <Card id="urls-title" title="Add by URL">
      <form onSubmit={add} className="space-y-2" aria-label="Add URLs">
        <label htmlFor="finder-urls" className="sr-only">
          Video URLs
        </label>
        <textarea
          id="finder-urls"
          className="textarea w-full"
          rows={4}
          placeholder="One video URL per line (TikTok, Bilibili, ...)"
          value={text}
          onChange={(e) => setText(e.target.value)}
          required
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={running}>
          Add to New
        </button>
      </form>
      {message && (
        <p role="alert" className="alert alert-error alert-soft text-sm">
          {message}
        </p>
      )}
    </Card>
  )
}

function FootagePanel({
  tab,
  onTab,
  reloads,
  onChange,
  status,
}: {
  tab: Tab
  onTab: (t: Tab) => void
  reloads: number
  onChange: () => void
  status?: FinderStatus
}) {
  const [rows, setRows] = useState<Found[]>()
  const [checked, setChecked] = useState<string[]>([])
  const [verticalOnly, setVerticalOnly] = useState(true)
  const [message, setMessage] = useState('')
  const [playing, setPlaying] = useState<string>()

  useEffect(() => {
    api.GET('/api/v1/finder/footage', { params: { query: { status: tab } } }).then(({ data }) => {
      setRows(data)
      setChecked((was) => was.filter((id) => data?.some((r) => r.id === id)))
    })
  }, [tab, reloads])

  // TikTok's listing doesn't say the size, but its videos are vertical
  const vertical = (r: Found) => (r.height && r.width ? r.height > r.width : r.platform === 'tiktok')
  const shown = rows?.filter((r) => !verticalOnly || vertical(r))
  const toggle = (id: string) =>
    setChecked((was) => (was.includes(id) ? was.filter((x) => x !== id) : [...was, id]))

  const mark = async (status: Tab) => {
    const { error } = await api.PATCH('/api/v1/finder/footage', { body: { ids: checked, status } })
    if (error) return setMessage(errorMessage(error))
    setChecked([])
    setMessage('')
    onChange()
  }

  return (
    <Card
      id="footage-title"
      title="Videos"
      actions={
        <label className="label cursor-pointer gap-2 text-sm">
          <input
            type="checkbox"
            className="checkbox checkbox-sm"
            checked={verticalOnly}
            onChange={() => setVerticalOnly(!verticalOnly)}
          />
          Vertical only
        </label>
      }
    >
      <div role="tablist" className="tabs tabs-border">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`tab ${tab === key ? 'tab-active' : ''}`}
            onClick={() => onTab(key)}
          >
            {label}
          </button>
        ))}
      </div>
      {status && (status.running || status.message) && (
        <p role="status" className="text-sm">
          {status.running ? `Searching... ${status.added} new so far. ` : ''}
          {status.message}
        </p>
      )}
      {checked.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-box bg-base-200 p-2 text-sm">
          <span>{checked.length} checked</span>
          {tab !== 'candidate' && (
            <button type="button" className="btn btn-success btn-sm" onClick={() => mark('candidate')}>
              Candidate
            </button>
          )}
          {tab !== 'rejected' && (
            <button type="button" className="btn btn-error btn-sm" onClick={() => mark('rejected')}>
              Reject
            </button>
          )}
          {tab !== 'new' && (
            <button type="button" className="btn btn-sm" onClick={() => mark('new')}>
              Back to New
            </button>
          )}
        </div>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      {!shown ? (
        <span className="loading loading-spinner" aria-label="Loading" />
      ) : shown.length === 0 ? (
        <Empty>
          {tab === 'new' ? 'Nothing new: search a source again.' : 'Nothing here.'}
          {rows && rows.length > shown.length && ` ${rows.length - shown.length} hidden: not vertical.`}
        </Empty>
      ) : (
        <ul className="list">
          {shown.map((r) => (
            <li key={r.id} className="list-row items-center px-0">
              <input
                type="checkbox"
                className="checkbox"
                checked={checked.includes(r.id)}
                onChange={() => toggle(r.id)}
                aria-label={`Select ${r.title ?? r.url}`}
              />
              {r.thumbnail ? (
                <img
                  src={r.thumbnail.replace(/^http:/, 'https:')}
                  alt=""
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  className="size-16 rounded-box bg-base-300 object-cover"
                />
              ) : (
                <div className="size-16 rounded-box bg-base-300" />
              )}
              <div className="list-col-grow min-w-0">
                <a href={r.url} target="_blank" rel="noreferrer" className="link link-hover">
                  {r.title ?? r.url}
                </a>
                <div className="flex flex-wrap items-center gap-2 text-xs text-base-content/60">
                  <span className="badge badge-sm badge-ghost">{PLATFORM_LABEL[r.platform] ?? r.platform}</span>
                  {r.duration ? <span>{formatTime(r.duration)}</span> : null}
                  {r.width ? <span>{r.width}×{r.height}</span> : null}
                  {vertical(r) && <span className="badge badge-sm badge-success">vertical</span>}
                  {r.uploader && <span>{r.uploader}</span>}
                  {r.error && <span className="text-error">{r.error}</span>}
                </div>
                {playing === r.id && embedUrl(r) && (
                  <iframe
                    src={embedUrl(r)}
                    title={`Preview ${r.title ?? r.url}`}
                    className="mt-2 h-[34rem] w-80 max-w-full rounded-box border-0 bg-black"
                    allow="fullscreen"
                    sandbox="allow-scripts allow-same-origin allow-popups"
                  />
                )}
              </div>
              {embedUrl(r) && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setPlaying(playing === r.id ? undefined : r.id)}
                >
                  {playing === r.id ? 'Close' : 'Preview'}
                  <span className="sr-only"> {r.title ?? r.url}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
