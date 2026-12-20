// Reel segments before the script: footage in (Media pool, URL, upload) and its scenes.
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import {
  api,
  errorMessage,
  fileUrl,
  type Media,
  type Scene,
  type Found,
} from './api/client'
import { formatTime } from './labels'
import { VideoPlayer } from './Player'
import { Empty, Modal } from './ui'

/**
 * Loops one scene of a source video. A scene's `end` is the first frame of the next scene, so the
 * last frame shown is `end - 1 frame`; the loop is checked on every presented frame (not on
 * `timeupdate`, ~4 Hz, which lets the next scene's first frames flash). `start` is nudged half a
 * frame in so rounding cannot land on the previous scene's last frame.
 */
function ScenePlayer({ src, scene, fps }: { src: string; scene: Scene; fps: number }) {
  const video = useRef<HTMLVideoElement>(null)
  const wantPlay = useRef(true)
  const frame = 1 / fps
  const first = scene.start + frame / 2
  const last = scene.end - frame
  const [time, setTime] = useState(scene.start)
  const [paused, setPaused] = useState(false)
  const seek = (t: number) => {
    if (video.current) video.current.currentTime = Math.min(Math.max(t, first), last)
  }

  useEffect(() => {
    const v = video.current
    if (!v) return
    let id = 0
    const tick = (_: number, meta: VideoFrameCallbackMetadata) => {
      setTime(meta.mediaTime)
      // The last frame of the scene is on screen: stop before the next one is presented
      if (meta.mediaTime >= last - frame / 2 && !v.paused) {
        v.pause()
        v.currentTime = first
      }
      id = v.requestVideoFrameCallback(tick)
    }
    id = v.requestVideoFrameCallback(tick)
    const resume = () => wantPlay.current && v.paused && v.play()
    v.addEventListener('seeked', resume)
    return () => {
      v.cancelVideoFrameCallback(id)
      v.removeEventListener('seeked', resume)
    }
  }, [first, last, frame])

  return (
    <div className="space-y-2">
      <video
        ref={video}
        src={src}
        autoPlay
        muted
        playsInline
        onLoadedMetadata={() => seek(first)}
        onPlay={() => setPaused(false)}
        onPause={() => setPaused(!wantPlay.current)}
        className="aspect-video w-full rounded-field bg-black"
      />
      <input
        type="range"
        className="range range-primary range-xs w-full"
        aria-label="Position within scene"
        min={first}
        max={last}
        step={frame}
        value={Math.min(Math.max(time, first), last)}
        onChange={(e) => {
          setTime(Number(e.target.value))
          seek(Number(e.target.value))
        }}
      />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            wantPlay.current = paused
            if (paused) video.current?.play()
            else video.current?.pause()
          }}
        >
          {paused ? 'Play' : 'Pause'}
        </button>
        {[-1, 1].map((d) => (
          <button
            key={d}
            type="button"
            className="btn btn-sm"
            onClick={() => {
              wantPlay.current = false
              video.current?.pause()
              seek(time + d * frame)
            }}
          >
            {d < 0 ? '−1 frame' : '+1 frame'}
          </button>
        ))}
        <select
          className="select select-sm w-auto"
          aria-label="Speed"
          defaultValue="1"
          onChange={(e) => video.current && (video.current.playbackRate = Number(e.target.value))}
        >
          {[0.25, 0.5, 1].map((r) => (
            <option key={r} value={r}>
              {r}×
            </option>
          ))}
        </select>
        <span className="ml-auto tabular-nums text-base-content/70">
          frame {Math.round((time - scene.start) * fps) + 1} /{' '}
          {Math.round((scene.end - scene.start) * fps)} · source {scene.start.toFixed(2)}–
          {scene.end.toFixed(2)}
        </span>
      </div>
    </div>
  )
}

