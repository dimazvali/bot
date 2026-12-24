const fs=require('fs'),path=require('path'),esbuild=require('esbuild')
process.chdir(path.resolve(__dirname,'..'))
const read=f=>fs.readFileSync(f,'utf8')
const base=f=>fs.readFileSync(f).toString('base64')
const map=JSON.parse(read('design/rustaveli.json')),rules=JSON.parse(read('design/rules-rustaveli.json'))
const models=JSON.parse(read('models.json'))
const bytes={},icons={}
for(const k of new Set(map.actors.concat(map.instances).map(a=>a.model))) bytes[k]=base(models[k].file)
for(const [k,v] of Object.entries(rules.dogs))icons[k]=base(v.portrait)
const code=esbuild.buildSync({absWorkingDir:process.cwd(),entryPoints:['viewer/main.js'],nodePaths:(process.env.NODE_PATH||'').split(':').filter(Boolean),bundle:true,format:'iife',target:'es2020',minify:true,write:false,legalComments:'inline'}).outputFiles[0].text
const data=require('zlib').gzipSync(JSON.stringify({map,rules,bytes,icons}),{level:8}).toString('base64')
let src=`(async()=>{const zip=Uint8Array.from(atob('${data}'),c=>c.charCodeAt(0));const DATA=await new Response(new Blob([zip]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
${code}
})().catch(e=>{document.getElementById('loader').textContent=e.message;console.error(e)})`
fs.writeFileSync('Rustaveli-OSM.html',read('viewer/template.html').replace('/*LICENSE*/','/*'+read('viewer/THREE-LICENSE.txt')+'*/').replace('/*SOURCE*/',()=>src.replace(/<\/script/gi,'<\\/script')))
