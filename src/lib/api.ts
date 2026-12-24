import type {
  ApiErrorPayload,
  ParseSyllabusResponse,
  RetakeQuizResponse,
  TopicContentResponse,
} from '../types';
import { RATE_LIMIT_MESSAGE } from './planner';

export class ClientApiError extends Error {
  code: ApiErrorPayload['code'];
  constructor(message: string, code: ApiErrorPayload['code']) {
    super(message);
    this.name = 'ClientApiError';
    this.code = code;
  }
}

async function postJson<T>(url: string, body: Record<string, unknown>, timeoutMs = 35000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    let payload: unknown = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }

    if (!res.ok) {
      const errObj = payload as Partial<ApiErrorPayload> | null;
      if (res.status === 429 || errObj?.code === 'RATE_LIMIT') {
        throw new ClientApiError(RATE_LIMIT_MESSAGE, 'RATE_LIMIT');
      }
      const message =
        typeof errObj?.error === 'string' && errObj.error.trim()
          ? errObj.error
          : 'Could not reach the server. Please try again.';
      const code = errObj?.code ?? 'UPSTREAM_ERROR';
      throw new ClientApiError(message, code);
    }

    return payload as T;
  } catch (err) {
    if (err instanceof ClientApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ClientApiError(
        'The request took too long and timed out. Please try again.',
        'TIMEOUT'
      );
    }
    throw new ClientApiError(
      'Could not connect right now. Check your connection and try again.',
      'NETWORK_ERROR'
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export function apiParseSyllabus(params: {
  subject: string;
  syllabus: string;
}): Promise<ParseSyllabusResponse> {
  return postJson<ParseSyllabusResponse>('/api/parse-syllabus', params);
}

export function apiTopicContent(params: {
  subject: string;
  topicTitle: string;
  unit: string;
}): Promise<TopicContentResponse> {
  return postJson<TopicContentResponse>('/api/topic-content', params);
}

export function apiRetakeQuiz(params: {
  subject: string;
  topicTitle: string;
  unit: string;
  missedConcepts: string[];
  previousQuestions: string[];
}): Promise<RetakeQuizResponse> {
  return postJson<RetakeQuizResponse>('/api/retake-quiz', params);
}
