import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app/http.ts";
import { FIXTURE_SECRET, testContext } from "../src/app/context.ts";
import { mintDevToken } from "../src/auth/dev-token.ts";
import { FIXTURE_NOW, TENANT_A, TENANT_B, USERS } from "../src/eval/fixtures.ts";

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

test("captacion API: sin token 401 en leads", async () => {
  const app = createApp(testContext());
  const response = await call(app, "/v1/clientes/leads");
  assert.equal(response.status, 401);
});

test("captacion API: captura lead y lista aislado por tenant", async () => {
  const app = createApp(testContext());
  const authA = token(USERS.ownerA, TENANT_A);
  const captured = await call(app, "/v1/clientes/leads", {
    method: "POST",
    token: authA,
    body: {
      source: "agentic_search",
      sourceRef: "batch-2026-12-10",
      organizationName: "Acme Demo SL",
      contactName: "Ana Demo",
      emailRef: "ana@acme.example",
      linkedinRef: "linkedin.com/in/ana-demo",
    },
  });
  assert.equal(captured.status, 201);
  assert.equal(captured.body.created, true);
  assert.equal(captured.body.effect, "none");
  assert.equal(captured.body.opportunity.stage, "captured");
  assert.equal(captured.body.lead.tenantId, TENANT_A);

  const listA = await call(app, "/v1/clientes/leads", { token: authA });
  assert.equal(listA.status, 200);
  assert.equal(listA.body.items.length, 1);

  const authB = token(USERS.ownerB, TENANT_B);
  const listB = await call(app, "/v1/clientes/leads", { token: authB });
  assert.equal(listB.status, 200);
  assert.equal(listB.body.items.length, 0);

  // mismo email en B es lead distinto
  const capturedB = await call(app, "/v1/clientes/leads", {
    method: "POST",
    token: authB,
    body: {
      source: "email",
      sourceRef: "inbound-b",
      emailRef: "ana@acme.example",
    },
  });
  assert.equal(capturedB.status, 201);
  assert.equal(capturedB.body.created, true);
  assert.notEqual(capturedB.body.lead.id, captured.body.lead.id);
});

test("captacion API: transition a audit_offered exige consent; propose no envía", async () => {
  const app = createApp(testContext());
  const auth = token(USERS.ownerA, TENANT_A);
  const captured = await call(app, "/v1/clientes/leads", {
    method: "POST",
    token: auth,
    body: {
      source: "linkedin",
      sourceRef: "li-1",
      emailRef: "lead@example.com",
      contactName: "Lead Demo",
    },
  });
  const opportunityId = captured.body.opportunity.id as string;
  const version = captured.body.opportunity.version as number;

  const illegal = await call(app, `/v1/clientes/opportunities/${opportunityId}/transitions`, {
    method: "POST",
    token: auth,
    body: { to: "won", expectedVersion: version },
  });
  assert.equal(illegal.status, 409);

  const qualified = await call(app, `/v1/clientes/opportunities/${opportunityId}/transitions`, {
    method: "POST",
    token: auth,
    body: { to: "qualified", expectedVersion: version },
  });
  assert.equal(qualified.status, 200);
  assert.equal(qualified.body.opportunity.stage, "qualified");

  const noConsent = await call(app, `/v1/clientes/opportunities/${opportunityId}/transitions`, {
    method: "POST",
    token: auth,
    body: { to: "audit_offered", expectedVersion: qualified.body.opportunity.version },
  });
  assert.equal(noConsent.status, 403);

  const consent = await call(app, "/v1/clientes/outreach-consents", {
    method: "POST",
    token: auth,
    body: {
      subjectRef: "lead@example.com",
      channel: "email",
      purpose: "commercial_outreach",
      action: "grant",
      legalBasis: "consent",
      evidenceRef: "consent:form:2026-12-10",
    },
  });
  assert.equal(consent.status, 201);

  const offered = await call(app, `/v1/clientes/opportunities/${opportunityId}/transitions`, {
    method: "POST",
    token: auth,
    body: { to: "audit_offered", expectedVersion: qualified.body.opportunity.version },
  });
  assert.equal(offered.status, 200);
  assert.equal(offered.body.opportunity.stage, "audit_offered");

  const offer = await call(app, "/v1/clientes/offers", {
    method: "POST",
    token: auth,
    body: {
      opportunityId,
      kind: "free_audit",
      title: "Auditoría gratis IA alto ROI",
      vertical: "atencion-cliente",
      summaryRef: "offer:free-audit:v1",
    },
  });
  assert.equal(offer.status, 201);
  assert.equal(offer.body.effect, "none");

  const proposed = await call(app, `/v1/clientes/offers/${offer.body.offer.id}/propose`, {
    method: "POST",
    token: auth,
  });
  assert.equal(proposed.status, 200);
  assert.equal(proposed.body.effect, "none");
  assert.equal(proposed.body.offer.state, "proposed");
});

