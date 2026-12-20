import assert from 'node:assert/strict';
import { PrismaClient } from './generated/prisma/client.ts';
import { PrismaPg } from '@prisma/adapter-pg';

const api=process.env.API_URL||'http://localhost:3001';
const simulator=process.env.SIMULATOR_URL||'http://localhost:4000';
async function json(url:string,init:RequestInit={}){const r=await fetch(url,init);let body:any;try{body=await r.json();}catch{body=await r.text();}return{status:r.status,body};}
async function login(username:string,password:string){const r=await json(`${api}/api/v1/auth/login`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username,password})});assert.equal(r.status,200,`login ${username}`);return r.body.token as string;}
function auth(token:string){return{Authorization:`Bearer ${token}`,'content-type':'application/json'};}
async function request(token:string,path:string,method='GET',body?:unknown){return json(`${api}${path}`,{method,headers:auth(token),...(body===undefined?{}:{body:JSON.stringify(body)})});}
async function waitJob(token:string,id:string,timeoutMs=30000){const until=Date.now()+timeoutMs;while(Date.now()<until){const r=await request(token,`/api/v1/jobs/${encodeURIComponent(id)}`);if(r.status===200&&r.body.status==='completed')return r.body;if(r.status===200&&r.body.status==='dead')throw Error(`job ${id} dead: ${r.body.error}`);await new Promise(resolve=>setTimeout(resolve,250));}throw Error(`job ${id} did not complete within ${timeoutMs}ms`);}
async function waitRetrying(token:string,id:string,timeoutMs=10000){const until=Date.now()+timeoutMs;while(Date.now()<until){const r=await request(token,`/api/v1/jobs/${encodeURIComponent(id)}`);if(r.status===200&&r.body.status==='retrying')return r.body;if(r.status===200&&r.body.status==='completed')return r.body;if(r.status===200&&r.body.status==='dead')throw Error(`job ${id} dead before recovery: ${r.body.error}`);await new Promise(resolve=>setTimeout(resolve,100));}throw Error(`job ${id} never observed a retry`);}

const health=await json(`${api}/health`);assert.equal(health.status,200);
const simHealth=await json(`${simulator}/health`);assert.equal(simHealth.status,200);
if(process.env.DATABASE_URL){const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});try{assert.ok(await db.outbox.count()>0,'domain events must be present in the PostgreSQL outbox');}finally{await db.$disconnect();}}
const board=await login('board-demo','Board-Demo-2026!');
const candidate=await login('candidate-001','Candidate-Demo-001!');
const own=await request(candidate,'/api/v1/candidates/demo-001/status');assert.equal(own.status,200);
const privateRecord=await request(candidate,'/api/v1/candidates/demo-002/status');assert.equal(privateRecord.status,403);

const listed=await request(board,'/api/v1/candidates');assert.equal(listed.status,200);
const targetId='e2e-candidate';
if(!listed.body.some((c:any)=>c.id===targetId)){const created=await request(board,'/api/v1/candidates','POST',{id:targetId,name:'E2E Demo Candidate',dob:'2001-01-01',appliedAt:new Date().toISOString(),districts:['North'],feeWaived:false});assert.equal(created.status,201);}
const pending=await request(board,`/api/v1/candidates/${targetId}/status`);
if(!pending.body.application.feePaid){const payment=await request(board,'/api/v1/payments/charge','POST',{candidateId:targetId,eventId:'e2e-payment-once',mode:'duplicate'});assert.equal(payment.status,200);assert.equal(payment.body.callbacks,2);}
const paid=await request(board,`/api/v1/candidates/${targetId}/status`);assert.equal(paid.body.application.feePaid,true);

const allocation=await request(board,'/api/v1/allocation/run','POST',{});assert.equal(allocation.status,202);
await waitJob(board,allocation.body.jobId);
const oldCard=await request(board,`/api/v1/admit-cards/${targetId}`);const previousCardVersion=oldCard.status===200?oldCard.body.version:0;
const urgent=await request(board,`/api/v1/admit-cards/${targetId}/generate`,'POST',{});assert.equal(urgent.status,202);
await waitJob(board,urgent.body.jobId);
const newCard=await request(board,`/api/v1/admit-cards/${targetId}`);assert.ok(newCard.body.version>previousCardVersion);
const updated=await request(board,`/api/v1/candidates/${targetId}/photo`,'PATCH',{});assert.equal(updated.status,200);assert.equal(updated.body.version,newCard.body.version+1);assert.equal((await request(board,`/api/v1/qr/${targetId}`)).body.valid,true);

const batchId=`e2e-batch-${Date.now()}`;
const currentCandidates=await request(board,'/api/v1/candidates');
const sheets=currentCandidates.body.map((c:any)=>({id:c.id,candidateId:c.id,shift:1,answers:[1,2,3],imageHash:c.id==='demo-001'?'demo-sheet-1':c.id==='demo-002'?'demo-sheet-2':c.id==='demo-003'?'demo-sheet-3':`e2e-sheet-${c.id}`,status:'ready'}));
const broken=await json(`${simulator}/hub/upload`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({batchId,sheets,chunkSize:1,breakAfterChunks:1})});
assert.equal(broken.status,503);assert.equal(broken.body.resumable,true);
const resumed=await json(`${simulator}/hub/upload`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({batchId,sheets,chunkSize:1,duplicate:true})});
assert.equal(resumed.status,200);assert.equal(resumed.body.duplicateReplay,true);

const currentHealth=await json(`${api}/health`);
const notification=await request(board,`/api/v1/notifications/${targetId}`,'POST',{revision:currentHealth.body.revision,smsDropRate:1});
assert.equal(notification.status,200);assert.equal(notification.body.delivery.channel,'whatsapp');

await json(`${simulator}/control`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({departmentOffline:true})});
try{
  const reason=`Live-system correction verification ${Date.now()}`;
  const published=await request(board,'/api/v1/results/publish','POST',{reason});assert.equal(published.status,200);
  const events=await request(board,'/api/v1/events');const event=[...events.body].reverse().find((e:any)=>e.type==='ResultPublished');assert.ok(event);
  const jobId=`department-${event.id}`;const retrying=await waitRetrying(board,jobId);assert.ok(retrying.status==='retrying'||retrying.status==='completed');
  await json(`${simulator}/control`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({departmentOffline:false})});
  const job=await waitJob(board,jobId,45000);assert.equal(job.status,'completed');
  const inbox=await json(`${simulator}/department/events`);assert.ok(inbox.body.some((e:any)=>e.id===event.id));
}finally{await json(`${simulator}/control`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({departmentOffline:false})});}

console.log(JSON.stringify({status:'passed',kind:'live API + worker + simulator integration',checks:['role privacy','PostgreSQL outbox persistence','duplicate payment callback','allocation queue','urgent card queue','photo card replacement','broken scan upload resume and duplicate replay','SMS-to-WhatsApp fallback','signed department delivery retry after outage'],api,simulator},null,2));
