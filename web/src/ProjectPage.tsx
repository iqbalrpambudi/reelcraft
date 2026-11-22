import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import {
  api,
  errorMessage,
  fileUrl,
  type Media,
  type Project,
  type Scene,
  type StepRun,
  type Timeline,
  type Footage,
  type FramingIn,
  useExplainer,
} from './api/client'
import { QC_STEPS, STATUS_LABEL, STATUS_TONE, STEP_LABEL } from './labels'
import { PublishPanel } from './Posts'
import { ExplainerBrief, ExplainerStills } from './Explainer'
import { QcPanel } from './Qc'
import { Empty } from './ui'

const BUSY = ['reserved', 'queued', 'running']
const RIGHTS: Record<string, [string, string]> = {
  free: ['Free license', 'badge-success'],
  credit: ['CC BY · credited', 'badge-success'],
  permission: ['Permission', 'badge-info'],
  unknown: ['License unknown', 'badge-warning'],
}

const formatTime = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`

export function ProjectPage() {
  const { id = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const [project, setProject] = useState<Project | null>()
  const [steps, setSteps] = useState<StepRun[]>([])
  const [media, setMedia] = useState<Media[]>([])
  const [scenes, setScenes] = useState<Scene[]>([])
  const [error, setError] = useState('')
  const [reloads, setReloads] = useState(0)
  const reload = () => setReloads((n) => n + 1)

  useEffect(() => {
    api
      .GET('/api/v1/projects/{project_id}', { params: { path: { project_id: id } } })
      .then(({ data }) => setProject(data ?? null))
  }, [id])

  // Live step status; also follows runs started from the CLI
  useEffect(() => {
    let lastStatuses = ''
    const source = new EventSource(`/api/v1/projects/${id}/events`)
    source.onmessage = (e) => {
      const next: StepRun[] = JSON.parse(e.data)
      setSteps(next)
      const statuses = next.map((s) => s.status).join()
      if (statuses !== lastStatuses) {
        lastStatuses = statuses
        reload() // a step finished or started: media/scenes may have changed
      }
    }
    return () => source.close()
  }, [id])

  useEffect(() => {
    const path = { project_id: id }
    api.GET('/api/v1/projects/{project_id}/media', { params: { path } }).then(({ data }) => {
      if (data) setMedia(data)
    })
    api.GET('/api/v1/projects/{project_id}/scenes', { params: { path } }).then(({ data }) => {
      if (data) setScenes(data)
    })
  }, [id, reloads])

  const explainer = useExplainer(id, reloads, project?.kind === 'explainer')
  const path = { project_id: id }
  const busy = steps.some((s) => BUSY.includes(s.status))
  // Preview runs whatever is left up to it; if that's nothing, it runs again on its own
  const names = steps.map((s) => s.step)
  const pending = steps.find((s) => s.status !== 'done')?.step
  const previewFrom =
    pending && names.indexOf(pending) <= names.indexOf('preview') ? pending : 'preview'
  // The open segment: chosen in the URL, else what is happening now, else what is next
  const active = steps.find((s) => BUSY.includes(s.status))?.step
  const open = params.get('step') ?? active ?? pending ?? names[names.length - 1]
  const current = steps.find((s) => s.step === open)

  const run = async (start?: string, end?: string) => {
    const { error } = await api.POST('/api/v1/projects/{project_id}/run', {
      params: { path },
      body: { start: start ?? null, end: end ?? null },
    })
    setError(error ? errorMessage(error) : '')
  }

  const cancel = () => api.POST('/api/v1/projects/{project_id}/cancel', { params: { path } })

  if (project === null)
    return (
      <p>
        Project not found.{' '}
        <Link to="/" className="link">
          Back
        </Link>
      </p>
    )
  if (!project) return <span className="loading loading-spinner" aria-label="Loading" />
  const isExplainer = project.kind === 'explainer'

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="breadcrumbs p-0 text-sm">
            <ul>
              <li>
                <Link to="/">Projects</Link>
              </li>
              <li className="truncate">{project.name}</li>
            </ul>
          </div>
          <h1 className="truncate text-2xl font-bold">{project.name}</h1>
        </div>
        {busy ? (
          <button type="button" className="btn btn-outline btn-error" onClick={cancel}>
            Cancel
          </button>
        ) : isExplainer ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => run('storyboard', 'stills')}
          >
            Generate storyboard
          </button>
        ) : (
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={() => run(previewFrom, 'preview')}>
              Preview
            </button>
            <button type="button" className="btn btn-primary" onClick={() => run()}>
              Run
            </button>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="alert alert-error">
          {error}
        </p>
      )}

      <nav aria-label="Pipeline steps">
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.step}>
              <button
                type="button"
                className={`grid h-full w-full cursor-pointer content-start gap-1.5 rounded-box border bg-base-100 p-3 text-left transition-colors hover:border-primary/50 ${
                  s.step === open ? 'border-primary ring-1 ring-primary' : 'border-base-300'
                }`}
                aria-current={s.step === open ? 'step' : undefined}
                onClick={() => setParams({ step: s.step }, { replace: true })}
              >
                <span className="text-sm font-semibold">
                  {i + 1}. {STEP_LABEL[s.step] ?? s.step}
                </span>
                <span className={`badge badge-sm ${STATUS_TONE[s.status] ?? 'badge-ghost'}`}>
                  {STATUS_LABEL[s.status] ?? s.status}
                </span>
                {s.status === 'running' && (
                  <progress
                    className="progress progress-primary"
                    max={100}
                    value={s.progress}
                    aria-label={`Progress ${s.step}`}
                  />
                )}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      {current && (
        <section
          aria-labelledby="segment-title"
          className="card border border-base-300 bg-base-100"
        >
          <div className="card-body gap-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="segment-title" className="card-title">
                {STEP_LABEL[current.step] ?? current.step}
              </h2>
              {!busy && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => run(current.step)}>
                  Rerun from here
                </button>
              )}
            </div>
            {(current.error || current.message) &&
              (current.error ? (
                <p role="alert" className="alert alert-error alert-soft">
                  {current.error}
                </p>
              ) : (
                <p className="text-sm text-base-content/60">{current.message}</p>
              ))}
            {current.step === 'ingest' && (
              <>
                <MediaPanel projectId={id} media={media} disabled={busy} onChange={reload} />
                <DiscoverPanel projectId={id} disabled={busy} onImported={reload} />
              </>
            )}
            {current.step === 'analyze' && <SceneGrid projectId={id} scenes={scenes} />}
            {current.step === 'tag' && <SceneGrid projectId={id} scenes={scenes} described />}
            {current.step === 'script' && (
              <ScriptPanel
                project={project}
                onProject={setProject}
                reloads={reloads}
                disabled={busy}
              />
            )}
            {current.step === 'storyboard' && (
              <ExplainerBrief
                project={project}
                onProject={setProject}
                explainer={explainer}
                disabled={busy}
              />
            )}
            {current.step === 'stills' && (
              <ExplainerStills
                projectId={id}
                explainer={explainer}
                version={current.finished_at}
                disabled={busy}
              />
            )}
            {current.step === 'voice' &&
              (isExplainer ? (
                <Empty>Voice-over and sound effects are made after you approve the stills.</Empty>
              ) : (
                <VoicePanel projectId={id} run={current} />
              ))}
            {current.step === 'edit' && (
              <TimelinePanel
                projectId={id}
                scenes={scenes}
                reloads={reloads}
                disabled={busy}
                onSaved={reload}
              />
            )}
            {(current.step === 'preview' || current.step === 'render') && (
              <VideoResult projectId={id} run={current} name={project.name} />
            )}
            {!isExplainer && QC_STEPS.includes(current.step) && current.status === 'done' && (
              <QcPanel
                key={`${current.step}-${current.finished_at}-${reloads}`}
                projectId={id}
                step={current.step}
                disabled={busy}
                onFixed={reload}
              />
            )}
            {current.step === 'render' && current.status === 'done' && (
              <PublishPanel projectId={id} name={project.name} topic={project.topic} />
            )}
          </div>
        </section>
      )}
    </>
  )
}

function SceneGrid({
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

type VoiceSegment = { text: string; start: number; end: number }

function VoicePanel({ projectId, run }: { projectId: string; run: StepRun }) {
  const [segments, setSegments] = useState<VoiceSegment[]>([])
  const audio = useRef<HTMLAudioElement>(null)
  const version = run.status === 'done' ? run.finished_at : null

  useEffect(() => {
    if (!version) return
    fetch(`${fileUrl(projectId, 'voice.json')}?v=${version}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setSegments(data?.segments ?? []))
  }, [projectId, version])

  if (!version) return <Empty>Narration appears once this step is done.</Empty>
  const seek = (t: number) => {
    if (!audio.current) return
    audio.current.currentTime = t
    void audio.current.play()
  }
  return (
    <div className="space-y-4">
      <audio
        ref={audio}
        controls
        className="w-full"
        src={`${fileUrl(projectId, 'voice.wav')}?v=${version}`}
        aria-label="Narration"
      />
      <ol className="list rounded-box border border-base-300">
        {segments.map((seg, i) => (
          <li key={i} className="list-row items-baseline">
            <button
              type="button"
              className="btn btn-ghost btn-xs font-mono"
              onClick={() => seek(seg.start)}
            >
              {formatTime(seg.start)}
            </button>
            <span className="list-col-grow">{seg.text}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

function VideoResult({ projectId, run, name }: { projectId: string; run: StepRun; name: string }) {
  if (run.status !== 'done') return <Empty>Video appears once this step is done.</Empty>
  const url = `${fileUrl(projectId, `${run.step}.mp4`)}?v=${run.finished_at}`
  return (
    <div className="flex flex-col items-center gap-4">
      <video
        controls
        className="max-h-[70vh] max-w-full rounded-box bg-black"
        src={url}
        aria-label={`Video ${run.step}`}
      />
      {run.step === 'render' && (
        <a href={url} download={`${name}.mp4`} className="btn btn-primary">
          Download video
        </a>
      )}
    </div>
  )
}

function MediaPanel({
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

function ScriptPanel({
  project,
  onProject,
  reloads,
  disabled,
}: {
  project: Project
  onProject: (p: Project) => void
  reloads: number
  disabled: boolean
}) {
  const [templates, setTemplates] = useState<Record<string, string>>({})
  const [brief, setBrief] = useState({
    topic: project.topic ?? '',
    template: project.template,
    instructions: project.instructions ?? '',
    music: project.music ?? '',
  })
  const [moods, setMoods] = useState<string[]>([])
  const [text, setText] = useState('')
  const [savedText, setSavedText] = useState('')
  const saved = useRef('')
  const [status, setStatus] = useState('')
  const path = { project_id: project.id }

  useEffect(() => {
    api.GET('/api/v1/templates').then(({ data }) => setTemplates(data ?? {}))
    api.GET('/api/v1/music').then(({ data }) => setMoods(data ?? []))
  }, [])

  // Pick up a script the pipeline (re)wrote, unless the user has unsaved edits
  useEffect(() => {
    const path = { project_id: project.id }
    api.GET('/api/v1/projects/{project_id}/script', { params: { path } }).then(({ data }) => {
      const next = data?.text ?? ''
      const prev = saved.current
      saved.current = next
      setSavedText(next)
      setText((current) => (current === prev ? next : current))
    })
  }, [project.id, reloads])

  const saveBrief = async (e: React.FormEvent) => {
    e.preventDefault()
    const { data, error } = await api.PATCH('/api/v1/projects/{project_id}', {
      params: { path },
      body: brief,
    })
    if (data) onProject(data)
    setStatus(error ? errorMessage(error) : 'Script brief saved.')
  }

  const saveScript = async () => {
    const { data, error } = await api.PUT('/api/v1/projects/{project_id}/script', {
      params: { path },
      body: { text },
    })
    if (data) {
      saved.current = data.text ?? ''
      setText(saved.current)
      setSavedText(saved.current)
    }
    setStatus(error ? errorMessage(error) : 'Script saved. Run again to generate the voice.')
  }

  return (
    <section aria-labelledby="script-title" className="grid gap-6 lg:grid-cols-[2fr_3fr]">
      <form onSubmit={saveBrief} className="space-y-1">
        <h3 id="script-title" className="font-semibold">
          Script brief
        </h3>
        <fieldset className="fieldset">
          <label htmlFor="brief-topic" className="fieldset-legend">
            Topic
          </label>
          <input
            id="brief-topic"
            className="input w-full"
            placeholder="Leave empty to let AI pick one from the scenes"
            value={brief.topic}
            onChange={(e) => setBrief({ ...brief, topic: e.target.value })}
          />
        </fieldset>
        <fieldset className="fieldset">
          <label htmlFor="brief-template" className="fieldset-legend">
            Template
          </label>
          <select
            id="brief-template"
            className="select w-full"
            value={brief.template}
            onChange={(e) => setBrief({ ...brief, template: e.target.value })}
          >
            {Object.keys(templates).map((key) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>
          <span className="label whitespace-normal">
            {templates[brief.template] || 'Uses the instructions below.'}
          </span>
        </fieldset>
        <fieldset className="fieldset">
          <label htmlFor="brief-instructions" className="fieldset-legend">
            Extra instructions
          </label>
          <textarea
            id="brief-instructions"
            className="textarea w-full"
            rows={2}
            value={brief.instructions}
            onChange={(e) => setBrief({ ...brief, instructions: e.target.value })}
          />
        </fieldset>
        <fieldset className="fieldset">
          <label htmlFor="brief-music" className="fieldset-legend">
            Background music
          </label>
          <select
            id="brief-music"
            className="select w-full"
            value={brief.music}
            onChange={(e) => setBrief({ ...brief, music: e.target.value })}
          >
            <option value="">No music</option>
            {moods.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <span className="label whitespace-normal">
            Mood = a song folder in the data dir, <code>music/&lt;mood&gt;/</code>.
          </span>
        </fieldset>
        <button type="submit" className="btn mt-3" disabled={disabled}>
          Save brief
        </button>
      </form>

      <div className="space-y-1">
        <fieldset className="fieldset">
          <label htmlFor="script-text" className="fieldset-legend text-base">
            Script
          </label>
          <textarea
            id="script-text"
            className="textarea w-full font-mono"
            rows={14}
            placeholder={'# Title\n\nFirst narration paragraph.\n\nSecond paragraph.'}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <span className="label whitespace-normal">
            First line is the title (# ...), then one paragraph per segment.
          </span>
        </fieldset>
        <button
          type="button"
          className="btn btn-primary mt-3"
          onClick={saveScript}
          disabled={disabled || text === savedText}
        >
          Save script
        </button>
        {status && (
          <p role="status" className="text-sm">
            {status}
          </p>
        )}
      </div>
    </section>
  )
}

const FOCUS_LABEL = { '': 'Auto', person: 'Person', process: 'Process', both: 'Both' }
const POSITION_LABEL = { '': 'Auto', left: 'Left', center: 'Center', right: 'Right', full: 'Whole' }

function TimelinePanel({
  projectId,
  scenes,
  reloads,
  disabled,
  onSaved,
}: {
  projectId: string
  scenes: Scene[]
  reloads: number
  disabled: boolean
  onSaved: () => void
}) {
  const [timeline, setTimeline] = useState<Timeline | null>(null)
  const [order, setOrder] = useState<number[]>([])
  const [status, setStatus] = useState('')
  const [unsure, setUnsure] = useState<number[]>([])

  useEffect(() => {
    const path = { project_id: projectId }
    api.GET('/api/v1/projects/{project_id}/timeline', { params: { path } }).then(({ data }) => {
      setTimeline(data ?? null)
      setOrder(data ? data.clips.map((_, i) => i) : [])
    })
    // Clips the last render's QC flagged as an uncertain crop
    api.GET('/api/v1/projects/{project_id}/qc', { params: { path } }).then(({ data }) => {
      const issues = data?.render?.issues ?? []
      setUnsure(issues.filter((i) => i.check === 'unsure-crop').map((i) => i.clip ?? -1))
    })
  }, [projectId, reloads])

  if (!timeline || timeline.clips.length === 0) return null
  const thumbs = Object.fromEntries(scenes.map((sc) => [sc.id, sc.thumbnail]))
  const changed = order.some((clip, i) => clip !== i)

  const move = (i: number, by: number) => {
    const next = [...order]
    ;[next[i], next[i + by]] = [next[i + by], next[i]]
    setOrder(next)
  }

  const save = async () => {
    const { data, error } = await api.PUT('/api/v1/projects/{project_id}/timeline', {
      params: { path: { project_id: projectId } },
      body: { order },
    })
    if (data) {
      setTimeline(data)
      setOrder(data.clips.map((_, i) => i))
      onSaved()
    }
    setStatus(error ? errorMessage(error) : 'Order saved. Run preview to see it.')
  }

  const setFraming = async (i: number, body: FramingIn) => {
    const { data, error } = await api.PATCH('/api/v1/projects/{project_id}/timeline/clips/{index}', {
      params: { path: { project_id: projectId, index: i } },
      body,
    })
    if (data) {
      setTimeline(data)
      setUnsure(unsure.filter((n) => n !== i))
      onSaved()
    }
    setStatus(error ? errorMessage(error) : 'Crop saved. Run preview to see it.')
  }

  return (
    <section aria-labelledby="timeline-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="timeline-title" className="font-semibold">
          Timeline ({timeline.clips.length} clips)
        </h3>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={save}
          disabled={disabled || !changed}
        >
          Save order
        </button>
      </div>
      <p className="text-sm text-base-content/60">
        Narration stays in place; up/down swaps the footage shown. Focus and Crop correct the
        automatic vertical crop of a clip.
      </p>
      {status && (
        <p role="status" className="text-sm">
          {status}
        </p>
      )}
      <ol className="list rounded-box border border-base-300">
        {order.map((clipIndex, i) => {
          const slot = timeline.clips[i]
          const footage = timeline.clips[clipIndex]
          const thumb = thumbs[footage.scene_id]
          return (
            <li key={clipIndex} className="list-row items-center">
              {thumb ? (
                <img
                  src={fileUrl(projectId, thumb)}
                  alt=""
                  className="aspect-video w-24 rounded-field object-cover"
                />
              ) : (
                <span className="w-24" />
              )}
              <div className="list-col-grow min-w-0">
                <div className="text-xs text-base-content/60">
                  {formatTime(slot.start)}–{formatTime(slot.end)}
                </div>
                <div className="text-sm">{slot.text}</div>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <select
                    className="select select-xs w-auto"
                    aria-label={`Focus of clip ${i + 1}`}
                    value={footage.focus ?? ''}
                    disabled={disabled || changed}
                    onChange={(e) =>
                      setFraming(i, {
                        focus: (e.target.value || null) as FramingIn['focus'],
                        position: footage.position,
                      })
                    }
                  >
                    {Object.entries(FOCUS_LABEL).map(([value, label]) => (
                      <option key={value} value={value}>
                        Focus: {label}
                      </option>
                    ))}
                  </select>
                  <select
                    className="select select-xs w-auto"
                    aria-label={`Crop of clip ${i + 1}`}
                    value={footage.position ?? ''}
                    disabled={disabled || changed}
                    onChange={(e) =>
                      setFraming(i, {
                        focus: footage.focus,
                        position: (e.target.value || null) as FramingIn['position'],
                      })
                    }
                  >
                    {Object.entries(POSITION_LABEL).map(([value, label]) => (
                      <option key={value} value={value}>
                        Crop: {label}
                      </option>
                    ))}
                  </select>
                  {unsure.includes(i) && (
                    <span className="badge badge-warning badge-sm">Check crop</span>
                  )}
                </div>
              </div>
              <div className="join">
                <button
                  type="button"
                  className="btn btn-sm join-item"
                  onClick={() => move(i, -1)}
                  disabled={disabled || i === 0}
                  aria-label={`Move clip ${i + 1} up`}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="btn btn-sm join-item"
                  onClick={() => move(i, 1)}
                  disabled={disabled || i === order.length - 1}
                  aria-label={`Move clip ${i + 1} down`}
                >
                  ↓
                </button>
              </div>
            </li>
          )
        })}
      </ol>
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

function DiscoverPanel({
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
