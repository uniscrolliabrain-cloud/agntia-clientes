import { z } from "zod";
import { CaseOpeningOutcomeUnknown, CaseOpeningService, type AuthorizedOpeningSource, type OpeningPrincipal } from "../service/case-opening.ts";
import { hashCanonical } from "../lib/ids.ts";
import { PgCaseRepository, type PgStore } from "../storage/pg.ts";

export const CLIENTES_CASE_READ="clientes.case.read";
export const CLIENTES_CASE_OPEN="clientes.case.open";
// New public operations; not inferred aliases of the historical read/open IDs.
export const CLIENTES_CASE_PREPARE="clientes.case.prepare";
export const CLIENTES_CASE_RECONCILE="clientes.case.reconcile";
const ref=z.string().regex(/^[A-Za-z0-9_:-]{3,200}$/);
const caseInput=z.strictObject({caseId:z.string().regex(/^[A-Za-z0-9_-]{3,200}$/)});
const eventInput=z.strictObject({eventId:ref});
const readResult=z.strictObject({tenantId:z.string().min(1),id:z.string().min(1),state:z.string().min(1)});
const receipt=z.strictObject({tenantId:z.string().min(1),caseId:z.string().regex(/^case_[a-f0-9]{32}$/),
  eventId:ref,actorId:z.string().min(1),correlationId:z.string().min(1),inputDigest:z.string().regex(/^[a-f0-9]{64}$/),
  outcome:z.literal("confirmed"),initialState:z.literal("new"),version:z.literal(0)});
const openingResult=z.union([receipt,z.strictObject({eventId:ref,reconciliationRequired:z.literal(true)})]);
const preview=z.strictObject({caseId:ref,eventId:ref,dueAt:z.iso.datetime(),slaPolicyId:z.string().min(1),
  slaPolicyVersion:z.string().min(1),inputDigest:z.string().regex(/^[a-f0-9]{64}$/),effect:z.literal("none")});
export interface ClientesReadPort {
  resolve(ctx:OpeningPrincipal,caseId:string):Promise<{
    tenantId:string;actorId:string;readCase(caseId:string,signal:AbortSignal):Promise<unknown>;current():Promise<boolean>;
  }>;
}
type Executor=(input:unknown,ctx:OpeningPrincipal)=>Promise<{output:unknown;outcome:"confirmed"|"unknown";externalRef?:string}>;
function contract(id:string,name:string,description:string,input:z.ZodType,output:z.ZodType,write=false){
  return {id,name,description,version:"1.0.0",kind:"tool" as const,
    inputs:{schema:z.toJSONSchema(input)},outputs:{schema:z.toJSONSchema(output)},
    preconditions:[write?"Authorized canonical event, customer revision, SLA and durable PostgreSQL store":"Current host authorization for resource"],
    sideEffects:[{kind:write?"write" as const:"read" as const,target:"clientes-case",reversible:!write}],
    permissions:[write?"cases.write":"cases.read"],risk:write?"medium" as const:"low" as const,
    cost:{},idempotency:"idempotent" as const,retryable:false,compensatable:false,requiresApproval:write,
    tags:["clientes","child-repository"]};
}
function assertContext(ctx:OpeningPrincipal){
  if(!ctx||![ctx.tenantId,ctx.actorId,ctx.idempotencyKey].every(value=>typeof value==="string"&&value.trim().length>0)||!(ctx.signal instanceof AbortSignal))throw Error("CLIENTES_CONTEXT_REQUIRED");
  ctx.signal.throwIfAborted();
}
function verifyReceipt(raw:unknown,ctx:OpeningPrincipal,eventId:string){
  const output=receipt.parse(raw);
  if(output.tenantId!==ctx.tenantId||output.actorId!==ctx.actorId||output.eventId!==eventId)
    throw Error("CLIENTES_RECEIPT_SCOPE_MISMATCH");
  return output;
}
/** Single C8 factory. Host supplies trusted bindings; construction is not grant,
 * registration, migration or provider execution. */
