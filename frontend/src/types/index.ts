export interface UploadResponse {
  document_id: string
  filename: string
  status: string
  chunks_created: number
}

export interface QueryRequest {
  question: string
  document_ids: string[] | null
  conversation_id: string | null
}

export interface SourceCitation {
  filename?: string | null
  section?: string | null
  page_num?: number | null
  chunk_id: string
  relevance_score: number
}

export interface QueryResponse {
  answer: string
  sources: SourceCitation[]
  conversation_id: string
}

export interface DocumentMeta {
  id: string
  filename: string
  created_at: string
  chunk_count: number
  status: string
}

export interface DocumentListResponse {
  documents: DocumentMeta[]
}

export interface DocumentDeleteResponse {
  document_id: string
  status: string
}

export interface HealthResponse {
  status: string
  environment: string
  chroma_connected: boolean
}

export interface ConversationTurn {
  role: string
  content: string
}

export interface ConversationHistoryResponse {
  conversation_id: string
  turns: ConversationTurn[]
}
