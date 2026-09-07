import {execFileSync} from 'node:child_process';
import {writeFile} from 'node:fs/promises';
const project='project-20214079-3e84-4fbb-b9e';
const token=execFileSync('gcloud',['auth','print-access-token'],{encoding:'utf8'}).trim();
const response=await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts:lookup`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'x-goog-user-project':project,'Content-Type':'application/json'},body:JSON.stringify({email:[process.argv[2]]})});
const data=await response.json();if(!response.ok)throw Error(`Identity lookup failed: ${response.status} ${data.error?.status}`);
const user=data.users?.[0];if(!user||user.disabled||!user.emailVerified)throw Error('Verified active account required');
await writeFile(new URL('../../CareFlow_배포백업_20260907/demo-owner.json',import.meta.url),JSON.stringify({uid:user.localId}),{mode:0o600});
console.log('Verified active CareFlow account resolved; UID saved locally.');
