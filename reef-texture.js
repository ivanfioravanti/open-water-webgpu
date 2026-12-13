// Bake a seamless relief map once, before the first render. Each texel
// describes a coral cup, its pore, a broken shell and a grain of sand.
// Lighting is evaluated later, on the curved surfaces of the reef.
const reefTextureCode=/* wgsl */ `
@group(0) @binding(0) var outputMap:texture_storage_2d<rgba8unorm,write>;
@group(0) @binding(1) var previous:texture_2d<f32>;

fn reefRandom(i:vec2i)->vec3f {
  let q=vec2u(i)&vec2u(31u);
  var v=q.x*1664525u+q.y*1013904223u;
  v=(v^(v>>16u))*2246822519u;
  let t=vec3u(v,v*747796405u,v*277803737u);
  return vec3f((t^(t>>vec3u(15u)))*3266489917u)*2.3283064e-10;
}

@compute @workgroup_size(8,8)
fn corallites(@builtin(global_invocation_id) ix:vec3u) {
  let p=(vec2f(ix.xy)+.5)/32.;
  let cell=vec2i(floor(p));
  var nearest=vec2f(2.);
  var dist=4.;
  var edge=4.;
  var seed=vec3f(0.);
  for(var j=-1;j<=1;j++){
    for(var i=-1;i<=1;i++){
      let index=cell+vec2i(i,j);
      let random=reefRandom(index);
      let shift=select(-.209,.209,(index.y & 1)==1);
      let q=p-vec2f(index)-.5-vec2f(shift,0.)-(random.xy-.5)*.532;
      let d=dot(q,q);
      edge=min(edge,max(d,dist));
      if(d<dist){
        nearest=q;
        seed=random;
        dist=d;
      }
    }
  }
  // A raised, fluted lip around a small recessed mouth. The outer
  // ridges join neighbouring polyps and the innermost ones converge.
  let angle=atan2(nearest.y,nearest.x)+seed.z*6.283185;
  let radial=sqrt(dist);
  let e=sqrt(edge)-radial;
  let scale=.76+.46*seed.y;
  let r=radial/scale;
  let ribs=cos(angle*select(12.,18.,seed.x>.52)+r*5.);
  let wall=exp(-96.*(r-.258)*(r-.258));
  let ring=exp(-693.*(r-.144)*(r-.144));
  let pore=1.-smoothstep(.062,.137,r);
  let feather=(.5+.5*ribs)*smoothstep(.066,.211,r)*(1.-smoothstep(.31,.52,r));
  let ridge=.27*wall+.176*ring+.36*feather;
  let calyx=(.283+ridge-.18*pore)*(.63+.37*smoothstep(0.,.12,e));
  let cavity=(1.-smoothstep(.061,.17+.115*seed.z,r))*(.38+.62*seed.y);
  // A worn crescent with growth lines, interspersed with mineral chips.
  let u=cos(angle)*r;
  let v=sin(angle)*r;
  let shell=length(vec2f(u,v*1.38));
  let inside=1.-smoothstep(.29,.338,shell+.028*cos(9.*angle));
  let chip=1.-smoothstep(.17,.195,length(vec2f(u+.202,v*1.14)));
  let shard=inside*(1.-chip)*(.86+.14*cos(67.*shell))*smoothstep(.52,.78,seed.x);
  let grit=fract(sin(dot(vec2f(ix.xy),vec2f(21.841,61.247)))*3456.63);
  textureStore(outputMap,ix.xy,vec4f(calyx,cavity,shard,grit));
}

@compute @workgroup_size(8,8)
fn filterReef(@builtin(global_invocation_id) ix:vec3u) {
  let p=ix.xy*2u;
  let a=textureLoad(previous,p,0)+textureLoad(previous,p+vec2u(0,1),0);
  let b=textureLoad(previous,p+vec2u(1,0),0)+textureLoad(previous,p+vec2u(1,1),0);
  textureStore(outputMap,ix.xy,(a+b)*.25);
}
`;

function makeReefTexture(gpu){
  const map=gpu.storageTexture([1024,1024],'rgba8unorm',7);
  const level=i=>map.createView({baseMipLevel:i,mipLevelCount:1});
  const encoder=gpu.device.createCommandEncoder();
  const pass=encoder.beginComputePass();
  gpu.compute(reefTextureCode,'corallites',[level(0)],128,128)(pass);
  for(let i=1;i<=6;i++){
    gpu.compute(reefTextureCode,'filterReef',[level(i),level(i-1)],128>>i,128>>i)(pass);
  }
  pass.end();
  gpu.device.queue.submit([encoder.finish()]);
  return map.createView();
}
