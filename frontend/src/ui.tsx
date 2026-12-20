// The panel's shared primitives; everything else is plain daisyUI classes
import { useEffect, useRef, useSyncExternalStore } from 'react'

export function Card({
  id,
  title,
  actions,
  children,
}: {
  id: string
  title: string
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section aria-labelledby={id} className="card border border-base-300 bg-base-100">
      <div className="card-body gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={id} className="card-title text-lg">
            {title}
          </h2>
          {actions}
        </div>
        {children}
      </div>
    </section>
  )
}

export const Empty = ({ children }: { children: React.ReactNode }) => (
  <div className="rounded-box border border-dashed border-base-300 p-6 text-center text-sm text-base-content/60">
    {children}
  </div>
)

export const Spinner = () => <span className="loading loading-spinner" aria-label="Loading" />

// Toasts: module-level store, so any handler can call toast() without a provider
type Toast = { id: number; text: string; tone: 'success' | 'error' | 'info' }
let toasts: Toast[] = []
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function toast(text: string, tone: Toast['tone'] = 'success') {
  const id = Date.now() + Math.random()
  toasts = [...toasts, { id, text, tone }]
  emit()
  setTimeout(
    () => {
      toasts = toasts.filter((t) => t.id !== id)
      emit()
    },
    tone === 'error' ? 8000 : 4000,
  )
}

const TOAST_TONE = { success: 'alert-success', error: 'alert-error', info: 'alert-info' }

export function Toasts() {
  const list = useSyncExternalStore(subscribe, () => toasts)
  return (
    <div className="toast toast-end z-50" aria-live="polite">
      {list.map((t) => (
        <div
          key={t.id}
          role={t.tone === 'error' ? 'alert' : 'status'}
          className={`alert ${TOAST_TONE[t.tone]} max-w-md whitespace-pre-wrap`}
        >
          {t.text}
        </div>
      ))}
    </div>
  )
}

// Confirm: one <dialog> for the app; ask() resolves true on confirm
let pending: { text: string; action: string; resolve: (ok: boolean) => void } | null = null

export function ask(text: string, action = 'Delete'): Promise<boolean> {
  return new Promise((resolve) => {
    pending?.resolve(false)
    pending = { text, action, resolve }
    emit()
  })
}

export function ConfirmHost() {
  const current = useSyncExternalStore(subscribe, () => pending)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (current) dialog.current?.showModal()
  }, [current])
  const close = (ok: boolean) => {
    current?.resolve(ok)
    pending = null
    dialog.current?.close()
    emit()
  }
  return (
    <dialog ref={dialog} className="modal" onCancel={() => close(false)}>
      <div className="modal-box">
        <p>{current?.text}</p>
        <div className="modal-action">
          <button type="button" className="btn btn-ghost" onClick={() => close(false)}>
            Cancel
          </button>
          <button type="button" className="btn btn-error" onClick={() => close(true)} autoFocus>
            {current?.action}
          </button>
        </div>
      </div>
    </dialog>
  )
}

/** A modal shown while `open`; Escape or the backdrop closes it. */
export function Modal({
  open,
  onClose,
  title,
  wide = false,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  wide?: boolean
  children: React.ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (open) dialog.current?.showModal()
    else dialog.current?.close()
  }, [open])
  return (
    <dialog ref={dialog} className="modal" onClose={onClose} aria-label={title}>
      <div className={`modal-box ${wide ? 'max-w-3xl' : ''}`}>
        <h3 className="mb-4 text-lg font-bold">{title}</h3>
        {open && children}
      </div>
      <form method="dialog" className="modal-backdrop">
        <button type="submit">close</button>
      </form>
    </dialog>
  )
}

/** "3 min ago"-style time for lists. */
export function ago(iso: string) {
  const sec = (Date.now() - Date.parse(iso)) / 1000
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  for (const [unit, size] of [
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ] as const)
    if (sec >= size) return rtf.format(-Math.floor(sec / size), unit)
  return 'just now'
}

