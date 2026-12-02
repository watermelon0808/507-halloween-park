const path=require('node:path'),fs=require('node:fs/promises'),{spawn}=require('node:child_process');
const {chromium}=require(process.env.PLAYWRIGHT_LIBRARY||'C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright');
(async()=>{
 const child=spawn(process.execPath,[path.join(__dirname,'../entry/serve.mjs'),'18939'],{windowsHide:true}),out=path.join(__dirname,'previews');
 let browser;
 try{
  await fs.mkdir(out,{recursive:true});await new Promise((res,rej)=>{child.stdout.once('data',res);child.once('error',rej);});
  browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11']});
  const p=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1});const errors=[];p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('favicon'))errors.push(m.text());});p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))errors.push(r.url()+' '+r.status());});
  await p.goto('http://127.0.0.1:18939/art003/trees/specimens.html');await p.waitForFunction(()=>window.treeSpecimen);await p.evaluate(()=>window.treeSpecimen.ready);await p.addStyleTag({content:'nav,footer{visibility:hidden}'});
  const rows=[];for(let index=0;index<3;index++)for(const lod of ['near','far']){
   const state=await p.evaluate(([i,l])=>window.treeSpecimen.show(i,l,false),[index,lod]);
   const coverage=await p.evaluate(()=>window.treeSpecimen.measure());rows.push({state,coverage});
   await p.screenshot({path:path.join(out,state.id+'-'+lod+'.jpg'),quality:94});
   if(lod==='near'){await p.evaluate(i=>window.treeSpecimen.show(i,'near',true),index);await p.screenshot({path:path.join(out,state.id+'-leaves.jpg'),quality:94});}
  }
  await fs.writeFile(path.join(out,'coverage.json'),JSON.stringify({errors,rows},null,2));if(errors.length)throw Error(errors.join(' | '));
 }finally{if(browser)await browser.close();child.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
