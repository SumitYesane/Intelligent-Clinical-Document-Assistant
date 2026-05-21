import axios, { AxiosError } from 'axios'

interface ApiErrorPayload {
  error?: string
  message?: string
}

export function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof AxiosError) {
    const payload = error.response?.data as ApiErrorPayload | undefined
    return payload?.error ?? payload?.message ?? error.message ?? fallback
  }

  if (error instanceof Error) {
    return error.message
  }

  return fallback
}

function normalizeBaseUrl(value: string | undefined): string {
  const baseUrl = value?.trim() || 'http://localhost:8000'
  return baseUrl.endsWith('/api') ? baseUrl.slice(0, -4) : baseUrl
}

const apiClient = axios.create({
  baseURL: normalizeBaseUrl(import.meta.env.VITE_API_URL),
  timeout: 30000,
})

export default apiClient
