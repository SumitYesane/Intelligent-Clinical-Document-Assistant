import { useState } from 'react'

import type { DocumentMeta } from '../types'

interface DocumentListProps {
  documents: DocumentMeta[]
  onDelete: (id: string) => Promise<void>
}

function formatTimestamp(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return 'Unknown upload time'
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

export function DocumentList({ documents, onDelete }: DocumentListProps) {
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)

  const handleDelete = async (id: string) => {
    const confirmed = window.confirm('Delete this document from the index?')
    if (!confirmed || pendingDeleteId) {
      return
    }

    try {
      setPendingDeleteId(id)
      await onDelete(id)
    } finally {
      setPendingDeleteId(null)
    }
  }

  if (documents.length === 0) {
    return (
      <div className="library-empty-state">
        <div className="library-empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" role="presentation">
            <path
              d="M7.5 3A2.25 2.25 0 0 0 5.25 5.25v13.5A2.25 2.25 0 0 0 7.5 21h9A2.25 2.25 0 0 0 18.75 18.75V8.56a2.25 2.25 0 0 0-.659-1.591l-2.31-2.31A2.25 2.25 0 0 0 14.19 4H7.5Zm6 .75c0-.138.112-.25.25-.25.066 0 .13.026.177.073l2.25 2.25a.25.25 0 0 1-.177.427H13.5V3.75ZM8.25 10.5A.75.75 0 0 1 9 9.75h6a.75.75 0 0 1 0 1.5H9a.75.75 0 0 1-.75-.75Zm0 3A.75.75 0 0 1 9 12.75h6a.75.75 0 0 1 0 1.5H9a.75.75 0 0 1-.75-.75Zm0 3A.75.75 0 0 1 9 15.75h3a.75.75 0 0 1 0 1.5H9a.75.75 0 0 1-.75-.75Z"
              fill="currentColor"
            />
          </svg>
        </div>
        <h4>Your knowledge base is empty</h4>
        <p>Upload a document to start building a retrieval-ready clinical library.</p>
      </div>
    )
  }

  return (
    <div className="document-list">
      {documents.map((document) => (
        <article key={document.id} className="document-card">
          <div className="document-card-main">
            <div className="document-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" role="presentation">
                <path
                  d="M7.5 3A2.25 2.25 0 0 0 5.25 5.25v13.5A2.25 2.25 0 0 0 7.5 21h9A2.25 2.25 0 0 0 18.75 18.75V8.56a2.25 2.25 0 0 0-.659-1.591l-2.31-2.31A2.25 2.25 0 0 0 14.19 4H7.5Zm6 .75c0-.138.112-.25.25-.25.066 0 .13.026.177.073l2.25 2.25a.25.25 0 0 1-.177.427H13.5V3.75ZM8.25 10.5A.75.75 0 0 1 9 9.75h6a.75.75 0 0 1 0 1.5H9a.75.75 0 0 1-.75-.75Zm0 3A.75.75 0 0 1 9 12.75h6a.75.75 0 0 1 0 1.5H9a.75.75 0 0 1-.75-.75Zm0 3A.75.75 0 0 1 9 15.75h3a.75.75 0 0 1 0 1.5H9a.75.75 0 0 1-.75-.75Z"
                  fill="currentColor"
                />
              </svg>
            </div>
            <div className="document-copy">
              <h4>{document.filename}</h4>
              <p>{formatTimestamp(document.created_at)}</p>
            </div>
          </div>

          <div className="document-card-meta">
            <span className="status-pill">{document.chunk_count} chunks</span>
            <span className="status-pill status-pill-success">{document.status}</span>
            <button
              type="button"
              className="danger-button"
              onClick={() => void handleDelete(document.id)}
              disabled={pendingDeleteId === document.id}
            >
              {pendingDeleteId === document.id ? 'Deleting...' : 'Delete'}
            </button>
          </div>
        </article>
      ))}
    </div>
  )
}
