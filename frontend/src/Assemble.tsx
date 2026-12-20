// Voice & clips phase: one storyboard where narration, timeline and crops are edited together.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  api,
  errorMessage,
  fileUrl,
  type FramingIn,
  type Scene,
  type StepRun,
  type Timeline,
} from './api/client'
import { formatTime, isStale } from './labels'
import { AudioPlayer, type PlayerHandle } from './Player'
import { Empty, toast } from './ui'

type VoiceSegment = { text: string; start: number; end: number }

const FOCUS_LABEL = {
  '': 'Auto',
  person: 'Person',
  process: 'Process',
  both: 'Both',
}
const POSITION_LABEL = {
  '': 'Auto',
  left: 'Left',
  center: 'Center',
  right: 'Right',
  full: 'Whole',
}
function Badge({ tone, children }: { tone: string; children: React.ReactNode }) {
  return <span className={`badge badge-sm ${tone}`}>{children}</span>
}

export function AssemblePanel({
  projectId,
  script,
  voice,
  edit,
  scenes,
  reloads,
  busy,
  onRun,
  onSaved,
  onDirty,
}: {
  projectId: string
  script?: StepRun
  voice?: StepRun
  edit?: StepRun
  scenes: Scene[]
  reloads: number
  busy: boolean
  onRun: (start: string, end: string) => void
  onSaved: () => void
  onDirty: (dirty: boolean) => void
}) {
  const [segments, setSegments] = useState<VoiceSegment[]>([])
  const [timeline, setTimeline] = useState<Timeline | null>(null)
  const [order, setOrder] = useState<number[]>([])
  const [unsure, setUnsure] = useState<number[]>([])
  const [now, setNow] = useState(-1)
  const [saving, setSaving] = useState(false)
  const audio = useRef<PlayerHandle>(null)
  const voiceVersion = voice?.finished_at ?? null
  const path = { project_id: projectId }

  // Old output stays on disk while a step is stale, so it can still be heard and compared
  useEffect(() => {
    fetch(`${fileUrl(projectId, 'voice.json')}?v=${voiceVersion}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setSegments(data?.segments ?? []))
  }, [projectId, voiceVersion, reloads])

  useEffect(() => {
    api.GET('/api/v1/projects/{project_id}/timeline', { params: { path } }).then(({ data }) => {
      setTimeline(data ?? null)
      setOrder(data ? data.clips.map((_, i) => i) : [])
    })
    // Clips the last render's QC flagged as an uncertain crop
    api.GET('/api/v1/projects/{project_id}/qc', { params: { path } }).then(({ data }) => {
      const issues = data?.render?.issues ?? []
      setUnsure(issues.filter((i) => i.check === 'unsure-crop').map((i) => i.clip ?? -1))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, reloads])

  const changed = order.some((clip, i) => clip !== i)
  useEffect(() => {
    onDirty(changed)
    return () => onDirty(false)
  }, [changed, onDirty])

  const hasVoice = segments.length > 0
  const hasClips = !!timeline && timeline.clips.length > 0
  const voiceStale = isStale(voice, script, hasVoice)
  const clipsStale = voiceStale || isStale(edit, voice, hasClips)
  const thumbs = useMemo(
    () => Object.fromEntries(scenes.map((sc) => [sc.id, sc.thumbnail])),
    [scenes],
  )

  if (!hasVoice && !hasClips)
    return <Empty>Narration and clips appear here once Voice & clips has run.</Empty>

  // One row per narrated segment: the timeline's slot when it exists, else the voice's own timing
  const rows = hasClips
    ? order.map((clipIndex, i) => ({
        slot: timeline.clips[i],
        footage: timeline.clips[clipIndex],
        i,
      }))
    : segments.map((seg, i) => ({
        slot: { ...seg, text: seg.text },
        footage: null,
        i,
      }))
  const total = timeline?.duration ?? segments.at(-1)?.end ?? 0
  const words = rows.reduce((n, r) => n + r.slot.text.split(/\s+/).filter(Boolean).length, 0)

  const seek = (t: number) => audio.current?.seek(t)
  const move = (i: number, by: number) => {
    const next = [...order]
    ;[next[i], next[i + by]] = [next[i + by], next[i]]
    setOrder(next)
  }
  const saveOrder = async () => {
    setSaving(true)
    const { data, error } = await api.PUT('/api/v1/projects/{project_id}/timeline', {
      params: { path },
      body: { order },
    })
    setSaving(false)
    if (error) return toast(errorMessage(error), 'error')
    if (data) {
      setTimeline(data)
      setOrder(data.clips.map((_, i) => i))
      onSaved()
      toast('Order saved. Make a preview to see it.')
    }
  }
  const setFraming = async (i: number, body: FramingIn) => {
    const { data, error } = await api.PATCH(
      '/api/v1/projects/{project_id}/timeline/clips/{index}',
      {
        params: { path: { project_id: projectId, index: i } },
        body,
      },
    )
    if (error) return toast(errorMessage(error), 'error')
    if (data) {
      setTimeline(data)
      setUnsure(unsure.filter((n) => n !== i))
      onSaved()
      toast('Crop saved. Make a preview to see it.')
    }
  }

  // Only the clips are out of date: redo just those. Otherwise a new voice means new clips too
  const fromVoice = !clipsStale || voiceStale
  const regenerate = () => onRun(fromVoice ? 'voice' : 'edit', 'edit')
  const why = voiceStale
    ? 'The script changed after this narration was made.'
    : 'The narration changed after these clips were picked.'

  return (
    <section aria-label="Voice and clips" className="space-y-4">
      <div className="stats stats-vertical w-full border border-base-300 sm:stats-horizontal">
        <div className="stat py-3">
          <div className="stat-title">Narration</div>
          <div className="stat-value text-2xl">{formatTime(total)}</div>
          <div className="stat-desc">{words} words</div>
        </div>
        <div className="stat py-3">
          <div className="stat-title">Segments</div>
          <div className="stat-value text-2xl">{rows.length}</div>
          <div className="stat-desc">
            {hasClips ? `${rows.length} clips matched` : 'no clips yet'}
          </div>
        </div>
        <div className="stat py-3">
          <div className="stat-title">Voice</div>
          <div className="stat-value text-lg">
            {voiceStale ? (
              <Badge tone="badge-warning">Out of date</Badge>
            ) : (
              <Badge tone="badge-success">Up to date</Badge>
            )}
          </div>
        </div>
        <div className="stat py-3">
          <div className="stat-title">Clips</div>
          <div className="stat-value text-lg">
            {!hasClips ? (
              <Badge tone="badge-ghost">Not made</Badge>
            ) : clipsStale ? (
              <Badge tone="badge-warning">Out of date</Badge>
            ) : (
              <Badge tone="badge-success">Up to date</Badge>
            )}
          </div>
        </div>
      </div>

      <div
        role={clipsStale ? 'alert' : undefined}
        className={`flex flex-wrap items-center justify-between gap-3 rounded-box border p-3 ${
          clipsStale ? 'border-warning/50 bg-warning/10' : 'border-base-300'
        }`}
      >
        <div className="min-w-0 text-sm">
          {clipsStale ? (
            <>
              <span className="font-semibold">Out of date.</span> {why} Regenerate to match it; your
              current {voiceStale ? 'narration and clips stay' : 'clips stay'} below until then.
            </>
          ) : (
            <span className="text-base-content/70">
              Up to date with the script. This button wakes up when something upstream changes.
            </span>
          )}
        </div>
        <button
          type="button"
          className={`btn btn-sm ${clipsStale ? 'btn-warning' : 'btn-ghost'}`}
          disabled={busy}
          onClick={regenerate}
        >
          {fromVoice ? 'Regenerate voice & clips' : 'Regenerate clips'}
        </button>
      </div>

      {hasVoice && (
        <div className="sticky top-0 z-10 rounded-box border border-base-300 bg-base-100/95 p-2 backdrop-blur">
          <AudioPlayer
            ref={audio}
            src={`${fileUrl(projectId, 'voice.wav')}?v=${voiceVersion}`}
            label="Narration"
            onTime={(t) => setNow(rows.findIndex((r) => t >= r.slot.start && t < r.slot.end))}
            onEnded={() => setNow(-1)}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-base-content/60">
          Click a time to play from there. Arrows swap the footage; narration stays in place.
        </p>
        {hasClips && (
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={!changed}
              onClick={() => setOrder(timeline.clips.map((_, i) => i))}
            >
              Reset
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy || !changed || saving}
              onClick={saveOrder}
            >
              Save order
            </button>
          </div>
        )}
      </div>

      <ol className={`space-y-3 ${clipsStale ? 'opacity-70' : ''}`}>
        {rows.map(({ slot, footage, i }) => {
          const clipIndex = order[i]
          const moved = hasClips && clipIndex !== i
          const thumb = footage ? thumbs[footage.scene_id] : null
          return (
            <li
              key={hasClips ? clipIndex : i}
              className={`flex gap-4 rounded-box border bg-base-100 p-3 transition-colors ${
                now === i ? 'border-primary bg-primary/5' : 'border-base-300'
              }`}
            >
              <div className="flex w-44 shrink-0 flex-col gap-1">
                {thumb ? (
                  <img
                    src={fileUrl(projectId, thumb)}
                    alt={`Clip ${i + 1}`}
                    className="aspect-video w-full rounded-field object-cover"
                  />
                ) : (
                  <div className="grid aspect-video w-full place-items-center rounded-field bg-base-200 text-xs text-base-content/50">
                    {hasClips ? 'No thumbnail' : 'No clip yet'}
                  </div>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-xs justify-start font-mono"
                  disabled={!hasVoice}
                  onClick={() => seek(slot.start)}
                  aria-label={`Play segment ${i + 1} from ${formatTime(slot.start)}`}
                >
                  ▶ {formatTime(slot.start)}–{formatTime(slot.end)}
                </button>
              </div>

              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="badge badge-neutral badge-sm">{i + 1}</span>
                  <span className="text-xs text-base-content/60">
                    {(slot.end - slot.start).toFixed(1)}s
                  </span>
                  {moved && <Badge tone="badge-info">Moved</Badge>}
                  {unsure.includes(i) && <Badge tone="badge-warning">Check crop</Badge>}
                </div>
                <p className="text-sm leading-relaxed">{slot.text}</p>
                {footage && (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      className="select select-xs w-auto"
                      aria-label={`Focus of clip ${i + 1}`}
                      value={footage.focus ?? ''}
                      disabled={busy || changed}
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
                      disabled={busy || changed}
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
                  </div>
                )}
              </div>

              {hasClips && (
                <div className="join join-vertical self-center">
                  <button
                    type="button"
                    className="btn btn-sm join-item"
                    onClick={() => move(i, -1)}
                    disabled={busy || i === 0}
                    aria-label={`Move clip ${i + 1} up`}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm join-item"
                    onClick={() => move(i, 1)}
                    disabled={busy || i === order.length - 1}
                    aria-label={`Move clip ${i + 1} down`}
                  >
                    ↓
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