export function SceneGrid({
  projectId,
  scenes,
  media,
  described = false,
}: {
  projectId: string
  scenes: Scene[]
  media: Media[]
  described?: boolean
}) {
  const [open, setOpen] = useState<number | null>(null)
  if (scenes.length === 0) return <Empty>Scenes appear once analysis is done.</Empty>
  const current = open === null ? null : scenes[open]
  const source = current && media.find((m) => m.id === current.media_id)
  const file = source?.file
  return (
    <>
      <ul
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4"
        aria-label={`${scenes.length} scenes`}
      >
        {scenes.map((sc, i) => {
          const img = sc.thumbnail && (
            <img
              src={fileUrl(projectId, sc.thumbnail)}
              alt=""
              loading="lazy"
              className="aspect-video w-full rounded-field bg-base-300 object-cover"
            />
          )
          return (
            <li key={sc.id} className="grid content-start gap-1 text-sm">
              {media.find((m) => m.id === sc.media_id)?.file ? (
                <button
                  type="button"
                  onClick={() => setOpen(i)}
                  aria-label={`Play scene ${formatTime(sc.start)}–${formatTime(sc.end)}`}
                >
                  {img}
                </button>
              ) : (
                img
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
          )
        })}
      </ul>
      <Modal
        wide
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open === null ? '' : `Scene ${open + 1} of ${scenes.length}`}
      >
        {current && file && (
          <>
            <ScenePlayer key={current.id} src={fileUrl(projectId, file)} scene={current} fps={source?.fps ?? 25} />
            {current.description && <p className="mt-2 text-sm">{current.description}</p>}
            <div className="modal-action">
              <button type="button" className="btn" disabled={open === 0} onClick={() => setOpen(open! - 1)}>
                ← Previous
              </button>
              <button
                type="button"
                className="btn"
                disabled={open === scenes.length - 1}
                onClick={() => setOpen(open! + 1)}
              >
                Next →
              </button>
            </div>
          </>
        )}
      </Modal>
    </>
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
                {m.author && (
                  <div className="mt-1 text-xs text-base-content/60">{m.author}</div>
                )}
                {m.file && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-sm link link-hover">Play</summary>
                    <div className="mt-2">
                      <VideoPlayer
                        src={fileUrl(projectId, m.file)}
                        label={`Media ${m.source}`}
                        preload="none"
                      />
                    </div>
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

/** Candidates marked in the Media pool, minus what the project already holds: pick the clips
 * this video is made from. They are added as media; the Ingest step downloads them. */
export function PoolPanel({
  projectId,
  media,
  disabled,
  onImported,
}: {
  projectId: string
  media: Media[]
  disabled: boolean
  onImported: () => void
}) {
  const [pool, setPool] = useState<Found[]>()
  const [picked, setPicked] = useState<string[]>([])
  const [message, setMessage] = useState('')

  useEffect(() => {
    api
      .GET('/api/v1/finder/footage', { params: { query: { status: 'candidate' } } })
      .then(({ data }) => setPool(data))
  }, [])

  const held = new Set(media.map((m) => m.source))
  const free = pool?.filter((r) => !held.has(r.url))
  const toggle = (id: string) =>
    setPicked((was) => (was.includes(id) ? was.filter((x) => x !== id) : [...was, id]))

  const add = async () => {
    const { error } = await api.POST('/api/v1/finder/send', {
      body: { project_id: projectId, ids: picked },
    })
    if (error) return setMessage(errorMessage(error))
    setPicked([])
    setMessage('')
    onImported()
  }

  return (
    <section aria-labelledby="pool-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="pool-title" className="font-semibold">
          From the Media pool
        </h3>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={add}
          disabled={disabled || picked.length === 0}
        >
          Add {picked.length || ''} to footage
        </button>
      </div>
      {message && (
        <p role="alert" className="alert alert-error alert-soft text-sm">
          {message}
        </p>
      )}
      {!free ? (
        <span className="loading loading-spinner" aria-label="Loading" />
      ) : free.length === 0 ? (
        <Empty>
          {pool?.length
            ? 'Every candidate is already in this project.'
            : 'The pool has no candidates yet.'}{' '}
          <Link to="/pool" className="link">
            Open the Media pool
          </Link>
        </Empty>
      ) : (
        <ul className="list rounded-box border border-base-300">
          {free.map((r) => (
            <li key={r.id} className="list-row items-center">
              <input
                type="checkbox"
                className="checkbox"
                checked={picked.includes(r.id)}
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
                <div className="text-xs text-base-content/60">
                  {r.platform}
                  {r.duration ? ` · ${formatTime(r.duration)}` : ''}
                  {r.uploader ? ` · ${r.uploader}` : ''}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
