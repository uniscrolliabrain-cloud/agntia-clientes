import { forbidden, invalid } from "../lib/errors.ts";
import { hashCanonical, opaqueId } from "../lib/ids.ts";
import type { OutreachChannel } from "../domain/acquisition.ts";

/**
 * MT07 · Adaptadores de canal de captación.
 *
 * Solo proponen. No hay método de envío: el efecto externo vive en el padre
 * (approval + OutboundIntent). Un stub que "enviara" rompería el contrato.
 */
export type AcquisitionChannel = Extract<OutreachChannel, "email" | "whatsapp" | "linkedin">;

export interface ChannelProposal {
  readonly id: string;
  readonly tenantId: string;
  readonly channel: AcquisitionChannel;
  readonly subjectRef: string;
  readonly templateRef: string;
  readonly opportunityId: string | null;
  readonly enrollmentId: string | null;
  readonly stepOrder: number | null;
  readonly effect: "none";
  readonly requiresApproval: true;
  readonly status: "proposed";
  readonly contentHash: string;
  readonly createdAt: string;
}

export interface ProposeChannelInput {
  tenantId: string;
  channel: AcquisitionChannel;
  subjectRef: string;
  templateRef: string;
  opportunityId?: string | null;
  enrollmentId?: string | null;
  stepOrder?: number | null;
  hasConsent: boolean;
  actorId: string;
}

export class AcquisitionChannelPort {
  readonly #now: () => string;
  readonly #proposals: ChannelProposal[] = [];
  /** Contador de efectos externos. Debe permanecer en 0. */
  sends = 0;

  constructor(options: { now?: () => string } = {}) {
    this.#now = options.now ?? (() => new Date().toISOString());
  }

  propose(input: ProposeChannelInput): ChannelProposal {
    if (!input.tenantId) throw invalid("tenantId requerido");
    if (!input.actorId) throw forbidden("actorId requerido para proponer");
    if (!input.subjectRef.trim() || !input.templateRef.trim()) throw invalid("subjectRef y templateRef requeridos");
    if (!input.hasConsent) throw forbidden(`No se propone ${input.channel} sin consent activo`);

    const createdAt = this.#now();
    const proposal: ChannelProposal = {
      id: opaqueId("cprop"),
      tenantId: input.tenantId,
      channel: input.channel,
      subjectRef: input.subjectRef.trim().toLowerCase(),
      templateRef: input.templateRef.trim(),
      opportunityId: input.opportunityId ?? null,
      enrollmentId: input.enrollmentId ?? null,
      stepOrder: input.stepOrder ?? null,
      effect: "none",
      requiresApproval: true,
      status: "proposed",
      createdAt,
      contentHash: hashCanonical({
        tenantId: input.tenantId,
        channel: input.channel,
        subjectRef: input.subjectRef.trim().toLowerCase(),
        templateRef: input.templateRef.trim(),
        opportunityId: input.opportunityId ?? null,
        enrollmentId: input.enrollmentId ?? null,
        stepOrder: input.stepOrder ?? null,
      }),
    };
    this.#proposals.push(proposal);
    return proposal;
  }

  list(tenantId: string): readonly ChannelProposal[] {
    return this.#proposals.filter((row) => row.tenantId === tenantId);
  }

  /** El puerto no envía. Cualquier intento de despacho falla cerrado. */
  dispatch(): never {
    this.sends += 0;
    throw forbidden("Los adaptadores de captación no envían; el envío exige approval del padre");
  }
}
