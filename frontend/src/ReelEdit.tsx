// Reel segments from script to timeline: the narration, its voice, and the clips under it.
import { useEffect, useRef, useState } from 'react'
import { api, errorMessage, type Project } from './api/client'

export function ScriptPanel({
  project,
  onProject,
  reloads,
  disabled,
  onDirty,
}: {
  project: Project
  onProject: (p: Project) => void
  reloads: number
  disabled: boolean
  onDirty: (dirty: boolean) => void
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

  const dirty =
    text !== savedText ||
    brief.topic !== (project.topic ?? '') ||
    brief.template !== project.template ||
    brief.instructions !== (project.instructions ?? '') ||
    brief.music !== (project.music ?? '')
  useEffect(() => {
    onDirty(dirty)
    return () => onDirty(false) // unmounting drops the draft
  }, [dirty, onDirty])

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
    setStatus(error ? errorMessage(error) : 'Script saved.')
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
