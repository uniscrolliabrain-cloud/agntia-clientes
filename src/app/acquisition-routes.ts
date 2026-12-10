import type { Hono } from "hono";
import { z } from "zod";
import type { AppContext } from "./context.ts";
import type { AuthContext } from "./http.ts";
import { requireCapability } from "../auth/principal.ts";
import { notFound } from "../lib/errors.ts";
import type { LeadSource, OpportunityStage, OutreachChannel } from "../domain/acquisition.ts";
import type { AcquisitionChannel } from "../channels/acquisition.ts";

/**
 * Rutas de captación comercial (extensión free-audit).
 * Montadas bajo /v1/clientes/* con el mismo middleware de JWT/tenant.
 */
const CaptureBody = z
  .object({
    source: z.enum([
      "linkedin",
      "email",
      "whatsapp",
      "web_form",
      "referral",
      "import",
      "manual",
      "agentic_search",
    ]),
    sourceRef: z.string().min(1).max(500),
    organizationName: z.string().max(300).nullable().optional(),
    contactName: z.string().max(300).nullable().optional(),
    emailRef: z.string().max(400).nullable().optional(),
    phoneRef: z.string().max(80).nullable().optional(),
    linkedinRef: z.string().max(400).nullable().optional(),
    domainRef: z.string().max(300).nullable().optional(),
    notesRef: z.string().max(500).nullable().optional(),
  })
  .strict();

const StageBody = z
  .object({
    to: z.enum([
      "captured",
      "qualified",
      "audit_offered",
      "audit_scheduled",
      "audit_done",
      "proposal_sent",
      "negotiation",
      "won",
      "lost",
      "nurture",
    ]),
    expectedVersion: z.number().int().nonnegative(),
  })
  .strict();

const ConsentBody = z
  .object({
    subjectRef: z.string().min(1).max(400),
    channel: z.enum(["email", "whatsapp", "linkedin", "web"]),
    purpose: z.string().min(1).max(120).default("commercial_outreach"),
    action: z.enum(["grant", "withdraw", "soft_opt_in", "legitimate_interest_recorded"]),
    legalBasis: z.enum(["consent", "legitimate_interest", "contract"]),
    evidenceRef: z.string().max(400).nullable().optional(),
    version: z.string().max(60).optional(),
  })
  .strict();

const EnrollBody = z
  .object({
    opportunityId: z.string().min(3).max(200),
    subjectRef: z.string().min(1).max(400),
    sequenceKey: z.string().max(120).optional(),
  })
  .strict();

const OfferBody = z
  .object({
    opportunityId: z.string().min(3).max(200),
    kind: z.enum(["free_audit", "vertical_service"]),
    title: z.string().min(1).max(300),
    vertical: z.string().min(1).max(120),
    summaryRef: z.string().min(1).max(400),
  })
  .strict();


async function ensureHydrated(ctx: AppContext, tenantId: string): Promise<void> {
  if (!ctx.acquisitionStore || ctx.acquisitionHydrated.has(tenantId)) return;
  const snapshot = await ctx.acquisitionStore.load(tenantId);
  ctx.acquisition.replaceTenant(tenantId, snapshot);
  ctx.acquisitionHydrated.add(tenantId);
}

async function withAcquisition<T>(ctx: AppContext, tenantId: string, mutate: () => T): Promise<T> {
  await ensureHydrated(ctx, tenantId);
  const result = mutate();
  if (ctx.acquisitionStore) {
    await ctx.acquisitionStore.save(tenantId, ctx.acquisition.snapshot(tenantId));
  }
  return result;
}

async function readAcquisition<T>(ctx: AppContext, tenantId: string, read: () => T): Promise<T> {
  await ensureHydrated(ctx, tenantId);
  return read();
}

