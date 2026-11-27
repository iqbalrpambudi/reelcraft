// The panel's two layout primitives; everything else is plain daisyUI classes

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
  <p className="rounded-box border border-dashed border-base-300 p-6 text-center text-sm text-base-content/60">
    {children}
  </p>
)
