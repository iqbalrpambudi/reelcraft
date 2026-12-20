// The one audio/video player of the dashboard: same controls everywhere, daisyUI-styled.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { formatTime } from './labels'

export type PlayerHandle = { seek: (t: number) => void }
type Props = {
  src: string
  label: string
  /** Called as playback moves, with the current time in seconds. */
  onTime?: (t: number) => void
  onEnded?: () => void
  /** Extra classes for the video (default: a 9:16 vertical frame); ignored by the audio player. */
  className?: string
  preload?: 'none' | 'metadata' | 'auto'
}

const RATES = [1, 1.25, 1.5, 2]

function usePlayer<T extends HTMLMediaElement>({ onTime, onEnded }: Props) {
  const ref = useRef<T>(null)
  const [s, setS] = useState({
    playing: false,
    time: 0,
    duration: 0,
    muted: false,
    rate: 1,
  })
  const patch = (p: Partial<typeof s>) => setS((cur) => ({ ...cur, ...p }))
  const el = () => ref.current
  return {
    ref,
    state: s,
    seek: (t: number) => {
      if (el()) el()!.currentTime = t
    },
    seekAndPlay: (t: number) => {
      const m = el()
      if (!m) return
      m.currentTime = t
      void m.play()
    },
    toggle: () => {
      const m = el()
      if (m) void (m.paused ? m.play() : m.pause())
    },
    mute: () => {
      const m = el()
      if (m) m.muted = !m.muted
    },
    cycleRate: () => {
      const m = el()
      if (m) m.playbackRate = RATES[(RATES.indexOf(m.playbackRate) + 1) % RATES.length]
    },
    events: {
      onPlay: () => patch({ playing: true }),
      onPause: () => patch({ playing: false }),
      onTimeUpdate: () => {
        patch({ time: el()!.currentTime })
        onTime?.(el()!.currentTime)
      },
      onLoadedMetadata: () => patch({ duration: el()!.duration || 0 }),
      onDurationChange: () => patch({ duration: el()!.duration || 0 }),
      onVolumeChange: () => patch({ muted: el()!.muted }),
      onRateChange: () => patch({ rate: el()!.playbackRate }),
      onEnded: () => {
        patch({ playing: false })
        onEnded?.()
      },
    },
  }
}

type Player = ReturnType<typeof usePlayer>

function Bar({ p, label }: { p: Player; label: string }) {
  const { playing, time, duration, muted, rate } = p.state
  return (
    <div className="flex items-center gap-2 rounded-box border border-base-300 bg-base-100 px-2 py-1.5">
      <button
        type="button"
        className="btn btn-circle btn-primary btn-sm"
        onClick={p.toggle}
        aria-label={playing ? `Pause ${label}` : `Play ${label}`}
      >
        {playing ? '❚❚' : '▶'}
      </button>
      <span className="w-24 shrink-0 text-center font-mono text-xs text-base-content/70">
        {formatTime(time)} / {formatTime(duration)}
      </span>
      <input
        type="range"
        className="range range-primary range-xs min-w-0 flex-1"
        aria-label={`Position of ${label}`}
        min={0}
        max={duration || 0}
        step={0.05}
        value={Math.min(time, duration || 0)}
        onChange={(e) => p.seek(Number(e.target.value))}
      />
      <button
        type="button"
        className="btn btn-ghost btn-xs font-mono"
        onClick={p.cycleRate}
        aria-label="Playback speed"
      >
        {rate}×
      </button>
      <button
        type="button"
        className={`btn btn-ghost btn-xs ${muted ? 'text-error' : ''}`}
        onClick={p.mute}
        aria-pressed={muted}
      >
        {muted ? 'Unmute' : 'Mute'}
      </button>
    </div>
  )
}

export const AudioPlayer = forwardRef<PlayerHandle, Props>(function AudioPlayer(props, handle) {
  const p = usePlayer<HTMLAudioElement>(props)
  useImperativeHandle(handle, () => ({ seek: p.seekAndPlay }))
  return (
    <div>
      <audio
        ref={p.ref}
        src={props.src}
        preload={props.preload ?? 'metadata'}
        aria-label={props.label}
        {...p.events}
      />
      <Bar p={p as unknown as Player} label={props.label} />
    </div>
  )
})

