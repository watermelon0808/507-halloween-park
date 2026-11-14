async page=>{
 const hit=await page.evaluate(async()=>{const T=await import('/vendor/three/build/three.module.js'),q=worldV1Review,r=new T.Raycaster();r.setFromCamera(new T.Vector2(.01,.05),q.stage.camera);return r.intersectObjects(q.stage.scene.children,true).filter(h=>h.object.name!=='park-sky-dome').slice(0,8).map(h=>({name:h.object.name,distance:h.distance,point:h.point.toArray()}));});
 await page.evaluate(()=>worldV1Review.setCamera([0,8,-118],[0,13,-260]));await page.waitForTimeout(1000);await page.screenshot({path:'output/playwright/G-lake-shore-before.png'});
 return {hit,states:await page.evaluate(()=>{const s=worldV1Review.stats();return{fps:s.fps,triangles:s.triangles,calls:s.calls,reflection:s.renderWork.reflection};})};
}
