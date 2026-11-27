// Reel segments from script to timeline: the narration, its voice, and the clips under it.
import { useEffect, useRef, useState } from 'react'
import {
  api,
  errorMessage,
  fileUrl,
  type Project,
  type Scene,
  type StepRun,
  type Timeline,
  type FramingIn,
} from './api/client'
import { formatTime } from './labels'
import { Empty } from './ui'

type VoiceSegment = { text: string; start: number; end: number }

export function VoicePanel({ projectId, run }: { projectId: string; run: StepRun }) {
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

export function ScriptPanel({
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

export function TimelinePanel({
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
