import { authClient } from '../api/clients/authClient'
import type { IBusinessProfile, IBusinessProfileValues } from '../interfaces/IBusinessProfile'
import type { BusinessType } from '../types/BusinessType'

// Raw wire shape from ApexBooking.Core.Application.Features.Tenancy.Queries.GetBusinessProfile.BusinessProfileDto
interface IBusinessProfileWire {
  businessName: string
  description: string | null
  logoUrl: string | null
  businessType: BusinessType
  contactPhoneNumber: string | null
}

function toBusinessProfile(wire: IBusinessProfileWire): IBusinessProfile {
  return {
    businessName: wire.businessName,
    description: wire.description,
    logoUrl: wire.logoUrl,
    businessType: wire.businessType,
    contactPhoneNumber: wire.contactPhoneNumber,
  }
}

export async function getBusinessProfile(): Promise<IBusinessProfile> {
  const response = await authClient.get<IBusinessProfileWire>('/api/Tenant/profile')
  return toBusinessProfile(response.data)
}

// logoUrl is preserved from the current profile rather than sent as null — this form never
// edits the logo (that's uploadBusinessLogo/removeBusinessLogo below), so a details-only save
// must not wipe it. See the bug this fixed: every save used to hardcode logoUrl: null.
export async function updateBusinessProfile(values: IBusinessProfileValues, currentLogoUrl: string | null): Promise<void> {
  await authClient.put('/api/Tenant/profile', {
    businessName: values.businessName,
    description: values.description || null,
    logoUrl: currentLogoUrl,
    contactPhoneNumber: values.contactPhoneNumber || null,
  })
}

export async function uploadBusinessLogo(file: File): Promise<string> {
  const formData = new FormData()
  formData.append('logo', file)
  const response = await authClient.post<{ logoUrl: string }>('/api/Tenant/profile/logo', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return response.data.logoUrl
}

export async function removeBusinessLogo(): Promise<void> {
  await authClient.delete('/api/Tenant/profile/logo')
}
