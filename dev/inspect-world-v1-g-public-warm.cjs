async page=>{
 try{await page.waitForFunction(()=>worldV1Review?.stats().ready,null,{timeout:30000});}catch{}
 const state=await page.evaluate(()=>({ready:window.worldV1Review?.stats().ready,playing:window.worldV1Review?.stats().playing,loading:document.querySelector('#load-text').textContent,connection:document.querySelector('#connection').textContent,loaded:window.worldV1Review?.stats().loaded}));
 if(state.ready&&!state.playing){await page.click('#enter');await page.waitForFunction(()=>worldV1Review.stats().playing,null,{timeout:20000});}
 return{...state,playingAfter:await page.evaluate(()=>worldV1Review?.stats().playing)};
}
