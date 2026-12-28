import fs from 'node:fs';
function pack71(read,binary){
  let html=read("index.html")
  let css=read("assets/style-B8g2cqKC.css")+"\n"+read("assets/travel-CP71-1.css")
  css=css.replace(/url\(\.\/([\w-]+\.(woff2|webp))\)/g,(_,name,format)=>{
    const data=binary("assets/"+name);
    if(!data)throw Error(name);
    return "url(data:"+(format==="woff2"?"font/woff2":"image/webp")+";base64,"+data+")"
  });
  const app=read("assets/index-CP71-1.js"),travel=read("assets/travel-CP71-1.js");
  if(!app.startsWith('import { TravelAPI71, TravelPanel71 } from "./travel-CP71-1.js";')||!travel.endsWith("export { TravelAPI71, TravelPanel71 };\n"))throw Error("Entry points changed");
  const code=(travel.slice(0,travel.lastIndexOf('export {'))+app.slice(app.indexOf('\n')+1)).replace('"<script>', '"\\x3cscript>');
  const notices=read("THIRD_PARTY_NOTICES.txt").replace(/&/g,"&amp;").replace(/</g,"&lt;");
  if(/<script|<\/script/i.test(code)||/<\/style/i.test(css)||css.includes("url(./"))throw Error("Unsafe inline asset");
  html=html.replace(/^\s*<(?:link [^>]+>|script [^>]+><\/script>)\s*$/gm,"");
  html=html.replace("</head>",()=>'<link rel="icon" href="data:image/svg+xml;base64,'+binary("icon.svg")+'">\n<style>'+css+'</style>\n</head>');
  html=html.replace("</body>",()=>'<pre hidden id="licenses">'+notices+'</pre>\n<script type="module">\n'+code+'\n</script>\n</body>');
  if(html.includes('src="./assets')||html.includes('href="./assets')||html.includes('href="./manifest'))throw Error("Reference to a remote asset");
  return html;
}
const html=pack71(p=>fs.readFileSync(p,'utf8'),p=>fs.readFileSync(p,'base64'));
fs.writeFileSync("Magnarius-Universe-CP71.html",html);
