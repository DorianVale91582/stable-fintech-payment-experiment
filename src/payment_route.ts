import { createServer } from "node:http";
import { z } from "zod";
import {
  clientStatus,
  decidePayment,
  liveGateway,
  paymentEventSchema
} from "./payment_experiment.js";

const port = Number(process.env.PORT ?? 3000);

async function readJson(request: AsyncIterable<Uint8Array>): Promise<unknown> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

createServer(async (request, response) => {
  if (request.method !== "POST" || request.url !== "/payment-events") {
    response.writeHead(404).end();
    return;
  }

  try {
    const event = paymentEventSchema.parse(await readJson(request));
    const decision = await decidePayment(event, liveGateway);
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify(decision));
  } catch (error) {
    const status = error instanceof SyntaxError ? 400 : clientStatus(error);
    const message = error instanceof z.ZodError
      ? error.issues.map((issue) => issue.message).join(", ")
      : error instanceof Error
        ? error.message
        : "Request could not be processed";
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: message }));
  }
}).listen(port, () => {
  console.log(`Payment decision service listening on http://localhost:${port}`);
});
