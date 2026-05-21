import apiClient from './client'
import type {
  DocumentListResponse,
  DocumentMeta,
  UploadResponse,
} from '../types'

export async function uploadDocument(file: File): Promise<UploadResponse> {
  const formData = new FormData()
  formData.append('file', file)

  const response = await apiClient.post<UploadResponse>('/api/upload', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  })
  return response.data
}

export async function listDocuments(): Promise<DocumentMeta[]> {
  const response = await apiClient.get<DocumentListResponse>('/api/documents')
  return response.data.documents
}

export async function deleteDocument(id: string): Promise<void> {
  await apiClient.delete(`/api/documents/${id}`)
}
