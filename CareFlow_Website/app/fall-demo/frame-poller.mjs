// Serial, latest-only fallback: never build a queue of camera requests.
export function createFramePoller({load,onFrame,onError,setTimer=setTimeout,clearTimer=clearTimeout,interval=1000,maxRetryDelay=15000}) {
  let active=false,busy=false,timer,epoch=0,failures=0;
  async function tick(){
    if(!active||busy)return;
    busy=true;const version=epoch;
    try{const value=await load();if(active&&epoch===version){await onFrame(value);failures=0;}}
    catch(error){if(active&&epoch===version){failures++;onError(error);if([401,403].includes(error?.status))active=false;}}
    finally{busy=false;if(active)timer=setTimer(tick,Math.min(interval*2**Math.min(failures,4),maxRetryDelay));}
  }
  return {start(){if(active)return;active=true;epoch++;void tick();},stop(){active=false;epoch++;clearTimer(timer);}};
}

export function videoRecoveryDue({now,lastFrame,startedAt,onscreen,hidden}) {
  return onscreen&&!hidden&&now-(lastFrame||startedAt)>=3000;
}
