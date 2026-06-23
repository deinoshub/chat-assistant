import { useQuery } from '@tanstack/react-query';
import { useRequest } from '../RequestContext';
import { ApiError } from '../errors';
import type {
  Conversation,
  ListConversationsResponse,
  ConversationWithMessages,
} from '@chat-assistant/contracts';

function normalizeError(error: unknown): ApiError | null {
  if (error instanceof ApiError) return error;
  if (error instanceof Error) return new ApiError(error.message, 0, 'UNKNOWN');
  return null;
}

export function useConversations(params: {
  externalUserId?: string;
  limit?: number;
  cursor?: string;
}): {
  data: { items: Conversation[]; nextCursor: string | null } | undefined;
  isLoading: boolean;
  error: ApiError | null;
} {
  const { apiFetch, ready } = useRequest();

  const { data, isLoading, error } = useQuery({
    queryKey: ['conversations', params.externalUserId, params.limit, params.cursor],
    queryFn: async ({ signal }) => {
      const searchParams = new URLSearchParams();
      if (params.externalUserId) searchParams.set('external_user_id', params.externalUserId);
      if (params.limit) searchParams.set('limit', String(params.limit));
      if (params.cursor) searchParams.set('cursor', params.cursor);

      const queryString = searchParams.toString();
      const path = `/v1/conversations${queryString ? `?${queryString}` : ''}`;

      const response = await apiFetch<ListConversationsResponse>('GET', path, { signal });
      return {
        items: response.conversations,
        nextCursor: response.next_cursor,
      };
    },
    enabled: ready,
  });

  return {
    data,
    isLoading,
    error: normalizeError(error),
  };
}

export function useConversation(
  id: string | undefined
): {
  data: ConversationWithMessages | undefined;
  isLoading: boolean;
  error: ApiError | null;
} {
  const { apiFetch, ready } = useRequest();

  const { data, isLoading, error } = useQuery({
    queryKey: ['conversation', id],
    queryFn: async ({ signal }) => {
      return apiFetch<ConversationWithMessages>('GET', `/v1/conversations/${id}`, { signal });
    },
    enabled: ready && Boolean(id),
  });

  return {
    data,
    isLoading,
    error: normalizeError(error),
  };
}
