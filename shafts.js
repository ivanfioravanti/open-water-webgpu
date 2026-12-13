'use strict';

// Integrate single scattering only through the water between the lens and
// the first solid surface. The hull, coral and swimmers interrupt the same
// sunlight that casts their shadows. Only the volume is at reduced resolution.
const shaftsCode=frameCode+shadowCode+/* wgsl */ `
@group(0) @binding(8) var radiance:texture_2d<f32>;
@group(0) @binding(13) var outputLight:texture_storage_2d<rgba16float,write>;

fn sunAccess(p:vec3f)->f32 {
  let q=inLight(p);
  if(any(q.xy<vec2f(.0))||any(q.xy>vec2f(1.))){return 1.;}
  let reef=textureSampleCompareLevel(rockDepth,shadowSampler,q.xy,q.z-.0014);
  let swimmers=textureSampleCompareLevel(swimDepth,shadowSampler,q.xy,q.z-.0014);
  return reef*swimmers;
}

@compute @workgroup_size(8,8)
fn scatterLight(@builtin(global_invocation_id) id:vec3u){
  let size=textureDimensions(outputLight);
  if(any(id.xy>=size)){return;}
  let uv=(vec2f(id.xy)+.5)/vec2f(size);
  let d=min(24.,textureLoad(radiance,vec2u(uv*f.size),0).a);
  let xy=(uv*2.-1.)*vec2f(f.aspect,-1.)*f.fov;
  let ray=normalize(f.forward+xy.x*f.right+xy.y*f.up);
  let light=snorkelLight();
  let mu=sat(dot(light,ray));
  let phase=.0041+.057*mu*mu*mu;
  let stepSize=d/24.;
  let jitter=fract(52.982*fract(dot(vec2f(id.xy),vec2f(.06711,.005837))));
  var sum=0.;
  for(var i=0;i<24;i++){
    let h=(f32(i)+jitter)*stepSize;
    let p=f.eye+ray*h;
    let st=projected(p);
    let shade=textureSampleLevel(field,repeatSampler,vec3f(st*.042,.491+f.time*.009),0.);
    let cloud=smoothstep(.507,.763,shade.x*.61+.39*shade.g);
    let lens=textureSampleLevel(lightField,repeatSampler,(st+.31*shade.xy)/17.,0.).x;
    let column=textureSampleLevel(field,repeatSampler,vec3f(st*.158,.351+f.time*.013),0.);
    let rays=smoothstep(.47,.78,.62*column.y+.38*column.x);
    let beam=(.44+1.05*rays)*cloud+.19*rays;
    let attenuation=exp(-.105*h+.083*min(p.y,0.));
    let flux=.54+.46*min(2.84,lens);
    sum+=sunAccess(p)*beam*flux*attenuation;
  }
  let lightColor=mix(vec3f(.32,.829,1.),vec3f(.716,.966,1.),mu*mu);
  textureStore(outputLight,id.xy,vec4f(lightColor*sum*stepSize*phase,d));
}
`;

function makeShafts(gpu,scene,uniforms,sky,shadows){
  const width=Math.ceil(scene.width/3),height=Math.ceil(scene.height/3);
  const volume=gpu.storageTexture([width,height],'rgba16float');
  const view=volume.createView();
  const scatter=gpu.compute(shaftsCode,'scatterLight',
    [uniforms,sky.wrap,null,null,null,null,sky.field.createView(),null,scene.createView(),...shadows,view],
    Math.ceil(width/8),Math.ceil(height/8));
  return {view,draw(encoder){
    const pass=encoder.beginComputePass();
    scatter(pass);
    pass.end();
  },destroy:()=>volume.destroy()};
}
