import { useEffect, useState } from 'react'
import { Link, NavLink, Route, Routes } from 'react-router'
import { api, useQueue, useReview } from './api/client'
import { ChannelPage } from './ChannelPage'
import { JobsPage } from './JobsPage'
import { ProjectPage } from './ProjectPage'
import { ReviewPage } from './ReviewPage'
import { Projects } from './Projects'
import { SettingsPage } from './SettingsPage'

const navClass = ({ isActive }: { isActive: boolean }) => (isActive ? 'menu-active' : '')

export default function App() {
  const [version, setVersion] = useState<string>()

  useEffect(() => {
    api.GET('/api/v1/version').then(({ data }) => setVersion(data?.version))
  }, [])

  return (
    <div className="min-h-screen bg-base-200">
      <header className="sticky top-0 z-10 border-b border-base-300 bg-base-100">
        <div className="navbar mx-auto max-w-5xl gap-2 px-4">
          <div className="flex flex-1 items-baseline gap-2">
            <Link to="/" className="text-lg font-bold">
              Reelcraft
            </Link>
            {version && <span className="text-xs text-base-content/60">v{version}</span>}
          </div>
          <nav aria-label="Main">
            <ul className="menu menu-horizontal menu-sm gap-1 p-0">
              <li>
                <NavLink to="/" end className={navClass}>
                  Projects
                </NavLink>
              </li>
              <li>
                <ReviewLink />
              </li>
              <li>
                <NavLink to="/channel" className={navClass}>
                  Channel
                </NavLink>
              </li>
              <li>
                <QueueIndicator />
              </li>
              <li>
                <NavLink to="/settings" className={navClass}>
                  Settings
                </NavLink>
              </li>
            </ul>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        <Routes>
          <Route path="/" element={<Projects />} />
          <Route path="/projects/:id" element={<ProjectPage />} />
          <Route path="/review" element={<ReviewPage />} />
          <Route path="/channel" element={<ChannelPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/jobs" element={<JobsPage />} />
          <Route path="*" element={<p>Page not found.</p>} />
        </Routes>
      </main>
    </div>
  )
}

function QueueIndicator() {
  const queue = useQueue()
  const running = queue.filter((q) => q.status === 'running').length
  const waiting = queue.length - running
  return (
    <NavLink to="/jobs" className={navClass}>
      Jobs
      {queue.length > 0 && (
        <span className={`badge badge-sm ${running ? 'badge-primary' : 'badge-ghost'}`}>
          {running} running · {waiting} queued
        </span>
      )}
    </NavLink>
  )
}

function ReviewLink() {
  const [items] = useReview()
  return (
    <NavLink to="/review" className={navClass}>
      Review
      {!!items?.length && <span className="badge badge-sm badge-warning">{items.length}</span>}
    </NavLink>
  )
}
