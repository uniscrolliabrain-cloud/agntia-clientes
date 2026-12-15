import { test } from "node:test";
import assert from "node:assert/strict";
import { CaseOpeningService, type AuthorizedOpeningSource, type DurableOpeningStore } from "../src/service/case-opening.ts";
import { createClientesCapabilityPackage, CLIENTES_CASE_OPEN, CLIENTES_CASE_PREPARE, CLIENTES_CASE_RECONCILE, CLIENTES_CASE_READ } from "../src/sdk/capability-package.ts";
import { DEFAULT_SLA_POLICY, addBusinessMinutes } from "../src/domain/sla.ts";
import type { CaseOpeningReceipt } from "../src/storage/pg.ts";

const principal={tenantId:"tenant_a",actorId:"actor_a",idempotencyKey:"claim_fixture",signal:new AbortController().signal};
const eventId="event_fixture";
function fixture(){
  let writes=0, deny=false, loseAck=false, revokeBeforeDispatch=false, openChecks=0;
  let saved:CaseOpeningReceipt|null=null;
  const source:AuthorizedOpeningSource={resolve:async(p,id,purpose)=>{
    if(purpose==="open")openChecks++;
    if(deny || (revokeBeforeDispatch&&purpose==="open"&&openChecks>1) || p.tenantId!==principal.tenantId || id!==eventId)return null;
    return {context:{tenantId:p.tenantId,actorId:p.actorId,authorizedEventId:id,customerRevision:"rev_1",sla:DEFAULT_SLA_POLICY},
      input:{customer:{tenantId:p.tenantId,contactId:"contact_01",organizationId:null,revision:"rev_1"},
        event:{tenantId:p.tenantId,id,contactId:"contact_01",actorId:p.actorId,occurredAt:"2026-12-14T09:00:00.000Z",correlationId:"corr_1",category:"support",priority:"normal"},
        resolution:{expectedOutcome:"Answer",verificationSources:[],allowedActions:[],protectedState:[],acceptanceCriteria:"Verified",expiresAt:"2027-01-01T00:00:00.000Z",kind:"informational"}}};
  }};
  const store:DurableOpeningStore={kind:"postgres",openPreparedCase:async(tenantId,input)=>{
    writes++;
    saved??={tenantId,caseId:input.case.id,eventId:input.eventId,inputDigest:input.inputDigest,actorId:input.actorId,correlationId:input.correlationId,outcome:"confirmed",initialState:"new",version:0};
    if(loseAck)throw Error("simulated lost ACK");
    return saved;
  },getOpeningReceipt:async()=>saved};
  const read={resolve:async()=>({tenantId:principal.tenantId,actorId:principal.actorId,current:async()=>!deny,
    readCase:async(id:string)=>({tenantId:principal.tenantId,id,state:"new"})})};
  const pkg=createClientesCapabilityPackage(read,new CaseOpeningService(source,store));
  return {pkg,read,writes:()=>writes,deny:()=>{deny=true;},loseAck:()=>{loseAck=true;},revokeBeforeDispatch:()=>{revokeBeforeDispatch=true;}};
}
test("C8 manifest matches executors, unmounted service exposes only read",()=>{
  const {pkg,read}=fixture();
  assert.deepEqual(pkg.manifest.capabilities.map(c=>c.id).sort(),Object.keys(pkg.executors).sort());
  assert.deepEqual(Object.keys(createClientesCapabilityPackage(read).executors),[CLIENTES_CASE_READ]);
});
test("preview is read only; denied opening never reaches store",async()=>{
  const f=fixture();
  const result=await f.pkg.executors[CLIENTES_CASE_PREPARE]!({eventId},principal);
  assert.equal(result.outcome,"confirmed");assert.equal(f.writes(),0);
  f.deny();
  await assert.rejects(f.pkg.executors[CLIENTES_CASE_OPEN]!({eventId},principal));
  assert.equal(f.writes(),0);
});
test("lost ACK reports unknown; reconcile does not dispatch again",async()=>{
  const f=fixture();f.loseAck();
  const result=await f.pkg.executors[CLIENTES_CASE_OPEN]!({eventId},principal);
  assert.equal(result.outcome,"unknown");assert.equal(result.externalRef,undefined);
  const reconciled=await f.pkg.executors[CLIENTES_CASE_RECONCILE]!({eventId},principal);
  assert.equal(reconciled.outcome,"confirmed");assert.ok(reconciled.output);assert.equal(f.writes(),1);
});
test("cross tenant and client-supplied identity denied before write",async()=>{
  const f=fixture();
  await assert.rejects(f.pkg.executors[CLIENTES_CASE_OPEN]!({eventId},{...principal,tenantId:"tenant_b"}));
  await assert.rejects(f.pkg.executors[CLIENTES_CASE_OPEN]!({eventId,tenantId:"tenant_a"},principal));
  assert.equal(f.writes(),0);
});
test("SLA exact minute, closing boundary, next workday and partial minute",()=>{
  const calendar={...DEFAULT_SLA_POLICY.calendar,timeZone:"UTC"};
  assert.equal(addBusinessMinutes(calendar,"2026-12-14T16:59:00.000Z",1),"2026-12-14T17:00:00.000Z");
  assert.equal(addBusinessMinutes(calendar,"2026-12-14T08:59:00.000Z",1),"2026-12-14T09:01:00.000Z");
  assert.equal(addBusinessMinutes(calendar,"2026-12-14T16:59:30.000Z",1),"2026-12-15T09:00:30.000Z");
});

