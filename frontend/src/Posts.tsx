import { useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage, usePosts, type Post } from './api/client'
import { STATUS_TONE } from './labels'

const PLATFORM_LABEL: Record<string, string> = { youtube: 'YouTube', facebook: 'Facebook' }
const POST_STATUS: Record<string, string> = {
  queued: 'queued',
  uploading: 'uploading',
  done: 'uploaded',
  failed: 'failed',
}

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : 'immediately'

export function PublishPanel({
  projectId,
  name,
  topic,
}: {
  projectId: string
  name: string
  topic: string | null
}) {
  const [posts, reload] = usePosts(projectId)
  const [platforms, setPlatforms] = useState<string[]>(['youtube'])
  const [title, setTitle] = useState(name)
  const [description, setDescription] = useState(topic ?? '')
  const [privacy, setPrivacy] = useState<'public' | 'unlisted' | 'private'>('public')
  const [at, setAt] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setStatus('')
    for (const platform of platforms) {
      const { error } = await api.POST('/api/v1/projects/{project_id}/posts', {
        params: { path: { project_id: projectId } },
        body: {
          platform: platform as 'youtube' | 'facebook',
          title,
          description,
          privacy,
          publish_at: at ? new Date(at).toISOString() : null,
        },
      })
      if (error) {
        setBusy(false)
        reload()
        return setStatus(`${PLATFORM_LABEL[platform]}: ${errorMessage(error)}`)
      }
    }
    setBusy(false)
    setStatus('Added to the upload queue.')
    reload()
  }

  return (
    <section aria-labelledby="publish-title" className="space-y-3 border-t border-base-300 pt-6">
      <h3 id="publish-title" className="font-semibold">
        Publish
      </h3>
      <form onSubmit={submit} className="space-y-1">
        <fieldset className="flex flex-wrap gap-4">
          <legend className="sr-only">Platform</legend>
          {Object.entries(PLATFORM_LABEL).map(([p, label]) => (
            <label key={p} className="label cursor-pointer text-base-content">
              <input
                type="checkbox"
                className="checkbox checkbox-sm"
                checked={platforms.includes(p)}
                onChange={() =>
                  setPlatforms(
                    platforms.includes(p) ? platforms.filter((x) => x !== p) : [...platforms, p],
                  )
                }
              />
              {label}
            </label>
          ))}
        </fieldset>
        <fieldset className="fieldset">
          <label htmlFor="post-title" className="fieldset-legend">
            Title
          </label>
          <input
            id="post-title"
            className="input w-full"
            maxLength={100}
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </fieldset>
        <fieldset className="fieldset">
          <label htmlFor="post-description" className="fieldset-legend">
            Description
          </label>
          <textarea
            id="post-description"
            className="textarea w-full"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <fieldset className="fieldset">
            <label htmlFor="post-at" className="fieldset-legend">
              Publish at
            </label>
            <input
              id="post-at"
              type="datetime-local"
              className="input w-full"
              value={at}
              onChange={(e) => setAt(e.target.value)}
            />
          </fieldset>
          <fieldset className="fieldset">
            <label htmlFor="post-privacy" className="fieldset-legend">
              YouTube privacy
            </label>
            <select
              id="post-privacy"
              className="select w-full"
              value={privacy}
              onChange={(e) => setPrivacy(e.target.value as typeof privacy)}
            >
              <option value="public">public</option>
              <option value="unlisted">unlisted</option>
              <option value="private">private</option>
            </select>
          </fieldset>
          <button
            type="submit"
            className="btn btn-primary mb-1"
            disabled={busy || platforms.length === 0}
          >
            {at ? 'Schedule' : 'Upload now'}
          </button>
        </div>
        <p className="text-xs text-base-content/60">
          The video uploads right away; with a schedule, the platform publishes it at that time.
        </p>
      </form>
      {status && (
        <p role="status" className="text-sm">
          {status}
        </p>
      )}
      {posts && posts.length > 0 && <PostList posts={posts} onChange={reload} />}
    </section>
  )
}

export function PostList({
  posts,
  onChange,
  showProject = false,
}: {
  posts: Post[]
  onChange: () => void
  showProject?: boolean
}) {
  const act = async (post: Post, action: 'retry' | 'cancel') => {
    const path = { params: { path: { post_id: post.id } } }
    if (action === 'retry') await api.POST('/api/v1/posts/{post_id}/retry', path)
    else await api.DELETE('/api/v1/posts/{post_id}', path)
    onChange()
  }

  return (
    <ol className="list rounded-box border border-base-300 bg-base-100">
      {posts.map((p) => (
        <li key={p.id} className="list-row items-center">
          <div className="list-col-grow min-w-0">
            <div className="truncate">
              {showProject && (
                <>
                  <Link to={`/projects/${p.project_id}?step=render`} className="link link-hover">
                    {p.project_name}
                  </Link>{' '}
                  ·{' '}
                </>
              )}
              <strong>{PLATFORM_LABEL[p.platform]}</strong> · {p.title}
            </div>
            <div className="text-xs text-base-content/60">Publishes {when(p.publish_at)}</div>
            {p.error && <div className="text-xs text-error">{p.error}</div>}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1">
            <span className={`badge badge-sm ${STATUS_TONE[p.status] ?? 'badge-ghost'}`}>
              {POST_STATUS[p.status] ?? p.status}
              {p.status === 'uploading' && ` ${p.progress}%`}
            </span>
            {p.url && (
              <a href={p.url} target="_blank" rel="noreferrer" className="btn btn-ghost btn-xs">
                Open
              </a>
            )}
            {p.status === 'failed' && (
              <button type="button" className="btn btn-xs" onClick={() => act(p, 'retry')}>
                Retry
              </button>
            )}
            {(p.status === 'queued' || p.status === 'failed') && (
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => act(p, 'cancel')}>
                Cancel
              </button>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}
