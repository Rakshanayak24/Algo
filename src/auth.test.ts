import {test} from 'node:test';
import assert from 'node:assert/strict';
import {login,verifyToken} from './auth.ts';

test('role login issues an expiring signed token and rejects bad credentials or tampering',()=>{
  const session=login('candidate-001','Candidate-Demo-001!');
  assert.ok(session);
  assert.deepEqual(session.principal,{sub:'demo-001',role:'candidate'});
  assert.equal(verifyToken(session.token)?.sub,'demo-001');
  assert.equal(verifyToken(`${session.token}x`),null);
  assert.equal(login('candidate-001','wrong-password'),null);
});

test('demo board and department credentials issue only their named roles',()=>{
  assert.equal(login('board-demo','Board-Demo-2026!')?.principal.role,'board');
  assert.equal(login('department-demo','Department-Demo-2026!')?.principal.role,'department');
});
