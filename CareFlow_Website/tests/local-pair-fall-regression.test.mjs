import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createFallRouter} from '../careflow-backend/src/fall-demo.js';
import {createJetsonPairRouter} from '../careflow-backend/src/jetson-pair.js';
import {pairingTransition, CODE_TTL_MS} from '../careflow-backend/src/jetson-pair-state.js';

const express = createRequire(new URL('../careflow-backend/package.json', import.meta.url))('express');

// Real Express routes over loopback HTTP. DB and identity are deterministic
// fixtures: these tests do not connect to PostgreSQL, Firebase or a camera.
async function serve(app) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    async request(path, uid, body, method = body === undefined ? 'GET' : 'POST') {
      const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
        method,
        headers: {'Content-Type': 'application/json', ...(uid ? {Authorization: `Bearer ${uid}`} : {})},
        ...(body === undefined ? {} : {body: JSON.stringify(body)}),
      });
      return {status: res.status, body: await res.json()};
    },
    close: () => new Promise(resolve => server.close(resolve)),
  };
}

async function pairFixture() {
  let now = 1_800_000_000_000;
  const states = new Map();
  const app = express();
  app.use('/pair', createJetsonPairRouter({
    pool: {query: async () => ({rows: [{name: 'careflow'}]})},
    auth: {verifyIdToken: async uid => ({uid}), getUser: async () => ({disabled: false, emailVerified: true})},
    env: {CAMERA_PAIRING_ENABLED: 'true', FALL_DEMO_ALLOWED_UIDS: 'owner,other'},
    store: async (uid, action, body) => {
      const result = pairingTransition(states.get(uid), action, body, now);
      states.set(uid, result.state);
      return result;
    },
  }));
  return {...await serve(app), advance: ms => {now += ms;}};
}

test('HTTP code succeeds one millisecond before expiry and fails exactly at expiry', async () => {
  for (const elapsed of [CODE_TTL_MS - 1, CODE_TTL_MS]) {
    const f = await pairFixture();
    try {
      const issued = await f.request('/pair/create', 'owner', {offer: 'v=0', room: '101', beds: 2});
      assert.equal(issued.status, 201);
      f.advance(elapsed);
      const claim = await f.request('/pair/claim', 'owner', {code: issued.body.code, room: '101', beds: 2});
      assert.equal(claim.status, elapsed < CODE_TTL_MS ? 200 : 400);
    } finally {await f.close();}
  }
});

test('HTTP consumed code cannot be reused and an expired poll cannot revive it', async () => {
  const f = await pairFixture();
  try {
    const issued = await f.request('/pair/create', 'owner', {offer: 'v=0', room: '101', beds: 2});
    const claim = {code: issued.body.code, room: '101', beds: 2};
    assert.equal((await f.request('/pair/claim', 'owner', claim)).status, 200);
    assert.equal((await f.request('/pair/claim', 'owner', claim)).status, 400);
    f.advance(CODE_TTL_MS);
    assert.equal((await f.request('/pair/poll', 'owner', {id: issued.body.id, receiverToken: issued.body.receiverToken})).status, 410);
    assert.equal((await f.request('/pair/claim', 'owner', claim)).status, 400);
  } finally {await f.close();}
});

