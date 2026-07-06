import type { ChatMessage } from '../../normalize-messages.js';
import type { CursorSessionStore, LLMCompleteResult, UnifiedLLMConfig } from '../../types.js';
import { buildCursorPrompt } from './prompt-from-messages.js';
import {
  createAgent,
  createRun,
  fetchRunUsage,
  isAgentBusyError,
  pollRunUntilDone,
} from './rest-client.js';

const DEFAULT_TIMEOUT_MS = 90_000;
const AGENT_BUSY_RETRY_MS = 2000;

export async function completeViaCursorRest(
  config: UnifiedLLMConfig,
  messages: ChatMessage[],
  sessionStore: CursorSessionStore,
): Promise<LLMCompleteResult> {
  const apiKey = config.cursorApiKey ?? config.apiKey;
  const modelId = config.cursorModel ?? config.model ?? 'composer-2.5';
  const timeoutMs = config.cursorTimeoutMs ?? DEFAULT_TIMEOUT_MS;
  const promptText = buildCursorPrompt(messages);

  const execute = async (): Promise<LLMCompleteResult> => {
    let agentId = sessionStore.getAgentId();
    let runId: string;

    if (!agentId) {
      const created = await createAgent(apiKey, promptText, modelId);
      agentId = created.agentId;
      runId = created.runId;
      sessionStore.setAgentId(agentId);
    } else {
      runId = await createRun(apiKey, agentId, promptText);
    }

    const run = await pollRunUntilDone(apiKey, agentId, runId, timeoutMs);

    if (run.status !== 'FINISHED') {
      throw new Error(`Cursor run ended with status ${run.status}`);
    }

    const usage = await fetchRunUsage(apiKey, agentId, runId);

    return {
      raw: run.result ?? '',
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      backend: 'cursor',
      agentId,
      runId,
    };
  };

  try {
    return await execute();
  } catch (err) {
    if (isAgentBusyError(err)) {
      await sleep(AGENT_BUSY_RETRY_MS);
      return execute();
    }
    throw err;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
