import { useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { Button } from './Button'

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_SIZE_BYTES = 5 * 1024 * 1024

interface IImageUploadFieldProps {
  label: string
  imageUrl: string | null
  /** Rendered in place of the image when none is set — an icon for a business logo, initials for a person. */
  fallback: ReactNode
  isUploading?: boolean
  onUpload: (file: File) => void
  onRemove: () => void
  shape?: 'circle' | 'square'
  helpText?: string
}

export function ImageUploadField({
  label,
  imageUrl,
  fallback,
  isUploading = false,
  onUpload,
  onRemove,
  shape = 'circle',
  helpText,
}: IImageUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [validationError, setValidationError] = useState<string | null>(null)

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (!ALLOWED_TYPES.includes(file.type)) {
      setValidationError('Image must be a JPEG, PNG, or WebP file.')
      return
    }
    if (file.size > MAX_SIZE_BYTES) {
      setValidationError('Image must be 5MB or smaller.')
      return
    }

    setValidationError(null)
    onUpload(file)
  }

  return (
    <div className="d-flex align-items-center gap-3">
      <div
        className={`d-inline-flex align-items-center justify-content-center overflow-hidden bg-light border flex-shrink-0 ${
          shape === 'circle' ? 'rounded-circle' : 'rounded-2'
        }`}
        style={{ width: 72, height: 72 }}
        aria-hidden="true"
      >
        {imageUrl ? <img src={imageUrl} alt="" width={72} height={72} style={{ objectFit: 'cover' }} /> : fallback}
      </div>
      <div>
        <div className="fw-semibold small mb-1">{label}</div>
        <div className="d-flex gap-2">
          <Button type="button" variant="outline-secondary" size="sm" isLoading={isUploading} onClick={() => inputRef.current?.click()}>
            {imageUrl ? 'Change' : 'Upload'}
          </Button>
          {imageUrl && (
            <Button type="button" variant="outline-danger" size="sm" disabled={isUploading} onClick={onRemove}>
              Remove
            </Button>
          )}
        </div>
        {validationError ? (
          <div className="text-danger small mt-1">{validationError}</div>
        ) : (
          helpText && <div className="text-muted small mt-1">{helpText}</div>
        )}
        <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="d-none" onChange={handleFileChange} />
      </div>
    </div>
  )
}