async function fallFixture(options = {}) {
  const events = new Map();
  const statements = [];
  let transaction, releases = 0, failInsert = options.failInsert || false;
  const result = rows => ({rows, rowCount: rows.length});
  const query = async (sql, args = []) => {
    statements.push({sql, args});
    if (sql === 'BEGIN') {transaction = new Map(events); return result([]);}
    if (sql === 'COMMIT') {events.clear(); for (const [k,v] of transaction) events.set(k,v); transaction = undefined; return result([]);}
    if (sql === 'ROLLBACK') {transaction = undefined; return result([]);}
    if (sql.includes('pg_advisory_xact_lock')) return result([]);
    if (sql.includes('current_database')) return result([{name: options.database || 'careflow'}]);
    if (sql.includes("to_regclass('public.fall_events')")) return result([{active:false}]);
    const data = transaction || events;
    if (sql.startsWith('SELECT event_id,owner_uid')) return result(data.has(args[0]) ? [data.get(args[0])] : []);
    if (sql.startsWith('SELECT count(*)')) return result([{n: options.existingCount ?? data.size}]);
    if (sql.startsWith('INSERT INTO public.browser_fall_alerts')) {
      if (failInsert) {failInsert = false; throw new Error('fixture write failure');}
      const [event_id,owner_uid,source_id,started_at,detected_at,rule_version,hospital_domain_id] = args;
      assert.equal(data.has(event_id), false, 'duplicate insert must not reach the DB fixture');
      data.set(event_id, {event_id,owner_uid,source_id,started_at,detected_at,rule_version,hospital_domain_id,acknowledged_at:null,acknowledged_by:null});
      return result([]);
    }
    if (sql.startsWith('SELECT event_id,source_id')) return result([...data.values()].filter(e => e.owner_uid === args[0] && (args[1] || e.hospital_domain_id===args[2])));
    if (sql.startsWith('UPDATE public.browser_fall_alerts')) {
      const row = data.get(args[0]);
      if (!row || row.owner_uid !== args[1] || (!args[2] && row.hospital_domain_id!==args[3])) return result([]);
      row.acknowledged_at ??= new Date().toISOString();
      row.acknowledged_by ??= args[1];
      return result([{event_id:row.event_id,acknowledged_at:row.acknowledged_at}]);
    }
    if (sql === 'SELECT event_id FROM public.browser_fall_alerts LIMIT 0') return result([]);
    throw new Error(`Unhandled fixture query: ${sql}`);
  };
  const pool = {query, connect: async () => {
    if (options.failConnect) throw new Error('fixture connection failure');
    return {query, release: () => {releases++;}};
  }};
  const app = express();
  app.use('/fall', createFallRouter({
    pool,
    requireIdentity: (req,res,next) => {
      const uid = req.get('authorization')?.replace('Bearer ', '');
      if (!uid) return res.status(401).json({error:'fixture authentication required'});
      req.identity = {uid}; req.access={isAdmin:false,hospitalId:'hospital-a'}; next();
    },
    auth: {getUser: async () => ({disabled:options.disabled || false,emailVerified:true})},
    env: {FALL_DEMO_ENABLED:'true',FALL_DEMO_ALLOWED_UIDS:'owner,other'},
  }));
  return {...await serve(app), events, statements, releases: () => releases};
}

function event(overrides = {}) {
  const end = Date.now() - 1000;
  return {eventId:randomUUID(),sourceId:'pc:local-test',startedAt:new Date(end-3000).toISOString(),detectedAt:new Date(end).toISOString(),eventType:'fall_suspected',ruleVersion:'bed-demo-1',...overrides};
}

test('HTTP valid event commits the exact authenticated metadata and releases connection', async () => {
  const f = await fallFixture(); const e = event();
  try {
    assert.equal((await f.request('/fall/events', 'owner', e)).status, 201);
    const row = f.events.get(e.eventId);
    assert.deepEqual([row.owner_uid,row.source_id,row.started_at,row.detected_at,row.rule_version], ['owner',e.sourceId,e.startedAt,e.detectedAt,e.ruleVersion]);
    assert.equal(f.events.size, 1); assert.equal(f.releases(), 1);
    assert.equal(f.statements.some(s => s.sql === 'COMMIT'), true);
    assert.equal(f.statements.some(s => s.sql === 'ROLLBACK'), false);
    assert.equal(f.statements.some(s => s.sql.includes('pg_advisory_xact_lock')), true);
    assert.equal((await f.request('/fall/events', 'owner')).body.events[0].event_id, e.eventId);
  } finally {await f.close();}
});

