import { api } from '../../shared/api';
import type { Question, QuestionListItem } from '../../shared/types';

export const questionsApi = {
  list: () => api<QuestionListItem[]>('/api/questions'),
  get: (id: string) => api<Question>(`/api/questions/${encodeURIComponent(id)}`),
};
