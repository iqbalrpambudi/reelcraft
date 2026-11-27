import type { Theme } from './api/client'
import { ENGINE_LABEL } from './labels'

/** 2D/3D first, then a theme of that type; the theme decides the engine, which is shown. */
export function ThemePicker({
  themes,
  value,
  onChange,
  id,
  compact = false,
}: {
  themes: Theme[]
  value: string
  onChange: (key: string) => void
  id: string
  compact?: boolean // inside a join row: no engine line under it
}) {
  const current = themes.find((t) => t.key === value)
  const dimension = current?.dimension ?? '2d'
  const choices = themes.filter((t) => t.dimension === dimension)
  const pickDimension = (d: Theme['dimension']) => {
    const first = themes.find((t) => t.dimension === d)
    if (first) onChange(first.key)
  }
  const item = compact ? 'select join-item' : 'select join-item w-full'

  return (
    <>
      <div className={compact ? 'contents' : 'join w-full'}>
        <label htmlFor={`${id}-dimension`} className="sr-only">
          Video type
        </label>
        <select
          id={`${id}-dimension`}
          className={compact ? 'select join-item' : 'select join-item w-24'}
          value={dimension}
          onChange={(e) => pickDimension(e.target.value as Theme['dimension'])}
        >
          <option value="2d">2D</option>
          <option value="3d">3D</option>
        </select>
        <label htmlFor={id} className="sr-only">
          Theme
        </label>
        <select id={id} className={item} value={value} onChange={(e) => onChange(e.target.value)}>
          {!current && <option value={value}>{value}</option>}
          {choices.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
        </select>
        {compact && current && (
          <span className="join-item badge badge-ghost h-auto self-stretch px-3">
            {ENGINE_LABEL[current.engine]}
          </span>
        )}
      </div>
      {!compact && current && (
        <span className="label whitespace-normal">
          Engine: <span className="badge badge-sm badge-ghost">{ENGINE_LABEL[current.engine]}</span>
        </span>
      )}
    </>
  )
}
