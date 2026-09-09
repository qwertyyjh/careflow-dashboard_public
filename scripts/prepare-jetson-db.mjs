// Approved scope: inspect careflow, add only jetson_pair_codes, test isolated rows.
// Cloud credentials stay in subprocess/JS memory; never print raw config/errors.
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';
import {databaseConfig} from '../careflow-backend/src/db-config.js';
import {postgresPairStore} from '../careflow-backend/src/jetson-pair.js';
const {Pool}=createRequire(new URL('../careflow-backend/package.json',import.meta.url))('pg');
const project='project-20214079-3e84-4fbb-b9e';
const gcloud=(args)=>execFileSync('gcloud',[...args,`--project=${project}`],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
const service=JSON.parse(gcloud(['run','services','describe','careflow-backend-test','--region=asia-northeast3','--format=json']));
const env={};
const relevant=(name)=>name.startsWith('DB_')||['DATABASE_URL','PGSSLMODE'].includes(name);
const entries=service.spec.template.spec.containers[0].env.filter(e=>relevant(e.name));
for(const e of entries.filter(e=>!e.valueFrom))env[e.name]=e.value;
if(process.argv.includes('--backup-server')) {
  const backup=new URL('../../CareFlow_배포백업_20260907_보안연결/',import.meta.url);
  await mkdir(backup,{recursive:true});
  await writeFile(new URL('cloud-run-before.json',backup),JSON.stringify({
    capturedAt:new Date().toISOString(),project,service:'careflow-backend-test',
    revision:service.status.latestReadyRevisionName,traffic:service.status.traffic,
    envNames:service.spec.template.spec.containers[0].env.map(e=>e.name),dbTls:env.DB_SSL==='true',
    sourceTransmission:'Only careflow-backend upload list; no Sites repository push',
  },null,2),{flag:'wx',mode:0o600});
  console.log('Server revision and traffic backup saved without secret values.');
} else if(process.argv.includes('--tls-probe')) {
  // PostgreSQL SSLRequest only: do not obtain or send a DB password.
  const result=await new Promise(resolve=>{
    const socket=net.connect({host:env.DB_HOST,port:Number(env.DB_PORT)});
    socket.setTimeout(10000);
    socket.once('connect',()=>{const b=Buffer.alloc(8);b.writeInt32BE(8);b.writeInt32BE(80877103,4);socket.write(b);});
    socket.once('data',b=>{
      if(b[0]!==83){socket.destroy();resolve(b[0]===78?'unsupported':'unknown');return;}
      const secure=tls.connect({socket,servername:env.DB_HOST,rejectUnauthorized:true});
      secure.once('secureConnect',()=>{secure.destroy();resolve('verified');});
      secure.once('error',e=>{secure.destroy();resolve(`certificate-check-failed:${e.code}`);});
    });
    socket.once('timeout',()=>{socket.destroy();resolve('timeout');});
    socket.once('error',()=>resolve('unreachable'));
  });
  console.log(JSON.stringify({configuredTls:env.DB_SSL==='true',tlsNegotiation:result}));
} else {
  for(const e of entries.filter(e=>e.valueFrom)) {
    const s=e.valueFrom.secretKeyRef;
    env[e.name]=gcloud(['secrets','versions','access',s.key,`--secret=${s.name}`]);
  }
  // New preparation never sends a password over the old plaintext setting.
  env.DB_SSL='true';
  const cfg=databaseConfig(env);
  if(cfg.database!=='careflow')throw Error('Only careflow is authorized');
  const pool=new Pool({...cfg,max:2,connectionTimeoutMillis:10000,query_timeout:15000});
  try {
    const actual=await pool.query('SELECT current_database() AS name');
    if(actual.rows[0].name!=='careflow')throw Error('Database mismatch');
    const backup=new URL('../../CareFlow_배포백업_20260907_보안연결/',import.meta.url);
    await mkdir(backup,{recursive:true});
    const before=await pool.query("SELECT table_name,column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name,ordinal_position");
    const save=async(name,data)=>{
      try {await writeFile(new URL(name,backup),JSON.stringify(data,null,2),{flag:'wx',mode:0o600});}
      catch(e){if(e.code!=='EEXIST')throw e;}
    };
    await save('db-schema-before.json',before.rows);
    await save('cloud-run-before.json',{revision:service.status.latestReadyRevisionName,traffic:service.status.traffic,envNames:service.spec.template.spec.containers[0].env.map(e=>e.name),dbTls:env.DB_SSL==='true'});
    if(process.argv.includes('--apply'))await pool.query(await readFile(new URL('../db/jetson-pair-codes.sql',import.meta.url),'utf8'));
    const status=await pool.query("SELECT current_database() AS database,to_regclass('public.jetson_pair_codes') AS pairing,(SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls");
    const columns=await pool.query("SELECT column_name,data_type FROM information_schema.columns WHERE table_schema='public' AND table_name='jetson_pair_codes' ORDER BY ordinal_position");
    console.log(JSON.stringify({...status.rows[0],columns:columns.rows}));
    if(process.argv.includes('--test-state')) {
      const uid=`careflow-pair-qa-${randomUUID()}`;
      try {
        const store=postgresPairStore(pool);
        const made=await store(uid,'create',{offer:'v=0\r\n',room:'101',beds:6});
        if(made.status!==201)throw Error('Creation failed');
        const answers=await Promise.all([1,2].map(()=>store(uid,'claim',{code:made.body.code,room:'101',beds:6})));
        if(answers.filter(x=>x.status===200).length!==1)throw Error('Concurrent one-use check failed');
        console.log(JSON.stringify({isolatedDbTest:'passed',concurrentClaimSuccesses:1}));
      } finally {await pool.query('DELETE FROM public.jetson_pair_codes WHERE owner_uid=$1',[uid]);}
    }
  } catch(error) {
    console.error(JSON.stringify({operation:'careflow DB preparation',errorCode:error.code || 'CHECK_FAILED'}));
    process.exitCode=1;
  } finally {await pool.end();}
}
