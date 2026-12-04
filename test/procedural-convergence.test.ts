import {test} from "node:test";
import assert from "node:assert/strict";
import {prepareCaseBrief,bookingPresentation} from "../src/domain/procedural.ts";
const base={caseRef:"c1",state:"resolved",version:1,requestRef:"req",scopeRef:"scope",handoffState:"none"};
test("closed does not mean resolved",()=>assert.equal(prepareCaseBrief({...base,state:"closed",resolutionEvidenceRef:"r"}).resolutionClaim,false));
test("resolution requires evidence",()=>{assert.equal(prepareCaseBrief(base).resolutionClaim,false);assert.equal(prepareCaseBrief({...base,resolutionEvidenceRef:"r"}).resolutionClaim,true);});
test("handoff offer is not acknowledgement",()=>{assert.equal(prepareCaseBrief({...base,handoffState:"offered",resolutionEvidenceRef:"r"}).resolutionClaim,false);assert.equal(prepareCaseBrief({...base,handoffState:"acknowledged"}).acknowledgedHandoff,false);});
test("availability is not booking",()=>{assert.equal(bookingPresentation({state:"availability_observed",confirmationRef:"r"}).confirmed,false);assert.equal(bookingPresentation({state:"confirmed"}).confirmed,false);assert.equal(bookingPresentation({state:"confirmed",confirmationRef:"r"}).confirmed,true);});
test("reject injected authority",()=>assert.throws(()=>prepareCaseBrief({...base,authorized:true})));
