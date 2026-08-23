import { useEffect, useState, type FormEvent } from 'react'
import axios from 'axios'
import { PageHeader } from '../../components/common/PageHeader'
import { Card } from '../../components/common/Card'
import { Button } from '../../components/common/Button'
import { FormGroup } from '../../components/common/FormGroup'
import { Skeleton } from '../../components/common/Skeleton'
import { ImageUploadField } from '../../components/common/ImageUploadField'
import { useMyProfile } from '../../hooks/useMyProfile'
import { useToast } from '../../hooks/useToast'
import { updateMyProfile, uploadMyProfilePhoto, removeMyProfilePhoto } from '../../services/accountService'
import { isRequired } from '../../utils/validators'
import type { IUpdateMyProfileValues } from '../../interfaces/IMyProfile'

type ProfileField = keyof IUpdateMyProfileValues
type IFormErrors = Partial<Record<ProfileField, string>>
type IFormTouched = Partial<Record<ProfileField, boolean>>

const ALL_FIELDS_TOUCHED: IFormTouched = { firstName: true, lastName: true, phoneNumber: true }

function validate(values: IUpdateMyProfileValues): IFormErrors {
  const errors: IFormErrors = {}
  if (!isRequired(values.firstName)) errors.firstName = 'First name is required.'
  if (!isRequired(values.lastName)) errors.lastName = 'Last name is required.'
  return errors
}

export function MyProfilePage() {
  const { profile, isLoading, refetch } = useMyProfile()
  const { showToast } = useToast()
  const [values, setValues] = useState<IUpdateMyProfileValues>({ firstName: '', lastName: '', phoneNumber: '' })
  const [errors, setErrors] = useState<IFormErrors>({})
  const [touched, setTouched] = useState<IFormTouched>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false)

  useEffect(() => {
    if (profile) {
      setValues({ firstName: profile.firstName, lastName: profile.lastName, phoneNumber: profile.phoneNumber ?? '' })
    }
  }, [profile])

  const handleFieldChange = (field: ProfileField, value: string) => {
    const nextValues = { ...values, [field]: value }
    setValues(nextValues)
    setErrors(validate(nextValues))
  }

  const handleBlur = (field: ProfileField) => {
    setTouched((prev) => ({ ...prev, [field]: true }))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const validationErrors = validate(values)
    setErrors(validationErrors)
    setTouched(ALL_FIELDS_TOUCHED)

    if (Object.keys(validationErrors).length > 0) return

    setIsSubmitting(true)
    try {
      await updateMyProfile(values)
      showToast('success', 'Profile updated.')
      refetch()
    } catch (error) {
      const detail = axios.isAxiosError(error) ? (error.response?.data as { detail?: string } | undefined)?.detail : undefined
      showToast('error', detail ?? 'Failed to update profile. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handlePhotoUpload = async (file: File) => {
    setIsUploadingPhoto(true)
    try {
      await uploadMyProfilePhoto(file)
      showToast('success', 'Photo updated.')
      refetch()
    } catch {
      showToast('error', 'Failed to upload photo. Please try again.')
    } finally {
      setIsUploadingPhoto(false)
    }
  }

  const handlePhotoRemove = async () => {
    setIsUploadingPhoto(true)
    try {
      await removeMyProfilePhoto()
      showToast('success', 'Photo removed.')
      refetch()
    } catch {
      showToast('error', 'Failed to remove photo. Please try again.')
    } finally {
      setIsUploadingPhoto(false)
    }
  }

  return (
    <div>
      <PageHeader title="My Profile" description="Manage your personal name, contact number, and photo." />
      <Card>
        {isLoading ? (
          <div>
            <Skeleton height="4.5rem" className="mb-3" />
            <Skeleton height="2.4rem" className="mb-3" />
            <Skeleton height="2.4rem" />
          </div>
        ) : (
          <>
            <div className="mb-4">
              <ImageUploadField
                label="Photo"
                imageUrl={profile?.photoUrl ?? null}
                fallback={
                  <span className="fw-semibold fs-5 text-primary">{(profile?.firstName ?? '?').charAt(0).toUpperCase()}</span>
                }
                shape="circle"
                isUploading={isUploadingPhoto}
                onUpload={handlePhotoUpload}
                onRemove={handlePhotoRemove}
                helpText="JPEG, PNG, or WebP. Max 5MB."
              />
            </div>

            <form noValidate onSubmit={handleSubmit}>
              <FormGroup label="First Name" htmlFor="firstName" required error={touched.firstName ? errors.firstName : undefined}>
                <input
                  type="text"
                  id="firstName"
                  className={`form-control ${touched.firstName && errors.firstName ? 'is-invalid' : ''}`}
                  value={values.firstName}
                  onChange={(e) => handleFieldChange('firstName', e.target.value)}
                  onBlur={() => handleBlur('firstName')}
                  aria-invalid={touched.firstName && !!errors.firstName}
                />
              </FormGroup>

              <FormGroup label="Last Name" htmlFor="lastName" required error={touched.lastName ? errors.lastName : undefined}>
                <input
                  type="text"
                  id="lastName"
                  className={`form-control ${touched.lastName && errors.lastName ? 'is-invalid' : ''}`}
                  value={values.lastName}
                  onChange={(e) => handleFieldChange('lastName', e.target.value)}
                  onBlur={() => handleBlur('lastName')}
                  aria-invalid={touched.lastName && !!errors.lastName}
                />
              </FormGroup>

              <FormGroup label="Phone Number" htmlFor="phoneNumber">
                <input
                  type="tel"
                  id="phoneNumber"
                  className="form-control"
                  value={values.phoneNumber}
                  onChange={(e) => handleFieldChange('phoneNumber', e.target.value)}
                />
              </FormGroup>

              <div className="d-flex justify-content-end mt-4">
                <Button type="submit" isLoading={isSubmitting}>
                  {isSubmitting ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </>
        )}
      </Card>
    </div>
  )
}