test("historical receipt survives changed source and respects revocation",async()=>{
  const receipt:CaseOpeningReceipt={tenantId:principal.tenantId,actorId:principal.actorId,eventId,
    caseId:"case_"+"a".repeat(32),correlationId:"corr_1",inputDigest:"b".repeat(64),
    outcome:"confirmed",initialState:"new",version:0};
  const {outcome,initialState,version,...binding}=receipt;
  let mode:"allowed"|"denied"|"revoked"="allowed",reads=0,legacy=0;
  const source:AuthorizedOpeningSource={
    resolve:async()=>{legacy++;throw Error("mutable source no longer available");},
    resolveReceiptBinding:async()=>mode==="denied"||(mode==="revoked"&&reads>0)?null:binding,
  };
  const store:DurableOpeningStore={kind:"postgres",
    openPreparedCase:async()=>{throw Error("unexpected write");},
    getOpeningReceipt:async()=>{reads++;return receipt;}};
  const service=new CaseOpeningService(source,store);
  assert.deepEqual(await service.reconcile(principal,eventId),receipt);
  assert.equal(legacy,0);
  mode="denied";reads=0;
  await assert.rejects(service.reconcile(principal,eventId));
  assert.equal(reads,0);
  mode="revoked";
  await assert.rejects(service.reconcile(principal,eventId));
  assert.equal(reads,1);
  assert.equal(legacy,0);
  mode="allowed";reads=0;
  await assert.rejects(service.reconcile({...principal,tenantId:"tenant_b"},eventId));
  assert.equal(reads,0);
});

test("revoked admission before dispatch cannot write",async()=>{
  const f=fixture();f.revokeBeforeDispatch();
  await assert.rejects(f.pkg.executors[CLIENTES_CASE_OPEN]!({eventId},principal));
  assert.equal(f.writes(),0);
});
test("immutable package and malformed principal fail closed",async()=>{
  const f=fixture();
  assert.ok(Object.isFrozen(f.pkg.manifest.capabilities));
  assert.ok(Object.isFrozen(f.pkg.manifest.capabilities[0]!.inputs));
  assert.ok(Object.isFrozen(f.pkg.executors));
  const run=f.pkg.executors[CLIENTES_CASE_OPEN]!;
  for(const ctx of [{...principal,tenantId:" "},{...principal,actorId:" "},{...principal,signal:AbortSignal.abort()}])
    await assert.rejects(run({eventId},ctx));
  assert.equal(f.writes(),0);
});
