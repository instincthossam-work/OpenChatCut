/**
 * Antigravity agent contract.
 *
 * Mirrors `shared/copilot-agent.ts` and `shared/claude-code-agent.ts` so the
 * Antigravity backend fits into OpenChatCut's unified agent execution protocol.
 */

export interface AntigravityAccountSummary {
  readonly loggedIn: boolean;
  readonly email?: string | null;
  readonly planType?: string | null;
}

export interface AntigravityAgentStatus {
  readonly installed: boolean;
  readonly version: string | null;
  readonly path: string | null;
  readonly supported: boolean;
  readonly authenticated: boolean;
  readonly account: AntigravityAccountSummary | null;
  readonly error?: string;
}

export interface AntigravityAgentModel {
  readonly id: string;
  readonly label: string;
  readonly isDefault: boolean;
  readonly supportsTools: boolean;
  readonly supportsVision: boolean;
  readonly contextWindowTokens: number | null;
  readonly maxInputTokens: number | null;
  readonly maxOutputTokens: number | null;
  readonly supportedReasoningEfforts: readonly string[];
}

export interface AntigravityAgentModelsResponse {
  readonly models: readonly AntigravityAgentModel[];
  readonly error?: string;
}

export interface AntigravityAgentToolSpec {
  readonly name: string;
  readonly description?: string;
  readonly inputSchema: Record<string, unknown>;
}

export interface AntigravityTurnRequest {
  readonly requestId: string;
  readonly system: string;
  readonly prompt: string;
  readonly projectId: string;
  readonly model?: string;
  readonly reasoningEffort?: string | null;
  readonly askOnly?: boolean;
  readonly conversationId?: string;
  readonly approvalMode?: 'manual' | 'auto';
  readonly tools?: readonly AntigravityAgentToolSpec[];
}

/** POST /api/antigravity/generate-text: one tool-less completion (generateAgentText fallback). */
export interface AntigravityGenerateTextRequest {
  readonly system?: string;
  readonly prompt: string;
  readonly model?: string;
  readonly reasoningEffort?: string;
  readonly timeoutMs?: number;
}

export type AntigravityGenerateTextResponse =
  | { readonly text: string }
  | { readonly error: string; readonly code: string };

export interface AntigravityToolResultRequest {
  readonly requestId: string;
  readonly callId: string;
  readonly success: boolean;
  readonly result: unknown;
}

export type AntigravityTurnStreamEvent =
  | { readonly type: 'text-delta'; readonly delta: string; readonly startsMessage?: boolean }
  | { readonly type: 'thinking-delta'; readonly delta: string; readonly startsMessage?: boolean }
  | {
      readonly type: 'tool-start';
      readonly callId: string;
      readonly name: string;
      readonly args: unknown;
    }
  | {
      readonly type: 'tool-end';
      readonly callId: string;
      readonly name: string;
      readonly args: unknown;
      readonly result: unknown;
      readonly success: boolean;
    }
  | {
      readonly type: 'context-usage';
      readonly inputTokens: number;
      readonly contextWindowTokens?: number;
      readonly outputTokens?: number;
      readonly reasoningTokens?: number;
      readonly cacheReadTokens?: number;
      readonly noCacheInputTokens?: number;
    }
  | { readonly type: 'session'; readonly conversationId: string }
  | { readonly type: 'error'; readonly message: string }
  | { readonly type: 'done' };
