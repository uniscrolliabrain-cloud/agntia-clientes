import type { DomainEvent, DomainEventType } from "../bridge/host.ts";
import { toAdtcEvent } from "../contracts/adtc.ts";
import { opaqueId } from "../lib/ids.ts";
import type { Outbox } from "../jobs/outbox.ts";

/**
 * MT08 · Eventos tipados de captación para el bridge.
 *
 * Solo refs opacas. Sin email, teléfono ni texto libre. El outbox no es
 * autoridad: publicar no envía ni cambia stages.
 */
export const ACQUISITION_EVENT_TYPES = [
  "clientes.lead.captured",
  "clientes.opportunity.stage_changed",
  "clientes.consent.recorded",
  "clientes.offer.proposed",
  "clientes.sequence.advanced",
  "clientes.channel.proposed",
] as const satisfies readonly DomainEventType[];

export class AcquisitionEventBus {
  readonly #events: DomainEvent[] = [];
  readonly #outbox: Outbox;
  readonly #now: () => string;

  constructor(outbox: Outbox, options: { now?: () => string } = {}) {
    this.#outbox = outbox;
    this.#now = options.now ?? (() => new Date().toISOString());
  }

  publish(input: {
    type: (typeof ACQUISITION_EVENT_TYPES)[number];
    tenantId: string;
    actorRef: string;
    refs: Record<string, string>;
    correlationId?: string;
  }): DomainEvent {
    const event: DomainEvent = {
      id: opaqueId("evt"),
      type: input.type,
      tenantId: input.tenantId,
      actorRef: input.actorRef,
      correlationId: input.correlationId ?? opaqueId("corr"),
      causationId: null,
      occurredAt: this.#now(),
      refs: input.refs,
    };
    // Rechaza PII y refs ilegales antes de tocar el outbox.
    toAdtcEvent(event);
    this.#events.push(event);
    const unit = this.#outbox.begin();
    try {
      this.#outbox.stage({ tenantId: event.tenantId, kind: event.type, payloadRef: event.id });
      unit.commit();
    } catch (error) {
      unit.rollback();
      throw error;
    }
    return event;
  }

  forTenant(tenantId: string): readonly DomainEvent[] {
    return this.#events.filter((event) => event.tenantId === tenantId);
  }
}
