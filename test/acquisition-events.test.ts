import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app/http.ts";
import { FIXTURE_SECRET, testContext } from "../src/app/context.ts";
import { mintDevToken } from "../src/auth/dev-token.ts";
import { FIXTURE_NOW, TENANT_A, TENANT_B, USERS } from "../src/eval/fixtures.ts";
import { toAdtcEvent } from "../src/contracts/adtc.ts";

const ISSUER = "https://fixture.supabase.co/auth/v1";

function token(sub: string, tenantId?: string): string {
  return mintDevToken({
    sub,
    ...(tenantId ? { tenantId } : {}),
    issuer: ISSUER,
    audience: "authenticated",
    secret: FIXTURE_SECRET,
    issuedAtSeconds: Math.floor(Date.parse(FIXTURE_NOW) / 1000),
    expiresInSeconds: 3600,
  });
}

async function call(
  app: ReturnType<typeof createApp>,
  path: string,
  init: { method?: string; token?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (init.token) headers.authorization = `Bearer ${init.token}`;
  const response = await app.fetch(
    new Request(`http://localhost${path}`, {
      method: init.method ?? "GET",
      headers,
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
    }),
  );
  const text = await response.text();
  return { status: response.status, body: text.length ? JSON.parse(text) : {} };
}

test("MT08: captura emite clientes.lead.captured sin PII y lo stagea en el outbox", async () => {
  const ctx = testContext();
  const app = createApp(ctx);
  const auth = token(USERS.ownerA, TENANT_A);
  const captured = await call(app, "/v1/clientes/leads", {
    method: "POST",
    token: auth,
    body: {
      source: "agentic_search",
      sourceRef: "batch-mt08",
      emailRef: "ana@acme.example",
      organizationName: "Acme",
    },
  });
  assert.equal(captured.status, 201);

  const events = ctx.acquisitionEvents.forTenant(TENANT_A);
  assert.equal(events.length, 1);
  assert.equal(events[0]?.type, "clientes.lead.captured");
  assert.equal(events[0]?.refs["leadId"], captured.body.lead.id);
  assert.equal(JSON.stringify(events[0]).includes("ana@acme.example"), false);

  const adtc = toAdtcEvent(events[0]!);
  assert.equal(adtc.eventType, "clientes.lead.captured");
  assert.equal(adtc.source, "agntia-clientes");

  const jobs = ctx.outbox.list(TENANT_A);
  assert.equal(jobs.some((job) => job.kind === "clientes.lead.captured"), true);
  assert.equal(ctx.acquisitionEvents.forTenant(TENANT_B).length, 0);
});

test("MT08: stage, consent y offer propuestos emiten eventos tipados", async () => {
  const ctx = testContext();
  const app = createApp(ctx);
  const auth = token(USERS.ownerA, TENANT_A);
  const captured = await call(app, "/v1/clientes/leads", {
    method: "POST",
    token: auth,
    body: { source: "email", sourceRef: "mt08", emailRef: "lead@example.com" },
  });
  const opportunityId = captured.body.opportunity.id as string;
  await call(app, `/v1/clientes/opportunities/${opportunityId}/transitions`, {
    method: "POST",
    token: auth,
    body: { to: "qualified", expectedVersion: captured.body.opportunity.version },
  });
  await call(app, "/v1/clientes/outreach-consents", {
    method: "POST",
    token: auth,
    body: {
      subjectRef: "lead@example.com",
      channel: "email",
      action: "grant",
      legalBasis: "consent",
      evidenceRef: "ev-mt08",
    },
  });
  const offer = await call(app, "/v1/clientes/offers", {
    method: "POST",
    token: auth,
    body: {
      opportunityId,
      kind: "free_audit",
      title: "Auditoria gratis",
      vertical: "ops",
      summaryRef: "offer:v1",
    },
  });
  await call(app, `/v1/clientes/offers/${offer.body.offer.id}/propose`, { method: "POST", token: auth });

  const types = ctx.acquisitionEvents.forTenant(TENANT_A).map((event) => event.type);
  assert.ok(types.includes("clientes.lead.captured"));
  assert.ok(types.includes("clientes.opportunity.stage_changed"));
  assert.ok(types.includes("clientes.consent.recorded"));
  assert.ok(types.includes("clientes.offer.proposed"));
  for (const event of ctx.acquisitionEvents.forTenant(TENANT_A)) {
    toAdtcEvent(event);
    assert.equal(JSON.stringify(event.refs).includes("@"), false);
  }
});
