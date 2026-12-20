import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { api, errorMessage, type AICheck, type AIProvider, type SettingItem } from './api/client'
import { Card } from './ui'

// Settings picked as provider + model; the providers come from the server's detection
const MODEL_KEYS = ['llm_model', 'vision_model']
const CHECKABLE = { llm_model: 1, vision_model: 1 } // models with a "Test AI connection"

const ENGINES: Record<string, string> = { 'Gemini TTS': 'gemini', '9router TTS': '9router' } // section -> tts_engine
const PREVIEW_TABS = ['Subtitles', 'Branding'] // tabs whose settings change how the video looks

const SOURCE_NOTE: Record<string, string> = {
  env: 'now from environment / .env',
  unset: 'not set',
}

export function SettingsPage() {
  const [items, setItems] = useState<SettingItem[]>()
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [status, setStatus] = useState('')
  const [checked, setChecked] = useState<Record<string, AICheck>>({}) // by setting key
  const [checking, setChecking] = useState('')
  const [params] = useSearchParams()
  const [tab, setTab] = useState(params.get('tab') ?? '') // a group, linked to from elsewhere
  const [providers, setProviders] = useState<AIProvider[]>([])

  useEffect(() => {
    api.GET('/api/v1/settings').then(({ data }) => setItems(data))
    api.GET('/api/v1/settings/ai-providers').then(({ data }) => setProviders(data ?? []))
  }, [])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const { data, error } = await api.PATCH('/api/v1/settings', {
      body: draft,
    })
    if (error) return setStatus(errorMessage(error))
    setItems(data)
    setDraft({})
    setChecked({}) // results describe the old configuration
    setStatus('Saved.')
  }

  const reset = async (key: string) => {
    const { data, error } = await api.PATCH('/api/v1/settings', {
      body: { [key]: null },
    })
    if (error) return setStatus(errorMessage(error))
    setItems(data)
    setStatus('Reverted to the environment / default value.')
  }

  const check = async (key: string) => {
    setChecking(key)
    const { data, error } = await api.POST('/api/v1/settings/check-ai/{key}', {
      params: { path: { key } },
    })
    setChecking('')
    if (error) return setStatus(errorMessage(error))
    setChecked((c) => ({ ...c, [key]: data }))
  }

  if (!items) return <span className="loading loading-spinner" aria-label="Loading" />
  const groups = [...new Set(items.map((it) => it.group))]
  const open = tab || groups[0]
  const inTab = items.filter((it) => it.group === open)
  const sections = [...new Set(inTab.map((it) => it.section))]
  // The test reads saved settings, so it waits for unsaved AI edits
  const engine = draft.tts_engine ?? items.find((it) => it.key === 'tts_engine')?.value ?? 'gemini'
  const unsavedAi = items.some((it) => it.group === 'AI' && it.key in draft)

  return (
    <>
      <h1 className="text-2xl font-bold">Settings</h1>
      <Card id="settings-title" title="Configuration">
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
          <div
            role="tabpanel"
            aria-label={open}
            className={`pt-2 ${PREVIEW_TABS.includes(open) ? 'grid gap-6 md:grid-cols-[1fr_15rem]' : ''}`}
          >
            <div className="space-y-4">
              {sections.map((section) => {
                const fields = inTab.filter((it) => it.section === section && it.key !== 'tts_engine')
                const testKey = fields.find((it) => it.key in CHECKABLE)?.key
                const result = testKey ? checked[testKey] : undefined
                return (
                  <section
                    key={section}
                    aria-label={section || undefined}
                    className={section ? 'rounded-box bg-base-200 p-4' : ''}
                  >
                    {section && (
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="text-base font-semibold">{section}</h3>
                        {section in ENGINES && (
                          <label className="label cursor-pointer gap-2">
                            <input
                              type="checkbox"
                              className="checkbox checkbox-sm checkbox-primary"
                              checked={engine === ENGINES[section]}
                              onChange={() => setDraft({ ...draft, tts_engine: ENGINES[section] })}
                            />
                            Use this engine
                          </label>
                        )}
                        {testKey && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => check(testKey)}
                            disabled={!!checking || unsavedAi}
                            title={unsavedAi ? 'Save your changes first' : undefined}
                          >
                            {checking === testKey ? 'Testing...' : 'Test AI connection'}
                          </button>
                        )}
                      </div>
                    )}
                    <div className="grid gap-x-6 md:grid-cols-2">
                      {fields.map((it) => {
                        const selected = draft[it.key] ?? it.value ?? it.default ?? ''
                        return (
                          <fieldset
                            key={it.key}
                            className={`fieldset ${MODEL_KEYS.includes(it.key) ? 'md:col-span-2' : ''}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <label htmlFor={`setting-${it.key}`} className="fieldset-legend">
                                {it.label}
                                {it.source === 'db' && (
                                  <span className="badge badge-xs badge-soft badge-primary">
                                    saved
                                  </span>
                                )}
                              </label>
                              {it.source === 'db' && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-xs"
                                  onClick={() => reset(it.key)}
                                >
                                  Reset
                                </button>
                              )}
                            </div>
                            {MODEL_KEYS.includes(it.key) && providers.length > 0 ? (
                              <ModelPicker
                                id={`setting-${it.key}`}
                                value={selected}
                                providers={providers}
                                vision={it.key === 'vision_model'}
                                onChange={(spec) => setDraft({ ...draft, [it.key]: spec })}
                              />
                            ) : (
                              <Control
                                it={it}
                                value={selected}
                                typed={
                                  draft[it.key] ??
                                  (it.source === 'db' && !it.secret ? (it.value ?? '') : '')
                                }
                                onChange={(v) => setDraft({ ...draft, [it.key]: v })}
                              />
                            )}
                            {it.key === 'tts_voice' && <VoiceSample voice={selected} />}
                            <p className="label whitespace-normal">
                              {it.option_help?.[selected] || it.help}
                              {SOURCE_NOTE[it.source] && ` (${SOURCE_NOTE[it.source]})`}
                            </p>
                          </fieldset>
                        )
                      })}
                    </div>
                    {result && (
                      <div
                        role="status"
                        className="mt-2 flex items-center gap-3 rounded-box bg-base-100 p-3"
                      >
                        <span
                          className={`badge badge-sm ${result.ok ? 'badge-success' : 'badge-error'}`}
                        >
                          {result.ok ? 'OK' : 'Failed'}
                        </span>
                        <div className="min-w-0">
                          <code className="text-xs">{result.model}</code>
                          <div className="text-xs text-base-content/60">{result.message}</div>
                        </div>
                      </div>
                    )}
                  </section>
                )
              })}
            </div>
            {PREVIEW_TABS.includes(open) && <StylePreview draft={draft} />}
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
      </Card>
    </>
  )
}

/** `provider:model` as two controls: a provider (the 9router gateway and CLIs found on the
 *  server are listed with their models; unavailable ones say why) and its model. The visual
 *  tagger lists only models that can see images. */
function ModelPicker({
  id,
  value,
  providers,
  vision,
  onChange,
}: {
  id: string
  value: string
  providers: AIProvider[]
  vision: boolean
  onChange: (spec: string) => void
}) {
  const [provider, ...rest] = value.split(':')
  const model = rest.join(':')
  const current = providers.find((p) => p.provider === provider)
  const modelsOf = (p?: AIProvider) => (vision ? p?.vision_models : p?.models) ?? []
  const pick = (next: string) => {
    onChange(`${next}:${modelsOf(providers.find((p) => p.provider === next))[0] ?? ''}`)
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
        {modelsOf(current).length > 0 ? (
          <select
            className="select join-item w-full"
            aria-label="Model"
            value={model}
            onChange={(e) => onChange(`${provider}:${e.target.value}`)}
          >
            {!modelsOf(current).includes(model) && <option value={model}>{model}</option>}
            {modelsOf(current).map((m) => (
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

/** A sample frame drawn by the server with the render's own filters, redrawn (after a short
 *  pause) as the unsaved subtitle and watermark values change. */
function StylePreview({ draft }: { draft: Record<string, string> }) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const look = JSON.stringify(
    Object.fromEntries(Object.entries(draft).filter(([k]) => /^(subtitle|watermark)/.test(k))),
  )

  useEffect(() => {
    let current = ''
    const timer = setTimeout(async () => {
      const { data, error } = await api.POST('/api/v1/settings/style-preview', {
        body: JSON.parse(look),
        parseAs: 'blob',
      })
      if (error) return setError(errorMessage(error))
      setError('')
      current = URL.createObjectURL(data as Blob)
      setUrl((old) => {
        if (old) URL.revokeObjectURL(old)
        return current
      })
    }, 400)
    return () => clearTimeout(timer)
  }, [look])

  return (
    <aside aria-label="Preview" className="md:sticky md:top-2 md:self-start">
      <div className="aspect-[9/16] overflow-hidden rounded-box bg-base-300">
        {url && <img src={url} alt="Subtitle and watermark preview" className="size-full" />}
      </div>
      <p className="mt-1 text-xs text-base-content/60">
        {error || 'Preview of the unsaved values. A hopping watermark is shown at its first spot.'}
      </p>
    </aside>
  )
}

const HEX = /^#[0-9a-fA-F]{6}$/

/** The editor that fits a setting: slider, color picker, choice buttons, a list with a custom
 *  entry, or plain text. `value` is what is in effect; `typed` is what a text box starts with
 *  (blank when the setting only has a default, which shows as the placeholder). */
function Control({
  it,
  value,
  typed,
  onChange,
}: {
  it: SettingItem
  value: string
  typed: string
  onChange: (v: string) => void
}) {
  const id = `setting-${it.key}`
  const [custom, setCustom] = useState(false) // chose "Custom..." in a combo
  switch (it.kind) {
    case 'slider':
      return (
        <div className="flex items-center gap-3">
          <input
            id={id}
            type="range"
            className="range range-sm range-primary flex-1"
            min={it.min}
            max={it.max}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
          <output htmlFor={id} className="w-14 text-right text-sm tabular-nums">
            {value}
            {it.unit}
          </output>
        </div>
      )
    case 'color':
      return <ColorInput id={id} value={value} onChange={onChange} />
    case 'choice':
      return <Choices id={id} options={it.options} value={value} onChange={onChange} />
    case 'background': {
      const solid = HEX.test(value)
      return (
        <div className="space-y-2">
          <Choices
            id={id}
            options={[...it.options, 'color']}
            value={solid ? 'color' : value}
            onChange={(v) => onChange(v === 'color' ? '#000000' : v)}
          />
          {solid && <ColorInput id={`${id}-color`} value={value} onChange={onChange} />}
        </div>
      )
    }
    case 'combo': {
      const other = custom || !it.options.includes(value)
      return (
        <div className="join w-full">
          <select
            id={id}
            className="select join-item w-full"
            value={other ? '' : value}
            onChange={(e) => {
              setCustom(e.target.value === '')
              if (e.target.value) onChange(e.target.value)
            }}
          >
            {it.options.map((o) => (
              <option key={o}>{o}</option>
            ))}
            <option value="">Custom...</option>
          </select>
          {other && (
            <input
              className="input join-item w-full"
              aria-label={`${it.label} name`}
              autoComplete="off"
              placeholder="Installed font / voice name"
              value={value}
              onChange={(e) => onChange(e.target.value)}
            />
          )}
        </div>
      )
    }
    default:
      return (
        <input
          id={id}
          className="input w-full"
          type={it.secret ? 'password' : 'text'}
          autoComplete="off"
          placeholder={it.value ?? it.default ?? ''}
          value={typed}
          onChange={(e) => onChange(e.target.value)}
        />
      )
  }
}

function Choices({
  id,
  options,
  value,
  onChange,
}: {
  id: string
  options: readonly string[]
  value: string
  onChange: (v: string) => void
}) {
  return (
    <div id={id} role="radiogroup" className="join flex-wrap">
      {options.map((o) => (
        <input
          key={o}
          type="radio"
          name={id}
          className="btn btn-sm join-item"
          aria-label={o}
          checked={o === value}
          onChange={() => onChange(o)}
        />
      ))}
    </div>
  )
}

function ColorInput({
  id,
  value,
  onChange,
}: {
  id: string
  value: string
  onChange: (v: string) => void
}) {
  return (
    <div className="flex items-center gap-2">
      <input
        id={id}
        type="color"
        className="size-9 shrink-0 cursor-pointer rounded-field border border-base-300 bg-transparent p-0.5"
        value={HEX.test(value) ? value.toLowerCase() : '#000000'}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
      />
      <input
        className={`input w-28 font-mono ${HEX.test(value) ? '' : 'input-error'}`}
        aria-label="Hex color"
        autoComplete="off"
        maxLength={7}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}
/** Reads a short line in the picked (unsaved) voice, so it can be heard before Save. */
function VoiceSample({ voice }: { voice: string }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const play = async () => {
    setBusy(true);
    const { data, error } = await api.POST("/api/v1/settings/voice-sample", {
      body: { voice },
      parseAs: "blob",
    });
    setBusy(false);
    if (error) return setError(errorMessage(error));
    setError("");
    setUrl(URL.createObjectURL(data as Blob));
  };

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        className="btn btn-sm"
        onClick={play}
        disabled={busy || !voice}
      >
        {busy ? "Generating..." : "Play sample"}
      </button>
      {url && <audio src={url} controls autoPlay className="h-8" />}
      {error && <span className="text-xs text-error">{error}</span>}
    </div>
  );
}
