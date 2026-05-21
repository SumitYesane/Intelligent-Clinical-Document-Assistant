import { useCallback, useMemo, useState } from 'react'
import { useDropzone, type FileRejection } from 'react-dropzone'

import { getErrorMessage } from '../api/client'
import { uploadDocument } from '../api/documents'
import type { DocumentMeta, UploadResponse } from '../types'

type UploadStatus = 'idle' | 'uploading' | 'success' | 'error'

interface FileUploadProps {
  loadError: string
  onUploaded: (document: DocumentMeta) => void
}

function formatFileSize(size: number): string {
  if (size < 1024) {
    return `${size} B`
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`
  }
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function buildRejectionMessage(rejections: FileRejection[]): string {
  const firstRejection = rejections[0]
  const firstError = firstRejection?.errors[0]

  if (!firstError) {
    return 'Upload failed. Please try again.'
  }

  if (firstError.code === 'file-invalid-type') {
    return 'Only PDF and TXT files are supported.'
  }

  if (firstError.code === 'file-too-large') {
    return 'Uploaded file exceeds the 10MB size limit.'
  }

  return firstError.message
}

export function FileUpload({
  loadError,
  onUploaded,
}: FileUploadProps) {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([])
  const [status, setStatus] = useState<UploadStatus>('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const [successPayload, setSuccessPayload] = useState<UploadResponse | null>(null)
  const [completedUploads, setCompletedUploads] = useState(0)
  const [totalUploads, setTotalUploads] = useState(0)

  const onDrop = useCallback((acceptedFiles: File[], rejectedFiles: FileRejection[]) => {
    setSelectedFiles(acceptedFiles)
    setStatus(rejectedFiles.length > 0 ? 'error' : 'idle')
    setErrorMessage(rejectedFiles.length > 0 ? buildRejectionMessage(rejectedFiles) : '')
    setSuccessPayload(null)
    setCompletedUploads(0)
    setTotalUploads(acceptedFiles.length)
  }, [])

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'text/plain': ['.txt'],
    },
    maxFiles: 20,
    maxSize: 10 * 1024 * 1024,
    multiple: true,
    noClick: true,
  })

  const fileLabel = useMemo(() => {
    if (selectedFiles.length === 0) {
      return 'Drop PDF or TXT files here'
    }

    if (selectedFiles.length === 1) {
      const [selectedFile] = selectedFiles
      return `${selectedFile.name} (${formatFileSize(selectedFile.size)})`
    }

    return `${selectedFiles.length} files selected`
  }, [selectedFiles])

  const handleUpload = useCallback(async () => {
    if (selectedFiles.length === 0) {
      setStatus('error')
      setErrorMessage('Choose at least one PDF or TXT file before uploading.')
      return
    }

    try {
      setStatus('uploading')
      setErrorMessage('')
      setSuccessPayload(null)
      setCompletedUploads(0)
      setTotalUploads(selectedFiles.length)

      let latestResponse: UploadResponse | null = null
      for (const [index, file] of selectedFiles.entries()) {
        const response = await uploadDocument(file)
        latestResponse = response
        setCompletedUploads(index + 1)
        onUploaded({
          id: response.document_id,
          filename: response.filename,
          created_at: new Date().toISOString(),
          chunk_count: response.chunks_created,
          status: response.status,
        })
      }

      setSuccessPayload(latestResponse)
      setStatus('success')
    } catch (error) {
      setStatus('error')
      setErrorMessage(getErrorMessage(error, 'Upload failed. Please try again.'))
    }
  }, [onUploaded, selectedFiles])

  return (
    <section className="dashboard-card upload-panel">
      <div className="panel-topline">
        <div>
          <span className="eyebrow">Upload</span>
          <h2>Clinical intake</h2>
        </div>
        <span className="status-pill">PDF / TXT</span>
      </div>

      <div
        {...getRootProps()}
        className={`upload-dropzone ${isDragActive ? 'upload-dropzone-active' : ''}`}
      >
        <input {...getInputProps()} />

        <div className="upload-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" role="presentation">
            <path
              d="M12 3.75a.75.75 0 0 1 .75.75v8.19l2.47-2.47a.75.75 0 1 1 1.06 1.06l-3.75 3.75a.75.75 0 0 1-1.06 0l-3.75-3.75a.75.75 0 1 1 1.06-1.06l2.47 2.47V4.5a.75.75 0 0 1 .75-.75Zm-6.75 12a.75.75 0 0 1 .75.75v1.5c0 .414.336.75.75.75h10.5a.75.75 0 0 0 .75-.75v-1.5a.75.75 0 0 1 1.5 0v1.5A2.25 2.25 0 0 1 17.25 21H6.75A2.25 2.25 0 0 1 4.5 18.75v-1.5a.75.75 0 0 1 .75-.75Z"
              fill="currentColor"
            />
          </svg>
        </div>

        <div className="upload-copy">
          <h3>{isDragActive ? 'Release to upload' : fileLabel}</h3>
          <p>Upload clinical notes, discharge summaries, or chart exports up to 10 MB each.</p>
        </div>

        <div className="upload-actions">
          <button type="button" className="secondary-button" onClick={open} disabled={status === 'uploading'}>
            Browse files
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={() => void handleUpload()}
            disabled={status === 'uploading'}
          >
            {status === 'uploading' ? 'Uploading...' : 'Upload document'}
          </button>
        </div>
      </div>

      {selectedFiles.length > 0 ? (
        <div className="upload-preview">
          <div>
            <strong>
              {selectedFiles.length === 1 ? selectedFiles[0].name : `${selectedFiles.length} files ready`}
            </strong>
            <p>
              {selectedFiles.length === 1
                ? formatFileSize(selectedFiles[0].size)
                : `${formatFileSize(selectedFiles.reduce((sum, file) => sum + file.size, 0))} total`}
            </p>
          </div>
          <span className="status-pill">
            {status === 'uploading' ? 'Preparing' : 'Selected'}
          </span>
        </div>
      ) : null}

      {status === 'uploading' ? (
        <div className="feedback-banner feedback-banner-progress">
          <span className="feedback-title">Indexing in progress</span>
          <p>
            Uploading {completedUploads} of {totalUploads} completed. The selected files are
            being prepared for retrieval.
          </p>
        </div>
      ) : null}

      {status === 'success' && successPayload ? (
        <div className="feedback-banner feedback-banner-success">
          <span className="feedback-title">Upload complete</span>
          <p>
            {totalUploads > 1
              ? `${totalUploads} files uploaded successfully. Last indexed document: ${successPayload.filename}.`
              : `${successPayload.filename} indexed successfully with ${successPayload.chunks_created} chunks.`}
          </p>
        </div>
      ) : null}

      {status === 'error' && errorMessage ? (
        <div className="feedback-banner feedback-banner-error">
          <span className="feedback-title">Upload failed</span>
          <p>{errorMessage}</p>
        </div>
      ) : null}

      {loadError ? (
        <div className="feedback-banner feedback-banner-error">
          <span className="feedback-title">Document sync error</span>
          <p>{loadError}</p>
        </div>
      ) : null}
    </section>
  )
}
