/**
 * Captación comercial y motion free-audit (extensión de agntia-clientes).
 *
 * No es atención/CS: es prospección gobernada hacia auditoría gratis + vertical.
 * Reutiliza el léxico del servicio (tenant isolation, fail-closed, consent gate).
 * Ningún envío real: las capacidades de outreach solo proponen; el envío sigue
 * el ledger OutboundIntent + approval del padre cuando exista wiring.
 */
import { conflict, forbidden, invalid, notFound } from "../lib/errors.ts";
import { hashCanonical, opaqueId, operationKey } from "../lib/ids.ts";

export type LeadSource =
  | "linkedin"
  | "email"
  | "whatsapp"
  | "web_form"
  | "referral"
  | "import"
  | "manual"
  | "agentic_search";

export type OpportunityStage =
  | "captured"
  | "qualified"
  | "audit_offered"
  | "audit_scheduled"
  | "audit_done"
  | "proposal_sent"
  | "negotiation"
  | "won"
  | "lost"
  | "nurture";

/** Transiciones permitidas del pipeline free-audit. */
const STAGE_TRANSITIONS: Record<OpportunityStage, readonly OpportunityStage[]> = {
  captured: ["qualified", "lost", "nurture"],
  qualified: ["audit_offered", "lost", "nurture"],
  audit_offered: ["audit_scheduled", "lost", "nurture"],
  audit_scheduled: ["audit_done", "lost", "nurture"],
  audit_done: ["proposal_sent", "lost", "nurture"],
  proposal_sent: ["negotiation", "won", "lost", "nurture"],
  negotiation: ["won", "lost", "nurture"],
  won: [],
  lost: ["nurture", "qualified"],
  nurture: ["qualified", "lost"],
};

export type OutreachChannel = "email" | "whatsapp" | "linkedin" | "web";

export type ConsentAction = "grant" | "withdraw" | "soft_opt_in" | "legitimate_interest_recorded";

export interface Lead {
  readonly id: string;
  readonly tenantId: string;
  readonly source: LeadSource;
  readonly sourceRef: string;
  readonly organizationName: string | null;
  readonly contactName: string | null;
  readonly emailRef: string | null;
  readonly phoneRef: string | null;
  readonly linkedinRef: string | null;
  readonly domainRef: string | null;
  readonly notesRef: string | null;
  readonly capturedBy: string;
  readonly capturedAt: string;
  readonly dedupeKey: string;
  readonly opportunityId: string | null;
}

