// Reel segments before the script: footage in (upload, URL, search) and its scenes.
import { useState } from 'react'
import {
  api,
  errorMessage,
  fileUrl,
  type Media,
  type Scene,
  type Footage,
} from './api/client'
import { formatTime } from './labels'
import { Empty } from './ui'

const RIGHTS: Record<string, [string, string]> = {
  free: ['Free license', 'badge-success'],
  credit: ['CC BY · credited', 'badge-success'],
  permission: ['Permission', 'badge-info'],
  unknown: ['License unknown', 'badge-warning'],
}

export function SceneGrid({
  projectId,
  scenes,
  described = false,
}: {
  projectId: string
  scenes: Scene[]
  described?: boolean
}) {
  if (scenes.length === 0) return <Empty>Scenes appear once analysis is done.</Empty>
  return (
    <ul
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4"
      aria-label={`${scenes.length} scenes`}
    >
      {scenes.map((sc) => (
        <li key={sc.id} className="grid content-start gap-1 text-sm">
          {sc.thumbnail && (
            <img
              src={fileUrl(projectId, sc.thumbnail)}
              alt=""
              loading="lazy"
              className="aspect-video w-full rounded-field bg-base-300 object-cover"
            />
          )}
          <span className="text-xs text-base-content/60">
            {formatTime(sc.start)}–{formatTime(sc.end)}
          </span>
          {described &&
            (sc.description ? (
              <>
                <span>{sc.description}</span>
                <span className="text-xs text-base-content/60">{sc.tags?.join(', ')}</span>
              </>
            ) : (
              <span className="text-error">{sc.tag_error ?? 'Not described yet'}</span>
            ))}
        </li>
      ))}
    </ul>
  )
}

