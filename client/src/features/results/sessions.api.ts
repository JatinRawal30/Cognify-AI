import { api } from '../../shared/api';
import type { ChatMessage, InterviewDetail, InterviewListItem, SessionListItem, Snapshot } from '../../shared/types';

export const interviewsApi = {
  list: () => api<{ items: InterviewListItem[]; total: number }>('/api/interviews?limit=50'),
  get: (interviewId: string) => api<InterviewDetail>(`/api/interviews/${encodeURIComponent(interviewId)}`),
};

export const sessionsApi = {
  // every problem you've been given, newest first (50 is the most the server returns)
  list: () => api<{ items: SessionListItem[]; total: number }>('/api/sessions?limit=50'),
  // one problem's conversation
  chat: (sessionId: string) => api<ChatMessage[]>(`/api/chat/${encodeURIComponent(sessionId)}`),
  // its code and stuck score over time
  replay: (sessionId: string) => api<Snapshot[]>(`/api/replay/${encodeURIComponent(sessionId)}`),
};
