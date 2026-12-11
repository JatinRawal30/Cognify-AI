import { api } from '../../shared/api';
import type { ChatMessage, SessionDetail, SessionListItem } from '../../shared/types';

const id = (sessionId: string) => encodeURIComponent(sessionId);

export const sessionsApi = {
  list: () => api<{ items: SessionListItem[]; total: number }>('/api/sessions?limit=20'),
  get: (sessionId: string) => api<SessionDetail>(`/api/sessions/${id(sessionId)}`),
  chat: (sessionId: string) => api<ChatMessage[]>(`/api/chat/${id(sessionId)}`),
};
