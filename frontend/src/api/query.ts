import apiClient, { getErrorMessage } from './client'
import type { QueryRequest, QueryResponse, SourceCitation } from '../types'

export type StreamEvent =
  | { type: 'chunk'; content: string }
  | { type: 'sources'; citations: SourceCitation[] }
  | { type: 'done'; conversation_id: string }
  | { type: 'error'; error: string }

export async function sendQuery(request: QueryRequest): Promise<QueryResponse> {
  const response = await apiClient.post<QueryResponse>('/api/query', request)
  return response.data
}

function buildStreamUrl(): string {
  const configuredBaseUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'
  const baseUrl = configuredBaseUrl.endsWith('/api')
    ? configuredBaseUrl.slice(0, -4)
    : configuredBaseUrl
  return `${baseUrl}/api/query/stream`
}

async function buildStreamingError(response: Response): Promise<Error> {
  try {
    const payload = (await response.json()) as { error?: string; message?: string }
    return new Error(
      payload.error ??
        payload.message ??
        `Streaming request failed with status ${response.status}.`,
    )
  } catch {
    return new Error(`Streaming request failed with status ${response.status}.`)
  }
}

export async function* streamQuery(
  request: QueryRequest,
  signal?: AbortSignal,
): AsyncGenerator<StreamEvent, void, void> {
  const response = await fetch(buildStreamUrl(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(request),
    signal,
  })

  if (!response.ok) {
    throw await buildStreamingError(response)
  }

  if (!response.body) {
    throw new Error('Streaming response body is not available.')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    buffer += decoder
      .decode(value ?? new Uint8Array(), { stream: !done })
      .replace(/\r\n/g, '\n')

    let boundaryIndex = buffer.indexOf('\n\n')
    while (boundaryIndex !== -1) {
      const rawEvent = buffer.slice(0, boundaryIndex)
      buffer = buffer.slice(boundaryIndex + 2)

      const dataLines = rawEvent
        .split('\n')
        .filter((line) => line.startsWith('data: '))
        .map((line) => line.slice(6))

      if (dataLines.length > 0) {
        try {
          const parsedEvent = JSON.parse(dataLines.join('\n')) as StreamEvent
          yield parsedEvent
        } catch {
          throw new Error('Received an invalid streaming response from the server.')
        }
      }

      boundaryIndex = buffer.indexOf('\n\n')
    }

    if (done) {
      break
    }
  }

  const remainingEvent = buffer.trim()
  if (remainingEvent) {
    const dataLines = remainingEvent
      .split('\n')
      .filter((line) => line.startsWith('data: '))
      .map((line) => line.slice(6))

    if (dataLines.length > 0) {
      const parsedEvent = JSON.parse(dataLines.join('\n')) as StreamEvent
      yield parsedEvent
    }
  }
}

export function getQueryErrorMessage(error: unknown): string {
  return getErrorMessage(error, 'Unable to reach the assistant right now.')
}
