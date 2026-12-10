import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AcquisitionLedger,
  canTransitionStage,
  FREE_AUDIT_SEQUENCE_KEY,
  leadDedupeKey,
} from "../src/domain/acquisition.ts";
import { ServiceError } from "../src/lib/errors.ts";

const TENANT_A = "tenant_acme";
const TENANT_B = "tenant_beta";
const ACTOR = "human_owner_a";

test("captacion: captura lead y crea opportunity en captured", () => {
  const ledger = new AcquisitionLedger();
  const { lead, created, opportunity } = ledger.captureLead({
    tenantId: TENANT_A,
    source: "linkedin",
    sourceRef: "linkedin.com/in/ana-demo",
    organizationName: "Acme SL",
    contactName: "Ana Demo",
    emailRef: "ana@acme.example",
    linkedinRef: "linkedin.com/in/ana-demo",
    capturedBy: ACTOR,
  });
  assert.equal(created, true);
  assert.equal(lead.tenantId, TENANT_A);
  assert.equal(opportunity.stage, "captured");
  assert.equal(opportunity.leadId, lead.id);
  assert.equal(lead.opportunityId, opportunity.id);
});

test("captacion: dedupe por email no duplica lead", () => {
  const ledger = new AcquisitionLedger();
  const first = ledger.captureLead({
    tenantId: TENANT_A,
    source: "email",
    sourceRef: "campaign-1",
    emailRef: "ana@acme.example",
    capturedBy: ACTOR,
  });
  const second = ledger.captureLead({
    tenantId: TENANT_A,
    source: "agentic_search",
    sourceRef: "search-batch-9",
    emailRef: "ANA@acme.example",
    capturedBy: ACTOR,
  });
  assert.equal(second.created, false);
  assert.equal(second.lead.id, first.lead.id);
  assert.equal(ledger.listLeads(TENANT_A).length, 1);
});

test("captacion: mismo email en otro tenant es lead distinto", () => {
  const ledger = new AcquisitionLedger();
  ledger.captureLead({
    tenantId: TENANT_A,
    source: "email",
    sourceRef: "a",
    emailRef: "shared@example.com",
    capturedBy: ACTOR,
  });
  ledger.captureLead({
    tenantId: TENANT_B,
    source: "email",
    sourceRef: "b",
    emailRef: "shared@example.com",
    capturedBy: ACTOR,
  });
  assert.equal(ledger.listLeads(TENANT_A).length, 1);
  assert.equal(ledger.listLeads(TENANT_B).length, 1);
  const a = ledger.listLeads(TENANT_A)[0];
  const b = ledger.listLeads(TENANT_B)[0];
  assert.ok(a && b);
  assert.notEqual(a.id, b.id);
});

test("captacion: transición ilegal de stage falla cerrada", () => {
  const ledger = new AcquisitionLedger();
  const { opportunity } = ledger.captureLead({
    tenantId: TENANT_A,
    source: "web_form",
    sourceRef: "form-1",
    emailRef: "x@y.z",
    capturedBy: ACTOR,
  });
  assert.equal(canTransitionStage("captured", "won"), false);
  assert.throws(
    () =>
      ledger.transitionStage({
        tenantId: TENANT_A,
        opportunityId: opportunity.id,
        to: "won",
        expectedVersion: opportunity.version,
        actorId: ACTOR,
      }),
    (error: unknown) => error instanceof ServiceError && error.status === 409,
  );
});

test("captacion: no se ofrece auditoría sin consent de outreach", () => {
  const ledger = new AcquisitionLedger();
  const { opportunity } = ledger.captureLead({
    tenantId: TENANT_A,
    source: "linkedin",
    sourceRef: "li-1",
    emailRef: "lead@acme.example",
    capturedBy: ACTOR,
  });
  const qualified = ledger.transitionStage({
    tenantId: TENANT_A,
    opportunityId: opportunity.id,
    to: "qualified",
    expectedVersion: opportunity.version,
    actorId: ACTOR,
  });
  assert.throws(
    () =>
      ledger.transitionStage({
        tenantId: TENANT_A,
        opportunityId: qualified.id,
        to: "audit_offered",
        expectedVersion: qualified.version,
        actorId: ACTOR,
      }),
    (error: unknown) => error instanceof ServiceError && error.code === "forbidden",
  );
});

