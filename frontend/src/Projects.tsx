import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api, errorMessage, fileUrl, useReview, type ProjectSummary } from './api/client'
import { phaseOf, PHASES, STEP_LABEL } from './labels'
import { DoneCard } from './Done'
import { ReviewEntry } from './Review'
import { ago, ask, Empty, Modal, Spinner, toast } from './ui'

const BUSY = ['reserved', 'queued', 'running']

/** Where a project stands, in the words of the Studio tabs. */
function stateOf(p: ProjectSummary): 'running' | 'action' | 'review' | 'done' {
  if (BUSY.includes(p.status)) return 'running'
  if (p.step === null) return p.approved ? 'done' : 'review'
  return 'action'
}

const TABS = [
  { key: 'all', label: 'All' },
  { key: 'action', label: 'Needs action' },
  { key: 'running', label: 'Running' },
  { key: 'review', label: 'Ready for review' },
  { key: 'done', label: 'Done' },
] as const

export function Studio() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') ?? 'all'
  const [projects, setProjects] = useState<ProjectSummary[]>()
  const [review, reloadReview] = useReview()
  const [creating, setCreating] = useState(false)
  const [reloads, setReloads] = useState(0)
  const [hidePosted, setHidePosted] = useState(false)
  const reload = () => setReloads((n) => n + 1)

  // review changes whenever a run starts or ends, so the list follows the queue too
  useEffect(() => {
    api.GET('/api/v1/projects').then(({ data, error }) => {
      if (error) toast(errorMessage(error), 'error')
      else setProjects(data)
    })
  }, [reloads, review])

  const remove = async (p: ProjectSummary) => {
    if (!(await ask(`Delete project "${p.name}" and all its files?`))) return
    const { error } = await api.DELETE('/api/v1/projects/{project_id}', {
      params: { path: { project_id: p.id } },
    })
    if (error) return toast(errorMessage(error), 'error')
    toast('Project deleted.')
    reload()
  }

  const count = (key: string) =>
    key === 'all' ? projects?.length : projects?.filter((p) => stateOf(p) === key).length
  const shown = projects?.filter(
    (p) => (tab === 'all' || stateOf(p) === tab) && !(tab === 'done' && hidePosted && p.posted),
  )
  const toReview = review?.filter((r) => r.reason === 'post')

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Studio</h1>
        <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
          + New project
        </button>
      </div>

      <div role="tablist" aria-label="Filter projects" className="tabs tabs-border">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={t.key === tab}
            className={`tab gap-1.5 ${t.key === tab ? 'tab-active' : ''}`}
            onClick={() => setParams(t.key === 'all' ? {} : { tab: t.key }, { replace: true })}
          >
            {t.label}
            {!!count(t.key) && t.key !== 'all' && (
              <span className={`badge badge-xs ${t.key === 'review' ? 'badge-warning' : ''}`}>
                {count(t.key)}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === 'done' && (
        <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="toggle toggle-sm"
            checked={hidePosted}
            onChange={(e) => setHidePosted(e.target.checked)}
          />
          Hide published videos
        </label>
      )}

      {tab === 'review' ? (
        toReview === undefined ? (
          <Spinner />
        ) : toReview.length === 0 ? (
          <Empty>No video waiting for approval.</Empty>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(34rem,1fr))] items-start gap-4">
            {toReview.map((item) => (
              <ReviewEntry
                key={item.project_id}
                item={item}
                onDone={() => {
                  reloadReview()
                  reload()
                }}
              />
            ))}
          </ul>
        )
      ) : shown === undefined ? (
        <div className="grid grid-cols-3 gap-4 xl:grid-cols-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-64" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <Empty>
          {tab === 'all' ? (
            <>
              No projects yet.{' '}
              <button type="button" className="link" onClick={() => setCreating(true)}>
                Create the first one
              </button>
              .
            </>
          ) : (
            'Nothing here.'
          )}
        </Empty>
      ) : tab === 'done' ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(34rem,1fr))] items-start gap-4">
          {shown.map((p) => (
            <DoneCard key={p.id} project={p} onDelete={() => remove(p)} />
          ))}
        </ul>
      ) : (
        <ul className="grid grid-cols-3 gap-4 xl:grid-cols-4">
          {shown.map((p) => (
            <ProjectCard key={p.id} project={p} onDelete={() => remove(p)} />
          ))}
        </ul>
      )}

      <Modal open={creating} onClose={() => setCreating(false)} title="New project">
        <NewProject onCancel={() => setCreating(false)} />
      </Modal>
    </>
  )
}

const BADGE = {
  running: 'badge-info',
  action: 'badge-ghost',
  review: 'badge-warning',
  done: 'badge-success',
}

function ProjectCard({ project: p, onDelete }: { project: ProjectSummary; onDelete: () => void }) {
  const state = stateOf(p)
  const phase = p.step ? phaseOf(p.step) : PHASES.at(-1)!
  const status =
    state === 'running'
      ? `${STEP_LABEL[p.step!] ?? p.step} ${p.status === 'running' ? 'running' : 'queued'}`
      : p.status === 'failed'
        ? `${STEP_LABEL[p.step!] ?? p.step} failed`
        : state === 'review'
          ? 'Ready for review'
          : state === 'done'
            ? 'Approved'
            : `Next: ${phase.label}`
  return (
    <li className="group card overflow-hidden border border-base-300 bg-base-100 transition-colors hover:border-primary/50">
      <Link to={`/projects/${p.id}`} className="block">
        <figure className="aspect-[4/5] bg-base-300">
          {p.thumbnail ? (
            <img src={fileUrl(p.id, p.thumbnail)} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="text-sm text-base-content/40">No footage yet</span>
          )}
        </figure>
        <div className="space-y-1.5 p-3">
          <div className="truncate font-semibold">{p.name}</div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`badge badge-sm ${p.status === 'failed' ? 'badge-error' : BADGE[state]}`}
            >
              {status}
            </span>
          </div>
          <div className="text-xs text-base-content/50">Updated {ago(p.updated_at)}</div>
        </div>
      </Link>
      <button
        type="button"
        className="btn btn-circle btn-ghost btn-xs absolute top-2 right-2 bg-base-100/80 opacity-0 group-hover:opacity-100 focus:opacity-100"
        onClick={onDelete}
        aria-label={`Delete ${p.name}`}
      >
        ✕
      </button>
    </li>
  )
}

function NewProject({ onCancel }: { onCancel: () => void }) {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [topic, setTopic] = useState('')
  const [busy, setBusy] = useState(false)

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const { data, error } = await api.POST('/api/v1/projects', { body: { name } })
    if (data && topic.trim())
      await api.PATCH('/api/v1/projects/{project_id}', {
        params: { path: { project_id: data.id } },
        body: { topic },
      })
    setBusy(false)
    if (error) return toast(errorMessage(error), 'error')
    navigate(`/projects/${data.id}`)
  }

  return (
    <form onSubmit={create} className="space-y-1">
      <fieldset className="fieldset">
        <label htmlFor="new-name" className="fieldset-legend">
          Name
        </label>
        <input
          id="new-name"
          className="input w-full"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={200}
          required
          autoFocus
        />
      </fieldset>
      <fieldset className="fieldset">
        <label htmlFor="new-topic" className="fieldset-legend">
          Topic <span className="font-normal text-base-content/50">(optional)</span>
        </label>
        <input
          id="new-topic"
          className="input w-full"
          placeholder="Leave empty to let AI pick one from the footage"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
        />
      </fieldset>
      <div className="modal-action">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          Create
        </button>
      </div>
    </form>
  )
}
