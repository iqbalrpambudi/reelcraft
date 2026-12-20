import { useEffect, useState } from 'react'
import { Navigate, NavLink, Route, Routes } from 'react-router'
import { api, useQueue } from './api/client'
import { FinderPage } from './Finder'
import { JobsPage } from './JobsPage'
import { MusicPage } from './MusicPage'
import { ProjectPage } from './ProjectPage'
import { Studio } from './Projects'
import { SettingsPage } from './SettingsPage'
import { ConfirmHost, Toasts } from './ui'

const navClass = ({ isActive }: { isActive: boolean }) => (isActive ? 'menu-active' : '')

export default function App() {
  const [version, setVersion] = useState<string>()

  useEffect(() => {
    api.GET('/api/v1/version').then(({ data }) => setVersion(data?.version))
  }, [])

  return (
    <div className="flex min-h-screen bg-base-200">
      <aside className="sticky top-0 flex h-screen w-56 shrink-0 flex-col border-r border-base-300 bg-base-100">
        <div className="flex flex-col px-5 py-5">
          <span className="text-lg font-bold">Reelcraft</span>
          {version && <span className="text-xs text-base-content/50">v{version}</span>}
        </div>
        <nav aria-label="Main" className="flex-1">
          <ul className="menu w-full gap-1">
            <li>
              <NavLink to="/" end className={navClass}>
                Studio
              </NavLink>
            </li>
            <li>
              <NavLink to="/pool" className={navClass}>
                Media pool
              </NavLink>
            </li>
            <li>
              <NavLink to="/music" className={navClass}>
                Music
              </NavLink>
            </li>
            <li>
              <NavLink to="/settings" className={navClass}>
                Settings
              </NavLink>
            </li>
          </ul>
        </nav>
        <QueueIndicator />
      </aside>
      <main className="mx-auto w-full max-w-6xl min-w-0 space-y-6 px-8 py-8">
        <Routes>
          <Route path="/" element={<Studio />} />
          <Route path="/projects/:id" element={<ProjectPage />} />
          <Route path="/pool" element={<FinderPage />} />
          <Route path="/review" element={<Navigate to="/?tab=review" replace />} />
          <Route path="/music" element={<MusicPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/jobs" element={<JobsPage />} />
          <Route path="*" element={<p>Page not found.</p>} />
        </Routes>
      </main>
      <Toasts />
      <ConfirmHost />
    </div>
  )
}

/** What the pipeline is doing right now, across projects. */
function QueueIndicator() {
  const queue = useQueue()
  const running = queue.find((q) => q.status === 'running')
  const waiting = queue.length - (running ? 1 : 0)
  return (
    <NavLink
      to="/jobs"
      className={({ isActive }) =>
        `m-3 block rounded-box border p-3 text-sm transition-colors hover:border-primary/50 ${
          isActive ? 'border-primary' : 'border-base-300'
        }`
      }
    >
      <div className="flex items-center justify-between font-medium">
        Jobs
        {queue.length === 0 && <span className="text-xs text-base-content/50">idle</span>}
      </div>
      {running && (
        <div className="mt-2 space-y-1">
          <div className="truncate text-xs">{running.project_name}</div>
          <progress
            className="progress progress-primary"
            max={100}
            value={running.progress}
            aria-label="Running step progress"
          />
        </div>
      )}
      {waiting > 0 && <div className="mt-1 text-xs text-base-content/60">{waiting} queued</div>}
    </NavLink>
  )
}
