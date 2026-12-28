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
  /** Optional host-owned historical authorization. Resolve the ORIGINAL
   * admitted event/digest, with current read permission, never from model input
   * or from mutable customer/SLA data. No write permission is implied. */
  resolveReceiptBinding?(principal:OpeningPrincipal,eventId:string):Promise<HistoricalOpeningBinding|null>;
}
export interface HistoricalOpeningBinding {
  tenantId:string; actorId:string; eventId:string; caseId:string;
  correlationId:string; inputDigest:string;
}
export interface DurableOpeningStore {
  readonly kind:"postgres";
  openPreparedCase(tenantId:string,input:PreparedCaseOpening):Promise<CaseOpeningReceipt>;
  getOpeningReceipt(tenantId:string,eventId:string):Promise<CaseOpeningReceipt|null>;
}
const eventRef=z.string().regex(/^[A-Za-z0-9_:-]{3,200}$/);
const historicalBinding=z.strictObject({tenantId:z.string().min(1),actorId:z.string().min(1),eventId:eventRef,
  caseId:z.string().regex(/^case_[a-f0-9]{32}$/),correlationId:eventRef,inputDigest:z.string().regex(/^[a-f0-9]{64}$/)});
function assertPrincipal(principal:OpeningPrincipal,eventId:string){
  eventRef.parse(eventId);
  if(!principal || ![principal.tenantId,principal.actorId,principal.idempotencyKey].every(value=>typeof value==="string"&&value.trim().length>0) || !(principal.signal instanceof AbortSignal))
    throw forbidden("Contexto de ejecución incompleto");
  principal.signal.throwIfAborted();
}
export class CaseOpeningService {
  private readonly source:AuthorizedOpeningSource;
  private readonly store:DurableOpeningStore;
  constructor(source:AuthorizedOpeningSource,store:DurableOpeningStore) {
    this.source=source;
    this.store=store;
  }
  private async resolve(principal:OpeningPrincipal,eventId:string,purpose:"prepare"|"open"|"reconcile") {
    assertPrincipal(principal,eventId);
    if(this.store.kind!=="postgres") throw notConfigured("Apertura requiere almacenamiento durable");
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
    // Re-resolve the exact admitted payload and current grant before dispatch.
    const current=await this.resolve(principal,eventId,"open");
    if(current.inputDigest!==prepared.inputDigest || current.case.id!==prepared.case.id ||
      current.actorId!==prepared.actorId || current.correlationId!==prepared.correlationId)
      throw forbidden("Admisión de apertura modificada");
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
    assertPrincipal(principal,eventId);
    if(this.store.kind!=="postgres") throw notConfigured("Apertura requiere almacenamiento durable");
    // Authorization is checked before looking up the ledger. A negative answer
    // from a mounted historical resolver MUST NOT fall back to mutable data.
    let binding:HistoricalOpeningBinding;
    if(this.source.resolveReceiptBinding){
      const raw=await this.source.resolveReceiptBinding(principal,eventId);
      if(!raw)throw forbidden("Evento histórico no autorizado");
      binding=historicalBinding.parse(raw);
    }else{
      const prepared=await this.resolve(principal,eventId,"reconcile");
      binding={tenantId:prepared.case.tenantId,actorId:prepared.actorId,eventId:prepared.eventId,
        caseId:prepared.case.id,correlationId:prepared.correlationId,inputDigest:prepared.inputDigest};
    }
    if(binding.tenantId!==principal.tenantId || binding.actorId!==principal.actorId || binding.eventId!==eventId)
      throw forbidden("Vinculación histórica incompatible");
    principal.signal.throwIfAborted();
    const receipt=await this.store.getOpeningReceipt(principal.tenantId,eventId);
    if(receipt && (receipt.tenantId!==binding.tenantId || receipt.eventId!==binding.eventId ||
      receipt.caseId!==binding.caseId || receipt.inputDigest!==binding.inputDigest ||
      receipt.actorId!==binding.actorId || receipt.correlationId!==binding.correlationId ||
      receipt.outcome!=="confirmed" || receipt.initialState!=="new" || receipt.version!==0))
      throw forbidden("Receipt incompatible con contexto autorizado");
    // Reauthorize historical reads after I/O: revoked grants cannot expose
    // historical data. No fallback if the host denies or changes the binding.
    if(this.source.resolveReceiptBinding){
      const current=await this.source.resolveReceiptBinding(principal,eventId);
      const parsed=historicalBinding.safeParse(current);
      if(!parsed.success || Object.keys(binding).some(key=>binding[key as keyof HistoricalOpeningBinding]!==parsed.data[key as keyof HistoricalOpeningBinding]))
        throw forbidden("Autorización histórica modificada");
    }else{
      const current=await this.resolve(principal,eventId,"reconcile");
      if(current.case.id!==binding.caseId||current.inputDigest!==binding.inputDigest||
        current.actorId!==binding.actorId||current.correlationId!==binding.correlationId)
        throw forbidden("Autorización de recibo modificada");
    }
    principal.signal.throwIfAborted();
    return receipt;
  }
}