export interface Opportunity {
  readonly id: string;
  readonly tenantId: string;
  readonly leadId: string;
  readonly stage: OpportunityStage;
  readonly ownerRef: string | null;
  readonly vertical: string | null;
  readonly score: number | null;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface OutreachConsent {
  readonly id: string;
  readonly tenantId: string;
  readonly subjectRef: string;
  readonly channel: OutreachChannel;
  readonly purpose: string;
  readonly action: ConsentAction;
  readonly legalBasis: "consent" | "legitimate_interest" | "contract";
  readonly evidenceRef: string | null;
  readonly occurredAt: string;
  readonly version: string;
}

export interface SequenceDefinition {
  readonly id: string;
  readonly tenantId: string;
  readonly key: string;
  readonly name: string;
  readonly steps: readonly SequenceStep[];
}

export interface SequenceStep {
  readonly order: number;
  readonly channel: OutreachChannel;
  readonly templateRef: string;
  readonly delayHours: number;
  readonly requiresConsent: boolean;
  readonly requiresApproval: boolean;
}

export interface SequenceEnrollment {
  readonly id: string;
  readonly tenantId: string;
  readonly sequenceId: string;
  readonly opportunityId: string;
  readonly subjectRef: string;
  readonly currentStep: number;
  readonly state: "active" | "paused" | "completed" | "cancelled";
  readonly enrolledAt: string;
  readonly updatedAt: string;
}


export interface SequenceStepReceipt {
  readonly enrollmentId: string;
  readonly stepOrder: number;
  readonly channel: OutreachChannel;
  readonly templateRef: string;
  readonly requiresConsent: boolean;
  readonly requiresApproval: true;
  readonly effect: "none";
  readonly contentHash: string;
}

export interface Offer {
  readonly id: string;
  readonly tenantId: string;
  readonly opportunityId: string;
  readonly kind: "free_audit" | "vertical_service";
  readonly title: string;
  readonly vertical: string;
  readonly summaryRef: string;
  readonly state: "draft" | "proposed" | "accepted" | "declined" | "expired";
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CaptureLeadInput {
  tenantId: string;
  source: LeadSource;
  sourceRef: string;
  organizationName?: string | null;
  contactName?: string | null;
  emailRef?: string | null;
  phoneRef?: string | null;
  linkedinRef?: string | null;
  domainRef?: string | null;
  notesRef?: string | null;
  capturedBy: string;
}

function normalizeRef(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim().toLowerCase();
  return trimmed.length === 0 ? null : trimmed;
}

/** Clave de deduplicación estable dentro del tenant. */
export function leadDedupeKey(input: {
  emailRef?: string | null;
  phoneRef?: string | null;
  linkedinRef?: string | null;
  domainRef?: string | null;
  sourceRef: string;
}): string {
  const email = normalizeRef(input.emailRef);
  const phone = normalizeRef(input.phoneRef);
  const linkedin = normalizeRef(input.linkedinRef);
  const domain = normalizeRef(input.domainRef);
  if (email) return operationKey(["email", email]);
  if (phone) return operationKey(["phone", phone]);
  if (linkedin) return operationKey(["linkedin", linkedin]);
  if (domain) return operationKey(["domain", domain]);
  return operationKey(["source", input.sourceRef.trim().toLowerCase()]);
}

export function canTransitionStage(from: OpportunityStage, to: OpportunityStage): boolean {
  return (STAGE_TRANSITIONS[from] ?? []).includes(to);
}

/**
 * Secuencia canónica free-audit-high-roi.
 * Los pasos con requiresApproval=true no envían sin approval_id del padre.
 */
export const FREE_AUDIT_SEQUENCE_KEY = "free-audit-high-roi";

export function freeAuditSequence(tenantId: string): SequenceDefinition {
  return {
    id: opaqueId("seq"),
    tenantId,
    key: FREE_AUDIT_SEQUENCE_KEY,
    name: "Free audit high-ROI",
    steps: [
      {
        order: 1,
        channel: "email",
        templateRef: "tpl_intro_value",
        delayHours: 0,
        requiresConsent: true,
        requiresApproval: true,
      },
      {
        order: 2,
        channel: "email",
        templateRef: "tpl_free_audit_offer",
        delayHours: 48,
        requiresConsent: true,
        requiresApproval: true,
      },
      {
        order: 3,
        channel: "linkedin",
        templateRef: "tpl_linkedin_nudge",
        delayHours: 72,
        requiresConsent: true,
        requiresApproval: true,
      },
      {
        order: 4,
        channel: "email",
        templateRef: "tpl_audit_followup",
        delayHours: 120,
        requiresConsent: true,
        requiresApproval: true,
      },
    ],
  };
}

export interface AcquisitionSnapshot {
  readonly leads: readonly Lead[];
  readonly opportunities: readonly Opportunity[];
  readonly consents: readonly OutreachConsent[];
  readonly sequences: readonly SequenceDefinition[];
  readonly enrollments: readonly SequenceEnrollment[];
  readonly offers: readonly Offer[];
}

export class AcquisitionLedger {
  readonly #leads: Lead[] = [];
  readonly #opportunities: Opportunity[] = [];
  readonly #consents: OutreachConsent[] = [];
  readonly #sequences: SequenceDefinition[] = [];
  readonly #enrollments: SequenceEnrollment[] = [];
  readonly #offers: Offer[] = [];
  readonly #clock: () => string;

  constructor(options: { now?: () => string } = {}) {
    this.#clock = options.now ?? (() => new Date().toISOString());
  }

