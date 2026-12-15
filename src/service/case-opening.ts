import { z } from "zod";
import { prepareCaseOpening, type CaseOpeningContext, type PreparedCaseOpening } from "../domain/case-opening.ts";
import type { CaseOpeningReceipt } from "../storage/pg.ts";
import { forbidden, notConfigured, ServiceError } from "../lib/errors.ts";

/** Raised only once the durable store has been invoked. No blind retry. */
export class CaseOpeningOutcomeUnknown extends ServiceError {
  constructor() {
    super("unavailable","Resultado de apertura incierto; consultar recibo",{reconciliationRequired:true,retryable:false});
  }
}
export interface OpeningPrincipal {
  tenantId:string; actorId:string; idempotencyKey:string; signal:AbortSignal;
}
export interface AuthorizedOpeningSource {
  /** Resolve canonical event, customer revision, SLA and permission on the host.
   * Return null if unauthorized; never reconstruct context from caller input. */
  resolve(principal:OpeningPrincipal,eventId:string,purpose:"prepare"|"open"|"reconcile"):Promise<{
    context:CaseOpeningContext; input:unknown;
  }|null>;
}
export interface DurableOpeningStore {
  readonly kind:"postgres";
  openPreparedCase(tenantId:string,input:PreparedCaseOpening):Promise<CaseOpeningReceipt>;
  getOpeningReceipt(tenantId:string,eventId:string):Promise<CaseOpeningReceipt|null>;
}
const eventRef=z.string().regex(/^[A-Za-z0-9_:-]{3,200}$/);
export class CaseOpeningService {
  constructor(private readonly source:AuthorizedOpeningSource,private readonly store:DurableOpeningStore) {}
  private async resolve(principal:OpeningPrincipal,eventId:string,purpose:"prepare"|"open"|"reconcile") {
    eventRef.parse(eventId);
    if(!principal.tenantId || !principal.actorId || !principal.idempotencyKey.trim())
      throw forbidden("Contexto de ejecución incompleto");
    if(this.store.kind!=="postgres") throw notConfigured("Apertura requiere almacenamiento durable");
    principal.signal.throwIfAborted();
    const resolved=await this.source.resolve(principal,eventId,purpose);
    if(!resolved || resolved.context.tenantId!==principal.tenantId ||
       resolved.context.actorId!==principal.actorId || resolved.context.authorizedEventId!==eventId)
      throw forbidden("Evento no autorizado");
    principal.signal.throwIfAborted();
    return prepareCaseOpening(resolved.input,resolved.context);
  }
  /** Read-only preview; never writes a case or reserves an effect. */
  async prepare(principal:OpeningPrincipal,eventId:string):Promise<PreparedCaseOpening> {
    return this.resolve(principal,eventId,"prepare");
  }
  async open(principal:OpeningPrincipal,eventId:string):Promise<CaseOpeningReceipt> {
    const prepared=await this.resolve(principal,eventId,"open");
    principal.signal.throwIfAborted();
    // Only the durable transaction may confirm. Do not retry on uncertain commit.
    try {
      const receipt=await this.store.openPreparedCase(principal.tenantId,prepared);
      if(receipt.tenantId!==principal.tenantId || receipt.actorId!==principal.actorId ||
        receipt.eventId!==eventId || receipt.caseId!==prepared.case.id ||
        receipt.inputDigest!==prepared.inputDigest || receipt.correlationId!==prepared.correlationId ||
        receipt.outcome!=="confirmed" || receipt.initialState!=="new" || receipt.version!==0)
        throw new CaseOpeningOutcomeUnknown();
      return receipt;
    } catch {
      // A transport failure can follow COMMIT. Never convert it into rejection.
      throw new CaseOpeningOutcomeUnknown();
    }
  }
  async reconcile(principal:OpeningPrincipal,eventId:string):Promise<CaseOpeningReceipt|null> {
    const prepared=await this.resolve(principal,eventId,"reconcile");
    const receipt=await this.store.getOpeningReceipt(principal.tenantId,eventId);
    if(receipt && (receipt.tenantId!==principal.tenantId || receipt.eventId!==eventId ||
      receipt.caseId!==prepared.case.id || receipt.inputDigest!==prepared.inputDigest ||
      receipt.actorId!==principal.actorId || receipt.correlationId!==prepared.correlationId ||
      receipt.outcome!=="confirmed" || receipt.initialState!=="new" || receipt.version!==0))
      throw forbidden("Receipt incompatible con contexto autorizado");
    principal.signal.throwIfAborted();
    return receipt;
  }
}
