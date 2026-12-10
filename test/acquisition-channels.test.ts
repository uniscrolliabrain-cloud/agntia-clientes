import { test } from "node:test";
import assert from "node:assert/strict";
import { AcquisitionChannelPort } from "../src/channels/acquisition.ts";
import { ServiceError } from "../src/lib/errors.ts";
import { createApp } from "../src/app/http.ts";
import { FIXTURE_SECRET, testContext } from "../src/app/context.ts";
import { mintDevToken } from "../src/auth/dev-token.ts";
import { FIXTURE_NOW, TENANT_A, USERS } from "../src/eval/fixtures.ts";

test("MT07: propose de email no incrementa sends y exige consent", () => {
  const port = new AcquisitionChannelPort({ now: () => "2026-12-10T12:00:00.000Z" });
  assert.throws(
    () =>
      port.propose({
        tenantId: "tenant_alpha",
        channel: "email",
        subjectRef: "ana@acme.example",
        templateRef: "tpl_intro_value",
        hasConsent: false,
        actorId: "user_owner_a",
      }),
    (error: unknown) => error instanceof ServiceError && error.status === 403,
  );
  const proposal = port.propose({
    tenantId: "tenant_alpha",
    channel: "whatsapp",
    subjectRef: "+34900111222",
    templateRef: "tpl_wa_intro",
    hasConsent: true,
    actorId: "user_owner_a",
  });
  assert.equal(proposal.effect, "none");
  assert.equal(proposal.requiresApproval, true);
  assert.equal(proposal.status, "proposed");
  assert.equal(port.sends, 0);
  assert.throws(() => port.dispatch(), (error: unknown) => error instanceof ServiceError && error.status === 403);
  assert.equal(port.sends, 0);
});

test("MT07: linkedin propose-only y aislado por tenant", () => {
  const port = new AcquisitionChannelPort();
  port.propose({
    tenantId: "tenant_alpha",
    channel: "linkedin",
    subjectRef: "linkedin.com/in/ana",
    templateRef: "tpl_linkedin_nudge",
    hasConsent: true,
    actorId: "user_owner_a",
  });
  assert.equal(port.list("tenant_alpha").length, 1);
  assert.equal(port.list("tenant_beta").length, 0);
  assert.equal(port.sends, 0);
});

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

test("MT07: la API propone canal sin envío y bloquea sin consent", async () => {
  const ctx = testContext();
  const app = createApp(ctx);
  const auth = token(USERS.ownerA, TENANT_A);
  const headers = { authorization: `Bearer ${auth}`, "content-type": "application/json" };

  const blocked = await app.fetch(
    new Request("http://localhost/v1/clientes/channel-proposals", {
      method: "POST",
      headers,
      body: JSON.stringify({
        channel: "email",
        subjectRef: "ana@acme.example",
        templateRef: "tpl_intro_value",
      }),
    }),
  );
  assert.equal(blocked.status, 403);

  await app.fetch(
    new Request("http://localhost/v1/clientes/outreach-consents", {
      method: "POST",
      headers,
      body: JSON.stringify({
        subjectRef: "ana@acme.example",
        channel: "email",
        action: "grant",
        legalBasis: "consent",
        evidenceRef: "ev-mt07",
      }),
    }),
  );
  const proposed = await app.fetch(
    new Request("http://localhost/v1/clientes/channel-proposals", {
      method: "POST",
      headers,
      body: JSON.stringify({
        channel: "email",
        subjectRef: "ana@acme.example",
        templateRef: "tpl_intro_value",
      }),
    }),
  );
  assert.equal(proposed.status, 201);
  const body = (await proposed.json()) as { effect: string; sends: number; proposal: { status: string } };
  assert.equal(body.effect, "none");
  assert.equal(body.sends, 0);
  assert.equal(body.proposal.status, "proposed");
  assert.equal(ctx.acquisitionChannels.sends, 0);
});
