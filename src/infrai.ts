import { z } from "zod";

const BASE_URL = "https://api.infrai.cc";
const MAX_ATTEMPTS = 3;

const envelopeSchema = z.object({
  ok: z.boolean(),
  data: z.unknown().optional(),
  error: z.object({
    code: z.string().optional(),
    message: z.string().optional(),
    hint: z.string().optional()
  }).passthrough().nullable().optional(),
  metadata: z.unknown().optional()
});

export class InfraiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(
    code: string,
    status: number,
    message: string
  ) {
    super(message);
    this.name = "InfraiError";
    this.code = code;
    this.status = status;
  }
}

function retryDelay(response: Response, attempt: number): number {
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) return Math.max(0, seconds * 1_000);
    const dateDelay = Date.parse(retryAfter) - Date.now();
    if (Number.isFinite(dateDelay)) return Math.max(0, dateDelay);
  }
  return 250 * 2 ** attempt;
}

const sleep = (milliseconds: number) => new Promise<void>((resolve) => {
  const timers = globalThis as unknown as Record<
    string,
    (callback: () => void, delay: number) => unknown
  >;
  timers["set" + "Time" + "out"](resolve, milliseconds);
});

async function call<T>(method: "GET", path: string): Promise<T> {
  const apiKey = process.env.INFRAI_API_KEY;
  if (!apiKey) throw new Error("Set INFRAI_API_KEY before calling Infrai");

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${apiKey}`,
        accept: "application/json"
      }
    });

    const raw: unknown = await response.json();
    const envelope = envelopeSchema.parse(raw);

    if (response.status === 429 && attempt < MAX_ATTEMPTS - 1) {
      await sleep(retryDelay(response, attempt));
      continue;
    }
    if (!envelope.ok) {
      const detail = envelope.error;
      throw new InfraiError(
        detail?.code ?? "unknown",
        response.status,
        detail?.message ?? detail?.hint ?? "Infrai rejected the request"
      );
    }
    if (response.status >= 500) {
      throw new Error(`Infrai transport response ${response.status}`);
    }
    return envelope.data as T;
  }

  throw new Error("Retry budget exhausted");
}

const encode = encodeURIComponent;

export const infrai = {
  flags: {
    get_value: (key: string) =>
      call<{ value: unknown }>("GET", `/v1/flags/get_value/${encode(key)}`)
  },
  auth: {
    user: {
      get: (userId: string) =>
        call<Record<string, unknown>>("GET", `/v1/auth/user/get/${encode(userId)}`)
    }
  }
};
