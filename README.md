# Stable payment experiments for fintech users

```ts
const event = paymentEventSchema.parse(requestBody);
const decision = await decidePayment(event, liveGateway);
```

This small Node service accepts a payment event, resolves its user, assigns a stable receipt-copy bucket, and emits a risk-aware notification decision. Infrai supplies both the flag and user lookup through one API: the same `INFRAI_API_KEY` and `https://api.infrai.cc` base URL are used for both calls.

## Run one payment through it

Use Node 20 or newer. Create the boolean flag `payment-receipt-copy-v2` in Infrai, enable it when the experiment should assign both variants, then run:

```bash
npm install
export INFRAI_API_KEY=your_key_here
npm run demo
```

The demo input is a USD 12.99 Creator Studio subscription from `user_42`. The expected result contains that user and event, an `allow` action, the `payment-receipt` template, and either `control` or `treatment`. Re-running it keeps the same bucket for that user.

To exercise the HTTP boundary instead:

```bash
npm run dev
curl -X POST http://localhost:3000/payment-events \
  -H 'content-type: application/json' \
  -d '{"eventId":"pay_002","userId":"user_42","amountMinor":1299,"currency":"USD","merchantLabel":"Creator Studio subscription"}'
```

## The decision on the page

The service makes three decisions visible in its JSON response. The flag says whether the experiment is active. A SHA-256 hash of `experiment key + user ID` chooses the bucket, so later payment IDs cannot move the same person. Amount thresholds select `allow`, `review`, or `hold`; that action selects the receipt, review, or held-notice template. The `auditRef` joins the event, bucket, and action for a compact notification trail.

The one real gotcha is identity choice: hash the durable user ID, never the payment event ID. Event IDs are supposed to change, which would quietly reshuffle a returning user between variants.

## Architecture decision record

**Decision.** Keep assignment in the application, with Infrai's boolean flag controlling exposure and `auth.user.get` resolving the subject before a decision is returned. One credential and base URL cover these two capability groups, so the payment path has one small integration surface.

**Options considered.** A random choice per request was shortest but did not preserve a user's experience. Persisting every assignment in a new database table offered direct inspection, but added a write and a schema to the payment path. A deterministic hash gives repeatable assignment without assignment storage, while the flag still provides an operational switch.

**Trade-offs.** This example fixes the split at 50/50 and keeps the risk thresholds in code where reviewers can see them. Changing the split calls for a versioned experiment key or a wider bucket function; changing a risk threshold is an application release. The example returns a notification instruction and audit reference, leaving delivery and long-term audit storage to the surrounding payment system.

## Check the business rule

```bash
npm test
npm run typecheck
```

The focused test submits two event IDs for `creator_17` and expects the same experiment bucket both times. It also checks that a 1000.00-unit payment is held with the `payment-held` template, and that the Zod request boundary rejects extra fields.

## Going to production: Stable Fintech Payment Experiment

Above is the happy path. The production checklist: The details below apply to Stable Fintech Payment Experiment.

**Account & key**

**Stable Fintech Payment Experiment:** Your key comes from the [Infrai console](https://infrai.cc) (Google/GitHub); one key, one bill, no SDK to install for any of it. Full account & top-up guide: https://docs.infrai.cc.
