import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import {
  api,
  errorMessage,
  fileUrl,
  type Media,
  type Project,
  type Scene,
  type StepRun,
  useExplainer,
} from './api/client'
import { ExplainerBrief, ExplainerStills } from './Explainer'
import { QC_STEPS, STATUS_LABEL, STATUS_TONE, STEP_LABEL } from './labels'
import { PublishPanel } from './Posts'
import { QcPanel } from './Qc'
import { ScriptPanel, TimelinePanel, VoicePanel } from './ReelEdit'
import { DiscoverPanel, MediaPanel, SceneGrid } from './ReelMedia'
import { Empty } from './ui'

const BUSY = ['reserved', 'queued', 'running']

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

  const isStoryboard = project?.kind === 'explainer' || project?.kind === 'anicraft'
  const explainer = useExplainer(id, reloads, isStoryboard)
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
  const isExplainer = project.kind === 'explainer' || project.kind === 'anicraft'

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
        ) : (
          // Run goes as far as it may: an explainer stops at the stills until they're approved
          <div className="flex gap-2">
            {!isExplainer && (
              <button type="button" className="btn" onClick={() => run(previewFrom, 'preview')}>
                Preview
              </button>
            )}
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
            {QC_STEPS[project.kind]?.includes(current.step) && current.status === 'done' && (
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
