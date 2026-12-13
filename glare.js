// Spread a fraction of the bright radiance across the sensor before
// applying the display curve. Limit very rare glitter peaks at the source.
const glareCode = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var linearClamp: sampler;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float,write>;
fn read(uv:vec2f) -> vec3f {
  return textureSampleLevel(src,linearClamp,uv,0.).rgb;
}
fn store(id:vec2u,color:vec3f) {
  textureStore(dst,id,vec4f(color,1.));
}
@compute @workgroup_size(8,8)
fn extract(@builtin(global_invocation_id) p:vec3u) {
  if(any(p.xy>=textureDimensions(dst))) {return;}
  let uv=(vec2f(p.xy)+.5)/vec2f(textureDimensions(dst));
  let radiance=read(uv);
  let value=max(max(radiance.x,radiance.y),radiance.z);
  store(p.xy, radiance * (smoothstep(.58,2.4,value)*min(1.,10./max(.01,value))));
}
@compute @workgroup_size(8,8)
fn reduce(@builtin(global_invocation_id) p:vec3u) {
  if(any(p.xy>=textureDimensions(dst))) {return;}
  let uv=(vec2f(p.xy)+.5)/vec2f(textureDimensions(dst));
  let a=1.2/vec2f(textureDimensions(src));
  let b=vec2f(a.x,-a.y);
  let edges=read(uv-a)+read(uv+a)+read(uv-b)+read(uv+b);
  store(p.xy, .25*read(uv)+.1875*edges);
}
`;

function makeGlare(gpu,scene) {
  const {device,storageTexture,compute}=gpu;
  const sampler=device.createSampler({magFilter:'linear',minFilter:'linear'});
  const levels=[], dispatches=[];
  let prev=scene;
  for(let i=0;i<5;i++){
    const w=Math.max(1,prev.width>>1),h=Math.max(1,prev.height>>1);
    const tex=storageTexture([w,h],'rgba16float');
    levels.push(tex);
    dispatches.push(compute(glareCode,i===0?'extract':'reduce',
      [prev.createView(),sampler,tex.createView()],Math.ceil(w/8),Math.ceil(h/8)));
    prev=tex;
  }
  const inputs=[scene.createView(),sampler,...levels.slice(1).map(tex=>tex.createView())];
  return {inputs,draw(encoder){
    const pass=encoder.beginComputePass();
    for(const dispatch of dispatches) dispatch(pass);
    pass.end();
  },destroy(){for(const tex of levels) tex.destroy()}};
}
