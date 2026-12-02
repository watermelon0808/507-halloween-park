const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {chromium}=require(process.env.PLAYWRIGHT_ROOT||path.join(os.homedir(),'Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright'));
(async()=>{const dir=path.join(__dirname,'previews');await fs.mkdir(dir,{recursive:true});
const b=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11']});
try{const p=await b.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1});const errs=[];p.on('pageerror',e=>errs.push(String(e)));p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))errs.push(m.text())});
await p.goto('http://127.0.0.1:8933/art003/gardens/specimens.html');await p.waitForFunction(()=>window.sampleShow instanceof Function);
for(const key of ['gazania','shrub','tuft','sorrel']){await p.evaluate(k=>window.sampleShow(k),key);await p.waitForTimeout(220);
await p.screenshot({type:'jpeg',quality:94,path:path.join(dir,key+'.jpg'),style:'aside{display:none}'});}
if(errs.length)throw Error(errs.join('\n'));}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
