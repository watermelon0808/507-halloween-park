async page=>{
 await page.evaluate(()=>{worldV1Review.send({type:'host',action:'night'});worldV1Review.setCamera([50,6.4,-132],[50,19,-160]);});
 await page.waitForFunction(()=>worldV1Review.stats().nightBlend>.999);await page.waitForTimeout(600);
 await page.screenshot({path:'output/playwright/world-v1-icon-integration/common-approach-night.png'});
 return{camera:{position:[50,6.4,-132],target:[50,19,-160]},pointLights:await page.evaluate(()=>worldV1Review.stage.scene.children.filter(x=>x.isPointLight&&x.visible).map(x=>({intensity:x.intensity,position:x.position.toArray()})))};
}
