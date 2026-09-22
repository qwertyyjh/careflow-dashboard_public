// One request at a time. Rendering never waits for this metadata poll.
export function statusPollDelay({viewing=false,hidden=false,failed=false,elapsed=0}={}){
  if(failed)return 1000;
  const interval=viewing&&!hidden?250:1000;
  return Math.max(50,interval-Math.max(0,Number.isFinite(elapsed)?elapsed:0));
}