  /** Captura o reutiliza lead por dedupeKey dentro del tenant. */
  captureLead(input: CaptureLeadInput): { lead: Lead; created: boolean; opportunity: Opportunity } {
    if (!input.tenantId) throw invalid("tenantId requerido");
    if (!input.capturedBy) throw invalid("capturedBy requerido");
    if (!input.sourceRef.trim()) throw invalid("sourceRef vacío");

    const emailRef = normalizeRef(input.emailRef);
    const phoneRef = normalizeRef(input.phoneRef);
    const linkedinRef = normalizeRef(input.linkedinRef);
    const domainRef = normalizeRef(input.domainRef);

    if (!emailRef && !phoneRef && !linkedinRef && !domainRef && !input.sourceRef.trim()) {
      throw invalid("Se requiere al menos un identificador de contacto o sourceRef");
    }

    const dedupeKey = leadDedupeKey({
      emailRef,
      phoneRef,
      linkedinRef,
      domainRef,
      sourceRef: input.sourceRef,
    });

    const existing = this.#leads.find((l) => l.tenantId === input.tenantId && l.dedupeKey === dedupeKey);
    if (existing) {
      const opportunity = existing.opportunityId
        ? this.requireOpportunity(input.tenantId, existing.opportunityId)
        : this.#createOpportunity(input.tenantId, existing.id, input.capturedBy);
      if (!existing.opportunityId) {
        const idx = this.#leads.findIndex((l) => l.id === existing.id);
        this.#leads[idx] = { ...existing, opportunityId: opportunity.id };
      }
      return { lead: this.requireLead(input.tenantId, existing.id), created: false, opportunity };
    }

    const now = this.#clock();
    const leadId = opaqueId("lead");
    const opportunity = this.#createOpportunity(input.tenantId, leadId, input.capturedBy);
    const lead: Lead = {
      id: leadId,
      tenantId: input.tenantId,
      source: input.source,
      sourceRef: input.sourceRef.trim(),
      organizationName: input.organizationName?.trim() || null,
      contactName: input.contactName?.trim() || null,
      emailRef,
      phoneRef,
      linkedinRef,
      domainRef,
      notesRef: input.notesRef?.trim() || null,
      capturedBy: input.capturedBy,
      capturedAt: now,
      dedupeKey,
      opportunityId: opportunity.id,
    };
    this.#leads.push(lead);
    return { lead, created: true, opportunity };
  }

  transitionStage(input: {
    tenantId: string;
    opportunityId: string;
    to: OpportunityStage;
    expectedVersion: number;
    actorId: string;
  }): Opportunity {
    const current = this.requireOpportunity(input.tenantId, input.opportunityId);
    if (current.version !== input.expectedVersion) {
      throw conflict("Versión de opportunity obsoleta");
    }
    if (!canTransitionStage(current.stage, input.to)) {
      throw conflict(`Transición ${current.stage} → ${input.to} no permitida`);
    }
    if (!input.actorId) throw forbidden("actorId requerido para cambiar stage");

    // Gates de stage: no se ofrece auditoría sin consentimiento de outreach en al menos un canal.
    if (input.to === "audit_offered") {
      const lead = this.requireLead(input.tenantId, current.leadId);
      const subject = lead.emailRef ?? lead.phoneRef ?? lead.linkedinRef ?? lead.id;
      if (!this.hasActiveOutreachConsent(input.tenantId, subject)) {
        throw forbidden("No se ofrece auditoría sin consent de outreach activo");
      }
    }

    const updated: Opportunity = {
      ...current,
      stage: input.to,
      version: current.version + 1,
      updatedAt: this.#clock(),
    };
    const idx = this.#opportunities.findIndex((o) => o.id === current.id);
    this.#opportunities[idx] = updated;
    return updated;
  }

