export type LLMBackend = 'chat' | 'cursor';

export interface UnifiedLLMConfig {
  backend: LLMBackend;
  provider: string;
  model: string;
  apiKey: string;
  baseUrl?: string;
  cursorApiKey?: string;
  cursorModel?: string;
  cursorTimeoutMs?: number;
  cursorRuntime?: 'local' | 'cloud';
}

export interface LLMCompleteResult {
  raw: string;
  promptTokens: number;
  completionTokens: number;
  backend: LLMBackend;
  agentId?: string;
  runId?: string;
}

export interface CursorSessionStore {
  getAgentId(): string | null;
  setAgentId(id: string): void;
  clearAgentId(): void;
}

/** @deprecated use UnifiedLLMConfig with backend: 'chat' */
export interface LLMConfig {
  provider: string;
  model: string;
  apiKey: string;
  baseUrl: string;
}
