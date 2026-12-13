import { z } from "zod";
import { Case, ResolutionContract, type Case as CaseDto } from "../contracts/dto.ts";
import { hashCanonical } from "../lib/ids.ts";
import { computeDueAt, type SlaPolicy } from "./sla.ts";
import { invalid, forbidden } from "../lib/errors.ts";

const ref=z.string().regex(/^[A-Za-z0-9_:-]{3,200}$/);
const instant=z.iso.datetime();
const inputSchema=z.strictObject({
  customer:z.strictObject({tenantId:ref,contactId:ref,organizationId:ref.nullable(),revision:ref}),
  event:z.strictObject({tenantId:ref,id:ref,contactId:ref,actorId:ref,occurredAt:instant,
    correlationId:ref,category:z.string().min(1).max(120),priority:z.enum(["low","normal","high","urgent"])}),
  resolution:ResolutionContract,
});
export interface CaseOpeningContext {
  tenantId:string; actorId:string;
  /** Resolved by the trusted host, not supplied by model input. */
  authorizedEventId:string; customerRevision:string; sla:SlaPolicy;
}
export interface PreparedCaseOpening {
  case:CaseDto; eventId:string; actorId:string; correlationId:string; inputDigest:string;
}
/** Pure preparation. Authorization must be resolved by the host before calling.
 * No contact creation, communication, or write occurs here. */
export function prepareCaseOpening(raw:unknown,ctx:CaseOpeningContext):PreparedCaseOpening {
  const input=inputSchema.parse(raw);
  const {customer,event,resolution}=input;
  if(customer.tenantId!==ctx.tenantId || event.tenantId!==ctx.tenantId ||
    event.actorId!==ctx.actorId || event.id!==ctx.authorizedEventId ||
    customer.revision!==ctx.customerRevision || customer.contactId!==event.contactId)
    throw forbidden("Identidad o evento no autorizado");
  if(!ctx.sla.id || !ctx.sla.version || !ctx.sla.calendar.tzdataVersion)
    throw invalid("SLA no versionado");
  if(Date.parse(resolution.expiresAt)<=Date.parse(event.occurredAt))
    throw invalid("Contrato de resolución vencido");
  const id="case_"+hashCanonical([ctx.tenantId,"clientes.case.open",event.id]).slice(0,32);
  const dueAt=computeDueAt(ctx.sla,event.occurredAt,"first_response");
  const caseDto=Case.parse({
    id,tenantId:ctx.tenantId,organizationId:customer.organizationId,contactId:customer.contactId,
    conversationRefs:[],category:event.category,priority:event.priority,state:"new",
    assignedTo:null,assignedBy:null,version:0,slaPolicyId:ctx.sla.id,slaPolicyVersion:ctx.sla.version,
    resolutionContract:resolution,dueAt,createdAt:event.occurredAt,updatedAt:event.occurredAt,
  });
  return {case:caseDto,eventId:event.id,actorId:ctx.actorId,correlationId:event.correlationId,
    inputDigest:hashCanonical({input,sla:ctx.sla})};
}
