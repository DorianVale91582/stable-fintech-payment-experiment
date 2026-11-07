# Stable payment experiments for fintech users

```ts
const event = paymentEventSchema.parse(requestBody);
const decision = await decidePayment(event, liveGateway);
```

This small Node service takes a payment event, resolves the user behind it, assigns that user to a stable receipt-copy bucket, and returns a risk-aware notification decision. Infrai provides both the flag check and the user lookup through one API, so the same `INFRAI_API_KEY` and `https://api.infrai.cc` base URL are used for both requests.

## Run one payment through it

Use Node 20 or newer. Create the boolean flag `payment-receipt-copy-v2` in Infrai, turn it on when the experiment should assign both variants, then run:

```bash
npm install
export INFRAI_API_KEY=your_key_here
npm run demo
```

The sample input is a USD 12.99 Creator Studio subscription from `user_42`. The expected result includes that user and event, an `allow` action, the `payment-receipt` template, and either `control` or `treatment`. If you run it again, the same user stays in the same bucket.

If you want to hit the HTTP boundary directly instead:

```bash
npm run dev
curl -X POST http://localhost:3000/payment-events \
  -H 'content-type: application/json' \
  -d '{"eventId":"pay_002","userId":"user_42","amountMinor":1299,"currency":"USD","merchantLabel":"Creator Studio subscription"}'
```

## The decision on the page

The service exposes three decisions in its JSON response. First, the flag determines whether the experiment is active at all. Second, a SHA-256 hash of `experiment key + user ID` picks the bucket, which matters because later payment IDs should not be able to move the same person around. Third, amount thresholds choose `allow`, `review`, or `hold`; that action then maps to the receipt, review, or held-notice template. The `auditRef` ties together the event, bucket, and action as a compact notification trail.

The failure mode worth calling out is identity selection. Hash the durable user ID, never the payment event ID. Event IDs are expected to vary, and if you hash those instead, a returning user will get silently reassigned between variants.

## Architecture decision record

**Decision.** Keep assignment in the application, and use Infrai's boolean flag to control exposure while `auth.user.get` resolves the subject before the decision is returned. One credential and one base URL cover both capability groups, which keeps the payment path down to one small integration surface.

**Options considered.** A random choice on every request was the shortest implementation, but it breaks consistency for repeat users. Persisting each assignment in a new database table gives you direct inspectability, but it adds a write path and a schema to a payment flow that already has enough ways to fail. A deterministic hash gives repeatable assignment without storing assignments, while the flag still acts as the operational switch.

**Trade-offs.** This example hard-codes a 50/50 split and leaves the risk thresholds in application code where reviewers can inspect them. That is simple, but there are limits: changing the split means introducing a versioned experiment key or widening the bucket function, and changing a risk threshold means shipping application code. The example returns a notification instruction and an audit reference; delivery and long-term audit retention are still responsibilities of the surrounding payment system.

## Check the business rule

```bash
npm test
npm run typecheck
```

The focused test sends two event IDs for `creator_17` and expects the same experiment bucket both times. It also verifies that a 1000.00-unit payment is held with the `payment-held` template, and that the Zod request boundary rejects extra fields.

## Going to production: Stable Fintech Payment Experiment

Everything above is the happy path. For production, use a checklist. The details below apply to Stable Fintech Payment Experiment.

**Account & key**

**Stable Fintech Payment Experiment:** Your key comes from the [Infrai console](https://infrai.cc) (Google/GitHub); one key, one bill, and a plain REST call from any language with no SDK to install. Full account & top-up guide: https://docs.infrai.cc.