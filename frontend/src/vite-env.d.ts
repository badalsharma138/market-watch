/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the REST API, e.g. http://localhost:3000. Empty = same origin. */
  readonly VITE_API_URL?: string;
  /** WebSocket URL, e.g. ws://localhost:3000/ws. Empty = same origin + /ws. */
  readonly VITE_WS_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
