import { decidePayment, liveGateway, paymentEventSchema } from "./payment_experiment.js";

const event = paymentEventSchema.parse({
  eventId: "pay_2026_09_21_001",
  userId: "user_42",
  amountMinor: 1299,
  currency: "usd",
  merchantLabel: "Creator Studio subscription"
});

console.log(JSON.stringify(await decidePayment(event, liveGateway), null, 2));
