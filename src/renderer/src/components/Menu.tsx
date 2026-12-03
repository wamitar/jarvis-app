import React, { useEffect, useRef, useState } from 'react'

export function Menu({ label, children, primary }: { label: string; children: React.ReactNode; primary?: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  return (
    <div className="menu-wrap" ref={ref}>
      <button type="button" className={'btn' + (primary ? ' primary' : '')} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{label} ▾</button>
      {open && <div className="menu" role="menu" onClick={(e) => { if ((e.target as HTMLElement).closest('button:not(:disabled)')) setOpen(false) }}>{children}</div>}
    </div>
  )
}

export function MenuItem({ onClick, disabled, title, children }: { onClick?: () => void; disabled?: boolean; title?: string; children: React.ReactNode }) {
  return <button type="button" role="menuitem" onClick={onClick} disabled={disabled} title={title}>{children}</button>
}
