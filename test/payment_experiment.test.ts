import assert from "node:assert/strict";
import test from "node:test";
import {
  decidePayment,
  paymentEventSchema,
  type ExperimentGateway
} from "../src/payment_experiment.js";

const gateway: ExperimentGateway = {
  async resolveUser() {},
  async experimentEnabled() { return true; }
};

test("the same user keeps one bucket across separate payment events", async () => {
  const first = paymentEventSchema.parse({
    eventId: "pay_a",
    userId: "creator_17",
    amountMinor: 1800,
    currency: "usd",
    merchantLabel: "Video membership"
  });
  const second = { ...first, eventId: "pay_b", amountMinor: 3200 };

  const firstDecision = await decidePayment(first, gateway);
  const secondDecision = await decidePayment(second, gateway);

  assert.equal(firstDecision.experiment.bucket, secondDecision.experiment.bucket);
  assert.equal(firstDecision.action, "allow");
  assert.match(firstDecision.notification.auditRef, /^pay_a:(control|treatment):allow$/);
});

test("a large payment is held and receives the held notification", async () => {
  const event = paymentEventSchema.parse({
    eventId: "pay_high_value",
    userId: "creator_18",
    amountMinor: 100_000,
    currency: "eur",
    merchantLabel: "Licensing payout"
  });

  const decision = await decidePayment(event, gateway);

  assert.equal(decision.action, "hold");
  assert.equal(decision.notification.template, "payment-held");
});

test("request validation rejects unknown payment fields", () => {
  assert.throws(() => paymentEventSchema.parse({
    eventId: "pay_extra",
    userId: "creator_19",
    amountMinor: 500,
    currency: "usd",
    merchantLabel: "Tip",
    unexpected: true
  }));
});
