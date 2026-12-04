import {z} from "zod";
import {CASE_STATES} from "./cases.ts";
const ref=z.string().trim().min(1).max(256);
export const caseBriefSchema=z.object({caseRef:ref,state:z.enum(CASE_STATES),version:z.number().int().nonnegative(),requestRef:ref,scopeRef:ref.optional(),resolutionEvidenceRef:ref.optional(),handoffState:z.enum(["none","proposed","offered","acknowledged","working","completed","returned"]),handoffAckRef:ref.optional()}).strict();
export function prepareCaseBrief(raw:unknown){
 const c=caseBriefSchema.parse(raw);
 const handoffPending=["proposed","offered"].includes(c.handoffState);
 const humanActive=["acknowledged","working"].includes(c.handoffState);
 const handoffUnverified=["acknowledged","working","completed","returned"].includes(c.handoffState)&&!c.handoffAckRef;
 const resolved=c.state==="resolved"&&!!c.resolutionEvidenceRef;
 const phase=handoffPending||handoffUnverified?"blocked_explanation":humanActive?"handoff":resolved?"result_explanation":c.state==="resolved"?"blocked_explanation":c.state==="closed"?"explanation":!c.scopeRef||c.state==="waiting_customer"?"parameter_request":c.state==="waiting_internal"?"blocked_explanation":"explanation";
 return {caseRef:c.caseRef,version:c.version,phase,resolutionClaim:resolved&&!handoffPending&&!handoffUnverified&&!humanActive,acknowledgedHandoff:humanActive&&!!c.handoffAckRef,draftOnly:true as const,authorizesEffect:false as const};
}
export const bookingPresentationSchema=z.object({state:z.enum(["requested","availability_observed","proposed","confirmed","unknown","cancelled"]),confirmationRef:ref.optional()}).strict();
export function bookingPresentation(raw:unknown){
 const b=bookingPresentationSchema.parse(raw);
 return {phase:b.state==="confirmed"&&b.confirmationRef?"result_explanation":b.state==="unknown"||b.state==="confirmed"?"blocked_explanation":"explanation",confirmed:b.state==="confirmed"&&!!b.confirmationRef,authorizesEffect:false as const};
}