test('HTTP retry keeps one event; another owner cannot reuse the same event ID', async () => {
  const f = await fallFixture(); const e = event();
  try {
    assert.equal((await f.request('/fall/events', 'owner', e)).status, 201);
    const retry = await f.request('/fall/events', 'owner', e);
    assert.equal(retry.status, 200); assert.equal(retry.body.duplicate, true);
    assert.equal((await f.request('/fall/events', 'other', e)).status, 409);
    assert.equal(f.events.size, 1);
    assert.equal(f.statements.filter(s => s.sql.startsWith('INSERT')).length, 1);
  } finally {await f.close();}
});

test('HTTP listing and acknowledgement isolate owners and retain the first acknowledgement', async () => {
  const f = await fallFixture(); const e = event();
  try {
    await f.request('/fall/events', 'owner', e);
    assert.deepEqual((await f.request('/fall/events', 'other')).body.events, []);
    assert.equal((await f.request(`/fall/events/${e.eventId}/acknowledge`, 'other', {})).status, 403);
    const first = await f.request(`/fall/events/${e.eventId}/acknowledge`, 'owner', {});
    assert.equal(first.status, 200);
    assert.equal((await f.request(`/fall/events/${e.eventId}/acknowledge`, 'owner', {})).body.event.acknowledged_at, first.body.event.acknowledged_at);
    assert.equal(f.events.get(e.eventId).acknowledged_by, 'owner');
  } finally {await f.close();}
});

test('HTTP event rejects 2999ms, forged owner, images and bad metadata before INSERT', async () => {
  const f = await fallFixture(); const e = event();
  try {
    const invalid = [
      {...e, startedAt:new Date(Date.parse(e.detectedAt)-2999).toISOString()},
      {...e, owner_uid:'other'}, {...e, video:'data:video/mp4;base64,fixture'},
      {...e, eventId:'not-a-uuid'}, {...e, sourceId:'https://example.test/video'},
      {...e, ruleVersion:'unknown'}, {...e, detectedAt:'invalid-date'},
    ];
    for (const body of invalid) assert.equal((await f.request('/fall/events','owner',body)).status,400);
    assert.equal(f.statements.some(s => s.sql.startsWith('INSERT')),false);
    assert.equal((await f.request('/fall/events','owner',e)).status,201);
  } finally {await f.close();}
});

test('HTTP daily limit accepts event 200 and rejects event 201', async () => {
  for (const existingCount of [199,200]) {
    const f = await fallFixture({existingCount});
    try {
      assert.equal((await f.request('/fall/events','owner',event())).status,existingCount===199?201:429);
      assert.equal(f.events.size,existingCount===199?1:0);
    } finally {await f.close();}
  }
});

test('HTTP failed INSERT rolls back and same-ID retry succeeds without duplicate data', async () => {
  const f = await fallFixture({failInsert:true}); const e = event();
  try {
    assert.equal((await f.request('/fall/events','owner',e)).status,503);
    assert.equal(f.events.size,0);assert.equal(f.releases(),1);
    assert.equal(f.statements.some(s=>s.sql==='ROLLBACK'),true);
    assert.equal((await f.request('/fall/events','owner',e)).status,201);
    assert.equal(f.events.size,1);assert.equal(f.releases(),2);
  } finally {await f.close();}
  const unavailable = await fallFixture({failConnect:true});
  try {assert.equal((await unavailable.request('/fall/events','owner',event())).status,503);}
  finally {await unavailable.close();}
});

test('HTTP unauthenticated, unapproved, disabled and wrong-DB event writes are blocked', async () => {
  for (const [options,uid,status] of [[{},undefined,401],[{},'outsider',403],[{disabled:true},'owner',403],[{database:'wrong'},'owner',503]]) {
    const f = await fallFixture(options);
    try {
      assert.equal((await f.request('/fall/events',uid,event())).status,status);
      assert.equal(f.events.size,0);
      assert.equal(f.statements.some(s=>s.sql.startsWith('INSERT')),false);
    } finally {await f.close();}
  }
});
