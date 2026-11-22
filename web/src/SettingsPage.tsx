import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import {
  api,
  errorMessage,
  type Account,
  type AICheck,
  type AIProvider,
  type SettingItem,
} from './api/client'
import { Card } from './ui'

// Settings picked as provider + model; the providers come from the server's detection
const MODEL_KEYS = ['text_model', 'vision_model']

const SOURCE_LABEL: Record<string, string> = {
  db: 'saved',
  env: 'from environment / .env',
  default: 'default',
  unset: 'not set',
}

export function SettingsPage() {
  const [items, setItems] = useState<SettingItem[]>()
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [status, setStatus] = useState('')
  const [checks, setChecks] = useState<AICheck[]>()
  const [checking, setChecking] = useState(false)
  const [tab, setTab] = useState('')
  const [providers, setProviders] = useState<AIProvider[]>([])

  useEffect(() => {
    api.GET('/api/v1/settings').then(({ data }) => setItems(data))
    api.GET('/api/v1/settings/ai-providers').then(({ data }) => setProviders(data ?? []))
  }, [])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const { data, error } = await api.PATCH('/api/v1/settings', { body: draft })
    if (error) return setStatus(errorMessage(error))
    setItems(data)
    setDraft({})
    setStatus('Saved.')
  }

  const reset = async (key: string) => {
    const { data, error } = await api.PATCH('/api/v1/settings', { body: { [key]: null } })
    if (error) return setStatus(errorMessage(error))
    setItems(data)
    setStatus('Reverted to the environment / default value.')
  }

  const check = async () => {
    setChecking(true)
    setChecks(undefined)
    const { data, error } = await api.POST('/api/v1/settings/check-ai')
    setChecking(false)
    if (error) return setStatus(errorMessage(error))
    setChecks(data)
  }

  if (!items) return <span className="loading loading-spinner" aria-label="Loading" />
  const groups = [...new Set(items.map((it) => it.group))]
  const open = tab || groups[0]

  return (
    <>
      <h1 className="text-2xl font-bold">Settings</h1>
      <Accounts />
      <Card
        id="settings-title"
        title="Configuration"
        actions={
          <button type="button" className="btn btn-sm" onClick={check} disabled={checking}>
            {checking ? 'Testing...' : 'Test AI connection'}
          </button>
        }
      >
        <form onSubmit={save} className="space-y-1">
          <div role="tablist" aria-label="Categories" className="tabs tabs-border overflow-x-auto">
            {groups.map((g) => {
              // Unsaved edits survive switching tabs; the count keeps them visible
              const edited = items.filter((it) => it.group === g && it.key in draft).length
              return (
                <button
                  key={g}
                  type="button"
                  role="tab"
                  aria-selected={g === open}
                  className={`tab gap-1.5 whitespace-nowrap ${g === open ? 'tab-active' : ''}`}
                  onClick={() => setTab(g)}
                >
                  {g}
                  {edited > 0 && <span className="badge badge-xs badge-primary">{edited}</span>}
                </button>
              )
            })}
          </div>
          <div role="tabpanel" aria-label={open} className="grid gap-x-6 pt-2 md:grid-cols-2">
            {items.filter((it) => it.group === open).map((it) => (
              <fieldset key={it.key} className="fieldset">
                <label htmlFor={`setting-${it.key}`} className="fieldset-legend">
                  {it.label}
                </label>
                {MODEL_KEYS.includes(it.key) && providers.length > 0 ? (
                  <ModelPicker
                    id={`setting-${it.key}`}
                    value={draft[it.key] ?? it.value ?? it.default ?? ''}
                    providers={providers}
                    onChange={(spec) => setDraft({ ...draft, [it.key]: spec })}
                  />
                ) : (
                  <input
                    id={`setting-${it.key}`}
                    className="input w-full"
                    type={it.secret ? 'password' : 'text'}
                    autoComplete="off"
                    placeholder={it.value ?? it.default ?? ''}
                    value={
                      draft[it.key] ?? (it.secret ? '' : it.source === 'db' ? (it.value ?? '') : '')
                    }
                    onChange={(e) => setDraft({ ...draft, [it.key]: e.target.value })}
                  />
                )}
                <div className="flex items-start justify-between gap-2">
                  <span className="label whitespace-normal">
                    {SOURCE_LABEL[it.source]}
                    {it.help && ` · ${it.help}`}
                  </span>
                  {it.source === 'db' && (
                    <button type="button" className="btn btn-ghost btn-xs" onClick={() => reset(it.key)}>
                      Reset
                    </button>
                  )}
                </div>
              </fieldset>
            ))}
          </div>
          <div className="sticky bottom-0 -mx-1 flex items-center gap-3 bg-base-100 px-1 py-3">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={Object.keys(draft).length === 0}
            >
              Save
            </button>
            {status && (
              <p role="status" className="text-sm">
                {status}
              </p>
            )}
          </div>
        </form>
        {checks && (
          <ul className="list rounded-box border border-base-300" aria-label="Connection test results">
            {checks.map((c) => (
              <li key={c.task} className="list-row items-center">
                <span className={`badge badge-sm ${c.ok ? 'badge-success' : 'badge-error'}`}>
                  {c.ok ? 'OK' : 'Failed'}
                </span>
                <div className="list-col-grow min-w-0">
                  <div>
                    {c.task} · <code className="text-xs">{c.model}</code>
                  </div>
                  <div className="text-xs text-base-content/60">{c.message}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  )
}

/** `provider:model` as two controls: a provider (CLIs found on the server are listed with
 *  their models; unavailable ones say why) and its model. */
function ModelPicker({
  id,
  value,
  providers,
  onChange,
}: {
  id: string
  value: string
  providers: AIProvider[]
  onChange: (spec: string) => void
}) {
  const [provider, ...rest] = value.split(':')
  const model = rest.join(':')
  const current = providers.find((p) => p.provider === provider)
  const pick = (next: string) => {
    const models = providers.find((p) => p.provider === next)?.models ?? []
    onChange(`${next}:${models[0] ?? ''}`)
  }
  return (
    <div className="space-y-1">
      <div className="join w-full">
        <select
          id={id}
          className="select join-item w-44"
          aria-label="Provider"
          value={provider}
          onChange={(e) => pick(e.target.value)}
        >
          {providers.map((p) => (
            <option key={p.provider} value={p.provider} disabled={!p.available}>
              {p.label}
              {p.available ? '' : ' (unavailable)'}
            </option>
          ))}
        </select>
        {current && current.models.length > 0 ? (
          <select
            className="select join-item w-full"
            aria-label="Model"
            value={model}
            onChange={(e) => onChange(`${provider}:${e.target.value}`)}
          >
            {!current.models.includes(model) && <option value={model}>{model}</option>}
            {current.models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        ) : (
          <input
            className="input join-item w-full"
            aria-label="Model"
            autoComplete="off"
            value={model}
            onChange={(e) => onChange(`${provider}:${e.target.value}`)}
          />
        )}
      </div>
      <p className="text-xs text-base-content/60">
        {providers
          .filter((p) => p.models.length > 0 || p.message)
          .map((p) => `${p.label}: ${p.available ? 'detected' : p.message}`)
          .join(' · ')}
      </p>
    </div>
  )
}

const PLATFORM_LABEL: Record<string, string> = { youtube: 'YouTube', facebook: 'Facebook Page' }

function Accounts() {
  const [accounts, setAccounts] = useState<Account[]>()
  const [params] = useSearchParams()
  const [status, setStatus] = useState(
    params.get('error') ??
      (params.get('connected') ? `${PLATFORM_LABEL[params.get('connected')!]} connected.` : ''),
  )

  const load = () => api.GET('/api/v1/accounts').then(({ data }) => setAccounts(data))
  useEffect(() => {
    load()
  }, [])

  const connect = async (platform: string) => {
    const { data, error } = await api.POST('/api/v1/accounts/{platform}/connect', {
      params: { path: { platform } },
    })
    if (error) return setStatus(errorMessage(error))
    window.location.href = data.url
  }

  const disconnect = async (platform: string) => {
    if (
      !confirm(
        `Disconnect ${PLATFORM_LABEL[platform]}? Scheduled posts already uploaded still go live.`,
      )
    )
      return
    await api.DELETE('/api/v1/accounts/{platform}', { params: { path: { platform } } })
    load()
  }

  return (
    <Card id="accounts-title" title="Posting accounts">
      <ul className="grid gap-3 sm:grid-cols-2">
        {Object.entries(PLATFORM_LABEL).map(([platform, label]) => {
          const account = accounts?.find((a) => a.platform === platform)
          return (
            <li
              key={platform}
              className="flex items-center justify-between gap-2 rounded-box border border-base-300 p-4"
            >
              <div className="min-w-0">
                <strong>{label}</strong>
                <div className="truncate text-xs text-base-content/60">
                  {account ? account.name : 'Not connected'}
                </div>
              </div>
              {account ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => disconnect(platform)}>
                  Disconnect
                </button>
              ) : (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => connect(platform)}>
                  Connect
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <p className="text-xs text-base-content/60">
        Fill in the client ID and secret under Configuration › Publishing first. Redirect URI:{' '}
        <code className="break-all">{`${window.location.origin}/api/v1/accounts/<platform>/callback`}</code>
      </p>
      {status && (
        <p role="status" className="text-sm">
          {status}
        </p>
      )}
    </Card>
  )
}
