// Additive migration only. Reads existing Cloud Run secret references in memory.
import {readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {Client}=createRequire(new URL('../careflow-backend/package.json',import.meta.url))('pg');
const project='project-20214079-3e84-4fbb-b9e';
const service=JSON.parse(execFileSync('gcloud',['run','services','describe','careflow-backend-test','--region=asia-northeast3',`--project=${project}`,'--format=json'],{encoding:'utf8'}));
const env={};
for(const e of service.spec.template.spec.containers[0].env){
 if(!e.name.startsWith('DB_'))continue;
 const secret=e.valueFrom?.secretKeyRef;
 env[e.name]=secret?execFileSync('gcloud',['secrets','versions','access',secret.key,`--secret=${secret.name}`,`--project=${project}`],{encoding:'utf8'}):e.value;
}
if(env.DB_NAME!=='careflow')throw new Error('Only careflow is authorized');
const client=new Client({host:env.DB_HOST,port:Number(env.DB_PORT),database:env.DB_NAME,user:env.DB_USER,password:env.DB_PASSWORD,ssl:env.DB_SSL==='true'?{rejectUnauthorized:false}:undefined,connectionTimeoutMillis:10000});
await client.connect();
try{
 const before=await client.query("SELECT table_name,column_name,data_type,is_nullable FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name,ordinal_position");
 const backup=new URL('../../CareFlow_배포백업_20260907/db-schema-before.json',import.meta.url);
 try{await writeFile(backup,JSON.stringify(before.rows,null,2),{flag:'wx',mode:0o600});}catch(e){if(e.code!=='EEXIST')throw e;}
 if(process.argv.includes('--apply'))await client.query(await readFile(new URL('../db/browser-fall-alerts.sql',import.meta.url),'utf8'));
 const status=await client.query("SELECT current_database() AS database,to_regclass('public.browser_fall_alerts') AS alerts,to_regclass('public.camera_pair_sessions') AS pairing");
 console.log(JSON.stringify(status.rows[0]));
}finally{await client.end();}
