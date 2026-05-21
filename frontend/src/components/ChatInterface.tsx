import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import ReactMarkdown from 'react-markdown'

import { getQueryErrorMessage, sendQuery, streamQuery } from '../api/query'
import { SourceCitations } from './SourceCitations'
import type { QueryResponse, SourceCitation } from '../types'

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  sources: SourceCitation[]
}

interface ChatInterfaceProps {
  conversationId: string | null
  documentIds: string[]
  messages: ChatMessage[]
  onConversationChange: (conversationId: string) => void
  onMessagesChange: Dispatch<SetStateAction<ChatMessage[]>>
  streamingEnabled: boolean
  onStreamingEnabledChange: Dispatch<SetStateAction<boolean>>
  emptyActionLabel?: string
  onEmptyAction?: () => void
}

const quickPrompts = [
  'Summarize the discharge plan...',
  'What medications are mentioned?',
  'Find abnormal lab findings...',
]

const NOT_FOUND_ANSWER = 'I cannot find this information in the provided documents.'

function createMessageId(): string {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function createAssistantMessage(response: QueryResponse): ChatMessage {
  return {
    id: createMessageId(),
    role: 'assistant',
    content: response.answer,
    sources: response.answer.trim() === NOT_FOUND_ANSWER ? [] : response.sources,
  }
}

export function ChatInterface({
  conversationId,
  documentIds,
  messages,
  onConversationChange,
  onMessagesChange,
  streamingEnabled,
  onStreamingEnabledChange,
  emptyActionLabel,
  onEmptyAction,
}: ChatInterfaceProps) {
  const [question, setQuestion] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [activeAssistantMessageId, setActiveAssistantMessageId] = useState<string | null>(null)
  const [availablePrompts, setAvailablePrompts] = useState(quickPrompts)
  const abortControllerRef = useRef<AbortController | null>(null)
  const isSendingRef = useRef(false)

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
      abortControllerRef.current = null
      isSendingRef.current = false
    }
  }, [])

  const handleSend = useCallback(async () => {
    const trimmedQuestion = question.trim()
    if (!trimmedQuestion || isLoading || isSendingRef.current || documentIds.length === 0) {
      return
    }

    isSendingRef.current = true
    setAvailablePrompts((currentPrompts) =>
      currentPrompts.filter((prompt) => prompt !== trimmedQuestion),
    )

    const userMessage: ChatMessage = {
      id: createMessageId(),
      role: 'user',
      content: trimmedQuestion,
      sources: [],
    }
    const assistantMessageId = createMessageId()
    const streamingAssistantMessage: ChatMessage = {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      sources: [],
    }

    onMessagesChange((currentMessages) => (
      streamingEnabled
        ? [...currentMessages, userMessage, streamingAssistantMessage]
        : [...currentMessages, userMessage]
    ))
    setActiveAssistantMessageId(streamingEnabled ? assistantMessageId : null)
    setQuestion('')
    setIsLoading(true)
    setErrorMessage('')

    try {
      const request = {
        question: trimmedQuestion,
        document_ids: documentIds.length > 0 ? documentIds : null,
        conversation_id: conversationId,
      }

      if (streamingEnabled) {
        const abortController = new AbortController()
        abortControllerRef.current = abortController

        for await (const event of streamQuery(request, abortController.signal)) {
          if (event.type === 'chunk') {
            onMessagesChange((currentMessages) =>
              currentMessages.map((message) =>
                message.id === assistantMessageId
                  ? { ...message, content: `${message.content}${event.content}` }
                  : message,
              ),
            )
          }

          if (event.type === 'sources') {
            onMessagesChange((currentMessages) =>
              currentMessages.map((message) =>
                message.id === assistantMessageId
                  ? {
                      ...message,
                      sources:
                        message.content.trim() === NOT_FOUND_ANSWER ? [] : event.citations,
                    }
                  : message,
              ),
            )
          }

          if (event.type === 'done') {
            onConversationChange(event.conversation_id)
            setActiveAssistantMessageId(null)
          }

          if (event.type === 'error') {
            throw new Error(event.error)
          }
        }
      } else {
        const response = await sendQuery(request)
        onConversationChange(response.conversation_id)
        onMessagesChange((currentMessages) => [
          ...currentMessages,
          createAssistantMessage(response),
        ])
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setErrorMessage('The request was cancelled before completion.')
      } else {
        setErrorMessage(getQueryErrorMessage(error))
      }
      setActiveAssistantMessageId(null)
      onMessagesChange((currentMessages) =>
        currentMessages.filter((message) => message.id !== assistantMessageId),
      )
    } finally {
      abortControllerRef.current = null
      setIsLoading(false)
      isSendingRef.current = false
      if (!streamingEnabled) {
        setActiveAssistantMessageId(null)
      }
    }
  }, [
    conversationId,
    documentIds,
    isLoading,
    onConversationChange,
    onMessagesChange,
    question,
    streamingEnabled,
  ])

  return (
    <section className="dashboard-card chat-shell">
      <header className="chat-header">
        <div>
          <span className="eyebrow">AI Conversation</span>
          <h3>Grounded clinical chat</h3>
          <p>
            Ask evidence-backed questions and review answers with source citations from
            the indexed documents currently in scope.
          </p>
        </div>

        <div className="chat-header-actions">
          <label className="streaming-switch" htmlFor="streaming-enabled">
            <input
              id="streaming-enabled"
              type="checkbox"
              checked={streamingEnabled}
              onChange={() => onStreamingEnabledChange((current) => !current)}
              disabled={isLoading}
            />
            <span className="streaming-switch-track" aria-hidden="true">
              <span className="streaming-switch-thumb" />
            </span>
            <span className="streaming-switch-label">
              {streamingEnabled ? 'Streaming on' : 'Streaming off'}
            </span>
          </label>
          <span className="status-pill">{documentIds.length} documents in scope</span>
        </div>
      </header>

      <div className="message-list">
        {messages.length === 0 ? (
          <div className="chat-empty-state">
            <span className="status-pill">Ready for first question</span>
            <h4>Turn indexed records into a clinical review conversation</h4>
            <p>
              Upload at least one document, then ask for summaries, medication reviews,
              findings, discharge instructions, or follow-up plans.
            </p>
            {!documentIds.length && emptyActionLabel && onEmptyAction ? (
              <div className="chat-empty-action">
                <button
                  type="button"
                  className="primary-button"
                  onClick={onEmptyAction}
                >
                  {emptyActionLabel}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {messages.map((message) => (
          <article
            key={message.id}
            className={`message-row ${
              message.role === 'user' ? 'message-row-user' : 'message-row-assistant'
            }`}
          >
            <div
              className={`message-bubble ${
                message.role === 'user' ? 'message-bubble-user' : 'message-bubble-assistant'
              }`}
            >
              {message.role === 'assistant' ? (
                <ReactMarkdown>{message.content}</ReactMarkdown>
              ) : (
                <p>{message.content}</p>
              )}

              {isLoading &&
              message.role === 'assistant' &&
              message.id === activeAssistantMessageId ? (
                <span className="streaming-cursor" aria-hidden="true" />
              ) : null}
            </div>

            {message.role === 'assistant' ? (
              <SourceCitations sources={message.sources} />
            ) : null}
          </article>
        ))}

        {isLoading && !streamingEnabled ? (
          <div className="message-row message-row-assistant">
            <div className="message-bubble message-bubble-assistant loading-bubble">
              <span className="loading-dot" />
              <span className="loading-dot" />
              <span className="loading-dot" />
            </div>
          </div>
        ) : null}
      </div>

      <div className="chat-composer">
        {availablePrompts.length > 0 ? (
          <div className="prompt-row">
            {availablePrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="prompt-chip"
                onClick={() => setQuestion(prompt)}
                disabled={isLoading}
              >
                {prompt}
              </button>
            ))}
          </div>
        ) : null}

        <div className="composer-row">
          <textarea
            id="meddoc-question"
            className="composer-input"
            placeholder="Summarize the discharge plan..."
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            rows={3}
          />
          <button
            type="button"
            className="primary-button send-button"
            onClick={() => void handleSend()}
            disabled={isLoading || question.trim().length === 0 || documentIds.length === 0}
          >
            Send
          </button>
        </div>

        {errorMessage ? (
          <div className="feedback-banner feedback-banner-error">
            <span className="feedback-title">Assistant unavailable</span>
            <p>{errorMessage}</p>
          </div>
        ) : null}
      </div>
    </section>
  )
}
