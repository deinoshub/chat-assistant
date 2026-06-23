/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_RETRIEVAL_BASE_URL?: string;
  readonly VITE_INGESTION_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  __RETRIEVAL_BASE_URL?: string;
  __INGESTION_BASE_URL?: string;
}
