const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const b=await chromium.launch();const scale=+process.argv[2]||1;
await Promise.all([1,2,3,4,5,6,7,8,'medical','team','response'].map(async i=>{const p=await b.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:scale});
await p.setContent('<style>body{margin:0}</style>'+fs.readFileSync(`scene-${i}.svg`,'utf8'));await p.screenshot({path:`scene-${i}.png`});await p.close()}));{const p=await b.newPage({viewport:{width:3840,height:270}});await p.setContent('<style>body{margin:0}svg{width:3840px;height:270px}</style>'+fs.readFileSync('panorama.svg','utf8'));await p.screenshot({path:'panorama-strip.png'})}
await b.close()})();
