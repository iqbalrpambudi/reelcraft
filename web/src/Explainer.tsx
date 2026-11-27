import { useEffect, useState } from 'react'
import { api, errorMessage, fileUrl, type Explainer, type Project } from './api/client'
import { Empty } from './ui'

/** Topic and style for the AI agent, its notes on the last run, and feedback for a revision. */
export function ExplainerBrief({
  project,
  onProject,
  explainer,
  disabled,
}: {
  project: Project
  onProject: (p: Project) => void
  explainer?: Explainer
  disabled: boolean
}) {
  const [styles, setStyles] = useState<Record<string, string>>({})
  const [brief, setBrief] = useState({
    topic: project.topic ?? '',
    template: project.template,
    instructions: project.instructions ?? '',
  })
  const [note, setNote] = useState('')
  const [status, setStatus] = useState('')
  const path = { project_id: project.id }

  useEffect(() => {
    const endpoint =
      project.kind === 'anicraft' ? '/api/v1/anicraft-styles' : '/api/v1/explainer-styles'
    api.GET(endpoint).then(({ data }) => setStyles(data ?? {}))
  }, [project.kind])

  // The brief only feeds the storyboard: saving it means writing a new one
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const { data, error } = await api.PATCH('/api/v1/projects/{project_id}', {
      params: { path },
      body: brief,
    })
    if (error) return setStatus(errorMessage(error))
    onProject(data)
    const queued = await api.POST('/api/v1/projects/{project_id}/run', {
      params: { path },
      body: { start: 'storyboard', end: 'stills' },
    })
    setStatus(queued.error ? errorMessage(queued.error) : 'Saved. The AI is writing the storyboard.')
  }

  const revise = async (e: React.FormEvent) => {
    e.preventDefault()
    const { error } = await api.POST('/api/v1/projects/{project_id}/explainer/revise', {
      params: { path },
      body: { note },
    })
    if (!error) setNote('')
    setStatus(error ? errorMessage(error) : 'Sent to the AI.')
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_3fr]">
      <form onSubmit={save} className="space-y-1" aria-labelledby="brief-title">
        <h3 id="brief-title" className="font-semibold">
          Video brief
        </h3>
        <fieldset className="fieldset">
          <label htmlFor="explainer-topic" className="fieldset-legend">
            Topic
          </label>
          <textarea
            id="explainer-topic"
            className="textarea w-full"
            rows={3}
            placeholder={
              project.kind === 'anicraft'
                ? 'e.g. Apa perbedaan KRL, MRT, dan LRT? 60 detik'
                : 'e.g. Why do so many European flags have a cross? 40 seconds'
            }
            value={brief.topic}
            onChange={(e) => setBrief({ ...brief, topic: e.target.value })}
            required
          />
        </fieldset>
        <fieldset className="fieldset">
          <label htmlFor="explainer-style" className="fieldset-legend">
            Style
          </label>
          <select
            id="explainer-style"
            className="select w-full"
            value={brief.template}
            onChange={(e) => setBrief({ ...brief, template: e.target.value })}
          >
            {Object.keys(styles).map((key) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>
          <span className="label whitespace-normal">{styles[brief.template]}</span>
        </fieldset>
        <fieldset className="fieldset">
          <label htmlFor="explainer-instructions" className="fieldset-legend">
            Extra instructions
          </label>
          <textarea
            id="explainer-instructions"
            className="textarea w-full"
            rows={2}
            placeholder="Language, length, voice, music…"
            value={brief.instructions}
            onChange={(e) => setBrief({ ...brief, instructions: e.target.value })}
          />
        </fieldset>
        <button type="submit" className="btn" disabled={disabled}>
          Save & write storyboard
        </button>
      </form>

      <div className="space-y-4">
        <h3 className="font-semibold">AI notes</h3>
        {explainer?.notes ? (
          <pre className="max-h-80 overflow-auto rounded-box bg-base-200 p-3 text-sm whitespace-pre-wrap">
            {explainer.notes}
          </pre>
        ) : (
          <Empty>The AI's summary appears after it writes the storyboard.</Empty>
        )}
        {explainer?.notes && (
          <form onSubmit={revise} className="space-y-2">
            <label htmlFor="explainer-revision" className="font-semibold">
              Ask the AI for changes
            </label>
            <textarea
              id="explainer-revision"
              className="textarea w-full"
              rows={2}
              placeholder="e.g. Shorter hook, show Brazil before Nigeria"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              required
            />
            {explainer.revision && (
              <p className="text-sm text-base-content/60">Waiting: {explainer.revision}</p>
            )}
            <button type="submit" className="btn" disabled={disabled}>
              Revise
            </button>
          </form>
        )}
        {status && (
          <p role="status" className="text-sm">
            {status}
          </p>
        )}
      </div>
    </div>
  )
}

/** Key frames and narration of the storyboard; approving it starts voice (paid) and render. */
export function ExplainerStills({
  projectId,
  explainer,
  version,
  disabled,
}: {
  projectId: string
  explainer?: Explainer
  version: string | null | undefined
  disabled: boolean
}) {
  const [error, setError] = useState('')
  if (!explainer || explainer.stills.length === 0)
    return <Empty>Stills appear once the AI has written the storyboard.</Empty>

  const approve = async () => {
    const { error } = await api.POST('/api/v1/projects/{project_id}/explainer/approve', {
      params: { path: { project_id: projectId } },
    })
    setError(error ? errorMessage(error) : '')
  }

  const [sheet, ...frames] = explainer.stills
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {explainer.approved ? (
          <span className="badge badge-success">Approved</span>
        ) : (
          <span className="text-sm text-base-content/60">
            Approving makes the voice-over (Gemini), then renders.
          </span>
        )}
        <button
          type="button"
          className="btn btn-primary"
          onClick={approve}
          disabled={disabled || explainer.approved}
        >
          Approve & render
        </button>
      </div>
      {error && (
        <p role="alert" className="alert alert-error alert-soft">
          {error}
        </p>
      )}
      <ol className="list rounded-box border border-base-300" aria-label="Narration">
        {explainer.scenes.map((s) => (
          <li key={s.id} className="list-row items-baseline">
            <span className="font-mono text-xs text-base-content/60">{s.id}</span>
            <span className="list-col-grow">{s.narration}</span>
          </li>
        ))}
      </ol>
      <img
        src={`${fileUrl(projectId, sheet)}?v=${version}`}
        alt="Contact sheet of the key frames"
        className="w-full rounded-box bg-base-300"
      />
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6" aria-label="Key frames">
        {frames.map((f) => (
          <li key={f}>
            <a href={`${fileUrl(projectId, f)}?v=${version}`} target="_blank" rel="noreferrer">
              <img
                src={`${fileUrl(projectId, f)}?v=${version}`}
                alt={f.split('/').pop()}
                loading="lazy"
                className="aspect-[9/16] w-full rounded-field bg-base-300 object-cover"
              />
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}
