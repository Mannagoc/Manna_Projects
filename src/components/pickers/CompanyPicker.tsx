/**
 * CompanyPicker — ERPNext Company for new projects (LIVE_SITE_FACTS lists the
 * six companies; `Project.company` is required). Props: `value: string | null`,
 * `onChange(next)`, `readOnly`, `options` (defaults to `COMPANIES`), `size`.
 */
import { Building } from 'lucide-react'
import { Select } from '@/components/ui'
import { type PickerBaseProps, pickerStaticClass } from './pickerStyles'

export const DEFAULT_COMPANY = 'Manna Group Headquarters'

/** Companies on the live site (abbreviations in parentheses are display only). */
export const COMPANIES: ReadonlyArray<{ name: string; abbr: string }> = [
  { name: 'Manna Group Headquarters', abbr: 'MGHQ' },
  { name: 'Hi-Tech Rubber Industries', abbr: 'HRI' },
  { name: 'Manna Rubber Products Private Limited', abbr: 'MRPPL' },
  { name: 'Manna Treads', abbr: 'MT' },
  { name: 'Manna Tyre Retreads', abbr: 'MTR' },
  { name: 'Manna Tyre UAE', abbr: 'MRU' },
]

export interface CompanyPickerProps extends PickerBaseProps {
  value: string | null | undefined
  onChange?: (next: string) => void
  options?: ReadonlyArray<{ name: string; abbr?: string }>
  id?: string
  'aria-label'?: string
}

export function CompanyPicker({ value, onChange, readOnly, disabled, options = COMPANIES, size = 'sm', className, id, 'aria-label': ariaLabel = 'Company', 'data-testid': testId }: CompanyPickerProps) {
  const list = value && !options.some((o) => o.name === value) ? [{ name: value }, ...options] : options
  if (readOnly || !onChange) {
    return (
      <span className={pickerStaticClass(size, className)} data-testid={testId} aria-label={`${ariaLabel}: ${value ?? 'none'}`}>
        <Building className="opacity-70" />
        <span className="truncate text-text">{value ?? '—'}</span>
      </span>
    )
  }
  return (
    <Select
      id={id}
      value={value ?? undefined}
      onValueChange={onChange}
      disabled={disabled}
      size={size === 'xs' ? 'xs' : size === 'md' ? 'md' : 'sm'}
      aria-label={ariaLabel}
      placeholder="Select company"
      className={className}
      data-testid={testId}
      options={list.map((o) => ({ value: o.name, label: o.name, description: o.abbr, icon: <Building /> }))}
    />
  )
}

export default CompanyPicker
