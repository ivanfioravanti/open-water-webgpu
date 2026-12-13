'use strict';

// Transport the light crossing a small patch of sea onto a plane below.
// Compression of the projected grid concentrates light. Overlapping folds
// add together and deep troughs receive less energy.
const causticCode=frameLayout + /* wgsl */ `
@group(0) @binding(0) var<uniform> f:Frame;
@group(0) @binding(1) var wrap:sampler;
@group(0) @binding(2) var slopes:texture_2d_array<f32>;
struct Photon {
  @builtin(position) clip:vec4f,
  @location(0) source:vec2f,
  @location(1) flux:f32,
}
@vertex
fn refractLight(@builtin(vertex_index) id:u32)->Photon {
  // Extend all edges so light from neighbouring tiles lands in this one.
  let cell=id/6u;
  let i=id%6u;
  let corner=vec2f(select(0.,1.,i==1u || i==2u || i==4u),
                   select(0.,1.,i==2u || i==4u || i==5u));
  let uv=(vec2f(f32(cell%256u),f32(cell/256u))+corner-32.)/192.;
  let sea=textureSampleLevel(slopes,wrap,uv,1,1.66).xy;
  let swell=textureSampleLevel(slopes,wrap,uv,0,1.41).xy;
  let g=sea*.94+swell*.186;
  let n=normalize(vec3f(-g.x,1.,-g.y));
  let ray=normalize(vec3f(-f.sun.x,-.49-f.sun.y*.5,-f.sun.z));
  let refracted=refract(ray,n,.751);
  let regular=refract(ray,vec3f(0.,1.,0.),.751);
  let diff=regular.xz/regular.y-refracted.xz/refracted.y;
  let dest=uv+diff*(6.4/17.);
  let power=clamp(dot(-ray,n)/(-ray.y),.21,1.54);
  return Photon(vec4f((dest-.5)*vec2f(2.,-2.),0.,1.),uv*768.,power);
}

@fragment
fn concentrate(in:Photon)->@location(0) vec4f {
  let dx=dpdx(in.source);
  let dy=dpdy(in.source);
  let ratio=abs(dx.x*dy.y-dx.y*dy.x);
  return vec4f(min(7.,ratio)*in.flux,0.,0.,0.);
}
`;

function makeCaustics(gpu,uniforms,sampler,waves){
  const target=gpu.device.createTexture({
    size:[768,768],format:'rgba16float',
    usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT
  }).createView();
  const sum={srcFactor:'one',dstFactor:'one',operation:'add'};
  const pipeline=gpu.render(causticCode,'refractLight','concentrate','rgba16float',{
    blend:{color:sum,alpha:sum}
  });
  const group=gpu.bind(pipeline,[uniforms,sampler,waves.slopes.createView()]);
  return {target,draw(encoder){
    const pass=encoder.beginRenderPass({
      colorAttachments:[{view:target,loadOp:'clear',storeOp:'store'}]
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0,group);
    pass.draw(256*256*6);
    pass.end();
  }};
}
