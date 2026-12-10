import { test } from "node:test";
import assert from "node:assert/strict";
import { AcquisitionLedger } from "../src/domain/acquisition.ts";
import { MemoryAcquisitionRepository } from "../src/storage/acquisition.ts";

const TENANT = "tenant_alpha";

test("MT05: snapshot sobrevive a un store en memoria y rehidrata otro ledger", async () => {
  const source = new AcquisitionLedger({ now: () => "2026-12-10T12:00:00.000Z" });
  const captured = source.captureLead({
    tenantId: TENANT,
    source: "agentic_search",
    sourceRef: "batch-1",
    emailRef: "ana@acme.example",
    capturedBy: "user_owner_a",
  });
  source.recordConsent({
    tenantId: TENANT,
    subjectRef: "ana@acme.example",
    channel: "email",
    purpose: "commercial_outreach",
    action: "grant",
    legalBasis: "consent",
    evidenceRef: "consent:form",
  });

  const store = new MemoryAcquisitionRepository();
  await store.save(TENANT, source.snapshot(TENANT));

  const restored = new AcquisitionLedger({ now: () => "2026-12-10T12:05:00.000Z" });
  restored.replaceTenant(TENANT, await store.load(TENANT));

  assert.equal(restored.listLeads(TENANT).length, 1);
  assert.equal(restored.listLeads(TENANT)[0]?.id, captured.lead.id);
  assert.equal(restored.listOpportunities(TENANT)[0]?.stage, "captured");
  assert.equal(restored.hasActiveOutreachConsent(TENANT, "ana@acme.example", "email"), true);
  assert.equal(restored.listLeads("tenant_other").length, 0);
});

test("MT05: replaceTenant no pisa el otro tenant", async () => {
  const ledger = new AcquisitionLedger();
  ledger.captureLead({
    tenantId: "tenant_beta",
    source: "email",
    sourceRef: "b",
    emailRef: "b@example.com",
    capturedBy: "user_owner_b",
  });
  const store = new MemoryAcquisitionRepository();
  const empty = await store.load("tenant_alpha");
  ledger.replaceTenant("tenant_alpha", empty);
  assert.equal(ledger.listLeads("tenant_beta").length, 1);
  assert.equal(ledger.listLeads("tenant_alpha").length, 0);
});
