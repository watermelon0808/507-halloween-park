async page=>{
 await page.evaluate(()=>worldV1Review.setCamera([0,9,-220],[0,8,-365]));await page.waitForTimeout(500);await page.screenshot({path:'output/playwright/G-actual-lake-before.png'});return{image:'G-actual-lake-before.png'};
}
