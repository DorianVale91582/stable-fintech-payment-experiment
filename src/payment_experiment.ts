import { createHash } from "node:crypto";
import { z } from "zod";
import { InfraiError, infrai } from "./infrai.js";

export const paymentEventSchema = z.object({
  eventId: z.string().min(1),
  userId: z.string().min(1),
  amountMinor: z.number().int().nonnegative(),
  currency: z.string().length(3).transform((value) => value.toUpperCase()),
  merchantLabel: z.string().min(1).max(120)
}).strict();

export type PaymentEvent = z.infer<typeof paymentEventSchema>;
export type Bucket = "control" | "treatment";
export type RiskAction = "allow" | "review" | "hold";

export interface PaymentDecision {
  eventId: string;
  userId: string;
  experiment: { key: string; bucket: Bucket };
  action: RiskAction;
  notification: {
    template: "payment-receipt" | "payment-review" | "payment-held";
    auditRef: string;
  };
}

export interface ExperimentGateway {
  resolveUser(userId: string): Promise<void>;
  experimentEnabled(key: string): Promise<boolean>;
}

export const EXPERIMENT_KEY = "payment-receipt-copy-v2";

export function stableBucket(userId: string, experimentKey: string): Bucket {
  const digest = createHash("sha256").update(`${experimentKey}:${userId}`).digest();
  return digest.readUInt32BE(0) % 2 === 0 ? "control" : "treatment";
}

function riskAction(amountMinor: number): RiskAction {
  if (amountMinor >= 100_000) return "hold";
  if (amountMinor >= 25_000) return "review";
  return "allow";
}

export async function decidePayment(
  event: PaymentEvent,
  gateway: ExperimentGateway
): Promise<PaymentDecision> {
  await gateway.resolveUser(event.userId);
  const enabled = await gateway.experimentEnabled(EXPERIMENT_KEY);
  const action = riskAction(event.amountMinor);
  const bucket = enabled ? stableBucket(event.userId, EXPERIMENT_KEY) : "control";
  const template = action === "hold"
    ? "payment-held"
    : action === "review"
      ? "payment-review"
      : "payment-receipt";

  return {
    eventId: event.eventId,
    userId: event.userId,
    experiment: { key: EXPERIMENT_KEY, bucket },
    action,
    notification: {
      template,
      auditRef: `${event.eventId}:${bucket}:${action}`
    }
  };
}

export const liveGateway: ExperimentGateway = {
  async resolveUser(userId) {
    await infrai.auth.user.get(userId);
  },
  async experimentEnabled(key) {
    const flag = await infrai.flags.get_value(key);
    return flag.value === true;
  }
};

export function clientStatus(error: unknown): number {
  if (error instanceof z.ZodError) return 400;
  if (error instanceof InfraiError && error.status >= 400 && error.status < 500) {
    return error.status;
  }
  return 500;
}
