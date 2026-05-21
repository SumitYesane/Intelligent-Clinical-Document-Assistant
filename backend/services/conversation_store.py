"""In-memory conversation history storage for MedDoc AI."""

from __future__ import annotations

from uuid import uuid4


class ConversationStore:
    """Store recent conversation turns keyed by conversation identifier."""

    def __init__(self) -> None:
        """Initialize the conversation registry."""

        self._conversations: dict[str, list[dict[str, str]]] = {}

    def ensure_conversation(self, conversation_id: str | None = None) -> str:
        """Return an existing conversation identifier or create a new one."""

        resolved_id = conversation_id or str(uuid4())
        self._conversations.setdefault(resolved_id, [])
        return resolved_id

    def append_turn(self, conversation_id: str, role: str, content: str) -> None:
        """Append a conversation turn and keep only the most recent ten turns."""

        conversation = self._conversations.setdefault(conversation_id, [])
        conversation.append({"role": role, "content": content})
        self._conversations[conversation_id] = conversation[-10:]

    def get_history(self, conversation_id: str) -> list[dict[str, str]]:
        """Return the stored turns for a conversation identifier."""

        return list(self._conversations.get(conversation_id, []))

    def exists(self, conversation_id: str) -> bool:
        """Return whether a conversation identifier is present in the store."""

        return conversation_id in self._conversations
