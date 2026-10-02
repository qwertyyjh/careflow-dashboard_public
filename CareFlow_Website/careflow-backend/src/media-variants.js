import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

// ponytail: only explicitly prepared recordings; add DB variant storage when automatic processing is needed.
const directory=new URL('../private-media/',import.meta.url);
const manifest=await readFile(new URL('manifest.json',directory),'utf8').then(JSON.parse).catch(error=>{
  if(error.code==='ENOENT')return {};
  throw error;
});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export function hasSkeleton(id,format){return Boolean(manifest[id]?.[format]);}
export async function skeletonMedia(id,format,original){
  const entry=manifest[id]?.[format];
  if(!entry||!Buffer.isBuffer(original)||hash(original)!==entry.originalSha256)return null;
  // IDs and formats are validated by the route; filenames never come from the request.
  const bytes=await readFile(new URL(`${id}.${format}`,directory));
  if(hash(bytes)!==entry.sha256)throw Error('Skeleton media integrity mismatch');
  return bytes;
}