function freezeContract<T>(value:T):T {
  if(value!==null&&typeof value==="object"){
    for(const child of Object.values(value))freezeContract(child);
    Object.freeze(value);
  }
  return value;
}
export function createClientesCapabilityPackage(read:ClientesReadPort,opening?:CaseOpeningService){
  const capabilities=[contract(CLIENTES_CASE_READ,"Leer caso autorizado","Lee estado mínimo de un caso.",caseInput,readResult)];
  const executors:Record<string,Executor>={
    [CLIENTES_CASE_READ]:async(raw,ctx)=>{
      const {caseId}=caseInput.parse(raw);assertContext(ctx);
      const binding=await read.resolve(ctx,caseId);
      if(!binding||binding.tenantId!==ctx.tenantId||binding.actorId!==ctx.actorId||!await binding.current())
        throw Error("CLIENTES_ACCESS_DENIED");
      ctx.signal.throwIfAborted();
      const output=readResult.parse(await binding.readCase(caseId,ctx.signal));
      if(output.tenantId!==ctx.tenantId||output.id!==caseId||!await binding.current())
        throw Error("CLIENTES_RESULT_SCOPE_MISMATCH");
      ctx.signal.throwIfAborted();
      return {output,outcome:"confirmed"};
    },
  };
  if(opening){
    capabilities.push(
      contract(CLIENTES_CASE_PREPARE,"Preparar apertura","Previsualiza caso y SLA sin escritura.",eventInput,preview),
      contract(CLIENTES_CASE_OPEN,"Abrir caso autorizado","Persiste caso, auditoría y recibo en una transacción.",eventInput,openingResult,true),
      contract(CLIENTES_CASE_RECONCILE,"Consultar recibo de apertura","Consulta evidencia durable sin reenviar la apertura.",eventInput,receipt.nullable()),
    );
    executors[CLIENTES_CASE_PREPARE]=async(raw,ctx)=>{
      const {eventId}=eventInput.parse(raw);assertContext(ctx);
      const prepared=await opening.prepare(ctx,eventId);
      if(prepared.case.tenantId!==ctx.tenantId||prepared.actorId!==ctx.actorId||prepared.eventId!==eventId)
        throw Error("CLIENTES_PREVIEW_SCOPE_MISMATCH");
      ctx.signal.throwIfAborted();
      return {outcome:"confirmed",output:preview.parse({caseId:prepared.case.id,eventId,dueAt:prepared.case.dueAt,
        slaPolicyId:prepared.case.slaPolicyId,slaPolicyVersion:prepared.case.slaPolicyVersion,inputDigest:prepared.inputDigest,effect:"none"})};
    };
    executors[CLIENTES_CASE_OPEN]=async(raw,ctx)=>{
      const {eventId}=eventInput.parse(raw);assertContext(ctx);
      // Do not retry or report rejection after dispatch on ambiguous failure.
      let rawReceipt:unknown;
      try {
        rawReceipt=await opening.open(ctx,eventId);
      }catch(error){
        if(!(error instanceof CaseOpeningOutcomeUnknown))throw error;
        return {output:{eventId,reconciliationRequired:true},outcome:"unknown"};
      }
      try {
        const output=verifyReceipt(rawReceipt,ctx,eventId);
        return {output,outcome:"confirmed",externalRef:output.caseId};
      }catch{
        return {output:{eventId,reconciliationRequired:true},outcome:"unknown"};
      }
    };
    executors[CLIENTES_CASE_RECONCILE]=async(raw,ctx)=>{
      const {eventId}=eventInput.parse(raw);assertContext(ctx);
      const result=await opening.reconcile(ctx,eventId);
      ctx.signal.throwIfAborted();
      return {output:result===null?null:verifyReceipt(result,ctx,eventId),outcome:"confirmed"};
    };
  }
  return Object.freeze({manifest:freezeContract({packageName:"agntia-clientes",version:"0.1.0",origin:"agntia-clientes",contractVersion:1 as const,capabilities}),executors:Object.freeze(executors)});
}
export function clientesContractDigests(pkg:ReturnType<typeof createClientesCapabilityPackage>){
  return {manifestDigest:hashCanonical(pkg.manifest),contracts:pkg.manifest.capabilities.map(c=>({id:c.id,digest:hashCanonical(c)}))};
}

/** Trusted application composition only. The host resolves current case ACL
 * and canonical admitted events; no tenant/token/policy comes from tool input.
 * The same PostgreSQL repository serves read and opening, avoiding divergence
 * between a legacy HTTP read and a durable write. Construction performs no I/O. */
export interface ClientesHostAuthority {
  authorizeCaseRead(ctx:OpeningPrincipal,caseId:string):Promise<boolean>;
  opening?:AuthorizedOpeningSource;
}
export function createClientesPgCapabilityPackage(store:PgStore,authority:ClientesHostAuthority){
  const repo=new PgCaseRepository(store);
  const read:ClientesReadPort={
    async resolve(ctx,caseId){
      assertContext(ctx);
      const tenantId=ctx.tenantId,actorId=ctx.actorId;
      if(await authority.authorizeCaseRead(ctx,caseId)!==true)throw Error("CLIENTES_ACCESS_DENIED");
      const current=async()=>{
        ctx.signal.throwIfAborted();
        return ctx.tenantId===tenantId&&ctx.actorId===actorId&&
          await authority.authorizeCaseRead(ctx,caseId)===true;
      };
      return {tenantId,actorId,current,async readCase(id,signal){
        if(id!==caseId||signal!==ctx.signal||!await current())throw Error("CLIENTES_ACCESS_DENIED");
        signal.throwIfAborted();
        const row=await repo.get(tenantId,id);
        if(!row||row.tenantId!==tenantId||row.id!==id)throw Error("CLIENTES_CASE_NOT_FOUND");
        signal.throwIfAborted();
        return {tenantId:row.tenantId,id:row.id,state:row.state};
      }};
    }
  };
  return createClientesCapabilityPackage(read,authority.opening?new CaseOpeningService(authority.opening,repo):undefined);
}
