import { QueryClient } from '@tanstack/react-query'
import { isAdapterError } from '@/api'

/** Don't retry errors a retry cannot fix. */
function shouldRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1) return false
  if (isAdapterError(error)) {
    const s = error.status ?? 0
    if (s === 401 || s === 403 || s === 404 || s === 409 || s === 417 || s === 501) return false
  }
  return true
}

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        retry: shouldRetry,
        refetchOnWindowFocus: true,
      },
      mutations: { retry: 0 },
    },
  })
}
