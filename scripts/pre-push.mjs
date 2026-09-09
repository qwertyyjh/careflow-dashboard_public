// Install locally only after this folder has been connected to the reviewed GitHub repository.
// This script never pushes, merges, rebases, resets or changes the remote configuration.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();
const fail=message=>{console.error('Push 차단: '+message);process.exit(1);};
const [remote,url]=process.argv.slice(2);
if(remote!=='origin'||!['https://github.com/qwertyyjh/careflow-dashboard2.git','https://github.com/qwertyyjh/careflow-dashboard2','git@github.com:qwertyyjh/careflow-dashboard2.git'].includes(url))fail('허용한 GitHub 저장소인지 확인하세요.');
const updates=readFileSync(0,'utf8').trim().split('\n').filter(Boolean).map(line=>line.split(/\s+/));
if(updates.length!==1)fail('한 번에 개인 작업 브랜치 하나만 올리세요.');
const [localRef,sha,remoteRef]=updates[0];
if(!remoteRef.startsWith('refs/heads/codex/')||localRef!==remoteRef)fail('main·태그·다른 브랜치로 올릴 수 없습니다. codex/ 개인 브랜치를 사용하세요.');
try{
 if(git('status','--porcelain'))fail('기록하지 않은 변경이 있습니다. 먼저 변경을 검토하고 Commit하세요.');
 if(git('symbolic-ref','HEAD')!==localRef)fail('현재 개인 작업 브랜치와 Push 대상이 다릅니다.');
 git('fetch','--prune','origin');
 try{git('merge-base','--is-ancestor','refs/remotes/origin/main',sha);}catch{fail('최신 main이 반영되지 않았습니다. 먼저 Pull하고 개인 브랜치에 최신 main을 반영하세요.');}
 const tracking='refs/remotes/origin/'+remoteRef.slice('refs/heads/'.length);
 let exists=true;try{git('show-ref','--verify',tracking);}catch{exists=false;}
 if(exists){try{git('merge-base','--is-ancestor',tracking,sha);}catch{fail('같은 원격 브랜치의 변경이 빠져 있습니다. 먼저 Pull하고 충돌을 해결하세요.');}}
 execFileSync(process.execPath,[fileURLToPath(new URL('./verify.mjs',import.meta.url))],{stdio:'inherit'});
 console.log('최신 변경 반영과 검토본 검사를 통과했습니다. 개인 브랜치 Push만 허용합니다.');
}catch{fail('원격 확인 또는 검증에 실패했습니다. 네트워크·변경 상태를 확인하고 다시 실행하세요.');}
