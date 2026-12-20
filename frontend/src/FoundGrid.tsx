// Media pool videos as a grid of vertical thumbnails; a click previews one in a modal.
import { useState } from 'react'
import type { Found } from './api/client'
import { formatTime } from './labels'
import { Modal } from './ui'

export const PLATFORM_LABEL: Record<string, string> = { bilibili: 'Bilibili', tiktok: 'TikTok' }

/** The platform's own player for a video, so it can be watched without downloading it. */
function embedUrl(r: Found): string | undefined {
  const bili = /bilibili\.com\/video\/(?:av(\d+)|(BV\w+))/.exec(r.url)
  if (bili)
    return `https://player.bilibili.com/player.html?${bili[1] ? `aid=${bili[1]}` : `bvid=${bili[2]}`}&autoplay=0`
  return undefined
}

// TikTok's listing doesn't say the size, but its videos are vertical
export const isVertical = (r: Found) =>
  r.height && r.width ? r.height > r.width : r.platform === 'tiktok'

const name = (r: Found) => r.title ?? r.url

function Thumb({ r, className }: { r: Found; className: string }) {
  return r.thumbnail ? (
    <img
      src={r.thumbnail.replace(/^http:/, 'https:')}
      alt=""
      referrerPolicy="no-referrer"
      loading="lazy"
      className={`bg-base-300 object-cover ${className}`}
    />
  ) : (
    <div className={`bg-base-300 ${className}`} />
  )
}

/**
 * Tick to select several; click a thumbnail to preview it. The preview steps through `rows`, so
 * an action that removes the video from them (a mark) lands on the next one.
 */
export function FoundGrid({
  rows,
  checked,
  onToggle,
  actions,
}: {
  rows: Found[]
  checked: string[]
  onToggle: (id: string) => void
  /** Buttons shown under the preview, for the video on screen. */
  actions?: (r: Found) => React.ReactNode
}) {
  const [open, setOpen] = useState<number | null>(null)
  const i = open === null || rows.length === 0 ? null : Math.min(open, rows.length - 1)
  const current = i === null ? undefined : rows[i]
  const embed = current && embedUrl(current)
  const tall = current && isVertical(current)

  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {rows.map((r, n) => {
          const on = checked.includes(r.id)
          return (
            <li
              key={r.id}
              className={`relative overflow-hidden rounded-box border bg-base-100 ${on ? 'border-primary ring-2 ring-primary' : 'border-base-300'}`}
            >
              <button
                type="button"
                className="group relative block w-full"
                onClick={() => setOpen(n)}
                aria-label={`Preview ${name(r)}`}
              >
                <Thumb r={r} className="aspect-[9/16] w-full transition group-hover:brightness-75" />
                <span className="absolute inset-0 grid place-items-center text-4xl text-white opacity-0 transition group-hover:opacity-100">
                  ▶
                </span>
                {r.duration ? (
                  <span className="badge badge-sm absolute right-2 bottom-2 border-0 bg-black/70 text-white tabular-nums">
                    {formatTime(r.duration)}
                  </span>
                ) : null}
              </button>
              <input
                type="checkbox"
                className="checkbox checkbox-primary absolute top-2 left-2 bg-base-100"
                checked={on}
                onChange={() => onToggle(r.id)}
                aria-label={`Select ${name(r)}`}
              />
              <div className="space-y-0.5 p-2 text-xs">
                <p className="line-clamp-2 text-sm" title={name(r)}>
                  {name(r)}
                </p>
                <p className="truncate text-base-content/60">
                  {PLATFORM_LABEL[r.platform] ?? r.platform}
                  {r.uploader ? ` · ${r.uploader}` : ''}
                </p>
                {r.error && <p className="line-clamp-2 text-error">{r.error}</p>}
              </div>
            </li>
          )
        })}
      </ul>
      <Modal
        wide
        open={current !== undefined}
        onClose={() => setOpen(null)}
        title={i === null ? '' : `Video ${i + 1} of ${rows.length}`}
      >
        {current && (
          <div className={`grid gap-4 ${tall ? 'sm:grid-cols-[auto_1fr]' : ''}`}>
            {current.platform === 'tiktok' ? (
              // TikTok's embed only shows "Watch on TikTok", so the server fetches a small copy
              <video
                key={current.id}
                src={`/api/v1/finder/footage/${current.id}/preview`}
                poster={current.thumbnail?.replace(/^http:/, 'https:')}
                controls
                autoPlay
                playsInline
                className="mx-auto aspect-[9/16] h-[min(70vh,36rem)] rounded-box bg-black"
              />
            ) : embed ? (
              <iframe
                key={current.id}
                src={embed}
                title={`Preview ${name(current)}`}
                className={`mx-auto max-w-full rounded-box border-0 bg-black ${tall ? 'aspect-[9/16] h-[min(70vh,36rem)]' : 'aspect-video w-full'}`}
                allow="fullscreen"
                sandbox="allow-scripts allow-same-origin allow-popups"
              />
            ) : (
              <Thumb
                r={current}
                className={`mx-auto rounded-box ${tall ? 'aspect-[9/16] h-[min(70vh,36rem)]' : 'aspect-video w-full'}`}
              />
            )}
            <div className="flex min-w-0 flex-col gap-3">
              <a href={current.url} target="_blank" rel="noreferrer" className="link link-hover font-semibold break-words">
                {name(current)}
              </a>
              <div className="flex flex-wrap items-center gap-2 text-xs text-base-content/60">
                <span className="badge badge-sm badge-ghost">
                  {PLATFORM_LABEL[current.platform] ?? current.platform}
                </span>
                {current.duration ? <span>{formatTime(current.duration)}</span> : null}
                {current.width ? (
                  <span>
                    {current.width}×{current.height}
                  </span>
                ) : null}
                {tall && <span className="badge badge-sm badge-success">vertical</span>}
                {current.uploader && <span>{current.uploader}</span>}
              </div>
              {current.error && <p className="text-sm text-error">{current.error}</p>}
              <label className="label cursor-pointer gap-2 text-sm">
                <input
                  type="checkbox"
                  className="checkbox checkbox-sm checkbox-primary"
                  checked={checked.includes(current.id)}
                  onChange={() => onToggle(current.id)}
                />
                Selected
              </label>
              {actions && <div className="flex flex-wrap gap-2">{actions(current)}</div>}
              <div className="mt-auto flex gap-2">
                <button type="button" className="btn btn-sm flex-1" disabled={i === 0} onClick={() => setOpen(i! - 1)}>
                  ← Previous
                </button>
                <button
                  type="button"
                  className="btn btn-sm flex-1"
                  disabled={i === rows.length - 1}
                  onClick={() => setOpen(i! + 1)}
                >
                  Next →
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </>
  )
}
