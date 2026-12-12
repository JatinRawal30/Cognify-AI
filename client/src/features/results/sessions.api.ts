import { api } from '../../shared/api';
import type { ChatMessage, InterviewDetail, InterviewListItem } from '../../shared/types';

export const interviewsApi = {
  list: () => api<{ items: InterviewListItem[]; total: number }>('/api/interviews?limit=20'),
  get: (interviewId: string) => api<InterviewDetail>(`/api/interviews/${encodeURIComponent(interviewId)}`),
};

export const sessionsApi = {
  // one problem's conversation
  chat: (sessionId: string) => api<ChatMessage[]>(`/api/chat/${encodeURIComponent(sessionId)}`),
};
