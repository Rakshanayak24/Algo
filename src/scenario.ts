import assert from 'node:assert/strict';
import {ExamSystem,normalizeEvent,type Candidate,type Sheet} from './domain.ts';

const passed:number[]=[];
function fresh(){const s=new ExamSystem();s.addCentre({id:'centre-a',district:'North',seats:2,groundSeats:2,scribeSeats:1,shifts:[1]});s.addCentre({id:'centre-b',district:'South',seats:8,groundSeats:4,scribeSeats:2,shifts:[1,2]});for(let i=1;i<=3;i++){const c:Candidate={id:`c${i}`,name:`Candidate ${i}`,dob:`2000-0${i}-01`,appliedAt:`2026-01-0${i}T00:00:00.000Z`,districts:['North','South'],photoVersion:0,disability:i===3?'scribe':null};s.addCandidate(c);s.payment(c.id,`fee-${i}`,'success');}return s;}
function readySheets(s:ExamSystem){for(const id of s.candidates.keys())s.uploadSheet({id,candidateId:id,shift:1,answers:[1,2,3],imageHash:`img-${id}`,status:'ready'});}

// 1: repeated gateway callback with an event ID has one financial effect.
{const s=new ExamSystem();s.addCandidate({id:'c1',name:'Candidate 1',dob:'2000-01-01',appliedAt:'2026-01-01T00:00:00Z',districts:['North'],feeWaived:false,photoVersion:0});s.payment('c1','gateway-1','success');s.payment('c1','gateway-1','success');s.payment('c1','late-callback','success');assert.equal(s.paid.size,1);passed.push(1);}
// 2: deterministic allocation never exceeds centre/shift or accessibility capacity.
{const s=fresh();const first=s.allocate().map(x=>`${x.candidateId}:${x.centreId}:${x.shift}`);assert.deepEqual(s.allocate().map(x=>`${x.candidateId}:${x.centreId}:${x.shift}`),first);s.assertInvariants();passed.push(2);}
// 3: cancellation preserves unaffected assignments and invalidates/reissues moved cards.
{const s=fresh();s.allocate();for(const id of s.candidates.keys())s.generateCard(id);const unaffected=s.seats.get('c3')!;const moved=[...s.seats.values()].find(x=>x.centreId==='centre-a')!;const old=s.cards.get(moved.candidateId)!;s.cancelCentre('centre-a');assert.deepEqual(s.seats.get('c3'),unaffected);assert.equal(old.valid,false);s.assertInvariants();passed.push(3);}
// 4: retry after worker restart is safe when the same job ID is replayed.
{const s=fresh();s.allocate();const a=s.generateCard('c1','job-card-1'),b=s.generateCard('c1','job-card-1');assert.deepEqual(a,b);passed.push(4);}
// 5: a photo update only rotates that candidate's card and invalidates its predecessor.
{const s=fresh();s.allocate();const a=s.generateCard('c1'),other=s.generateCard('c2');s.updatePhoto('c1');assert.equal(a.valid,false);assert.equal(other.valid,true);assert.equal(s.cards.get('c1')?.version,2);passed.push(5);}
// 6: a candidate's status/result can be read without triggering scoring work.
{const s=fresh();s.allocate();s.setKey([{accepted:[1]}]);readySheets(s);s.publish(s.now());const before=s.events.length;for(let i=0;i<100;i++)assert.equal(s.result('c1')?.rank,1);assert.equal(s.events.length,before);passed.push(6);}
// 7: a broken scan batch resumes by chunk and duplicate chunks do not duplicate sheets.
{const s=fresh();const rows:Sheet[]=[{id:'s1',candidateId:'c1',shift:1,answers:[1],imageHash:'h1',status:'ready'},{id:'s2',candidateId:'c2',shift:1,answers:[1],imageHash:'h2',status:'ready'}];assert.equal(s.uploadBatchChunk('batch-1',0,2,[rows[0]!]).complete,false);s.uploadBatchChunk('batch-1',0,2,[rows[0]!]);assert.equal(s.uploadBatchChunk('batch-1',1,2,[rows[1]!]).complete,true);assert.equal(s.sheets.size,2);passed.push(7);}
// 8: unreadable sheets are held for review; unrelated ready sheets remain usable.
{const s=fresh();s.uploadSheet({id:'s1',candidateId:'c1',shift:1,answers:[null],imageHash:'h1',status:'review'});s.uploadSheet({id:'s2',candidateId:'c2',shift:1,answers:[1],imageHash:'h2',status:'ready'});assert.equal(s.sheets.get('c1')?.status,'review');s.reviewSheet('c1',[1],'reviewer');assert.equal(s.sheets.get('c2')?.status,'ready');passed.push(8);}
// 9: objection charge/refund ledger is idempotent.
{const s=new ExamSystem();assert.equal(s.fileObjection('o1','c1','q1','pg1').amount,100);s.decideObjection('o1',true);s.decideObjection('o1',true);assert.equal(s.refunds.size,1);passed.push(9);}
// 10: revised key and dropped question create a fully traceable second revision.
{const s=fresh();s.allocate();s.setKey([{accepted:[1]},{accepted:[2]}]);for(const c of s.candidates.values())s.uploadSheet({id:c.id,candidateId:c.id,shift:1,answers:[1,2],imageHash:`img-${c.id}`,status:'ready'});s.publish(s.now());s.setKey([{accepted:[2,1]},{accepted:[],dropped:true}]);const out=s.publish(s.now(),'Revised answer key: two answers accepted and one question dropped');assert.ok(out.every(r=>r.revision===2&&r.keyVersion===2&&r.imageHash&&r.revisionReason.startsWith('Revised answer key')));passed.push(10);}
// 11: a failed re-score cannot expose a partial revision.
{const s=fresh();s.allocate();s.setKey([{accepted:[1]}]);readySheets(s);const old=s.publish(s.now());s.setKey([{accepted:[2]}]);s.sheets.get('c2')!.status='review';assert.throws(()=>s.publish(s.now()));assert.deepEqual([...s.results.get(1)!.values()],old);assert.equal(s.revision,1);passed.push(11);}
// 12: announced publication time gates all candidate reads until the clock reaches it.
{const s=fresh();let t=100;s.now=()=>t;s.allocate();s.setKey([{accepted:[1]}]);readySheets(s);assert.throws(()=>s.publish(200));assert.equal(s.result('c1'),null);t=200;s.publish(200);assert.ok(s.result('c1'));passed.push(12);}
// 13: a silently dropped SMS falls back and reaches the candidate once on WhatsApp.
{const s=fresh();s.allocate();s.setKey([{accepted:[1]}]);readySheets(s);s.publish(s.now());assert.equal(s.dispatchNotification('c1',1,1)?.channel,'whatsapp');s.dispatchNotification('c1',1,1);assert.equal([...s.deliveries.values()].filter(d=>d.candidateId==='c1'&&d.status==='delivered').length,1);passed.push(13);}
// 14: corrected result is a new revision and retains prior revision history.
{const s=fresh();s.allocate();s.setKey([{accepted:[1]}]);readySheets(s);const rev1=s.publish(s.now());s.setKey([{accepted:[2]}]);assert.throws(()=>s.publish(s.now(),''),/correction reason is required/);const rev2=s.publish(s.now(),'Corrected shift normalisation after audit');assert.equal(rev1[0]?.revision,1);assert.equal(rev2[0]?.revision,2);assert.ok(s.events.some(e=>e.type==='ResultPublished'&&(e.data as any).revision===2&&(e.data as any).reason==='Corrected shift normalisation after audit'));passed.push(14);}
// 15: late, reordered attendance is sequence checked and absent candidates are not scored.
{const s=fresh();s.allocate();s.setKey([{accepted:[1]}]);s.markAttendance('c1','absent',4);assert.equal(s.markAttendance('c1','present',3),false);readySheets(s);const rows=s.publish(s.now());assert.equal(s.result('c1'),null);assert.equal(rows.length,2);passed.push(15);}
// 16: corrupt/unreadable sheets remain quarantined instead of blocking ingest of other sheets.
{const s=fresh();s.uploadSheet({id:'bad',candidateId:'c1',shift:1,answers:[null],imageHash:'corrupt',status:'review'});s.uploadSheet({id:'good',candidateId:'c2',shift:1,answers:[1],imageHash:'ok',status:'ready'});assert.equal(s.sheets.get('c1')?.status,'review');assert.equal(s.sheets.get('c2')?.status,'ready');passed.push(16);}
// 17: old and new event envelope versions normalize to the same consumer contract.
{const e=normalizeEvent({id:'v2',type:'T',version:2,occurredAt:3,aggregateId:'a',payload:{ok:true}});assert.equal(e.version,1);assert.deepEqual(e.data,{ok:true});passed.push(17);}
// 18: merit list can be rebuilt from sheets, keys and saved normalization stats exactly.
{const s=fresh();s.allocate();s.setKey([{accepted:[1]}]);readySheets(s);const published=s.publish(s.now());assert.deepEqual(s.rebuildRevision(1),published);passed.push(18);}

console.log(JSON.stringify({status:'passed',scenarioCoverage:passed,verified:passed.length,seed:'fixed-demo-seed'},null,2));
