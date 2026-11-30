// Run separately after job.playwright.js. Native Edge profile zoom can change
// CSS viewport sizes; assert actual innerWidth, not the requested window size.
// CDP captures avoid full-page screenshot reflow at a saved browser zoom.
async(page)=>{
  const cdp=await page.context().newCDPSession(page),checks=[],captures=[];
  const viewport=async(width,height)=>{
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true,screenWidth:width,screenHeight:height});
    const metrics=await page.evaluate(()=>({actual_width:innerWidth,actual_height:innerHeight,client_width:document.documentElement.clientWidth,scroll_width:document.documentElement.scrollWidth}));
    if(metrics.actual_width!==width || metrics.scroll_width>metrics.client_width)throw Error(JSON.stringify(metrics));
    return metrics;
  };
  const capture=async(filename)=>{
    await page.evaluate(()=>scrollTo(0,0));const m=await cdp.send('Page.getLayoutMetrics');
    const {data}=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,fromSurface:true,clip:{x:0,y:0,width:m.cssContentSize.width,height:m.cssContentSize.height,scale:1}});
    captures.push({filename,width:m.cssContentSize.width,height:m.cssContentSize.height,data});
  };
  await page.goto('http://localhost:5181/');await page.locator('.job-card').nth(5).waitFor();
  for(const width of [360,390,768,1024,1440])checks.push({name:`Home measured CSS width ${width}, no horizontal overflow`,status:'PASS',...await viewport(width,900)});
  await viewport(1440,1000);await capture('d01-home-desktop.png');
  await viewport(390,844);await capture('d01-home-mobile.png');
  await page.goto('http://localhost:5181/jobs/301');await page.locator('.detail-header').waitFor();await viewport(1440,1000);await capture('d01-detail-weekly-desktop.png');
  await page.goto('http://localhost:5181/jobs/302');await page.locator('.slot-list li').nth(1).waitFor();
  for(const width of [360,390,768,1440])checks.push({name:`Detail measured CSS width ${width}, no horizontal overflow`,status:'PASS',...await viewport(width,844)});
  await viewport(1440,1000);await capture('d01-detail-onetime-desktop.png');
  await viewport(390,844);await capture('d01-detail-mobile.png');
  await page.goto('http://localhost:5180/dev/locations');await page.getByLabel('Giá trị địa bàn đơn').waitFor();
  checks.push({name:'D07C preview measured CSS width 360, no horizontal overflow',status:'PASS',...await viewport(360,844)});
  await viewport(1440,1000);await capture('d01-d07c-desktop.png');
  await viewport(390,844);await capture('d01-d07c-mobile.png');
  return {status:'PASS',captured_at:new Date().toISOString(),browser:'Edge Playwright MCP / CDP CSS viewport emulation',note:'mobile:true used to neutralize native saved zoom; includes desktop-sized CSS layouts. Functional clicks tested separately.',checks,captures};
}
