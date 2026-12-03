'use strict';
const {workflowService}=require('../services/workflowService');
function startJobLifecycleWorker({intervalMs=60000,onError=()=>console.error('LIFECYCLE_SWEEP_FAILED'),...options}={}) {
  const service=workflowService(options);let stopped=false,timer,running;
  function run() {
    if(stopped)return Promise.resolve();
    if(running)return running;
    clearTimeout(timer);
    running=service.sweep({shouldStop:()=>stopped}).catch(onError).finally(()=>{
      running=null;
      if(!stopped) {timer=setTimeout(run,intervalMs);timer.unref();}
    });
    return running;
  }
  const ready=run();
  return {ready,run,async stop() {stopped=true;clearTimeout(timer);await running;}};
}
module.exports={startJobLifecycleWorker};
