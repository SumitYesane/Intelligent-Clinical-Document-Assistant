import { useCallback, useEffect, useMemo, useState } from 'react'

import { getErrorMessage } from './api/client'
import { deleteDocument, listDocuments } from './api/documents'
import { ChatInterface, type ChatMessage } from './components/ChatInterface'
import { DocumentList } from './components/DocumentList'
import { FileUpload } from './components/FileUpload'
import type { DocumentMeta } from './types'

type AppScreen = 'dashboard' | 'conversation' | 'upload' | 'status' | 'about'

const screens: Array<{ id: AppScreen; label: string }> = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'conversation', label: 'Conversation' },
  { id: 'upload', label: 'Upload' },
  { id: 'status', label: 'System Status' },
  { id: 'about', label: 'About' },
]

function App() {
  const [documents, setDocuments] = useState<DocumentMeta[]>([])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [loadError, setLoadError] = useState('')
  const [streamingEnabled, setStreamingEnabled] = useState(true)
  const [activeScreen, setActiveScreen] = useState<AppScreen>('dashboard')
  const [isRefreshingDocuments, setIsRefreshingDocuments] = useState(false)

  const refreshDocuments = useCallback(async () => {
    try {
      setIsRefreshingDocuments(true)
      const nextDocuments = await listDocuments()
      setDocuments(nextDocuments)
      setLoadError('')
    } catch (error) {
      setLoadError(getErrorMessage(error, 'Unable to load documents from the backend.'))
    } finally {
      setIsRefreshingDocuments(false)
    }
  }, [])

  useEffect(() => {
    void refreshDocuments()
  }, [refreshDocuments])

  const handleUploaded = useCallback((document: DocumentMeta) => {
    setDocuments((current) => {
      const deduped = current.filter((item) => item.id !== document.id)
      return [document, ...deduped]
    })
    setLoadError('')
  }, [])

  const handleDelete = useCallback(async (id: string) => {
    try {
      await deleteDocument(id)
      setDocuments((current) => current.filter((document) => document.id !== id))
      setLoadError('')
    } catch (error) {
      setLoadError(getErrorMessage(error, 'Unable to delete the selected document.'))
      throw error
    }
  }, [])

  const totalChunks = useMemo(
    () => documents.reduce((sum, document) => sum + document.chunk_count, 0),
    [documents],
  )

  const assistantTurns = useMemo(
    () => messages.filter((message) => message.role === 'assistant').length,
    [messages],
  )

  const userTurns = useMemo(
    () => messages.filter((message) => message.role === 'user').length,
    [messages],
  )

  const latestDocument = documents[0] ?? null
  const hasKnowledgeBase = documents.length > 0

  const renderDashboardScreen = () => (
    <section className="screen-layout screen-layout-dashboard">
      <section className="insight-grid insight-grid-dashboard" aria-label="Dashboard counts">
        <article className="dashboard-card insight-card">
          <span className="insight-label">Conversation state</span>
          <strong>{conversationId ? 'Active' : 'Waiting'}</strong>
          <p>
            {conversationId
              ? `${userTurns} user prompts in the active thread.`
              : 'Start asking questions after your first upload.'}
          </p>
        </article>

        <article className="dashboard-card insight-card">
          <span className="insight-label">Assistant turns</span>
          <strong>{assistantTurns}</strong>
          <p>Answers generated in this current session.</p>
        </article>

        <article className="dashboard-card insight-card">
          <span className="insight-label">Indexed chunks</span>
          <strong>{totalChunks}</strong>
          <p>Retrieval units available to support grounded answers.</p>
        </article>

        <article className="dashboard-card insight-card">
          <span className="insight-label">Indexed documents</span>
          <strong>{documents.length}</strong>
          <p>{hasKnowledgeBase ? 'Knowledge base ready for querying.' : 'No documents uploaded yet.'}</p>
        </article>
      </section>

      <section className="dashboard-lower-grid">
        <aside className="dashboard-rail">
          <section className="dashboard-card hero-panel">
            <span className="eyebrow">MedDoc Workspace</span>
            <h1>Clinical AI dashboard</h1>
            <p>
              Grounded document review for summaries, evidence retrieval, and assistant-led
              clinical questioning in one focused workspace.
            </p>

            <div className="hero-tag-grid">
              <span className="hero-tag">Live Retrieval</span>
              <span className="hero-tag">Source Citations</span>
              <span className="hero-tag">Streaming Answers</span>
              <span className="hero-tag">Clinical Notes</span>
              <span className="hero-tag">Upload</span>
              <span className="hero-tag">Structured Review</span>
            </div>
          </section>
        </aside>

        <section className="dashboard-overview-grid">
          <article className="dashboard-card overview-card overview-card-hero">
            <span className="eyebrow">Workspace Snapshot</span>
            <h2>Natural next step</h2>
            <p>
              {hasKnowledgeBase
                ? 'Your knowledge base is ready. Open Conversation to ask grounded clinical questions and review cited answers.'
                : 'Start from Upload to build the knowledge base, then return to Conversation for grounded clinical review.'}
            </p>
            <div className="overview-actions">
              <button
                type="button"
                className="primary-button"
                onClick={() => setActiveScreen(hasKnowledgeBase ? 'conversation' : 'upload')}
              >
                {hasKnowledgeBase ? 'Open Conversation' : 'Go to Upload'}
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setActiveScreen('status')}
              >
                View System Status
              </button>
            </div>
          </article>

          <article className="dashboard-card overview-card">
            <span className="overview-label">Latest document</span>
            <strong>{latestDocument ? latestDocument.filename : 'No document uploaded yet'}</strong>
            <p>
              {latestDocument
                ? `Indexed on demand with ${latestDocument.chunk_count} chunks ready for retrieval-backed answers.`
                : 'Upload a PDF or TXT file to begin building the workspace context.'}
            </p>
          </article>

          <article className="dashboard-card overview-card">
            <span className="overview-label">Usage summary</span>
            <strong>{messages.length} total messages this session</strong>
            <p>
              {assistantTurns > 0
                ? `${assistantTurns} assistant responses generated from ${userTurns} user prompts.`
                : 'No conversation has started yet in this session.'}
            </p>
          </article>
        </section>
      </section>
    </section>
  )

  const renderConversationScreen = () => (
    <section className="screen-layout screen-layout-stack screen-layout-conversation">
      <section className="dashboard-card screen-intro-card">
        <span className="eyebrow">AI Conversation</span>
        <h2>Grounded clinical chat</h2>
        <p>
          Ask evidence-backed questions, stream answers in real time, and inspect the
          source citations used to support every assistant response.
        </p>
      </section>

      <div className="conversation-screen-shell">
        <ChatInterface
          conversationId={conversationId}
          documentIds={documents.map((document) => document.id)}
          messages={messages}
          onConversationChange={setConversationId}
          onMessagesChange={setMessages}
          streamingEnabled={streamingEnabled}
          onStreamingEnabledChange={setStreamingEnabled}
          emptyActionLabel="Go to Upload"
          onEmptyAction={() => setActiveScreen('upload')}
        />
      </div>
    </section>
  )

  const renderUploadScreen = () => (
    <section className="screen-layout screen-layout-stack">
      <section className="dashboard-card screen-intro-card">
        <span className="eyebrow">Upload Workspace</span>
        <h2>Bring records into the knowledge base</h2>
        <p>
          Upload PDF and TXT files, monitor indexing feedback, and manage the current
          retrieval library below.
        </p>
      </section>

      <FileUpload loadError={loadError} onUploaded={handleUploaded} />

      <section className="dashboard-card knowledge-screen-panel">
        <div className="panel-topline">
          <div>
            <span className="eyebrow">Knowledge Base</span>
            <h2>Indexed documents</h2>
          </div>
          <div className="overview-actions">
            <span className="status-pill">
              {documents.length} {documents.length === 1 ? 'document' : 'documents'}
            </span>
            <button
              type="button"
              className="secondary-button"
              onClick={() => void refreshDocuments()}
              disabled={isRefreshingDocuments}
            >
              {isRefreshingDocuments ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </div>
        <DocumentList documents={documents} onDelete={handleDelete} />
      </section>
    </section>
  )

  const renderStatusScreen = () => (
    <section className="screen-layout screen-layout-stack">
      <section className="dashboard-card screen-intro-card">
        <span className="eyebrow">System Status</span>
        <h2>Operational overview</h2>
        <p>
          A live product-style summary of upload readiness, retrieval scope, conversation
          activity, and workspace behavior.
        </p>
      </section>

      <section className="status-overview-grid">
        <article className="dashboard-card status-feature-card">
          <span className="status-label">Workspace mode</span>
          <strong>Secure Local RAG</strong>
          <p>All answers stay grounded in the local indexed document set.</p>
        </article>

        <article className="dashboard-card status-feature-card">
          <span className="status-label">Streaming</span>
          <strong>{streamingEnabled ? 'Enabled' : 'Disabled'}</strong>
          <p>
            {streamingEnabled
              ? 'Incremental answer rendering is active for live review.'
              : 'Responses return as a finished assistant answer.'}
          </p>
        </article>

        <article className="dashboard-card status-feature-card">
          <span className="status-label">Knowledge base</span>
          <strong>{hasKnowledgeBase ? 'Ready' : 'Awaiting upload'}</strong>
          <p>
            {hasKnowledgeBase
              ? `${documents.length} indexed documents currently available.`
              : 'No indexed documents yet. Upload a file to activate retrieval.'}
          </p>
        </article>
      </section>

      <section className="status-detail-grid">
        <section className="dashboard-card status-panel">
          <div className="panel-topline">
            <div>
              <span className="eyebrow">Live Metrics</span>
              <h2>Usage signals</h2>
            </div>
            <span className="status-pill status-pill-success">Operational</span>
          </div>

          <div className="status-stack">
            <article className="status-item">
              <span className="status-label">Latest upload</span>
              <strong>{latestDocument ? latestDocument.filename : 'No uploads yet'}</strong>
              <p>
                {latestDocument
                  ? `${latestDocument.chunk_count} chunks available for retrieval.`
                  : 'The system is waiting for the first document.'}
              </p>
            </article>

            <article className="status-item">
              <span className="status-label">Conversation</span>
              <strong>{conversationId ? 'Context retained' : 'No active context'}</strong>
              <p>
                {messages.length > 0
                  ? `${messages.length} total messages and ${assistantTurns} assistant replies.`
                  : 'The assistant is ready for the first prompt.'}
              </p>
            </article>
          </div>
        </section>

        <section className="dashboard-card workflow-panel">
          <div className="panel-topline">
            <div>
              <span className="eyebrow">Workflow Guide</span>
              <h2>How the system is used</h2>
            </div>
          </div>

          <ol className="workflow-list">
            <li>Upload a clinical record from the Upload screen.</li>
            <li>Confirm the document appears in the indexed knowledge base.</li>
            <li>Return to Dashboard and ask a focused clinical question.</li>
            <li>Review the answer with supporting citations and relevance badges.</li>
          </ol>
        </section>
      </section>
    </section>
  )

  const renderAboutScreen = () => (
    <section className="screen-layout screen-layout-stack">
      <section className="dashboard-card screen-intro-card">
        <span className="eyebrow">About MedDoc AI</span>
        <h2>Detailed project walkthrough</h2>
        <p>
          MedDoc AI is an intelligent clinical document assistant designed to transform
          uploaded healthcare documents into a searchable, cited, and conversational
          knowledge system with clear product, engineering, and architecture value.
        </p>
      </section>

      <section className="about-deep-grid">
        <article className="dashboard-card about-card about-card-wide">
          <h3>1. What this project solves</h3>
          <ul className="about-list">
            <li>Turns unstructured clinical documents into an interactive retrieval workspace.</li>
            <li>Lets users ask focused questions instead of manually scanning long PDFs or notes.</li>
            <li>Returns grounded answers tied to citations, sections, pages, and relevance.</li>
            <li>Improves trust by reducing hallucinated responses and keeping scope limited to uploaded data.</li>
          </ul>
        </article>

        <article className="dashboard-card about-card">
          <h3>2. Product value</h3>
          <ul className="about-list">
            <li>Supports discharge summaries, consultation notes, chart exports, and plain text records.</li>
            <li>Useful for demos, portfolio reviews, internal tooling concepts, and clinical AI workflows.</li>
            <li>Designed like a real SaaS workspace instead of a one-page prototype.</li>
            <li>Separates dashboard, upload, conversation, system status, and about views for clarity.</li>
          </ul>
        </article>

        <article className="dashboard-card about-card">
          <h3>3. Core user journey</h3>
          <ul className="about-list">
            <li>Upload one or more PDF or TXT clinical documents.</li>
            <li>System extracts content and breaks it into retrieval-ready chunks.</li>
            <li>Chunk embeddings are stored in the vector database for semantic lookup.</li>
            <li>User asks a question and receives an answer supported by cited evidence.</li>
          </ul>
        </article>

        <article className="dashboard-card about-card about-card-wide">
          <h3>4. How it works</h3>
          <div className="flow-diagram" aria-label="Upload and retrieval flow">
            <div className="flow-step">Upload PDF / TXT</div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">Text extraction</div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">Chunking</div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">Embeddings</div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">ChromaDB index</div>
          </div>
          <div className="flow-diagram" aria-label="Question answering flow">
            <div className="flow-step">User question</div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">Relevant chunks retrieved</div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">LangChain orchestration</div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">Gemini answer generation</div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">Answer + citations</div>
          </div>
        </article>

        <article className="dashboard-card about-card about-card-wide">
          <h3>5. Tech stack and why it matters</h3>
          <div className="stack-grid">
            <section className="stack-item">
              <strong>FastAPI</strong>
              <ul className="about-list compact">
                <li>Provides a clean Python API layer for upload, listing, delete, and query endpoints.</li>
                <li>Well-suited for ML and document-processing backends because it is lightweight and fast.</li>
                <li>Improves maintainability by keeping the interface contract explicit and typed.</li>
              </ul>
            </section>

            <section className="stack-item">
              <strong>React + TypeScript</strong>
              <ul className="about-list compact">
                <li>Creates a modular UI with reusable components such as upload, knowledge base, and conversation.</li>
                <li>TypeScript reduces mistakes when handling request/response shapes and UI state.</li>
                <li>Supports product-style multi-screen navigation without changing backend behavior.</li>
              </ul>
            </section>

            <section className="stack-item">
              <strong>ChromaDB</strong>
              <ul className="about-list compact">
                <li>Stores vector embeddings for semantic retrieval across uploaded clinical content.</li>
                <li>Makes question answering more relevant than simple keyword search.</li>
                <li>Allows the assistant to pull the most similar evidence chunks at query time.</li>
              </ul>
            </section>

            <section className="stack-item">
              <strong>LangChain</strong>
              <ul className="about-list compact">
                <li>Coordinates document retrieval, prompt assembly, and model interaction.</li>
                <li>Acts as the orchestration layer between retrieval context and generation.</li>
                <li>Helps structure the RAG workflow into a reusable pipeline.</li>
              </ul>
            </section>

            <section className="stack-item">
              <strong>Gemini</strong>
              <ul className="about-list compact">
                <li>Generates the final natural-language answer using retrieved document context.</li>
                <li>Supports streaming-style interaction so answers can appear progressively.</li>
                <li>Enables a more conversational and useful clinical document review experience.</li>
              </ul>
            </section>
          </div>
        </article>

        <article className="dashboard-card about-card">
          <h3>6. Why this is stronger than a basic chatbot</h3>
          <ul className="about-list">
            <li>Answers are scoped to uploaded evidence, not generic world knowledge.</li>
            <li>Every assistant response can include traceable source citations.</li>
            <li>Users control the document set and therefore the retrieval context.</li>
            <li>The interface is structured for workflow, not just prompt input.</li>
          </ul>
        </article>

        <article className="dashboard-card about-card">
          <h3>7. Questions this project should answer in review</h3>
          <ul className="about-list">
            <li>How are documents turned into retrieval-ready knowledge?</li>
            <li>How does the assistant avoid answering outside the uploaded scope?</li>
            <li>Why is vector search needed instead of plain text search?</li>
            <li>What makes the UI feel like a real product instead of a prototype?</li>
          </ul>
        </article>

        <article className="dashboard-card about-card about-card-wide">
          <h3>8. End-to-end architecture summary</h3>
          <div className="architecture-diagram" aria-label="Architecture summary">
            <div className="architecture-column">
              <span className="architecture-title">Frontend</span>
              <span>Dashboard</span>
              <span>Upload</span>
              <span>Conversation</span>
              <span>Status</span>
            </div>
            <div className="architecture-link">⇄</div>
            <div className="architecture-column">
              <span className="architecture-title">Backend API</span>
              <span>Upload endpoint</span>
              <span>Document list/delete</span>
              <span>Query / stream</span>
              <span>Conversation context</span>
            </div>
            <div className="architecture-link">⇄</div>
            <div className="architecture-column">
              <span className="architecture-title">RAG Layer</span>
              <span>Chunking</span>
              <span>Embeddings</span>
              <span>Chroma retrieval</span>
              <span>Gemini generation</span>
            </div>
          </div>
        </article>

        <article className="dashboard-card about-card">
          <h3>9. Design decisions and tradeoffs</h3>
          <ul className="about-list">
            <li>Semantic search is used instead of keyword search so clinically similar language can still be matched even when wording differs.</li>
            <li>ChromaDB is a practical vector store choice because it is lightweight, local-friendly, and easy to integrate into a RAG prototype or portfolio system.</li>
            <li>Local embeddings reduce dependency on repeated external embedding calls and make the ingestion pipeline more controllable during development.</li>
            <li>RAG is preferred over a standard chatbot because the assistant must answer from uploaded evidence, not from broad model memory alone.</li>
            <li>Citations are attached to responses because trust, reviewability, and traceability are critical in healthcare-adjacent workflows.</li>
            <li>Chunking strategy matters because poor chunk boundaries reduce retrieval quality and can split clinically meaningful context.</li>
            <li>Streaming responses improve UX by reducing perceived wait time and making the assistant feel responsive during longer generations.</li>
          </ul>
        </article>

        <article className="dashboard-card about-card">
          <h3>10. Reliability and safeguards</h3>
          <ul className="about-list">
            <li>File type validation limits ingestion to PDF and TXT inputs.</li>
            <li>Maximum upload size rules help avoid oversized payload and parsing failures.</li>
            <li>API exception handling protects the UI from abrupt backend failures.</li>
            <li>AI service failure handling ensures user-facing errors are surfaced cleanly.</li>
            <li>Conversation history is managed with practical limits to avoid uncontrolled context growth.</li>
            <li>Fallback chunking can be used when clean structural sections are not detected in the source document.</li>
            <li>Citation filtering based on relevance score helps avoid noisy low-value evidence references.</li>
            <li>Logging around ingestion and retrieval events improves debuggability and operational visibility.</li>
          </ul>
        </article>

        <article className="dashboard-card about-card about-card-wide">
          <h3>11. Performance considerations</h3>
          <div className="flow-diagram" aria-label="Performance considerations">
            <div className="flow-step">Semantic vector search reduces retrieval time</div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">Chunk overlap protects context continuity</div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">Streaming lowers perceived latency</div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">Document filtering narrows search scope</div>
          </div>
          <ul className="about-list">
            <li>Semantic vector search retrieves relevant chunks faster than scanning raw document text linearly.</li>
            <li>Chunk overlap prevents information loss at chunk boundaries where important clinical phrases may span sections.</li>
            <li>Streaming responses reduce perceived latency because users see progress before the final answer completes.</li>
            <li>Efficient conversation memory handling keeps context useful without overloading each request.</li>
            <li>Component-based frontend structure helps reduce unnecessary rerenders and keeps state localized.</li>
            <li>Document filtering improves retrieval performance by limiting the candidate search set to the selected uploaded scope.</li>
          </ul>
        </article>

        <article className="dashboard-card about-card">
          <h3>12. Current capabilities</h3>
          <ul className="about-list">
            <li>Multiple document upload support</li>
            <li>PDF and TXT processing</li>
            <li>Context-aware conversation flow</li>
            <li>Streaming AI responses</li>
            <li>Source citations</li>
            <li>Multi-document retrieval</li>
            <li>Conversation persistence</li>
            <li>Semantic document search</li>
          </ul>
        </article>

        <article className="dashboard-card about-card">
          <h3>13. Technical discussion areas</h3>
          <ul className="about-list">
            <li>How document ingestion works from upload through extraction and chunking</li>
            <li>How embeddings are generated and stored for later retrieval</li>
            <li>Why vector search is required for semantically meaningful document matching</li>
            <li>How RAG reduces hallucination by constraining generation to retrieved context</li>
            <li>How citations improve trust and answer reviewability</li>
            <li>How streaming is implemented and surfaced in the frontend</li>
            <li>Why the chosen architecture balances product feel, explainability, and local development practicality</li>
          </ul>
        </article>

        <article className="dashboard-card about-card about-card-wide">
          <h3>14. Future roadmap</h3>
          <div className="roadmap-grid">
            <div className="roadmap-item">OCR support for scanned PDFs</div>
            <div className="roadmap-item">Authentication and authorization</div>
            <div className="roadmap-item">Persistent database storage</div>
            <div className="roadmap-item">Multi-document comparison</div>
            <div className="roadmap-item">Medical terminology normalization</div>
            <div className="roadmap-item">Analytics dashboard</div>
            <div className="roadmap-item">User activity tracking</div>
            <div className="roadmap-item">Kubernetes deployment</div>
            <div className="roadmap-item">Cloud deployment support</div>
            <div className="roadmap-item">Document summarization workflows</div>
          </div>
        </article>

        <article className="dashboard-card about-card">
          <h3>15. Engineering highlights</h3>
          <ul className="about-list">
            <li>Modular backend architecture</li>
            <li>Typed API contracts using TypeScript and Pydantic</li>
            <li>Separation of frontend, API, retrieval, and storage layers</li>
            <li>Docker-based local environment</li>
            <li>Reusable service architecture</li>
            <li>Streaming support using Server-Sent Events</li>
            <li>Scalable component design</li>
          </ul>
        </article>

        <article className="dashboard-card about-card">
          <h3>16. System constraints</h3>
          <ul className="about-list">
            <li>Works only on uploaded documents</li>
            <li>Does not use external medical knowledge</li>
            <li>OCR for image-based PDFs is not implemented yet</li>
            <li>Retrieval quality depends on chunk quality</li>
            <li>Not intended for clinical decision making</li>
          </ul>
        </article>
      </section>
    </section>
  )

  const renderActiveScreen = () => {
    switch (activeScreen) {
      case 'dashboard':
        return renderDashboardScreen()
      case 'conversation':
        return renderConversationScreen()
      case 'upload':
        return renderUploadScreen()
      case 'status':
        return renderStatusScreen()
      case 'about':
        return renderAboutScreen()
      default:
        return renderDashboardScreen()
    }
  }

  return (
    <div className="app-frame">
      <header className="topbar dashboard-card">
        <div className="topbar-side">
          <span className="topbar-brand">MedDoc AI</span>
        </div>

        <nav className="topbar-nav" aria-label="Primary navigation">
          {screens.map((screen) => (
            <button
              key={screen.id}
              type="button"
              className={`topbar-link ${
                activeScreen === screen.id ? 'topbar-link-active' : ''
              }`}
              onClick={() => setActiveScreen(screen.id)}
            >
              {screen.label}
            </button>
          ))}
        </nav>

        <div className="topbar-side topbar-side-right">
          <span className="status-pill status-pill-success">Secure Local RAG</span>
        </div>
      </header>

      <main key={activeScreen} className="page-stage" data-screen={activeScreen}>
        {renderActiveScreen()}
      </main>
    </div>
  )
}

export default App
