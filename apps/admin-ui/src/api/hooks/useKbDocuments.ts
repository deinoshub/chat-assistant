import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRequest } from '../RequestContext';
import { ApiError } from '../errors';
import type {
  ListDocumentsResponse,
  QaIngestRequest,
  QaIngestResponse,
  UrlsRequest,
  UrlsResponse,
  FileUploadResponse,
  KbDocument,
} from '@chat-assistant/contracts';

function normalizeError(error: unknown): ApiError | null {
  if (error instanceof ApiError) return error;
  if (error instanceof Error) return new ApiError(error.message, 0, 'UNKNOWN');
  return null;
}

export function useKbDocuments(filters?: {
  status?: string;
  source_type?: string;
  limit?: number;
}): {
  documents: KbDocument[] | null;
  isLoading: boolean;
  error: ApiError | null;
  refresh: () => Promise<void>;
} {
  const { apiFetch, ready } = useRequest();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['kb-documents', filters],
    queryFn: async ({ signal }) => {
      const searchParams = new URLSearchParams();
      if (filters?.status) searchParams.set('status', filters.status);
      if (filters?.source_type) searchParams.set('source_type', filters.source_type);
      if (filters?.limit) searchParams.set('limit', String(filters.limit));

      const queryString = searchParams.toString();
      const path = `/v1/kb/documents${queryString ? `?${queryString}` : ''}`;

      const response = await apiFetch<ListDocumentsResponse>('GET', path, { signal });
      return response.documents;
    },
    enabled: ready,
  });

  return {
    documents: data ?? null,
    isLoading,
    error: normalizeError(error),
    refresh: async () => {
      await refetch();
    },
  };
}

export function useIngestQa(): {
  ingest: (input: {
    question: string;
    answer: string;
    metadata?: Record<string, unknown>;
  }) => Promise<{ document_ids: string[] }>;
  isLoading: boolean;
} {
  const { apiFetch } = useRequest();
  const queryClient = useQueryClient();

  const { mutateAsync, isPending } = useMutation({
    mutationFn: async (input: {
      question: string;
      answer: string;
      metadata?: Record<string, unknown>;
    }) => {
      const body: QaIngestRequest = {
        qa: [{ question: input.question, answer: input.answer }],
        title: input.question,
      };
      const response = await apiFetch<QaIngestResponse>('POST', '/v1/kb/qa', { body });
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['kb-documents'] });
    },
  });

  return {
    ingest: mutateAsync,
    isLoading: isPending,
  };
}

export function useIngestUrls(): {
  ingest: (input: {
    urls: string[];
    metadata?: Record<string, unknown>;
  }) => Promise<{ document_ids: string[] }>;
  isLoading: boolean;
} {
  const { apiFetch } = useRequest();
  const queryClient = useQueryClient();

  const { mutateAsync, isPending } = useMutation({
    mutationFn: async (input: { urls: string[]; metadata?: Record<string, unknown> }) => {
      const body: UrlsRequest = {
        urls: input.urls,
      };
      const response = await apiFetch<UrlsResponse>('POST', '/v1/kb/urls', { body });
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['kb-documents'] });
    },
  });

  return {
    ingest: mutateAsync,
    isLoading: isPending,
  };
}

export function useIngestFile(): {
  ingest: (input: {
    file: File;
    metadata?: Record<string, unknown>;
  }) => Promise<{ document_ids: string[] }>;
  isLoading: boolean;
} {
  const { apiFetch } = useRequest();
  const queryClient = useQueryClient();

  const { mutateAsync, isPending } = useMutation({
    mutationFn: async (input: { file: File; metadata?: Record<string, unknown> }) => {
      const formData = new FormData();
      formData.append('file', input.file);
      if (input.metadata) {
        formData.append('metadata', JSON.stringify(input.metadata));
      }
      const response = await apiFetch<FileUploadResponse>('POST', '/v1/kb/files', {
        body: formData,
      });
      return { document_ids: [response.document_id] };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['kb-documents'] });
    },
  });

  return {
    ingest: mutateAsync,
    isLoading: isPending,
  };
}

export function useDeleteKbDocument(): {
  deleteDoc: (id: string) => Promise<void>;
  isLoading: boolean;
} {
  const { apiFetch } = useRequest();
  const queryClient = useQueryClient();

  const { mutateAsync, isPending } = useMutation({
    mutationFn: async (id: string) => {
      await apiFetch<void>('DELETE', `/v1/kb/documents/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['kb-documents'] });
    },
  });

  return {
    deleteDoc: mutateAsync,
    isLoading: isPending,
  };
}
