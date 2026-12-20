import {createHmac,scryptSync,timingSafeEqual} from 'node:crypto';

export type Role='candidate'|'board'|'department';
export type Principal={sub:string;role:Role;exp:number};
const accounts=[
  {username:'candidate-001',password:'Candidate-Demo-001!',role:'candidate' as const,sub:'demo-001'},
  {username:'candidate-002',password:'Candidate-Demo-002!',role:'candidate' as const,sub:'demo-002'},
  {username:'candidate-003',password:'Candidate-Demo-003!',role:'candidate' as const,sub:'demo-003'},
  {username:'board-demo',password:'Board-Demo-2026!',role:'board' as const,sub:'board-demo'},
  {username:'department-demo',password:'Department-Demo-2026!',role:'department' as const,sub:'department-demo'}
];
const credentials=accounts.map(a=>({...a,hash:scryptSync(a.password,'parikshahub-demo-v1',32)}));
const secret=process.env.AUTH_SECRET||'local-only-auth-secret-change-before-deploy';
const b64=(s:string)=>Buffer.from(s).toString('base64url');
export function login(username:string,password:string){const account=credentials.find(a=>a.username===username);if(!account)return null;const hash=scryptSync(password,'parikshahub-demo-v1',32);if(!timingSafeEqual(hash,account.hash))return null;const payload:Principal={sub:account.sub,role:account.role,exp:Math.floor(Date.now()/1000)+4*60*60};const body=b64(JSON.stringify(payload));const signature=createHmac('sha256',secret).update(body).digest('base64url');return{token:`${body}.${signature}`,principal:{sub:payload.sub,role:payload.role}};}
export function verifyToken(token:string):Principal|null{const parts=token.split('.');if(parts.length!==2)return null;const expected=createHmac('sha256',secret).update(parts[0]!).digest();let supplied:Buffer;try{supplied=Buffer.from(parts[1]!.replace(/-/g,'+').replace(/_/g,'/'),'base64');}catch{return null;}if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return null;try{const p=JSON.parse(Buffer.from(parts[0]!.replace(/-/g,'+').replace(/_/g,'/'),'base64').toString()) as Principal;if(!p.sub||!['candidate','board','department'].includes(p.role)||p.exp<=Date.now()/1000)return null;return p;}catch{return null;}}
