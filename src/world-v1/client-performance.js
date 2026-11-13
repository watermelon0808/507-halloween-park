// A bounded, opt-in CPU record. Renderer submission time is not GPU time.
export function createClientProfiler({enabled=false,clock=()=>performance.now(),capacity=180}={}){
 const samples=new Map();let counts={};
 function record(name,ms){if(!enabled||!Number.isFinite(ms))return;let row=samples.get(name);if(!row){row={values:new Float64Array(capacity),next:0,count:0};samples.set(name,row);}row.values[row.next]=Math.max(0,ms);row.next=(row.next+1)%capacity;row.count=Math.min(capacity,row.count+1);}
 return {start:()=>enabled?clock():0,end:(name,start)=>{if(enabled)record(name,clock()-start);},record,setCounts:values=>{counts=values;},reset(){samples.clear();counts={};},stats(){const timing={};for(const[name,row]of samples){const values=Array.from(row.values.subarray(0,row.count)).sort((a,b)=>a-b);timing[name]={samples:values.length,meanMs:values.reduce((a,b)=>a+b,0)/values.length,p95Ms:values[Math.min(values.length-1,Math.floor(values.length*.95))],maxMs:values.at(-1)};}return{enabled,scope:'Main-thread CPU durations; render is command submission, not a GPU timer.',timing,counts};}};
}