test("captacion: motion free-audit con consent → offer → stages", () => {
  const ledger = new AcquisitionLedger();
  const { lead, opportunity } = ledger.captureLead({
    tenantId: TENANT_A,
    source: "agentic_search",
    sourceRef: "batch-42",
    organizationName: "Beta SA",
    emailRef: "ceo@beta.example",
    domainRef: "beta.example",
    capturedBy: ACTOR,
  });

  ledger.recordConsent({
    tenantId: TENANT_A,
    subjectRef: "ceo@beta.example",
    channel: "email",
    purpose: "commercial_outreach",
    action: "grant",
    legalBasis: "consent",
    evidenceRef: "form_optin_2026-12-10",
  });

  const qualified = ledger.transitionStage({
    tenantId: TENANT_A,
    opportunityId: opportunity.id,
    to: "qualified",
    expectedVersion: opportunity.version,
    actorId: ACTOR,
  });

  const offered = ledger.transitionStage({
    tenantId: TENANT_A,
    opportunityId: qualified.id,
    to: "audit_offered",
    expectedVersion: qualified.version,
    actorId: ACTOR,
  });
  assert.equal(offered.stage, "audit_offered");

  const enrollment = ledger.enrollSequence({
    tenantId: TENANT_A,
    opportunityId: offered.id,
    subjectRef: lead.emailRef!,
  });
  assert.equal(enrollment.state, "active");
  assert.equal(enrollment.currentStep, 0);

  const seq = ledger.ensureFreeAuditSequence(TENANT_A);
  assert.equal(seq.key, FREE_AUDIT_SEQUENCE_KEY);

  const step1 = ledger.advanceSequence({
    tenantId: TENANT_A,
    enrollmentId: enrollment.id,
    actorId: ACTOR,
  });
  assert.equal(step1.enrollment.currentStep, 1);
  assert.equal(step1.receipt.effect, "none");
  assert.equal(step1.receipt.requiresApproval, true);
  assert.equal(step1.receipt.channel, "email");

  const offer = ledger.createOffer({
    tenantId: TENANT_A,
    opportunityId: offered.id,
    kind: "free_audit",
    title: "Auditoría operativa IA (gratis)",
    vertical: "operaciones",
    summaryRef: "summary_audit_beta_v1",
  });
  assert.equal(offer.state, "draft");

  const proposed = ledger.proposeOffer({
    tenantId: TENANT_A,
    offerId: offer.id,
    actorId: ACTOR,
  });
  assert.equal(proposed.state, "proposed");
});

test("captacion: withdraw de consent bloquea avance de secuencia", () => {
  const ledger = new AcquisitionLedger();
  const { lead, opportunity } = ledger.captureLead({
    tenantId: TENANT_A,
    source: "email",
    sourceRef: "s1",
    emailRef: "out@example.com",
    capturedBy: ACTOR,
  });
  ledger.recordConsent({
    tenantId: TENANT_A,
    subjectRef: "out@example.com",
    channel: "email",
    purpose: "commercial_outreach",
    action: "grant",
    legalBasis: "consent",
    evidenceRef: "ev1",
  });
  ledger.transitionStage({
    tenantId: TENANT_A,
    opportunityId: opportunity.id,
    to: "qualified",
    expectedVersion: 1,
    actorId: ACTOR,
  });
  const enrollment = ledger.enrollSequence({
    tenantId: TENANT_A,
    opportunityId: opportunity.id,
    subjectRef: lead.emailRef!,
  });
  ledger.recordConsent({
    tenantId: TENANT_A,
    subjectRef: "out@example.com",
    channel: "email",
    purpose: "commercial_outreach",
    action: "withdraw",
    legalBasis: "consent",
  });
  assert.throws(
    () =>
      ledger.advanceSequence({
        tenantId: TENANT_A,
        enrollmentId: enrollment.id,
        actorId: ACTOR,
      }),
    (error: unknown) => error instanceof ServiceError && error.code === "forbidden",
  );
});

test("captacion: versión obsoleta de opportunity produce conflicto", () => {
  const ledger = new AcquisitionLedger();
  const { opportunity } = ledger.captureLead({
    tenantId: TENANT_A,
    source: "manual",
    sourceRef: "m1",
    emailRef: "v@x.z",
    capturedBy: ACTOR,
  });
  assert.throws(
    () =>
      ledger.transitionStage({
        tenantId: TENANT_A,
        opportunityId: opportunity.id,
        to: "qualified",
        expectedVersion: 99,
        actorId: ACTOR,
      }),
    (error: unknown) => error instanceof ServiceError && error.status === 409,
  );
});

test("captacion: leadDedupeKey prioriza email sobre domain", () => {
  const withEmail = leadDedupeKey({
    emailRef: "a@b.c",
    domainRef: "b.c",
    sourceRef: "x",
  });
  const onlyDomain = leadDedupeKey({
    domainRef: "b.c",
    sourceRef: "x",
  });
  assert.notEqual(withEmail, onlyDomain);
});

