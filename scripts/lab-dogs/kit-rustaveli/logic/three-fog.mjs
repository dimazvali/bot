// Adapter for opaque Three.js Standard or Basic terrain materials. Share one instance per level.
// Actors and their shadow casters must be hidden at object level using fog.visible(...cell).
export function threeFog(T,map,fog){
 const w=map.columns,h=map.rows,bytes=new Uint8Array(w*h)
 const tex=new T.DataTexture(bytes,w,h,T.RedFormat,T.UnsignedByteType)
 tex.magFilter=tex.minFilter=T.NearestFilter
 tex.generateMipmaps=false;tex.flipY=false;tex.unpackAlignment=1
 const state={value:tex}, debug={value:0}
 function sync(){
  for(let i=0;i<bytes.length;i++)bytes[i]=[0,127,255][fog.values[i]]
  tex.needsUpdate=true
 }
 function material(source){
  const m=source.clone()
  m.customProgramCacheKey=()=> 'rustaveli-fog-v1-'+w+'x'+h
  m.onBeforeCompile=s=>{
   s.uniforms.uVision=state;s.uniforms.uInspect=debug
   s.vertexShader='varying vec3 vWorldFog;\n'+s.vertexShader.replace('#include <project_vertex>',`
    #include <project_vertex>
    vec4 fogPos=vec4(transformed,1.);
    #ifdef USE_INSTANCING
      fogPos=instanceMatrix*fogPos;
    #endif
    vWorldFog=(modelMatrix*fogPos).xyz;`)
   s.fragmentShader='uniform sampler2D uVision;uniform float uInspect; varying vec3 vWorldFog;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
    vec2 uvFog=clamp(vWorldFog.xz/vec2(${w}.0,${h}.0),0.,1.);
    float lightFog=max(uInspect,texture2D(uVision,uvFog).r);
    if(lightFog<.25){
     float gridFog=step(.977,max(fract(vWorldFog.x),fract(vWorldFog.z)));
     if(vWorldFog.y>.029) discard;
     outgoingLight=vec3(.008,.021,.037)+vec3(.003,.006,.008)*gridFog;
    }else if(lightFog<.75){
     float lumaFog=dot(outgoingLight,vec3(.28,.57,.15));
     outgoingLight=vec3(.014,.032,.052)+mix(vec3(lumaFog),outgoingLight,.32)*vec3(.103,.16,.215);
    }
    #include <opaque_fragment>`)
  }
  return m
 }
 sync()
 return {material,sync,inspect:on=>debug.value=on?1:0,dispose:()=>tex.dispose()}
}
