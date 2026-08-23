import { MODULES } from '../../config/modules.config'

interface IModuleSwitcherProps {
  isCollapsed?: boolean
  businessName?: string
  logoUrl?: string | null
}

export function ModuleSwitcher({ isCollapsed, businessName, logoUrl }: IModuleSwitcherProps) {
  const brandImageSrc = logoUrl ?? '/favicon.svg'
  const brandLabel = businessName || 'ApexBooking'
  const brandImageStyle = logoUrl ? { objectFit: 'cover' as const } : undefined

  if (MODULES.length <= 1) {
    const activeModule = MODULES[0]

    return (
      <div className={`d-flex align-items-center gap-2 px-1${isCollapsed ? ' justify-content-center' : ''}`}>
        <img
          src={brandImageSrc}
          alt={isCollapsed ? brandLabel : ''}
          aria-hidden={isCollapsed ? undefined : true}
          width={28}
          height={28}
          className="rounded-2 flex-shrink-0"
          style={brandImageStyle}
        />
        {!isCollapsed && (
          <div>
            <p className="fw-bold mb-0 lh-sm">{brandLabel}</p>
            {activeModule && <p className="text-muted small mb-0 lh-sm">{activeModule.label}</p>}
          </div>
        )}
      </div>
    )
  }

  if (isCollapsed) {
    return (
      <div className="d-flex justify-content-center px-1">
        <img src={brandImageSrc} alt={brandLabel} width={28} height={28} className="rounded-2" style={brandImageStyle} />
      </div>
    )
  }

  return (
    <select className="form-select" defaultValue={MODULES[0]?.id} aria-label="Switch module">
      {MODULES.map((module) => (
        <option key={module.id} value={module.id}>
          {module.label}
        </option>
      ))}
    </select>
  )
}
