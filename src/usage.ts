// Normalize token usage from provider response shapes into one record.
// cacheWrite/cacheRead are separate counts (not included in inputTokens).

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
}

interface AnthropicUsageShape {
  input_tokens?: number;
  output_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
}

interface OpenAIUsageShape {
  prompt_tokens?: number;
  completion_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function fromAnthropic(u: unknown): Usage | null {
  if (!isObject(u)) return null;
  const s = u as AnthropicUsageShape;
  if (
    s.input_tokens === undefined &&
    s.output_tokens === undefined &&
    s.cache_creation_input_tokens === undefined &&
    s.cache_read_input_tokens === undefined
  )
    return null;
  return {
    inputTokens: s.input_tokens ?? 0,
    outputTokens: s.output_tokens ?? 0,
    cacheWriteTokens: s.cache_creation_input_tokens ?? 0,
    cacheReadTokens: s.cache_read_input_tokens ?? 0,
  };
}

function fromOpenAI(u: unknown): Usage | null {
  if (!isObject(u)) return null;
  const s = u as OpenAIUsageShape;
  if (
    s.prompt_tokens === undefined &&
    s.completion_tokens === undefined &&
    s.prompt_tokens_details === undefined
  )
    return null;
  return {
    inputTokens: (s.prompt_tokens ?? 0) - (s.prompt_tokens_details?.cached_tokens ?? 0),
    outputTokens: s.completion_tokens ?? 0,
    cacheWriteTokens: 0,
    cacheReadTokens: s.prompt_tokens_details?.cached_tokens ?? 0,
  };
}

export function extractUsage(provider: string, response: unknown): Usage | null {
  if (!isObject(response)) return null;
  if (provider === "anthropic") return fromAnthropic(response.usage);
  if (provider === "openai") return fromOpenAI(response.usage);
  return fromOpenAI(response.usage) ?? fromAnthropic(response.usage);
}
