export class ChatModelError extends Error {
  status: number;
  visitorMessage: string;

  constructor(status: number, message: string, visitorMessage: string) {
    super(message);
    this.name = "ChatModelError";
    this.status = status;
    this.visitorMessage = visitorMessage;
  }
}

const DEFAULT_MODEL = "@cf/google/gemma-4-26b-a4b-it";
const FAILURE_MESSAGE = "The chat model did not answer. Please try again in a moment.";
const RATE_LIMIT_MESSAGE = "The free daily limit for this demo may be used up. Please try again later.";

function missingSetting(name: string): ChatModelError {
  return new ChatModelError(503, `Missing ${name}`, `Chat model setting ${name} is missing.`);
}

function stripJsonFence(text: string): string {
  let value = text.trim();
  const match = value.match(/^```(?:json)?[ \t]*\r?\n?([\s\S]*?)\r?\n?```$/i);
  if (match) value = match[1].trim();
  return value;
}

export async function askChatModel({
  system,
  messages,
  maxTokens,
  json = false,
}: {
  system: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  maxTokens: number;
  json?: boolean;
}): Promise<string> {
  const key = (process.env.EMPATHIQ_CHAT_KEY ?? "").trim();
  if (!key) throw missingSetting("EMPATHIQ_CHAT_KEY");

  const accountId = (process.env.EMPATHIQ_CHAT_ACCOUNT_ID ?? "").trim();
  if (!accountId) throw missingSetting("EMPATHIQ_CHAT_ACCOUNT_ID");

  const model = (process.env.EMPATHIQ_CHAT_MODEL ?? "").trim() || DEFAULT_MODEL;
  if (!model.startsWith("@cf/")) {
    throw new ChatModelError(503, "Invalid model setting", "Chat model setting EMPATHIQ_CHAT_MODEL is not valid.");
  }

  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/v1/chat/completions`;
  const body: Record<string, unknown> = {
    model,
    messages: [{ role: "system", content: system }, ...messages],
    max_tokens: maxTokens,
    chat_template_kwargs: { enable_thinking: false },
  };
  if (json) body.response_format = { type: "json_object" };

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25000),
    });
  } catch (err) {
    const isTimeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new ChatModelError(502, isTimeout ? "Chat model timeout" : "Chat model request failed", FAILURE_MESSAGE);
  }

  if (!response.ok) {
    if (response.status === 429) {
      throw new ChatModelError(429, "HTTP 429", RATE_LIMIT_MESSAGE);
    }
    throw new ChatModelError(502, `HTTP ${response.status}`, FAILURE_MESSAGE);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ChatModelError(502, "Invalid chat model reply", FAILURE_MESSAGE);
  }

  const content = (payload as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || content.trim() === "") {
    throw new ChatModelError(502, "Empty chat model reply", FAILURE_MESSAGE);
  }

  return json ? stripJsonFence(content) : content.trim();
}
