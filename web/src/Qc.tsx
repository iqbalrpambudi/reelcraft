import { useEffect, useState } from 'react'
import { api, errorMessage, type QcReport } from './api/client'

const SEVERITY_LABEL: Record<string, string> = {
  blocker: 'blocker',
  major: 'major',
  minor: 'minor',
}
const SEVERITY_TONE: Record<string, string> = {
  blocker: 'badge-error',
  major: 'badge-warning',
  minor: 'badge-ghost',
}

/** The step's last quality report, with a recheck and, for the script, an auto-fix. */
export function QcPanel({
  projectId,
  step,
  disabled,
  onFixed,
}: {
  projectId: string
  step: string
  disabled: boolean
  onFixed: () => void
}) {
  const [report, setReport] = useState<QcReport | null>()
  const [status, setStatus] = useState('')
  const path = { project_id: projectId }

  useEffect(() => {
    api
      .GET('/api/v1/projects/{project_id}/qc', { params: { path: { project_id: projectId } } })
      .then(({ data }) => setReport(data?.[step] ?? null))
  }, [projectId, step])

  const recheck = async () => {
    const { data, error } = await api.POST('/api/v1/projects/{project_id}/qc/{step}', {
      params: { path: { ...path, step } },
    })
    if (error) return setStatus(errorMessage(error))
    setReport(data)
    setStatus('')
  }

  const fix = async () => {
    const { data, error } = await api.POST('/api/v1/projects/{project_id}/script/fix', {
      params: { path },
    })
    if (error) return setStatus(errorMessage(error))
    setReport(data)
    setStatus(
      data.fixes.length ? `Fixed: ${data.fixes.join('; ')}.` : 'Nothing changed.',
    )
    onFixed()
  }

  if (report === undefined) return null
  const fixable = report?.issues.some((i) => i.fixable)

  return (
    <section aria-labelledby={`qc-${step}`} className="space-y-2 border-t border-base-300 pt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 id={`qc-${step}`} className="font-semibold">
          QC
        </h3>
        <div className="flex gap-2">
          {step === 'script' && fixable && (
            <button type="button" className="btn btn-sm" onClick={fix} disabled={disabled}>
              Auto-fix
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={recheck} disabled={disabled}>
            Recheck
          </button>
        </div>
      </div>
      {!report ? (
        <p className="text-sm text-base-content/60">
          Not checked yet. QC runs automatically once this step is done.
        </p>
      ) : report.issues.length === 0 ? (
        <p className="text-sm text-success">Passed, no notes.</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {report.issues.map((i, n) => (
            <li key={n} className="flex items-start gap-2">
              <span className={`badge badge-sm shrink-0 ${SEVERITY_TONE[i.severity]}`}>
                {SEVERITY_LABEL[i.severity]}
              </span>
              {i.message}
            </li>
          ))}
        </ul>
      )}
      {report && report.fixes.length > 0 && !status && (
        <p className="text-sm text-base-content/60">
          Auto-fixed: {report.fixes.join('; ')}.
        </p>
      )}
      {status && (
        <p role="status" className="text-sm">
          {status}
        </p>
      )}
    </section>
  )
}