  recordConsent(input: {
    tenantId: string;
    subjectRef: string;
    channel: OutreachChannel;
    purpose: string;
    action: ConsentAction;
    legalBasis: OutreachConsent["legalBasis"];
    evidenceRef?: string | null;
    version?: string;
  }): OutreachConsent {
    if (!input.tenantId || !input.subjectRef.trim()) throw invalid("tenantId y subjectRef requeridos");
    if (input.action === "grant" && !input.evidenceRef) {
      throw forbidden("grant de outreach requiere evidenceRef");
    }
    const event: OutreachConsent = {
      id: opaqueId("oconsent"),
      tenantId: input.tenantId,
      subjectRef: normalizeRef(input.subjectRef) ?? input.subjectRef,
      channel: input.channel,
      purpose: input.purpose.trim() || "commercial_outreach",
      action: input.action,
      legalBasis: input.legalBasis,
      evidenceRef: input.evidenceRef ?? null,
      occurredAt: this.#clock(),
      version: input.version ?? "1",
    };
    this.#consents.push(event);
    return event;
  }

  /** Consent activo = último evento grant/soft_opt_in/LI sin withdraw posterior en ese canal+purpose. */
  hasActiveOutreachConsent(
    tenantId: string,
    subjectRef: string,
    channel?: OutreachChannel,
    purpose = "commercial_outreach",
  ): boolean {
    const subject = normalizeRef(subjectRef) ?? subjectRef;
    const relevant = this.#consents
      .filter(
        (c) =>
          c.tenantId === tenantId &&
          c.subjectRef === subject &&
          c.purpose === purpose &&
          (channel ? c.channel === channel : true),
      )
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));

    if (relevant.length === 0) return false;

    if (channel) {
      const last = relevant[relevant.length - 1];
      if (!last) return false;
      return last.action !== "withdraw";
    }

    // Sin canal: basta un canal con grant activo.
    const byChannel = new Map<OutreachChannel, OutreachConsent>();
    for (const c of relevant) byChannel.set(c.channel, c);
    for (const last of byChannel.values()) {
      if (last.action !== "withdraw") return true;
    }
    return false;
  }

