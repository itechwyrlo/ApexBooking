import { useCallback, useEffect, useState } from 'react'
import { getMyProfile } from '../services/accountService'
import type { IMyProfile } from '../interfaces/IMyProfile'

interface IUseMyProfileResult {
  profile: IMyProfile | null
  isLoading: boolean
  error: string | null
  refetch: () => void
}

export function useMyProfile(): IUseMyProfileResult {
  const [profile, setProfile] = useState<IMyProfile | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshToken, setRefreshToken] = useState(0)

  const refetch = useCallback(() => setRefreshToken((token) => token + 1), [])

  useEffect(() => {
    let isMounted = true
    setIsLoading(true)
    setError(null)

    getMyProfile()
      .then((result) => {
        if (isMounted) setProfile(result)
      })
      .catch(() => {
        if (isMounted) setError('Failed to load profile.')
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [refreshToken])

  return { profile, isLoading, error, refetch }
}