export function mountAcquisitionRoutes(app: Hono<AuthContext>, ctx: AppContext): void {
  app.post("/v1/clientes/leads", async (c) => {
    const actor = c.get("actor");
    requireCapability(actor, "leads.capture");
    const body = CaptureBody.parse(await c.req.json());
    const result = await withAcquisition(ctx, actor.tenantId, () => ctx.acquisition.captureLead({
      tenantId: actor.tenantId,
      source: body.source as LeadSource,
      sourceRef: body.sourceRef,
      organizationName: body.organizationName ?? null,
      contactName: body.contactName ?? null,
      emailRef: body.emailRef ?? null,
      phoneRef: body.phoneRef ?? null,
      linkedinRef: body.linkedinRef ?? null,
      domainRef: body.domainRef ?? null,
      notesRef: body.notesRef ?? null,
      capturedBy: actor.id,
    }));
    if (result.created) {
      ctx.acquisitionEvents.publish({
        type: "clientes.lead.captured",
        tenantId: actor.tenantId,
        actorRef: actor.id,
        refs: { leadId: result.lead.id, opportunityId: result.opportunity.id, source: result.lead.source },
      });
    }
    return c.json(
      {
        lead: result.lead,
        opportunity: result.opportunity,
        created: result.created,
        effect: "none",
        note: "Captura local; no envía mensajes",
      },
      result.created ? 201 : 200,
    );
  });

  app.get("/v1/clientes/leads", async (c) => {
    const actor = c.get("actor");
    requireCapability(actor, "leads.read");
    const items = await readAcquisition(ctx, actor.tenantId, () => ctx.acquisition.listLeads(actor.tenantId));
    return c.json({ items, denominator: items.length });
  });

  app.get("/v1/clientes/leads/:id", async (c) => {
    const actor = c.get("actor");
    requireCapability(actor, "leads.read");
    const lead = await readAcquisition(ctx, actor.tenantId, () => ctx.acquisition.requireLead(actor.tenantId, c.req.param("id")));
    return c.json({ lead });
  });

  app.get("/v1/clientes/opportunities", async (c) => {
    const actor = c.get("actor");
    requireCapability(actor, "leads.read");
    const items = await readAcquisition(ctx, actor.tenantId, () => ctx.acquisition.listOpportunities(actor.tenantId));
    return c.json({ items, denominator: items.length });
  });

  app.post("/v1/clientes/opportunities/:id/transitions", async (c) => {
    const actor = c.get("actor");
    requireCapability(actor, "leads.stage");
    const body = StageBody.parse(await c.req.json());
    const opportunity = await withAcquisition(ctx, actor.tenantId, () => ctx.acquisition.transitionStage({
      tenantId: actor.tenantId,
      opportunityId: c.req.param("id"),
      to: body.to as OpportunityStage,
      expectedVersion: body.expectedVersion,
      actorId: actor.id,
    }));
    ctx.acquisitionEvents.publish({
      type: "clientes.opportunity.stage_changed",
      tenantId: actor.tenantId,
      actorRef: actor.id,
      refs: { opportunityId: opportunity.id, stage: opportunity.stage, version: `ver_${opportunity.version}` },
    });
    return c.json({ opportunity, effect: "none" });
  });

  app.post("/v1/clientes/outreach-consents", async (c) => {
    const actor = c.get("actor");
    requireCapability(actor, "leads.consent");
    const body = ConsentBody.parse(await c.req.json());
    const consent = await withAcquisition(ctx, actor.tenantId, () => ctx.acquisition.recordConsent({
      tenantId: actor.tenantId,
      subjectRef: body.subjectRef,
      channel: body.channel as OutreachChannel,
      purpose: body.purpose,
      action: body.action,
      legalBasis: body.legalBasis,
      evidenceRef: body.evidenceRef ?? null,
      version: body.version,
    }));
    ctx.acquisitionEvents.publish({
      type: "clientes.consent.recorded",
      tenantId: actor.tenantId,
      actorRef: actor.id,
      refs: { consentId: consent.id, channel: consent.channel, action: consent.action },
    });
    return c.json({ consent, effect: "none" }, 201);
  });

  app.post("/v1/clientes/sequences/enrollments", async (c) => {
    const actor = c.get("actor");
    requireCapability(actor, "leads.sequence");
    const body = EnrollBody.parse(await c.req.json());
    const enrollment = await withAcquisition(ctx, actor.tenantId, () => ctx.acquisition.enrollSequence({
      tenantId: actor.tenantId,
      opportunityId: body.opportunityId,
      subjectRef: body.subjectRef,
      sequenceKey: body.sequenceKey,
    }));
    return c.json({ enrollment, effect: "none", note: "Enroll no envía; steps requieren approval" }, 201);
  });

  app.post("/v1/clientes/sequences/enrollments/:id/advance", async (c) => {
    const actor = c.get("actor");
    requireCapability(actor, "leads.sequence");
    const advanced = await withAcquisition(ctx, actor.tenantId, () => ctx.acquisition.advanceSequence({
      tenantId: actor.tenantId,
      enrollmentId: c.req.param("id"),
      actorId: actor.id,
    }));
    ctx.acquisitionEvents.publish({
      type: "clientes.sequence.advanced",
      tenantId: actor.tenantId,
      actorRef: actor.id,
      refs: {
        enrollmentId: advanced.enrollment.id,
        step: `step_${advanced.receipt.stepOrder}`,
        channel: advanced.receipt.channel,
      },
    });
    return c.json({ enrollment: advanced.enrollment, receipt: advanced.receipt, effect: "none" });
  });

  app.post("/v1/clientes/offers", async (c) => {
    const actor = c.get("actor");
    requireCapability(actor, "leads.offer");
    const body = OfferBody.parse(await c.req.json());
    const offer = await withAcquisition(ctx, actor.tenantId, () => ctx.acquisition.createOffer({
      tenantId: actor.tenantId,
      opportunityId: body.opportunityId,
      kind: body.kind,
      title: body.title,
      vertical: body.vertical,
      summaryRef: body.summaryRef,
    }));
    return c.json({ offer, effect: "none" }, 201);
  });

  app.post("/v1/clientes/offers/:id/propose", async (c) => {
    const actor = c.get("actor");
    requireCapability(actor, "leads.offer");
    const offer = await withAcquisition(ctx, actor.tenantId, () => ctx.acquisition.proposeOffer({
      tenantId: actor.tenantId,
      offerId: c.req.param("id"),
      actorId: actor.id,
    }));
    ctx.acquisitionEvents.publish({
      type: "clientes.offer.proposed",
      tenantId: actor.tenantId,
      actorRef: actor.id,
      refs: { offerId: offer.id, opportunityId: offer.opportunityId, kind: offer.kind },
    });
    return c.json({
      offer,
      effect: "none",
      note: "Propuesta registrada; el envío real exige approval del padre",
    });
  });

  app.get("/v1/clientes/offers", async (c) => {
    const actor = c.get("actor");
    requireCapability(actor, "leads.read");
    const items = await readAcquisition(ctx, actor.tenantId, () => ctx.acquisition.listOffers(actor.tenantId));
    return c.json({ items, denominator: items.length });
  });


  const ProposeChannelBody = z
    .object({
      channel: z.enum(["email", "whatsapp", "linkedin"]),
      subjectRef: z.string().min(1).max(400),
      templateRef: z.string().min(1).max(200),
      opportunityId: z.string().max(200).nullable().optional(),
      enrollmentId: z.string().max(200).nullable().optional(),
      stepOrder: z.number().int().positive().nullable().optional(),
    })
    .strict();

  app.post("/v1/clientes/channel-proposals", async (c) => {
    const actor = c.get("actor");
    requireCapability(actor, "leads.sequence");
    const body = ProposeChannelBody.parse(await c.req.json());
    const hasConsent = await readAcquisition(ctx, actor.tenantId, () =>
      ctx.acquisition.hasActiveOutreachConsent(actor.tenantId, body.subjectRef, body.channel as OutreachChannel),
    );
    const proposal = ctx.acquisitionChannels.propose({
      tenantId: actor.tenantId,
      channel: body.channel as AcquisitionChannel,
      subjectRef: body.subjectRef,
      templateRef: body.templateRef,
      opportunityId: body.opportunityId ?? null,
      enrollmentId: body.enrollmentId ?? null,
      stepOrder: body.stepOrder ?? null,
      hasConsent,
      actorId: actor.id,
    });
    ctx.acquisitionEvents.publish({
      type: "clientes.channel.proposed",
      tenantId: actor.tenantId,
      actorRef: actor.id,
      refs: { proposalId: proposal.id, channel: proposal.channel },
    });
    return c.json({ proposal, effect: "none", sends: ctx.acquisitionChannels.sends }, 201);
  });

  // 404 explícito si se pide un lead de otro tenant vía id inventado: el ledger ya lanza notFound.
  app.get("/v1/clientes/opportunities/:id", async (c) => {
    const actor = c.get("actor");
    requireCapability(actor, "leads.read");
    try {
      const opportunity = await readAcquisition(ctx, actor.tenantId, () => ctx.acquisition.requireOpportunity(actor.tenantId, c.req.param("id")));
      return c.json({ opportunity });
    } catch {
      throw notFound();
    }
  });
}