  ensureFreeAuditSequence(tenantId: string): SequenceDefinition {
    const existing = this.#sequences.find(
      (s) => s.tenantId === tenantId && s.key === FREE_AUDIT_SEQUENCE_KEY,
    );
    if (existing) return existing;
    const seq = freeAuditSequence(tenantId);
    this.#sequences.push(seq);
    return seq;
  }

  enrollSequence(input: {
    tenantId: string;
    opportunityId: string;
    subjectRef: string;
    sequenceKey?: string;
  }): SequenceEnrollment {
    const opportunity = this.requireOpportunity(input.tenantId, input.opportunityId);
    const seq =
      input.sequenceKey && input.sequenceKey !== FREE_AUDIT_SEQUENCE_KEY
        ? this.#sequences.find((s) => s.tenantId === input.tenantId && s.key === input.sequenceKey)
        : this.ensureFreeAuditSequence(input.tenantId);
    if (!seq) throw notFound("Secuencia no encontrada");

    if (!this.hasActiveOutreachConsent(input.tenantId, input.subjectRef)) {
      throw forbidden("No se enrolla secuencia sin consent de outreach activo");
    }

    const existing = this.#enrollments.find(
      (e) =>
        e.tenantId === input.tenantId &&
        e.opportunityId === opportunity.id &&
        e.sequenceId === seq.id &&
        e.state === "active",
    );
    if (existing) return existing;

    const now = this.#clock();
    const enrollment: SequenceEnrollment = {
      id: opaqueId("enroll"),
      tenantId: input.tenantId,
      sequenceId: seq.id,
      opportunityId: opportunity.id,
      subjectRef: normalizeRef(input.subjectRef) ?? input.subjectRef,
      currentStep: 0,
      state: "active",
      enrolledAt: now,
      updatedAt: now,
    };
    this.#enrollments.push(enrollment);
    return enrollment;
  }

  /** Avanza un paso solo si el step no exige consent roto; no envía. Devuelve recibo de propuesta. */
  advanceSequence(input: {
    tenantId: string;
    enrollmentId: string;
    actorId: string;
  }): { enrollment: SequenceEnrollment; receipt: SequenceStepReceipt } {
    const enrollment = this.#enrollments.find(
      (e) => e.id === input.enrollmentId && e.tenantId === input.tenantId,
    );
    if (!enrollment) throw notFound("Enrollment no encontrado");
    if (enrollment.state !== "active") throw conflict("Enrollment no activo");
    if (!input.actorId) throw forbidden("actorId requerido");

    const seq = this.#sequences.find((s) => s.id === enrollment.sequenceId);
    if (!seq) throw notFound("Secuencia no encontrada");

    const nextStepIndex = enrollment.currentStep + 1;
    if (nextStepIndex > seq.steps.length) {
      throw conflict("Secuencia ya completada; no hay más pasos");
    }

    const step = seq.steps[nextStepIndex - 1];
    if (!step) throw notFound("Paso de secuencia inexistente");
    if (step.requiresConsent && !this.hasActiveOutreachConsent(input.tenantId, enrollment.subjectRef, step.channel)) {
      throw forbidden(`Paso ${step.order} requiere consent activo en ${step.channel}`);
    }
    if (step.requiresApproval && !input.actorId) {
      throw forbidden("Paso requiere actor para proponer; no se envía");
    }

    const updated: SequenceEnrollment = {
      ...enrollment,
      currentStep: nextStepIndex,
      state: nextStepIndex >= seq.steps.length ? "completed" : "active",
      updatedAt: this.#clock(),
    };
    const idx = this.#enrollments.findIndex((e) => e.id === enrollment.id);
    this.#enrollments[idx] = updated;

    const receipt: SequenceStepReceipt = {
      enrollmentId: updated.id,
      stepOrder: step.order,
      channel: step.channel,
      templateRef: step.templateRef,
      requiresConsent: step.requiresConsent,
      requiresApproval: true,
      effect: "none",
      contentHash: hashCanonical({
        enrollmentId: updated.id,
        stepOrder: step.order,
        channel: step.channel,
        templateRef: step.templateRef,
        subjectRef: updated.subjectRef,
      }),
    };
    return { enrollment: updated, receipt };
  }

  createOffer(input: {
    tenantId: string;
    opportunityId: string;
    kind: Offer["kind"];
    title: string;
    vertical: string;
    summaryRef: string;
  }): Offer {
    const opportunity = this.requireOpportunity(input.tenantId, input.opportunityId);
    if (!input.title.trim() || !input.vertical.trim()) throw invalid("title y vertical requeridos");

    if (input.kind === "free_audit" && !["qualified", "audit_offered", "audit_scheduled", "audit_done"].includes(opportunity.stage)) {
      // permitir desde qualified en adelante del motion
      if (opportunity.stage === "captured") {
        throw conflict("Oferta free_audit requiere opportunity al menos qualified");
      }
    }

    const now = this.#clock();
    const offer: Offer = {
      id: opaqueId("offer"),
      tenantId: input.tenantId,
      opportunityId: opportunity.id,
      kind: input.kind,
      title: input.title.trim(),
      vertical: input.vertical.trim(),
      summaryRef: input.summaryRef.trim(),
      state: "draft",
      createdAt: now,
      updatedAt: now,
    };
    this.#offers.push(offer);
    return offer;
  }

  proposeOffer(input: { tenantId: string; offerId: string; actorId: string }): Offer {
    const offer = this.#offers.find((o) => o.id === input.offerId && o.tenantId === input.tenantId);
    if (!offer) throw notFound("Offer no encontrada");
    if (offer.state !== "draft") throw conflict("Solo draft puede proponerse");
    if (!input.actorId) throw forbidden("actorId requerido");

    const opportunity = this.requireOpportunity(input.tenantId, offer.opportunityId);
    const lead = this.requireLead(input.tenantId, opportunity.leadId);
    const subject = lead.emailRef ?? lead.phoneRef ?? lead.linkedinRef ?? lead.id;
    if (!this.hasActiveOutreachConsent(input.tenantId, subject)) {
      throw forbidden("No se propone oferta sin consent de outreach activo");
    }

    const updated: Offer = { ...offer, state: "proposed", updatedAt: this.#clock() };
    const idx = this.#offers.findIndex((o) => o.id === offer.id);
    this.#offers[idx] = updated;
    return updated;
  }

  listLeads(tenantId: string): readonly Lead[] {
    return this.#leads.filter((l) => l.tenantId === tenantId);
  }

  listOpportunities(tenantId: string): readonly Opportunity[] {
    return this.#opportunities.filter((o) => o.tenantId === tenantId);
  }

  listOffers(tenantId: string): readonly Offer[] {
    return this.#offers.filter((o) => o.tenantId === tenantId);
  }

  requireLead(tenantId: string, id: string): Lead {
    const lead = this.#leads.find((l) => l.id === id && l.tenantId === tenantId);
    if (!lead) throw notFound("Lead no encontrado");
    return lead;
  }

  requireOpportunity(tenantId: string, id: string): Opportunity {
    const opportunity = this.#opportunities.find((o) => o.id === id && o.tenantId === tenantId);
    if (!opportunity) throw notFound("Opportunity no encontrada");
    return opportunity;
  }

  /** Invariante: ningún agregado apunta a otro tenant. */
  assertTenantIntegrity(): void {
    for (const lead of this.#leads) {
      if (!lead.tenantId) throw invalid("lead sin tenantId");
      if (lead.opportunityId) {
        const opp = this.#opportunities.find((o) => o.id === lead.opportunityId);
        if (opp && opp.tenantId !== lead.tenantId) throw conflict("lead/opportunity cross-tenant");
      }
    }
  }


  snapshot(tenantId: string): AcquisitionSnapshot {
    return {
      leads: this.#leads.filter((row) => row.tenantId === tenantId),
      opportunities: this.#opportunities.filter((row) => row.tenantId === tenantId),
      consents: this.#consents.filter((row) => row.tenantId === tenantId),
      sequences: this.#sequences.filter((row) => row.tenantId === tenantId),
      enrollments: this.#enrollments.filter((row) => row.tenantId === tenantId),
      offers: this.#offers.filter((row) => row.tenantId === tenantId),
    };
  }

  /** Sustituye el estado del tenant (hidratación durable). No toca otros tenants. */
  replaceTenant(tenantId: string, snapshot: AcquisitionSnapshot): void {
    const keep = <T extends { tenantId: string }>(rows: T[]): T[] => rows.filter((row) => row.tenantId !== tenantId);
    this.#leads.splice(0, this.#leads.length, ...keep(this.#leads), ...snapshot.leads.map((row) => ({ ...row, tenantId })));
    this.#opportunities.splice(
      0,
      this.#opportunities.length,
      ...keep(this.#opportunities),
      ...snapshot.opportunities.map((row) => ({ ...row, tenantId })),
    );
    this.#consents.splice(0, this.#consents.length, ...keep(this.#consents), ...snapshot.consents.map((row) => ({ ...row, tenantId })));
    this.#sequences.splice(
      0,
      this.#sequences.length,
      ...keep(this.#sequences),
      ...snapshot.sequences.map((row) => ({ ...row, tenantId })),
    );
    this.#enrollments.splice(
      0,
      this.#enrollments.length,
      ...keep(this.#enrollments),
      ...snapshot.enrollments.map((row) => ({ ...row, tenantId })),
    );
    this.#offers.splice(0, this.#offers.length, ...keep(this.#offers), ...snapshot.offers.map((row) => ({ ...row, tenantId })));
    this.assertTenantIntegrity();
  }

  #createOpportunity(tenantId: string, leadId: string, ownerRef: string | null): Opportunity {
    const now = this.#clock();
    const opportunity: Opportunity = {
      id: opaqueId("opp"),
      tenantId,
      leadId,
      stage: "captured",
      ownerRef,
      vertical: null,
      score: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    this.#opportunities.push(opportunity);
    return opportunity;
  }
}
