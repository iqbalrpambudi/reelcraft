import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage, type Project } from './api/client'

export function Projects() {
  const [projects, setProjects] = useState<Project[]>()
  const [name, setName] = useState('')
  const [kind, setKind] = useState<'reel' | 'explainer' | 'anicraft'>('reel')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const [reloads, setReloads] = useState(0)
  const reload = () => setReloads((n) => n + 1)

  useEffect(() => {
    api.GET('/api/v1/projects').then(({ data, error }) => {
      if (error) setError(errorMessage(error))
      else setProjects(data)
    })
  }, [reloads])

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const { error } = await api.POST('/api/v1/projects', { body: { name, kind } })
    setBusy(false)
    if (error) return setError(errorMessage(error))
    setName('')
    setError('')
    reload()
  }

  const remove = async (p: Project) => {
    if (!confirm(`Delete project "${p.name}"?`)) return
    const { error } = await api.DELETE('/api/v1/projects/{project_id}', {
      params: { path: { project_id: p.id } },
    })
    if (error) return setError(errorMessage(error))
    reload()
  }

  return (
    <section aria-labelledby="projects-title" className="space-y-4">
      <h1 id="projects-title" className="text-2xl font-bold">
        Projects
      </h1>

      <label htmlFor="project-name" className="sr-only">
        Project name
      </label>
      <form onSubmit={create} className="join w-full">
        <input
          id="project-name"
          className="input join-item w-full"
          placeholder="New project name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={200}
          required
        />
        <label htmlFor="project-kind" className="sr-only">
          Project type
        </label>
        <select
          id="project-kind"
          className="select join-item w-48"
          value={kind}
          onChange={(e) => setKind(e.target.value as 'reel' | 'explainer' | 'anicraft')}
        >
          <option value="reel">Reel (footage)</option>
          <option value="explainer">Explainer (animated)</option>
          <option value="anicraft">Anicraft (2D SVG)</option>
        </select>
        <button type="submit" className="btn btn-primary join-item" disabled={busy}>
          Create
        </button>
      </form>

      {error && (
        <p role="alert" className="alert alert-error">
          {error}
        </p>
      )}

      {projects === undefined ? (
        <span className="loading loading-spinner" aria-label="Loading" />
      ) : projects.length === 0 ? (
        <p className="text-base-content/60">No projects yet.</p>
      ) : (
        <ul className="list rounded-box border border-base-300 bg-base-100">
          {projects.map((p) => (
            <li key={p.id} className="list-row items-center">
              <div className="list-col-grow min-w-0">
                <Link to={`/projects/${p.id}`} className="link link-hover font-semibold">
                  {p.name}
                </Link>
                <div className="text-xs text-base-content/60">
                  {p.kind} · {p.id.slice(0, 8)} · created {new Date(p.created_at).toLocaleString()}
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(p)}>
                Delete<span className="sr-only"> {p.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
