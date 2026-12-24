// Grid coordinates [x,z], row-major. 0 unknown, 1 explored, 2 visible.
// Exact cell-to-cell rays. Two opaque walls sharing a corner close the diagonal.
export function clearRay(grid, x,z, u,v){
 const ax=Math.abs(u-x), az=Math.abs(v-z), sx=Math.sign(u-x), sz=Math.sign(v-z)
 let ix=0, iz=0
 while(x!==u || z!==v){
   const d=(2*ix+1)*az-(2*iz+1)*ax
   if(!d && grid[z][x+sx]===2 && grid[z+sz][x]===2)return false
   if(d<=0){x+=sx; ix++}
   if(d>=0){z+=sz; iz++}
   if((x!==u||z!==v)&&grid[z][x]===2)return false
 }
 return true
}
export function createFog(map,options={}){
 const {columns:w,rows:h,grid}=map
 const values=new Uint8Array(w*h)
 const radii=options.radii??{bublik:13,nana:10,gela:10}
 const read=(x,z)=>x<0||z<0||x>=w||z>=h?0:values[z*w+x]
 const visible=(x,z)=>read(x,z)===2
 let current=[]
 function update(dogs,boost=0){
   for(const k of current) values[k]=1
   current=[]
   for(const d of dogs){
     if(d.escaped||d.captured||d.active===false||!d.cell||!Object.hasOwn(radii,d.id))continue
     const [x,z]=d.cell, r=radii[d.id]+(d.id==='bublik'?boost:0)
     if(!Number.isInteger(x)||!Number.isInteger(z)||x<0||z<0||x>=w||z>=h)throw RangeError('bad cell')
     for(let j=Math.max(0,z-r);j<=Math.min(h-1,z+r);j++)
      for(let i=Math.max(0,x-r);i<=Math.min(w-1,x+r);i++){
       const k=j*w+i
       if(values[k]===2||(i-x)**2+(j-z)**2>r*r||!clearRay(grid,x,z,i,j))continue
       values[k]=2;current.push(k)
      }
   }
   return values
 }
 function reset(){values.fill(0);current=[]}
 function save(){return {level:map.id,w,h,explored:Array.from(values.keys()).filter(k=>values[k]>0)}}
 function restore(data,dogs,boost=0){
  if(data.level!==map.id||data.w!==w||data.h!==h||!Array.isArray(data.explored)||data.explored.some(i=>!Number.isInteger(i)||i<0||i>=values.length))throw Error('bad fog save')
  reset(); for(const k of data.explored)values[k]=1
  return update(dogs,boost)
 }
 // Pass only this projection of a non-player actor list to HUD, picking, and forecasts.
 const filterActors=list=>list.filter(a=>a.cell&&!a.escaped&&!a.captured&&visible(...a.cell))
 return {values,read,visible,filterActors,update,save,restore,reset}
}
