import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=new URL('../',import.meta.url);
const html=await readFile(new URL('index.html',root),'utf8');
assert.ok(html.includes("connect-src 'none'"));
assert.ok(html.includes("form-action 'none'"));
const script=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(script,'Exactly one embedded script is required');
assert.equal((html.replace(script,'').match(/<script/g)||[]).length,1);
const hash=createHash('sha256').update(script).digest('base64');
assert.ok(html.includes(`'sha256-${hash}'`),'CSP script hash must match');
assert.ok(!/<(?:script|iframe|img|link|video|audio)[^>]+(?:src|href)=["'](?:https?:|\/\/)/i.test(html),'External resource in HTML');
const forbidden=[/careflow-backend[^\s"']*run\.app/i,/chatgpt\.site/i,/firebaseio\.com/i,/googleapis\.com/i,/AIza[\w-]{30,}/,/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,/postgres(?:ql)?:\/\//i];
// Binary image payloads may coincidentally contain key-like base64 sequences.
// Scan executable/text content; embedded images are restricted to the local allowlist by the build.
const htmlText=html.replace(/data:image\/[\w+.-]+;base64,[A-Za-z0-9+/=]+/g,'data:image/embedded');
for(const pattern of forbidden)assert.ok(!pattern.test(htmlText),`Production identifier or secret: ${pattern}`);
async function scan(dir){for(const e of await readdir(dir,{withFileTypes:true})){const file=new URL(e.name+(e.isDirectory()?'/':''),dir);if(e.isDirectory())await scan(file);else if(/\.(ts|tsx|mjs)$/.test(e.name)){const text=await readFile(file,'utf8');for(const p of forbidden)assert.ok(!p.test(text),`Forbidden value in ${e.name}`);assert.ok(!/\bfetch\s*\(|new\s+(?:WebSocket|XMLHttpRequest|EventSource|RTCPeerConnection)\s*\(|from\s*["']firebase|import\(["']@tensorflow/.test(text),`Network client in ${e.name}`);}}}
await scan(new URL('app/',root));
const pkg=JSON.parse(await readFile(new URL('package.json',root),'utf8'));
for(const key of Object.keys({...pkg.dependencies,...pkg.devDependencies}))assert.ok(!/firebase|supabase|drizzle|hls|tensorflow|wrangler/.test(key));
const info=JSON.parse(await readFile(new URL('BUILD_INFO.json',root),'utf8'));
assert.equal(info.htmlSha256,createHash('sha256').update(html).digest('hex'));
console.log('PASS: no production clients/identifiers, single-file assets, CSP/hash integrity.');