export function MediaPanel({
  projectId,
  media,
  disabled,
  onChange,
}: {
  projectId: string
  media: Media[]
  disabled: boolean
  onChange: () => void
}) {
  const [source, setSource] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const path = { project_id: projectId }

  const finish = (err: unknown) => {
    setBusy(false)
    setError(err ? errorMessage(err) : '')
    if (!err) onChange()
  }

  const addSource = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const { error } = await api.POST('/api/v1/projects/{project_id}/media', {
      params: { path },
      body: { source },
    })
    if (!error) setSource('')
    finish(error)
  }

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setBusy(true)
    const form = new FormData()
    form.append('file', file)
    const res = await fetch(`/api/v1/projects/${projectId}/media/upload`, {
      method: 'POST',
      body: form,
    })
    e.target.value = ''
    finish(res.ok ? undefined : await res.json())
  }

  const remove = async (m: Media) => {
    const { error } = await api.DELETE('/api/v1/projects/{project_id}/media/{media_id}', {
      params: { path: { ...path, media_id: m.id } },
    })
    finish(error)
  }

  const permit = async (m: Media, granted: boolean) => {
    const author = granted ? prompt('Owner to credit (channel or name)', m.author ?? '') : null
    if (granted && author === null) return
    const { error } = await api.PUT('/api/v1/projects/{project_id}/media/{media_id}/permission', {
      params: { path: { ...path, media_id: m.id } },
      body: { granted, author },
    })
    finish(error)
  }

  return (
    <section aria-labelledby="media-title" className="space-y-3">
      <h3 id="media-title" className="font-semibold">
        Media
      </h3>
      <form onSubmit={addSource} className="flex flex-wrap gap-2">
        <label htmlFor="media-source" className="sr-only">
          URL or file path
        </label>
        <input
          id="media-source"
          className="input min-w-0 flex-1 basis-64"
          placeholder="Video URL (YouTube, etc.) or a file path on this computer"
          value={source}
          onChange={(e) => setSource(e.target.value)}
          required
        />
        <button type="submit" className="btn btn-primary" disabled={busy || disabled}>
          Add
        </button>
        <label className={`btn ${busy || disabled ? 'btn-disabled' : ''}`}>
          Upload
          <input
            type="file"
            accept="video/*"
            className="sr-only"
            onChange={upload}
            disabled={busy || disabled}
          />
        </label>
      </form>
      {busy && <span className="loading loading-dots loading-sm" aria-label="Processing" />}
      {error && (
        <p role="alert" className="alert alert-error">
          {error}
        </p>
      )}
      {media.length > 0 && (
        <ul className="list rounded-box border border-base-300">
          {media.map((m) => (
            <li key={m.id} className="list-row">
              <div className="list-col-grow min-w-0">
                <div className="truncate">{m.source}</div>
                <div className="text-xs text-base-content/60">
                  {m.status}
                  {m.duration ? ` · ${formatTime(m.duration)}` : ''}
                  {m.width ? ` · ${m.width}×${m.height}` : ''}
                  {` · ${m.scene_count} scenes`}
                  {m.error ? ` · ${m.error}` : ''}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                  <span className={`badge badge-sm ${RIGHTS[m.rights]?.[1] ?? 'badge-ghost'}`}>
                    {RIGHTS[m.rights]?.[0] ?? m.rights}
                  </span>
                  {m.author && <span className="text-base-content/60">{m.author}</span>}
                  {(m.rights === 'unknown' || m.rights === 'permission') && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => permit(m, m.rights === 'unknown')}
                      disabled={disabled}
                    >
                      {m.rights === 'unknown' ? 'I have permission' : 'Remove permission'}
                    </button>
                  )}
                </div>
                {m.file && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-sm link link-hover">Play</summary>
                    <video
                      controls
                      preload="none"
                      className="mt-2 max-h-[50vh] max-w-full rounded-box bg-black"
                      src={fileUrl(projectId, m.file)}
                      aria-label={`Media ${m.source}`}
                    />
                  </details>
                )}
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => remove(m)}
                disabled={disabled}
              >
                Delete<span className="sr-only"> media</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const SOURCES = ['youtube', 'pexels', 'pixabay', 'archive'] as const
const SOURCE_LABEL: Record<string, string> = {
  youtube: 'YouTube',
  pexels: 'Pexels',
  pixabay: 'Pixabay',
  archive: 'Archive.org',
}

export function DiscoverPanel({
  projectId,
  disabled,
  onImported,
}: {
  projectId: string
  disabled: boolean
  onImported: () => void
}) {
  const [query, setQuery] = useState('')
  const [sources, setSources] = useState<string[]>([...SOURCES])
  const [minDuration, setMinDuration] = useState('')
  const [maxDuration, setMaxDuration] = useState('')
  const [freeOnly, setFreeOnly] = useState(false)
  const [hideImported, setHideImported] = useState(true)
  const [verticalOnly, setVerticalOnly] = useState(false)
  const [results, setResults] = useState<Footage[]>()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const path = { project_id: projectId }

  const search = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setStatus('')
    const { data, error } = await api.GET('/api/v1/projects/{project_id}/discover', {
      params: {
        path,
        query: {
          q: query,
          sources,
          min_duration: minDuration ? Number(minDuration) : null,
          max_duration: maxDuration ? Number(maxDuration) : null,
          free_only: freeOnly,
          hide_imported: hideImported,
          vertical_only: verticalOnly,
        },
      },
    })
    setBusy(false)
    setResults(data?.results)
    setErrors(data?.errors ?? {})
    setPicked([])
    if (error) setStatus(errorMessage(error))
  }

  const importPicked = async () => {
    setBusy(true)
    const { error } = await api.POST('/api/v1/projects/{project_id}/media/batch', {
      params: { path },
      body: { sources: picked },
    })
    setBusy(false)
    if (error) return setStatus(errorMessage(error))
    setResults(results?.map((r) => (picked.includes(r.url) ? { ...r, imported: true } : r)))
    setStatus(`${picked.length} clips added. Run to download them.`)
    setPicked([])
    onImported()
  }

  const toggle = <T,>(list: T[], item: T) =>
    list.includes(item) ? list.filter((x) => x !== item) : [...list, item]

  return (
    <section aria-labelledby="discover-title" className="space-y-3 border-t border-base-300 pt-6">
      <h3 id="discover-title" className="font-semibold">
        Find footage
      </h3>
      <form onSubmit={search} className="space-y-3 rounded-box bg-base-200 p-4">
        <label htmlFor="discover-q" className="sr-only">
          Keywords
        </label>
        <div className="join w-full">
          <input
            id="discover-q"
            className="input join-item w-full"
            placeholder="Keywords, e.g. keris forging"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            required
          />
          <button
            type="submit"
            className="btn btn-primary join-item"
            disabled={busy || sources.length === 0}
          >
            {busy ? 'Searching...' : 'Search'}
          </button>
        </div>
        <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
          <legend className="sr-only">Sources</legend>
          {SOURCES.map((src) => (
            <label key={src} className="label cursor-pointer text-sm text-base-content">
              <input
                type="checkbox"
                className="checkbox checkbox-sm"
                checked={sources.includes(src)}
                onChange={() => setSources(toggle(sources, src))}
              />
              {SOURCE_LABEL[src]}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <label className="flex items-center gap-2">
            Duration
            <input
              type="number"
              min={0}
              className="input input-sm w-20"
              placeholder="min"
              aria-label="Minimum duration (seconds)"
              value={minDuration}
              onChange={(e) => setMinDuration(e.target.value)}
            />
            –
            <input
              type="number"
              min={0}
              className="input input-sm w-20"
              placeholder="max"
              aria-label="Maximum duration (seconds)"
              value={maxDuration}
              onChange={(e) => setMaxDuration(e.target.value)}
            />
            sec
          </label>
          <label className="label cursor-pointer whitespace-normal text-base-content">
            <input
              type="checkbox"
              className="toggle toggle-sm"
              checked={freeOnly}
              onChange={() => setFreeOnly(!freeOnly)}
            />
            Free licenses only (editable & monetizable)
          </label>
          <label className="label cursor-pointer whitespace-normal text-base-content">
            <input
              type="checkbox"
              className="toggle toggle-sm"
              checked={hideImported}
              onChange={() => setHideImported(!hideImported)}
            />
            Hide already imported
          </label>
          <label className="label cursor-pointer whitespace-normal text-base-content">
            <input
              type="checkbox"
              className="toggle toggle-sm"
              checked={verticalOnly}
              onChange={() => setVerticalOnly(!verticalOnly)}
            />
            Vertical only (no crop needed)
          </label>
        </div>
      </form>
      {Object.entries(errors).map(([src, message]) => (
        <p key={src} role="alert" className="alert alert-warning alert-soft text-sm">
          {SOURCE_LABEL[src] ?? src}: {message}
        </p>
      ))}
      {status && (
        <p role="status" className="text-sm">
          {status}
        </p>
      )}
      {results && results.length === 0 && <Empty>No results.</Empty>}
      {results && results.length > 0 && (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-base-content/60">{results.length} results</span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={importPicked}
              disabled={disabled || busy || picked.length === 0}
            >
              Import {picked.length || ''} clips
            </button>
          </div>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            {results.map((f) => (
              <li
                key={f.url}
                className={`card border bg-base-100 ${
                  picked.includes(f.url) ? 'border-primary ring-1 ring-primary' : 'border-base-300'
                }`}
              >
                <label className="cursor-pointer">
                  {f.thumbnail && (
                    <img
                      src={f.thumbnail}
                      alt=""
                      loading="lazy"
                      className="aspect-video w-full rounded-t-box object-cover"
                    />
                  )}
                  <div className="flex items-start gap-2 p-3 pb-0">
                    <input
                      type="checkbox"
                      className="checkbox checkbox-sm checkbox-primary mt-0.5"
                      checked={picked.includes(f.url)}
                      disabled={f.imported}
                      onChange={() => setPicked(toggle(picked, f.url))}
                    />
                    <strong className="line-clamp-2 text-sm">{f.title}</strong>
                  </div>
                </label>
                <div className="grid gap-1 p-3 text-xs">
                  <span className="text-base-content/60">
                    {SOURCE_LABEL[f.source]}
                    {f.duration ? ` · ${formatTime(f.duration)}` : ''}
                    {f.author ? ` · ${f.author}` : ''}
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    <span className={`badge badge-sm ${f.free ? 'badge-success' : 'badge-ghost'}`}>
                      {f.free ? 'Free license' : f.license}
                    </span>
                    {f.vertical && <span className="badge badge-sm badge-primary">Vertical</span>}
                    {f.imported && <span className="badge badge-sm badge-info">imported</span>}
                    <a
                      className="link link-hover ml-auto"
                      href={f.page}
                      target="_blank"
                      rel="noreferrer"
                    >
                      View source
                    </a>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
