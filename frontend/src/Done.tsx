import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage, fileUrl, useFileSize, type ProjectSummary } from './api/client'
import { VideoPlayer } from './Player'
import { ago, toast } from './ui'

type Post = { titles: string[]; caption: string; hashtags: string[] }

const copy = (text: string, what: string) =>
  navigator.clipboard.writeText(text).then(
    () => toast(`${what} copied.`),
    () => toast('Could not copy: the browser blocked the clipboard.', 'error'),
  )

/** An approved video: the player, what it is, and the text to post it with. */
export function DoneCard({
  project: p,
  onDelete,
}: {
  project: ProjectSummary
  onDelete: () => void
}) {
  const src = `${fileUrl(p.id, 'render.mp4')}?v=${p.updated_at}`
  const size = useFileSize(src)
  return (
    <li className="flex min-w-0 gap-4 rounded-box bg-base-100 p-4">
      <VideoPlayer src={src} label={`Video ${p.name}`} />
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="min-w-0 space-y-2">
          <Link
            to={`/projects/${p.id}?step=render`}
            className="link block truncate text-lg font-semibold"
          >
            {p.name}
          </Link>
          {p.topic && <p className="line-clamp-2 text-sm text-base-content/70">{p.topic}</p>}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 pt-1 text-xs text-base-content/60">
            <span className="badge badge-success badge-soft badge-sm">Approved</span>
            <span className="badge badge-ghost badge-sm">{p.template}</span>
            {p.music && <span className="badge badge-ghost badge-sm">♪ {p.music}</span>}
            {size && <span className="badge badge-ghost badge-sm">{size}</span>}
            <span className="ml-1">Updated {ago(p.updated_at)}</span>
          </div>
        </div>
        <PostText projectId={p.id} />
        <div className="flex items-center justify-between gap-2">
          <a
            href={src}
            download={`${p.name}.mp4`}
            className="btn btn-primary btn-sm"
            aria-label={`Download ${p.name}`}
          >
            Download
          </a>
          <button type="button" className="btn btn-ghost btn-xs text-error" onClick={onDelete}>
            Delete project
          </button>
        </div>
      </div>
    </li>
  )
}

/** Titles, caption and hashtags written by the text model from the script. */
function PostText({ projectId }: { projectId: string }) {
  const [post, setPost] = useState<Post | null>()
  const [busy, setBusy] = useState(false)
  const path = { project_id: projectId }

  useEffect(() => {
    api.GET('/api/v1/projects/{project_id}/publish', { params: { path } }).then(({ data }) => {
      setPost(data ?? null)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId])

  const generate = async () => {
    setBusy(true)
    const { data, error } = await api.POST('/api/v1/projects/{project_id}/publish', {
      params: { path },
    })
    setBusy(false)
    if (error) return toast(errorMessage(error), 'error')
    setPost(data)
  }

  const tags = post?.hashtags.map((t) => `#${t}`).join(' ') ?? ''
  return (
    <div className="space-y-3 rounded-box bg-base-200 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">Title, caption &amp; hashtags</span>
        <button type="button" className="btn btn-xs" onClick={generate} disabled={busy}>
          {busy && <span className="loading loading-spinner loading-xs" />}
          {post ? 'Rewrite' : 'Generate'}
        </button>
      </div>
      {post ? (
        <>
          <div className="space-y-1.5">
            <p className="text-xs text-base-content/50">Titles · click to copy</p>
            <ul className="space-y-1" aria-label="Title options">
              {post.titles.map((t) => (
                <li key={t}>
                  <button
                    type="button"
                    className="w-full rounded-field bg-base-100 px-2.5 py-2 text-left text-sm leading-snug hover:bg-base-300"
                    onClick={() => copy(t, 'Title')}
                    title="Click to copy"
                  >
                    {t}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-sm leading-relaxed whitespace-pre-wrap">{post.caption}</p>
          <p className="text-xs leading-relaxed break-words text-primary">{tags}</p>
          <div className="flex flex-wrap gap-1.5 border-t border-base-300 pt-2.5">
            <button
              type="button"
              className="btn btn-xs btn-soft"
              onClick={() => copy(post.caption, 'Caption')}
            >
              Copy caption
            </button>
            <button
              type="button"
              className="btn btn-xs btn-soft"
              onClick={() => copy(`${post.caption}\n\n${tags}`, 'Caption and hashtags')}
            >
              Copy caption + hashtags
            </button>
          </div>
        </>
      ) : (
        <p className="text-xs text-base-content/60">
          {post === undefined
            ? 'Loading…'
            : 'Not written yet. The text model writes it from the script.'}
        </p>
      )}
    </div>
  )
}
