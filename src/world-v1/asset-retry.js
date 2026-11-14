// A tunnel may abort a large transfer. Retry network failures, never malformed
// model data. The caller clears a final rejected promise from its own cache.
export async function loadModelWithRetry(loader,url,onProgress,{attempts=3,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),onRetry=()=>{}}={}){
 for(let attempt=0;attempt<attempts;attempt++){
  try{return await loader.loadAsync(attempt?url+(url.includes('?')?'&':'?')+'transferRetry='+attempt:url,onProgress);}
  catch(error){const transport=error instanceof TypeError&&/fetch|network|load failed/i.test(error.message)||/network|http2|failed to fetch|load failed|http error 5\d\d/i.test(error?.message||'');if(!transport||attempt+1>=attempts)throw error;onRetry(attempt+1,error);await wait(500*(attempt+1));}
 }
}
