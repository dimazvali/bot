import {createFog,clearRay} from './fog.mjs'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const map=JSON.parse(readFileSync(new URL('../design/rustaveli.json',import.meta.url)))
const toy={id:'test',columns:12,rows:12,grid:Array.from({length:12},()=>Array(12).fill(0))}
let f=createFog(toy,{radii:{bublik:4,nana:2}})
let b={id:'bublik',cell:[2,3]},n={id:'nana',cell:[9,9]}
toy.grid[3][3]=2
f.update([b,n]);assert(f.visible(3,3)&&!f.visible(4,3)&&f.visible(9,9))
toy.grid[4][2]=2;assert(!clearRay(toy.grid,2,3,3,4))
toy.grid[3][3]=1;f.update([b]);assert(f.visible(4,3)&&f.read(9,9)===1)
assert(!f.visible(8,3));f.update([b],2);assert(f.visible(8,3))
const s=f.save();f.reset();assert(!f.read(8,3));f.restore(s,[n]);assert.equal(f.read(8,3),1)
n.escaped=true;f.update([n]);assert(!f.values.includes(2))
f=createFog(map);f.update(map.actors)
assert(f.filterActors(map.actors).length<map.actors.length)
for(let i=0;i<15000;i++){
 const p=[i%256,(i*73)%96],q=[(i*19+13)%256,(i*23+7)%96]
 assert.equal(clearRay(map.grid,...p,...q),clearRay(map.grid,...q,...p))
}
console.log('Visibility, occlusion, memory, boost, save, reset and symmetry passed')
