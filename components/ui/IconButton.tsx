import type { ButtonHTMLAttributes, ReactNode } from 'react'

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
  active?: boolean
  size?: 'default' | 'compact'
  children: ReactNode
}

export function IconButton({
  label,
  active = false,
  size = 'default',
  children,
  className = '',
  ...props
}: IconButtonProps) {
  const dimension = size === 'compact' ? 'h-8 w-8' : 'h-10 w-10'
  const tone = active
    ? 'bg-accent text-white border-accent hover:bg-accent'
    : 'bg-panel text-ink-soft border-line hover:text-ink hover:border-line-strong'
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active || undefined}
      title={label}
      className={`inline-flex ${dimension} shrink-0 items-center justify-center rounded border ${tone} transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}
