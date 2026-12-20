const base=process.env.API_URL||'http://localhost:3001';
const total=Number(process.env.REQUESTS||2000),concurrency=Number(process.env.CONCURRENCY||100),times:number[]=[];
const login=await fetch(`${base}/api/v1/auth/login`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:process.env.LOAD_USERNAME||'board-demo',password:process.env.LOAD_PASSWORD||'Board-Demo-2026!'})});
if(!login.ok)throw Error(`Load test login failed (${login.status})`);
const {token}=await login.json() as {token:string};let next=1;
async function run(){while(true){const i=next++;if(i>total)return;const id=`demo-${String((i-1)%3+1).padStart(3,'0')}`;const start=performance.now();const r=await fetch(`${base}/api/v1/results/${id}`,{headers:{Authorization:`Bearer ${token}`}});await r.arrayBuffer();times.push(performance.now()-start);if(!r.ok)throw Error(`Unexpected status ${r.status}`);}}
const begun=performance.now();await Promise.all(Array.from({length:concurrency},run));const seconds=(performance.now()-begun)/1000;times.sort((a,b)=>a-b);const p=(n:number)=>times[Math.min(times.length-1,Math.floor(times.length*n))]||0;
console.log(JSON.stringify({requests:total,concurrency,seconds,reqPerSec:total/seconds,p50ms:p(.5),p95ms:p(.95),p99ms:p(.99),dataset:'3 authenticated demo result rows'},null,2));