test("captacion: assertTenantIntegrity no detecta fuga entre tenants", () => {
  const ledger = new AcquisitionLedger();
  ledger.captureLead({
    tenantId: TENANT_A,
    source: "manual",
    sourceRef: "a",
    emailRef: "a@a.a",
    capturedBy: ACTOR,
  });
  ledger.captureLead({
    tenantId: TENANT_B,
    source: "manual",
    sourceRef: "b",
    emailRef: "b@b.b",
    capturedBy: ACTOR,
  });
  assert.doesNotThrow(() => ledger.assertTenantIntegrity());
});

test("MT06: consent de email no autoriza el paso de linkedin", () => {
  const ledger = new AcquisitionLedger();
  const { lead, opportunity } = ledger.captureLead({
    tenantId: TENANT_A,
    source: "linkedin",
    sourceRef: "li-seq",
    emailRef: "mix@example.com",
    capturedBy: ACTOR,
  });
  ledger.recordConsent({
    tenantId: TENANT_A,
    subjectRef: "mix@example.com",
    channel: "email",
    purpose: "commercial_outreach",
    action: "grant",
    legalBasis: "consent",
    evidenceRef: "ev-email",
  });
  const enrollment = ledger.enrollSequence({
    tenantId: TENANT_A,
    opportunityId: opportunity.id,
    subjectRef: lead.emailRef!,
  });
  ledger.advanceSequence({ tenantId: TENANT_A, enrollmentId: enrollment.id, actorId: ACTOR });
  ledger.advanceSequence({ tenantId: TENANT_A, enrollmentId: enrollment.id, actorId: ACTOR });
  assert.throws(
    () => ledger.advanceSequence({ tenantId: TENANT_A, enrollmentId: enrollment.id, actorId: ACTOR }),
    (error: unknown) => error instanceof ServiceError && error.status === 403,
  );
  ledger.recordConsent({
    tenantId: TENANT_A,
    subjectRef: "mix@example.com",
    channel: "linkedin",
    purpose: "commercial_outreach",
    action: "grant",
    legalBasis: "consent",
    evidenceRef: "ev-li",
  });
  const linkedin = ledger.advanceSequence({ tenantId: TENANT_A, enrollmentId: enrollment.id, actorId: ACTOR });
  assert.equal(linkedin.receipt.channel, "linkedin");
  assert.equal(linkedin.receipt.effect, "none");
});

test("MT06: completar la secuencia marca completed y no admite otro paso", () => {
  const ledger = new AcquisitionLedger();
  const { lead, opportunity } = ledger.captureLead({
    tenantId: TENANT_A,
    source: "email",
    sourceRef: "complete",
    emailRef: "done@example.com",
    capturedBy: ACTOR,
  });
  for (const channel of ["email", "linkedin"] as const) {
    ledger.recordConsent({
      tenantId: TENANT_A,
      subjectRef: "done@example.com",
      channel,
      purpose: "commercial_outreach",
      action: "grant",
      legalBasis: "consent",
      evidenceRef: `ev-${channel}`,
    });
  }
  const enrollment = ledger.enrollSequence({
    tenantId: TENANT_A,
    opportunityId: opportunity.id,
    subjectRef: lead.emailRef!,
  });
  let last = enrollment;
  for (let i = 0; i < 4; i++) {
    const advanced = ledger.advanceSequence({ tenantId: TENANT_A, enrollmentId: last.id, actorId: ACTOR });
    last = advanced.enrollment;
    assert.equal(advanced.receipt.effect, "none");
    assert.equal(advanced.receipt.requiresApproval, true);
  }
  assert.equal(last.state, "completed");
  assert.throws(
    () => ledger.advanceSequence({ tenantId: TENANT_A, enrollmentId: last.id, actorId: ACTOR }),
    (error: unknown) => error instanceof ServiceError && error.status === 409,
  );
});

test("MT06: withdraw bloquea un enroll nuevo", () => {
  const ledger = new AcquisitionLedger();
  const { opportunity } = ledger.captureLead({
    tenantId: TENANT_A,
    source: "email",
    sourceRef: "w",
    emailRef: "stop@example.com",
    capturedBy: ACTOR,
  });
  ledger.recordConsent({
    tenantId: TENANT_A,
    subjectRef: "stop@example.com",
    channel: "email",
    purpose: "commercial_outreach",
    action: "grant",
    legalBasis: "consent",
    evidenceRef: "ev",
  });
  ledger.recordConsent({
    tenantId: TENANT_A,
    subjectRef: "stop@example.com",
    channel: "email",
    purpose: "commercial_outreach",
    action: "withdraw",
    legalBasis: "consent",
  });
  assert.throws(
    () =>
      ledger.enrollSequence({
        tenantId: TENANT_A,
        opportunityId: opportunity.id,
        subjectRef: "stop@example.com",
      }),
    (error: unknown) => error instanceof ServiceError && error.status === 403,
  );
});
