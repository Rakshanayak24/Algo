import React from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';

type Role='candidate'|'board'|'department';
type Candidate={id:string;name:string};
type Principal={sub:string;role:Role};
type Status={candidate:Candidate;application:{status:string;feePaid:boolean;feeWaived:boolean};seat:{centreId:string;shift:number}|null;admitCard:{version:number;valid:boolean;qrUrl:string}|{status:string};result:{raw:number;normalised:number;rank:number;revision:number;revisionReason:string;keyVersion:number;normVersion:number;explanation:string[]}|null};

const API_BASE=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'');
const endpoint=(path:string)=>`${API_BASE}${path}`;

function App(){
  const[health,setHealth]=React.useState('checking');
  const[token,setToken]=React.useState(()=>localStorage.getItem('pariksha-session')||'');
  const[principal,setPrincipal]=React.useState<Principal|null>(null);
  const[username,setUsername]=React.useState('candidate-001');
  const[password,setPassword]=React.useState('');
  const[candidates,setCandidates]=React.useState<Candidate[]>([]);
  const[departmentEvents,setDepartmentEvents]=React.useState<any[]>([]);
  const[selected,setSelected]=React.useState('');
  const[view,setView]=React.useState<'home'|'application'|'admit'|'result'>('home');
  const[status,setStatus]=React.useState<Status|null>(null);
  const[history,setHistory]=React.useState<any[]>([]);
  const[qr,setQr]=React.useState('');
  const[error,setError]=React.useState('');
  const[notice,setNotice]=React.useState('');
  const[revisionReason,setRevisionReason]=React.useState('');
  const[busy,setBusy]=React.useState(false);

  React.useEffect(()=>{fetch(endpoint('/health')).then(r=>r.json()).then(x=>setHealth(x.status)).catch(()=>setHealth('offline'));},[]);
  React.useEffect(()=>{
    if(!token){setPrincipal(null);setCandidates([]);return;}
    const headers={Authorization:`Bearer ${token}`};
    fetch(endpoint('/api/v1/auth/me'),{headers}).then(async r=>{if(!r.ok)throw Error('Session expired');return r.json();}).then(async p=>{
      setPrincipal(p);
      if(p.role==='department'){
        const r=await fetch(endpoint('/api/v1/department/notifications'),{headers});if(!r.ok)throw Error('Could not load department notifications');setDepartmentEvents(await r.json());
      }else{
        const r=await fetch(endpoint('/api/v1/candidates'),{headers});if(!r.ok)throw Error('Could not load candidate records');setCandidates(await r.json());
      }
    }).catch(()=>{localStorage.removeItem('pariksha-session');setToken('');setPrincipal(null);});
  },[token]);

  async function signIn(e:React.FormEvent){e.preventDefault();setError('');setBusy(true);try{const r=await fetch(endpoint('/api/v1/auth/login'),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username,password})});const body=await r.json();if(!r.ok)throw Error(body.error||'Sign in failed');localStorage.setItem('pariksha-session',body.token);setToken(body.token);setPrincipal(body.principal);setPassword('');}catch(err){setError((err as Error).message);}finally{setBusy(false);}}
  function signOut(){localStorage.removeItem('pariksha-session');setToken('');setPrincipal(null);setView('home');setStatus(null);setNotice('');}
  async function api(path:string,init:RequestInit={}){const headers=new Headers(init.headers);headers.set('Authorization',`Bearer ${token}`);if(init.body&&!headers.has('content-type'))headers.set('content-type','application/json');return fetch(endpoint(path),{...init,headers});}
  async function open(id:string,v:'application'|'admit'|'result'){
    setSelected(id);setView(v);setError('');setQr('');setStatus(null);setHistory([]);
    try{const r=await api(`/api/v1/candidates/${id}/status`);const data=await r.json();if(!r.ok)throw Error(data.error||'Candidate status could not be loaded');setStatus(data);if(v==='result'){const h=await api(`/api/v1/results/${id}/history`);if(h.ok)setHistory(await h.json());}}
    catch(e){setError((e as Error).message);}
  }
  async function checkQr(){if(!selected)return;try{const r=await api(`/api/v1/qr/${selected}`);const d=await r.json();setQr(d.valid?`Valid · current card version ${d.version}`:'Invalid or replaced card');}catch{setQr('QR verification unavailable');}}
  async function runAllocation(){setError('');setNotice('Queueing allocation…');try{const r=await api('/api/v1/allocation/run',{method:'POST',body:'{}'});const j=await r.json();if(!r.ok)throw Error(j.error||'Could not queue allocation');for(let i=0;i<20;i++){await new Promise(resolve=>setTimeout(resolve,300));const status=await api(`/api/v1/jobs/${j.jobId}`);const state=await status.json();if(state.status==='completed'){setNotice(`Allocation completed (${JSON.parse(state.output).allocated} candidates).`);return;}if(state.status==='dead')throw Error(state.error||'Allocation job failed');}setNotice(`Allocation job ${j.jobId} is still queued; check the job status endpoint.`);}catch(e){setError((e as Error).message);setNotice('');}}
  async function publishResults(){setError('');setNotice('');try{const payload=revisionReason.trim()?{reason:revisionReason.trim()}:{};const r=await api('/api/v1/results/publish',{method:'POST',body:JSON.stringify(payload)});const result=await r.json();if(!r.ok)throw Error(result.error||'Results were not published');setNotice(`Revision ${result[0]?.revision??'created'} published for ${result.length} candidates.`);setRevisionReason('');}catch(e){setError((e as Error).message);}}
  const current=candidates.find(c=>c.id===selected);

  if(!principal)return <main className="auth-shell"><header><div className="mark">P</div><div><b>ParikshaHub</b><small>Saptagiri State Recruitment Board</small></div><span className="health">● {health}</span></header><section className="login-card"><p className="eyebrow">SECURE CANDIDATE AND STAFF PORTAL</p><h1>Sign in to continue</h1><p className="muted">Use a demo account for the candidate, board, or department view.</p><form onSubmit={signIn}><label>Username<input autoComplete="username" value={username} onChange={e=>setUsername(e.target.value)} required/></label><label>Password<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/></label>{error&&<p className="error">{error}</p>}<button className="action" disabled={busy}>{busy?'Signing in…':'Sign in'}</button></form><details><summary>Demo roles</summary><ul><li>Candidate: candidate-001 / Candidate-Demo-001!</li><li>Board: board-demo / Board-Demo-2026!</li><li>Department: department-demo / Department-Demo-2026!</li></ul></details></section><footer>Accessible, auditable public examination services <span>Helpdesk · Privacy · Status</span></footer></main>;

  if(principal.role==='department')return <main><header><div className="mark">P</div><div><b>ParikshaHub</b><small>Department notification inbox</small></div><span className="health">● {health}</span><button className="back" onClick={signOut}>Sign out</button></header><section className="detail"><p className="eyebrow">SIGNED DEPARTMENT FEED</p><h1>Result revisions</h1><p className="muted">Events remain visible after reconnecting; duplicate event IDs are safe to process.</p>{departmentEvents.length?<div className="candidate-list">{departmentEvents.map((e,i)=><div className="candidate-row" key={e.id||i}><span><b>{e.type}</b><small>Event {e.id} · Revision {(e.data as any)?.revision}</small></span><small>{new Date(e.at).toLocaleString()}</small></div>)}</div>:<div className="info-card">No published result revisions yet.</div>}</section><footer>Department feed · Signed delivery simulation</footer></main>;

  return <main><header><button className="brand" onClick={()=>setView('home')}><div className="mark">P</div><div><b>ParikshaHub</b><small>{principal.role==='board'?'Board operations':'Saptagiri State Recruitment Board'}</small></div></button><span className="account">{principal.role==='candidate'?`Candidate ${principal.sub}`:'Board administrator'}</span><span className="health">● {health}</span><button className="back" onClick={signOut}>Sign out</button></header>
  {principal.role==='board'&&<section className="admin-tools"><div><p className="eyebrow">BOARD OPERATIONS</p><h2>Exam controls</h2></div><div><button className="action" onClick={runAllocation}>Run allocation</button><label>Correction reason (required after first publication)<input value={revisionReason} onChange={e=>setRevisionReason(e.target.value)} maxLength={500} placeholder="Describe what changed and why"/></label><button className="action secondary" onClick={publishResults}>Publish result revision</button></div></section>}
  {notice&&<p className="notice">{notice}</p>}{error&&<p className="error">{error}</p>}
  {view==='home'?<><section className="hero"><p className="eyebrow">RECRUITMENT EXAMINATION · 2026</p><h1>One trusted place<br/>for your exam journey.</h1><p>Applications, admit cards and results, with a clear record at every step.</p><a href="#services">Explore candidate services <span>↓</span></a></section><section id="services"><div className="section-title"><div><p className="eyebrow">{principal.role==='board'?'BOARD CANDIDATE VIEW':'CANDIDATE PORTAL'}</p><h2>What do you need today?</h2></div><span className="count">{principal.role==='board'?candidates.length+' candidates':'Your application'}</span></div><div className="cards"><article><i>01</i><h3>Application status</h3><p>Check application and payment confirmation.</p><a href="#demo-candidates">View application ↓</a></article><article><i>02</i><h3>Admit card</h3><p>Check generation status and validate a QR card.</p><a href="#demo-candidates">Check admit card ↓</a></article><article><i>03</i><h3>Examination results</h3><p>See published marks with a revision history.</p><a href="#demo-candidates">View results ↓</a></article></div><div className="demo-list" id="demo-candidates"><div><p className="eyebrow">{principal.role==='board'?'CANDIDATES':'YOUR RECORD'}</p><h2>{principal.role==='board'?'Candidate records':'Examination services'}</h2><p className="muted">Personal records are scoped to the signed-in role.</p></div><div className="candidate-list">{candidates.map(c=><div className="candidate-row" key={c.id}><span><b>{c.name}</b><small>Application ID: {c.id}</small></span><div><button onClick={()=>open(c.id,'application')}>Application</button><button onClick={()=>open(c.id,'admit')}>Admit card</button><button onClick={()=>open(c.id,'result')}>Result</button></div></div>)}</div></div></section></>:<section className="detail"><button className="back" onClick={()=>setView('home')}>← Back to candidate portal</button>{status&&<><p className="eyebrow">{current?.id} · CANDIDATE SERVICES</p><h1>{view==='application'?'Application status':view==='admit'?'Admit card':'Examination result'}</h1><p className="muted">{status.candidate.name}</p>{view==='application'&&<div className="info-card"><span>Application</span><b>{status.application.status}</b><span>Examination fee</span><b>{status.application.feeWaived?'Waived':status.application.feePaid?'Paid':'Payment pending'}</b></div>}{view==='admit'&&<div className="info-card"><span>Centre</span><b>{status.seat?.centreId||'Allocation pending'}</b><span>Shift</span><b>{status.seat?.shift??'—'}</b><span>Card version</span><b>{'version'in status.admitCard?status.admitCard.version:'Not generated'}</b><button className="action" onClick={checkQr}>Verify QR status</button>{qr&&<strong className="qr-status">{qr}</strong>}</div>}{view==='result'&&<>{status.result?<><div className="score-card"><span>Final normalized marks</span><strong>{status.result.normalised.toFixed(2)}</strong><span>Merit rank</span><strong>#{status.result.rank}</strong></div><div className="info-card"><span>Raw marks</span><b>{status.result.raw}</b><span>Result revision</span><b>{status.result.revision}</b><span>Answer key version</span><b>{status.result.keyVersion}</b><span>Normalization version</span><b>{status.result.normVersion}</b></div><h3>How this result was calculated</h3><ul className="explanation">{status.result.explanation.map((line,i)=><li key={i}>{line}</li>)}</ul>{history.length>0&&<><h3>Revision history</h3><ul className="explanation">{history.map((h,i)=><li key={h.revision||i}>Revision {h.revision}: {h.result?`${h.result.normalised.toFixed(2)} marks · key v${h.result.keyVersion} · normalization v${h.result.normVersion}`:'No result'}</li>)}</ul></>}</>:<p>Results have not been published.</p>}</>}</>}</section>}
  <footer>Accessible, auditable public examination services <span>Helpdesk · Privacy · Status</span></footer></main>;
}

createRoot(document.getElementById('root')!).render(<App/>);
