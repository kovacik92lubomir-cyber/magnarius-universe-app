await (async function localChrome(){
  const {spawn}=await import("node:child_process");
  const {mkdtempSync}=await import("node:fs");
  const {tmpdir}=await import("node:os");
  const user=mkdtempSync(tmpdir()+"/cp71-test-");
  const browser=spawn("google-chrome",["--headless","--disable-gpu","--disable-background-networking","--no-first-run","--user-data-dir="+user,"--remote-debugging-pipe","about:blank"],{stdio:["ignore","ignore","ignore","pipe","pipe"]});
  const pending=new Map();let id=0,buf="",sessionId;
  browser.stdio[4].setEncoding("utf8").on("data",chunk=>{
    buf+=chunk;
    for(let i;(i=buf.indexOf("\0"))>=0;){
      const response=JSON.parse(buf.slice(0,i));buf=buf.slice(i+1);
      const job=pending.get(response.id);
      if(job){pending.delete(response.id);clearTimeout(job.timer);response.error?job.reject(Error(response.error.message)):job.resolve(response.result)}
    }
  });
  const call=(method,params={})=>new Promise((resolve,reject)=>{
    const seq=++id;
    const timer=setTimeout(()=>reject(Error("Timeout "+method)),15000);
    pending.set(seq,{resolve,reject,timer});
    browser.stdio[3].write(JSON.stringify({id:seq,method,params,sessionId})+"\0");
  });
  const read=async expression=>{
    const r=await call("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
    return r.result.value;
  };
  const wait=async(expression,label)=>{
    for(let i=0;i<100;i++){
      await new Promise(resolve=>setTimeout(resolve,150));
      try{const x=await read(expression);if(x)return x}catch{}
    }
    throw Error(label+" timed out");
  };
  try{
    const {targetId}=await call("Target.createTarget",{url:"about:blank"});
    sessionId=(await call("Target.attachToTarget",{targetId,flatten:true})).sessionId;
    await call("Page.enable");await call("Network.enable");
    const base="http://127.0.0.1:8117/";
    for(const width of [320,390,1366]){
      await call("Emulation.setDeviceMetricsOverride",{width,height:915,deviceScaleFactor:1,mobile:width<600});
      await call("Page.navigate",{url:base+"qa-index.html?w="+width});
      const line=await wait(`location.search==="?w=${width}" && document.querySelector('#qa-out')?.textContent`,"render");
      console.log(line);
      if(!line.startsWith("CP71_BROWSER_OK ")||JSON.parse(line.split(" ")[1]).width!==width)throw Error("Browser check failed at "+width);
    }
    await call("Page.navigate",{url:base});
    const ready="location.pathname==='/' && document.title.includes('CP71') && !!document.querySelector('#root')?.textContent.includes('Moje knihovna')";
    await wait(ready,"Actual index page");
    await wait("navigator.serviceWorker.getRegistration().then(r=>r?.active?.state==='activated')","Service worker");
    await call("Page.reload");
    await wait(ready+" && !!navigator.serviceWorker.controller","Controlled page");
    const count=await read("caches.keys().then(async names=>(await (await caches.open(names.find(n=>n.endsWith('cp71-travel-1')))).keys()).length)");
    if(count!==16)throw Error("Unexpected cache size "+count);
    await call("Network.emulateNetworkConditions",{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    await call("Page.navigate",{url:base+"index.html?offline-check"});
    await wait("location.search==='?offline-check' && !navigator.onLine && document.title.includes('CP71') && document.querySelector('#root')?.textContent.includes('Moje knihovna')","offline page");
    const ok=await read("Promise.all(['assets/travel-CP71-1.js','assets/travel-CP71-1.css'].map(p=>fetch(p).then(r=>r.ok))).then(rows=>rows.every(Boolean))");
    if(!ok)throw Error("Offline assets unavailable");
    console.log("CP71_OFFLINE_OK static assets "+count);
    const {pathToFileURL}=await import("node:url");
    const portable=pathToFileURL(process.cwd()+"/Magnarius-Universe-CP71.html").href;
    await call("Page.navigate",{url:portable});
    await wait("location.protocol==='file:' && !navigator.onLine && document.title.includes('CP71') && document.querySelector('#root')?.textContent.includes('Moje knihovna')","portable file offline");
    if(!await read("!!document.querySelector('#root button') && document.querySelectorAll('style').length>0"))throw Error("Portable controls missing");
    console.log("CP71_PORTABLE_OK");
    await call("Network.emulateNetworkConditions",{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    await call("Page.navigate",{url:"https://kovacik92lubomir-cyber.github.io/magnarius-universe-app/?build=929dee502ca3"});
    await wait("location.hostname==='kovacik92lubomir-cyber.github.io' && document.title.includes('CP71') && document.querySelector('#root')?.textContent.includes('Moje knihovna')","public Pages");
    if(!await read("!!performance.getEntriesByType('resource').find(e=>e.name.endsWith('/assets/travel-CP71-1.js'))"))throw Error("Live travel module missing");
    console.log("CP71_LIVE_OK "+await read("document.title"));
  }finally{browser.kill("SIGTERM")}
})();
