import React from 'react'

export function Section({ title, hint, actions, children, id }: { title: React.ReactNode; hint?: React.ReactNode; actions?: React.ReactNode; children?: React.ReactNode; id?: string }) {
  return (
    <section className="card section" id={id}>
      <header>
        <div>
          <h2>{title}</h2>
          {hint && <p className="hint">{hint}</p>}
        </div>
        {actions && <div className="rowx">{actions}</div>}
      </header>
      {children}
    </section>
  )
}

export function More({ summary, children, open }: { summary: React.ReactNode; children?: React.ReactNode; open?: boolean }) {
  return (
    <details className="more" open={open}>
      <summary>{summary}</summary>
      {children}
    </details>
  )
}
