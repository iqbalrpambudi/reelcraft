import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import {
  api,
  errorMessage,
  useReview,
  type Media,
  type Project,
  type Scene,
  type StepRun,
} from './api/client'
import { PHASES, phaseOf, STEP_LABEL, type Phase } from './labels'
import { QcPanel } from './Qc'
import { AssemblePanel } from './Assemble'
import { ScriptPanel } from './ReelEdit'
import { MediaPanel, PoolPanel, SceneGrid } from './ReelMedia'
import { ResultPanel } from './Result'
import { FailedNote } from './Review'
import { ask, Empty, Spinner, toast } from './ui'

const BUSY = ['reserved', 'queued', 'running']

/** One status for a phase, from its steps' statuses. */
function phaseStatus(runs: StepRun[]) {
  if (runs.some((r) => BUSY.includes(r.status))) return 'running'
  if (runs.some((r) => r.status === 'failed')) return 'failed'
  if (runs.length > 0 && runs.every((r) => r.status === 'done')) return 'done'
  return 'pending'
}

const STEP_CLASS: Record<string, string> = {
  done: 'step-primary',
  running: 'step-info',
  failed: 'step-error',
}
const STEP_ICON: Record<string, string> = { done: '✓', failed: '!', running: '…' }

export function ProjectPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [project, setProject] = useState<Project | null>()
  const [steps, setSteps] = useState<StepRun[]>([])
  const [media, setMedia] = useState<Media[]>([])
  const [scenes, setScenes] = useState<Scene[]>([])
  const [reloads, setReloads] = useState(0)
  const reload = () => setReloads((n) => n + 1)
  const [scriptDirty, setScriptDirty] = useState(false)
  const [orderDirty, setOrderDirty] = useState(false)
  const [review, reloadReview] = useReview()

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

  const path = { project_id: id }
  const byStep = Object.fromEntries(steps.map((s) => [s.step, s]))
  const runsOf = (p: Phase) => p.steps.map((s) => byStep[s]).filter(Boolean)
  const busy = steps.some((s) => BUSY.includes(s.status))
  const active = steps.find((s) => BUSY.includes(s.status))
  const failed = steps.find((s) => s.status === 'failed')
  const pending = steps.find((s) => s.status !== 'done')
  // The open phase: chosen in the URL (?step= keeps old deep links), else what needs attention
  const chosen = params.get('step')
  const phase = phaseOf(chosen ?? active?.step ?? failed?.step ?? pending?.step ?? 'render')
  const phaseIndex = PHASES.indexOf(phase)
  const show = (p: Phase) => setParams({ step: p.steps[0] }, { replace: true })

  const run = async (start: string, end: string) => {
    const { error } = await api.POST('/api/v1/projects/{project_id}/run', {
      params: { path },
      body: { start, end },
    })
    if (error) toast(errorMessage(error), 'error')
  }
  const cancel = async () => {
    await api.POST('/api/v1/projects/{project_id}/cancel', { params: { path } })
    toast('Cancelling…', 'info')
  }
  const remove = async () => {
    if (!project || !(await ask(`Delete project "${project.name}" and all its files?`))) return
    const { error } = await api.DELETE('/api/v1/projects/{project_id}', { params: { path } })
    if (error) return toast(errorMessage(error), 'error')
    toast('Project deleted.')
    navigate('/')
  }

  if (project === null)
    return (
      <p>
        Project not found.{' '}
        <Link to="/" className="link">
          Back to Studio
        </Link>
      </p>
    )
  if (!project || steps.length === 0) return <Spinner />

  // The primary action: run from the first unfinished step through this phase. Earlier phases
  // still to do run first, so there is never a locked phase to explain.
  const names = steps.map((s) => s.step)
  const last = phase.key === 'result' && byStep.preview?.status !== 'done' ? 'preview' : phase.steps.at(-1)!
  const from = pending && names.indexOf(pending.step) <= names.indexOf(last) ? pending.step : null
  const ahead = from ? PHASES.indexOf(phaseOf(from)) < phaseIndex : false
  const label = !from
    ? null
    : ahead
      ? `Run up to ${phase.label}`
      : last === 'preview'
        ? 'Make preview'
        : phase.action
  const blocker =
    phase.key === 'footage' && media.length === 0
      ? 'Add footage first.'
      : scriptDirty || orderDirty
        ? 'Save your changes first.'
        : null
  const inReview = review?.find((r) => r.project_id === id && r.reason === 'post')

  return (
    <div className="space-y-6 pb-24">
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <Link to="/" className="text-sm text-base-content/60 hover:underline">
            ← Studio
          </Link>
          <h1 className="truncate text-2xl font-bold">{project.name}</h1>
          {project.topic && (
            <p className="truncate text-sm text-base-content/60">{project.topic}</p>
          )}
        </div>
        <div className="dropdown dropdown-end">
          <button type="button" tabIndex={0} className="btn btn-ghost btn-sm" aria-label="More actions">
            ⋯
          </button>
          <ul tabIndex={0} className="menu dropdown-content z-10 w-56 rounded-box border border-base-300 bg-base-100 p-2 shadow">
            <li>
              <button
                type="button"
                disabled={busy}
                onClick={() => run(phase.steps[0], phase.steps.at(-1)!)}
              >
                Redo {phase.label.toLowerCase()}
              </button>
            </li>
            <li>
              <button type="button" disabled={busy} onClick={() => run(names[0], names.at(-1)!)}>
                Redo everything
              </button>
            </li>
            <li>
              <button type="button" className="text-error" disabled={busy} onClick={remove}>
                Delete project
              </button>
            </li>
          </ul>
        </div>
      </header>

      <nav aria-label="Production phases">
        <ul className="steps w-full">
          {PHASES.map((p, i) => {
            const status = phaseStatus(runsOf(p))
            return (
              <li
                key={p.key}
                className={`step ${STEP_CLASS[status] ?? ''}`}
                data-content={STEP_ICON[status] ?? i + 1}
              >
                <button
                  type="button"
                  className={`cursor-pointer rounded px-2 text-sm hover:underline ${
                    p === phase ? 'font-bold' : 'text-base-content/70'
                  }`}
                  aria-current={p === phase ? 'step' : undefined}
                  onClick={() => show(p)}
                >
                  {p.label}
                </button>
              </li>
            )
          })}
        </ul>
      </nav>

      <section aria-labelledby="phase-title" className="card border border-base-300 bg-base-100">
        <div className="card-body gap-6">
          <div>
            <h2 id="phase-title" className="card-title">
              {phaseIndex + 1}. {phase.label}
            </h2>
            <p className="text-sm text-base-content/70">{phase.hint}</p>
          </div>

          {runsOf(phase).map((r) =>
            r.status === 'failed' ? (
              <FailedNote
                key={r.step}
                step={r.step}
                error={r.error ?? 'Unknown error'}
                onRetry={busy ? undefined : () => run(r.step, phase.steps.at(-1)!)}
              />
            ) : BUSY.includes(r.status) ? (
              <div key={r.step} className="space-y-1" role="status">
                <div className="flex justify-between text-sm">
                  <span>
                    {STEP_LABEL[r.step] ?? r.step}: {r.status === 'running' ? r.message || 'working…' : 'waiting in queue'}
                  </span>
                  {r.status === 'running' && <span>{r.progress}%</span>}
                </div>
                <progress className="progress progress-primary" max={100} value={r.status === 'running' ? r.progress : undefined} />
              </div>
            ) : null,
          )}

          {phase.key === 'footage' && (
            <>
              <PoolPanel projectId={id} media={media} disabled={busy} onImported={reload} />
              <MediaPanel projectId={id} media={media} disabled={busy} onChange={reload} />
            </>
          )}
          {phase.key === 'analysis' &&
            (scenes.length > 0 ? (
              <SceneGrid projectId={id} scenes={scenes} media={media} described={byStep.tag?.status === 'done'} />
            ) : (
              <Empty>Scenes appear here after analysis.</Empty>
            ))}
          {phase.key === 'script' && (
            <>
              <ScriptPanel
                project={project}
                onProject={setProject}
                reloads={reloads}
                disabled={busy}
                onDirty={setScriptDirty}
              />
              <Qc step={byStep.script} id={id} busy={busy} reloads={reloads} onFixed={reload} />
            </>
          )}
          {phase.key === 'assemble' && (
            <>
              <AssemblePanel
                projectId={id}
                script={byStep.script}
                voice={byStep.voice}
                edit={byStep.edit}
                scenes={scenes}
                reloads={reloads}
                busy={busy}
                onRun={run}
                onSaved={reload}
                onDirty={setOrderDirty}
              />
              <Qc step={byStep.voice} id={id} busy={busy} reloads={reloads} onFixed={reload} />
              <Qc step={byStep.edit} id={id} busy={busy} reloads={reloads} onFixed={reload} />
            </>
          )}
          {phase.key === 'result' && (
            <>
              <ResultPanel
                projectId={id}
                projectName={project.name}
                edit={byStep.edit}
                preview={byStep.preview}
                render={byStep.render}
                busy={busy}
                inReview={inReview}
                approved={!!review && !inReview}
                onRun={run}
                onReviewed={() => {
                  reloadReview()
                  reload()
                }}
              />
              <Qc step={byStep.render} id={id} busy={busy} reloads={reloads} onFixed={reload} />
            </>
          )}
        </div>
      </section>

      <footer className="fixed right-0 bottom-0 left-56 z-20 border-t border-base-300 bg-base-100/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-8 py-3">
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={phaseIndex === 0}
              onClick={() => show(PHASES[phaseIndex - 1])}
            >
              ← Back
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={phaseIndex === PHASES.length - 1}
              onClick={() => show(PHASES[phaseIndex + 1])}
            >
              Next →
            </button>
          </div>
          <div className="flex items-center gap-3">
            {busy ? (
              <>
                <span className="text-sm text-base-content/70">
                  {active && `${STEP_LABEL[active.step] ?? active.step} is ${active.status === 'running' ? 'running' : 'queued'}…`}
                </span>
                <button type="button" className="btn btn-outline btn-error btn-sm" onClick={cancel}>
                  Cancel
                </button>
              </>
            ) : label ? (
              <>
                {blocker && <span className="text-sm text-warning">{blocker}</span>}
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!!blocker}
                  onClick={() => run(from!, last)}
                >
                  {label}
                </button>
              </>
            ) : phaseIndex < PHASES.length - 1 ? (
              <button type="button" className="btn btn-primary" onClick={() => show(PHASES[phaseIndex + 1])}>
                Continue to {PHASES[phaseIndex + 1].label}
              </button>
            ) : (
              <span className="text-sm text-base-content/70">All phases done.</span>
            )}
          </div>
        </div>
      </footer>
    </div>
  )
}

/** QC findings of a gated step, once it has run. */
function Qc({
  step,
  id,
  busy,
  reloads,
  onFixed,
}: {
  step?: StepRun
  id: string
  busy: boolean
  reloads: number
  onFixed: () => void
}) {
  if (step?.status !== 'done') return null
  return (
    <QcPanel
      key={`${step.step}-${step.finished_at}-${reloads}`}
      projectId={id}
      step={step.step}
      disabled={busy}
      onFixed={onFixed}
    />
  )
}