test("captacion API: reviewer no puede capturar (capability gate)", async () => {
  const app = createApp(testContext());
  const response = await call(app, "/v1/clientes/leads", {
    method: "POST",
    token: token(USERS.reviewerA, TENANT_A),
    body: {
      source: "manual",
      sourceRef: "reviewer-try",
      emailRef: "x@y.example",
    },
  });
  assert.equal(response.status, 403);
});

test("captacion API: enroll y advance de secuencia free-audit no envian", async () => {
  const app = createApp(testContext());
  const auth = token(USERS.ownerA, TENANT_A);
  const captured = await call(app, "/v1/clientes/leads", {
    method: "POST",
    token: auth,
    body: { source: "whatsapp", sourceRef: "wa-1", emailRef: "seq@example.com", phoneRef: "+34900111222" },
  });
  assert.equal(captured.status, 201);
  const opportunityId = captured.body.opportunity.id as string;
  await call(app, "/v1/clientes/outreach-consents", {
    method: "POST",
    token: auth,
    body: { subjectRef: "seq@example.com", channel: "email", action: "grant", legalBasis: "consent", evidenceRef: "consent:seq" },
  });
  const enrolled = await call(app, "/v1/clientes/sequences/enrollments", {
    method: "POST",
    token: auth,
    body: { opportunityId, subjectRef: "seq@example.com" },
  });
  assert.equal(enrolled.status, 201);
  assert.equal(enrolled.body.effect, "none");
  assert.equal(enrolled.body.enrollment.state, "active");
  const advanced = await call(app, `/v1/clientes/sequences/enrollments/${enrolled.body.enrollment.id}/advance`, {
    method: "POST",
    token: auth,
  });
  assert.equal(advanced.status, 200);
  assert.equal(advanced.body.effect, "none");
  assert.ok(advanced.body.enrollment.currentStep >= 1);
});

test("MT06: withdraw por API bloquea el siguiente advance", async () => {
  const app = createApp(testContext());
  const auth = token(USERS.ownerA, TENANT_A);
  const captured = await call(app, "/v1/clientes/leads", {
    method: "POST",
    token: auth,
    body: { source: "email", sourceRef: "wd", emailRef: "wd@example.com" },
  });
  assert.equal(captured.status, 201);
  await call(app, "/v1/clientes/outreach-consents", {
    method: "POST",
    token: auth,
    body: {
      subjectRef: "wd@example.com",
      channel: "email",
      action: "grant",
      legalBasis: "consent",
      evidenceRef: "ev-wd",
    },
  });
  const enrolled = await call(app, "/v1/clientes/sequences/enrollments", {
    method: "POST",
    token: auth,
    body: { opportunityId: captured.body.opportunity.id, subjectRef: "wd@example.com" },
  });
  assert.equal(enrolled.status, 201);
  await call(app, "/v1/clientes/outreach-consents", {
    method: "POST",
    token: auth,
    body: {
      subjectRef: "wd@example.com",
      channel: "email",
      action: "withdraw",
      legalBasis: "consent",
    },
  });
  const blocked = await call(app, `/v1/clientes/sequences/enrollments/${enrolled.body.enrollment.id}/advance`, {
    method: "POST",
    token: auth,
  });
  assert.equal(blocked.status, 403);
});
