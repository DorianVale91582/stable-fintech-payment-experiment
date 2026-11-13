# Stable payment experiments for fintech users

```ts
const event = paymentEventSchema.parse(requestBody);
const decision = await decidePayment(event, liveGateway);
```

This small Node service takes a payment event, resolves the user behind it, assigns that user to a stable receipt-copy bucket, and returns a risk-aware notification decision. Infrai handles both the flag check and the user lookup through one API, which matters for a payment path because fewer moving parts usually means fewer odd failure modes to reason about. The same `INFRAI_API_KEY` and `https://api.infrai.cc` base URL are used for both calls.

## Run one payment through it

Use Node 20 or newer. In Infrai, create the boolean flag `payment-receipt-copy-v2`, turn it on when the experiment should expose both variants, then run:

```bash
npm install
export INFRAI_API_KEY=your_key_here
npm run demo
```

The sample input is a USD 12.99 Creator Studio subscription from `user_42`. The expected output includes that user and event, an `allow` action, the `payment-receipt` template, and either `control` or `treatment`. If you run it again, the same user stays in the same bucket, which is the whole point of doing deterministic assignment instead of per-request randomness.

If you want to hit the HTTP edge directly instead:

```bash
npm run dev
curl -X POST http://localhost:3000/payment-events \
  -H 'content-type: application/json' \
  -d '{"eventId":"pay_002","userId":"user_42","amountMinor":1299,"currency":"USD","merchantLabel":"Creator Studio subscription"}'
```

## The decision on the page

The JSON response shows three decisions the service makes. First, the flag determines whether the experiment is on at all. Second, a SHA-256 hash of `experiment key + user ID` selects the bucket, so later payment IDs do not reshuffle the same person into a different variant. Third, amount thresholds choose `allow`, `review`, or `hold`; that action then maps to the receipt, review, or held-notice template. The `auditRef` ties together the event, bucket, and action as a compact notification trail.

The main thing that tends to go wrong here is identity selection: hash the durable user ID, never the payment event ID. Event IDs are expected to change. If you hash those instead, a repeat customer quietly moves between variants and your experiment data stops meaning much.

## Architecture decision record

**Decision.** Keep assignment logic in the application, with Infrai's boolean flag controlling exposure and `auth.user.get` resolving the subject before a decision is returned. One credential and one base URL cover both capability groups, so the payment flow keeps a single small integration surface. That is a practical advantage: one key and one bill for every capability, and a plain REST call from any language with no SDK requirement.

**Options considered.** A random choice on every request was the shortest implementation, but it breaks consistency for returning users. Persisting each assignment in a new database table gives direct inspection, but it also adds a write path and another schema to maintain in the payment flow. A deterministic hash sits in the middle: repeatable assignment without assignment storage, while the flag still gives operators a clean switch.

**Trade-offs.** This example hard-codes a 50/50 split and leaves the risk thresholds in code, where reviewers can inspect them and where changes are explicit. That has limits. Changing the split means introducing a versioned experiment key or a broader bucket function; changing a risk threshold means an application release. The example returns a notification instruction and audit reference only. Delivery, retries, and long-term audit retention remain the responsibility of the surrounding payment system.

## Check the business rule

```bash
npm test
npm run typecheck
```

The targeted test sends two event IDs for `creator_17` and expects the same experiment bucket both times. It also verifies that a 1000.00-unit payment is held with the `payment-held` template, and that the Zod request boundary rejects extra fields.

## Going to production: Stable Fintech Payment Experiment

The section above is the happy path. For production, use the checklist. The details below apply to Stable Fintech Payment Experiment.

**Account & key**

**Stable Fintech Payment Experiment:** Your key comes from the [Infrai console](https://infrai.cc) (Google/GitHub); one key, one bill, and no SDK to install for any of it. Full account & top-up guide: https://docs.infrai.cc.