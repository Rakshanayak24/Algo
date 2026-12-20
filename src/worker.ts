import { Redis } from 'ioredis';

const redis=new Redis(process.env.REDIS_URL||'redis://127.0.0.1:6379');
const api=process.env.API_INTERNAL_URL||'http://127.0.0.1:3000';
const token=process.env.INTERNAL_JOB_TOKEN||'local-only-change-me';
const consumer=`worker-${process.pid}`;
const streams=(process.env.WORKER_STREAMS||'jobs:urgent,jobs:allocation').split(',').map(s=>s.trim()).filter(Boolean);
const stopped=new AbortController();
process.on('SIGTERM',()=>stopped.abort());process.on('SIGINT',()=>stopped.abort());
for(const stream of streams){try{await redis.xgroup('CREATE',stream,'workers','0','MKSTREAM');}catch(e){if(!(e as Error).message.includes('BUSYGROUP'))throw e;}}
console.log(`${consumer} ready; consuming ${streams.join(', ')}`);
const pause=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
async function nextMessage(stream:string){
  const claimed:any=await redis.call('XAUTOCLAIM',stream,'workers',consumer,'5000','0-0','COUNT','1');
  if(claimed?.[1]?.length)return [stream,claimed[1][0]] as const;
  const fresh:any=await redis.xreadgroup('GROUP','workers',consumer,'COUNT',1,'BLOCK',stream==='jobs:allocation'?1000:1,'STREAMS',stream,'>');
  if(!fresh?.[0]?.[1]?.length)return null;
  return [stream,fresh[0][1][0]] as const;
}
async function processMessage(stream:string,message:any){
  const [messageId,fields]=message as [string,string[]];const values:Record<string,string>={};for(let i=0;i<fields.length;i+=2)values[fields[i]!]=fields[i+1]!;
  let job:any;try{job=JSON.parse(values.job||'');if(!job?.id)throw Error('Malformed job payload');}catch(e){await redis.xadd('jobs:dead','*','stream',stream,'messageId',messageId,'error',(e as Error).message,'payload',values.job||'');await redis.xack(stream,'workers',messageId);return;}
  try{const response=await fetch(`${api}/internal/jobs/execute`,{method:'POST',headers:{'content-type':'application/json','x-worker-token':token},body:JSON.stringify(job),signal:AbortSignal.timeout(10000)});const body=await response.text();if(!response.ok)throw Object.assign(Error(body||`API returned ${response.status}`),{permanent:response.status>=400&&response.status<500});await redis.xack(stream,'workers',messageId);await redis.hset(`job:${job.id}`,'status','completed');}
  catch(e){const attempts=await redis.hincrby(`job-attempts:${job.id}`,'count',1);const permanent=!!(e as Error&{permanent?:boolean}).permanent;if(permanent||attempts>=5){await redis.xadd('jobs:dead','*','stream',stream,'messageId',messageId,'job',JSON.stringify(job),'error',(e as Error).message,'attempts',String(attempts));await redis.xack(stream,'workers',messageId);await redis.hset(`job:${job.id}`,'status','dead','error',(e as Error).message);return;}await redis.hset(`job:${job.id}`,'status','retrying','attempts',String(attempts));await pause(Math.min(1000*2**attempts,15000));}
}
while(!stopped.signal.aborted){let found=false;for(const stream of streams){try{const item=await nextMessage(stream);if(item){found=true;await processMessage(item[0],item[1]);break;}}catch(e){console.error(`queue read failed for ${stream}`,(e as Error).message);await pause(1000);}}if(!found)await pause(100);}
await redis.quit();
