// Reuse the opaque scene pass. Integrating density along the view ray keeps
// the lake shore hazy while towers and ride silhouettes rise into clearer air.
export function createParkHeightHaze(){
 const strength={value:0};
 const configured=new WeakSet();
 function install(material){
  if(!material.isMeshStandardMaterial||configured.has(material))return;
  configured.add(material);
  const baseCompile=material.onBeforeCompile,baseKey=material.customProgramCacheKey;
  material.onBeforeCompile=function(shader,renderer){
   baseCompile.call(this,shader,renderer);
   shader.uniforms.parkHazeStrength=strength;
   shader.vertexShader='varying float vParkHazeHeight;\n'+shader.vertexShader.replace('#include <project_vertex>',`
    vec4 hazePosition=vec4(transformed,1.);
    #ifdef USE_BATCHING
    hazePosition=batchingMatrix*hazePosition;
    #endif
    #ifdef USE_INSTANCING
    hazePosition=instanceMatrix*hazePosition;
    #endif
    vParkHazeHeight=(modelMatrix*hazePosition).y;
    #include <project_vertex>
   `);
   shader.fragmentShader='uniform float parkHazeStrength;\nvarying float vParkHazeHeight;\n'+shader.fragmentShader.replace('#include <fog_fragment>',`
    #if defined(USE_FOG) && defined(FOG_EXP2)
     float lowY=min(vParkHazeHeight,cameraPosition.y);
     float verticalSpan=abs(vParkHazeHeight-cameraPosition.y);
     float layer=exp(-max(lowY-4.,0.)*.086);
     float span=verticalSpan*.086;
     float coverage=layer*(span<.01?1.:(1.-exp(-span))/span);
     float regular=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
     float lowHaze=1.-exp(-max(vFogDepth-16.,0.)*coverage*parkHazeStrength);
     gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,clamp(regular+(1.-regular)*lowHaze,0.,1.));
    #else
     #include <fog_fragment>
    #endif
   `);
  };
  material.customProgramCacheKey=function(){return baseKey.call(this)+'|park-height-haze';};
  material.needsUpdate=true;
 }
 return {install,update(value){strength.value=value;}};
}