const Icon = ({ d, filled }: { d: string; filled?: boolean }) => (
  <svg
    viewBox="0 0 24 24"
    className="size-6"
    fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d={d} />
  </svg>
)
const PLAY = 'M7 4.5v15a1 1 0 0 0 1.5.9l12-7.5a1 1 0 0 0 0-1.8l-12-7.5A1 1 0 0 0 7 4.5z'
const PAUSE = 'M7 4h3v16H7zM14 4h3v16h-3z'
const VOLUME = 'M11 5 6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13'
const MUTED = 'M11 5 6 9H3v6h3l5 4V5zM22 9l-6 6M16 9l6 6'

/** Controls drawn over the foot of the picture, TikTok style: a thin progress line that stays,
 * and a row of icons that fades with `shown`. */
function OverlayBar({ p, label, shown }: { p: Player; label: string; shown: boolean }) {
  const { playing, time, duration, muted, rate } = p.state
  const pct = duration ? Math.min(100, (time / duration) * 100) : 0
  const btn = 'btn btn-ghost btn-circle btn-xs border-0 text-white shadow-none hover:bg-white/20'
  return (
    <div
      className={`absolute inset-x-0 bottom-0 isolate px-3 pb-2 text-white transition-opacity duration-300 ${
        shown ? 'opacity-100' : 'pointer-events-none opacity-0'
      }`}
    >
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-24 rounded-b-box
          bg-gradient-to-t from-black/75 via-black/30 to-transparent transition-opacity duration-300 ${
            shown ? 'opacity-100' : 'opacity-0'
          }`}
      />
      <div className="group relative mb-1 flex h-4 items-center">
        <div className="h-[3px] w-full rounded-full bg-white/40 shadow-[0_0_3px_rgb(0_0_0/0.6)] transition-all group-hover:h-1.5">
          <div className="h-full rounded-full bg-white" style={{ width: `${pct}%` }} />
        </div>
        <input
          type="range"
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          aria-label={`Position of ${label}`}
          min={0}
          max={duration || 0}
          step={0.05}
          value={Math.min(time, duration || 0)}
          onChange={(e) => p.seek(Number(e.target.value))}
        />
      </div>
      <div
        className={`flex items-center gap-1 transition-opacity duration-300 ${
          shown ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <button
          type="button"
          className={btn}
          onClick={p.toggle}
          aria-label={playing ? `Pause ${label}` : `Play ${label}`}
        >
          <Icon d={playing ? PAUSE : PLAY} filled />
        </button>
        <button
          type="button"
          className={btn}
          onClick={p.mute}
          aria-pressed={muted}
          aria-label={muted ? 'Unmute' : 'Mute'}
        >
          <Icon d={muted ? MUTED : VOLUME} />
        </button>
        <span className="ml-1 shrink-0 font-mono text-xs tabular-nums whitespace-nowrap drop-shadow">
          {formatTime(time)} / {formatTime(duration)}
        </span>
        <span className="flex-1" />
        <button
          type="button"
          className={`${btn} font-mono text-xs`}
          onClick={p.cycleRate}
          aria-label="Playback speed"
        >
          {rate}×
        </button>
      </div>
    </div>
  )
}

const HIDE_AFTER = 2500 // ms without pointer movement before the controls fade

export const VideoPlayer = forwardRef<PlayerHandle, Props>(function VideoPlayer(props, handle) {
  const p = usePlayer<HTMLVideoElement>(props)
  const [awake, setAwake] = useState(true)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useImperativeHandle(handle, () => ({ seek: p.seekAndPlay }))
  useEffect(() => () => clearTimeout(timer.current), [])
  const wake = () => {
    setAwake(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setAwake(false), HIDE_AFTER)
  }
  // Always shown while paused; while playing it follows the pointer and keyboard focus
  const shown = !p.state.playing || awake
  return (
    <div
      className="mx-auto w-fit max-w-full bg-base-100"
      onPointerMove={wake}
      onPointerLeave={() => setAwake(false)}
      onFocus={wake}
    >
      <div className="relative">
        <video
          ref={p.ref}
          src={props.src}
          preload={props.preload ?? 'metadata'}
          playsInline
          aria-label={props.label}
          className={`mx-auto aspect-[9/16] h-[28rem] max-h-[60vh] w-auto max-w-full cursor-pointer rounded-box bg-black ${props.className ?? ''}`}
          onClick={p.toggle}
          {...p.events}
        />
        {!p.state.playing && (
          <button
            type="button"
            className="btn btn-circle btn-lg absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 border-0 bg-black/45 text-white shadow-lg backdrop-blur-sm"
            onClick={p.toggle}
            aria-label={`Play ${props.label}`}
          >
            ▶
          </button>
        )}
        <OverlayBar p={p as unknown as Player} label={props.label} shown={shown} />
      </div>
    </div>
  )
})
