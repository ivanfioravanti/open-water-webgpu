// A cached hemispherical radiance map. Render the sky through the cloud
// volume once per lighting change, then sample it from every wave facet.
const noiseCode = /* wgsl */ `
@group(0) @binding(0) var field: texture_storage_3d<rgba8unorm,write>;
fn hash(p: vec3u) -> f32 {
  var a = (p.x*1597334677u) ^ (p.y*3812015801u) ^ (p.z*2798796415u);
  a = (a^(a>>16u))*2246822519u;
  a = (a^(a>>13u))*3266489917u;
  return f32(a^(a>>16u)) * 2.3283064e-10;
}
fn value(p:vec3f, cells:u32) -> f32 {
  let a = p*f32(cells);
  let i = vec3u(floor(a));
  let t = smoothstep(vec3f(0),vec3f(1),fract(a));
  let b = i + 1u;
  let x = vec2u(i.x,b.x)%cells;
  let y = vec2u(i.y,b.y)%cells;
  let z = vec2u(i.z,b.z)%cells;
  return mix(
    mix(mix(hash(vec3u(x.x,y.x,z.x)),hash(vec3u(x.y,y.x,z.x)),t.x),
        mix(hash(vec3u(x.x,y.y,z.x)),hash(vec3u(x.y,y.y,z.x)),t.x),t.y),
    mix(mix(hash(vec3u(x.x,y.x,z.y)),hash(vec3u(x.y,y.x,z.y)),t.x),
        mix(hash(vec3u(x.x,y.y,z.y)),hash(vec3u(x.y,y.y,z.y)),t.x),t.y),t.z);
}
@compute @workgroup_size(4,4,4)
fn noise(@builtin(global_invocation_id) id:vec3u) {
  let p = (vec3f(id)+0.5) / 128.;
  let n0 = value(p,8u);
  let n1 = value(p,16u);
  let n2 = value(p,32u);
  let n3 = value(p,64u);
  let q = n0*0.53+n1*.27+n2*.135+n3*.065;
  textureStore(field,id,vec4f(q,n0,0.57*n1+0.28*n2+0.15*n3,hash(id)));
}
`;

const skyCode = /* wgsl */ `
@group(0) @binding(0) var noiseMap: texture_3d<f32>;
@group(0) @binding(1) var wrap: sampler;
@group(0) @binding(2) var<uniform> solar: vec4f;
@group(0) @binding(3) var sky: texture_storage_2d<rgba16float,write>;
fn noise(p:vec3f) -> vec4f { return textureSampleLevel(noiseMap,wrap,p,0.0); }

fn density(pos:vec3f, detail:bool) -> f32 {
  // Distance is in km. The inversion above 2.3 km caps vertical growth.
  let h = pos.y - 1.12;
  let profile = smoothstep(-0.06,0.24,h)*(1.-smoothstep(0.24,1.38,h));
  var p = pos * vec3f(.111,.139,.111) + vec3f(.112,.281,.551);
  p.x += h*0.013;
  let s = noise(p);
  let weather = noise(pos*vec3f(.027,0.,.027)+vec3f(.424,.74,.171)).x;
  var d = (s.x-.628) + .49*(weather-.50) + (profile-1.)*.28;
  if (d < -0.125 || profile == 0.) { return 0.; }
  let fine = noise(p*3.73+s.z*.067);
  d += .36*(fine.x-.5);
  if(detail){
    let small = noise(p*15.6+fine.y*.12);
    d += .147*(small.x-.5)+.066*(noise(p*53.7+small.x*.19).x-.5);
  }
  return profile * smoothstep(-.027,.115,d);
}

fn clouds(ray:vec3f, base:vec3f, light:vec3f, day:f32, jitter:f32) -> vec3f {
  let start = 1.06 / ray.y;
  let finish = min(49., 2.51 / ray.y);
  if(start>=finish) {return base;}
  let stepSize = (finish-start)/46.;
  let phase = max(0.,dot(ray,solar.xyz));
  let scatter = .34 + .049 / pow(1.013-.986*phase,1.18);
  var depth = start + jitter*stepSize;
  var trans = 1.;
  var sum = vec3f(0.);
  let shadowColor = mix(vec3f(.145,.114,.123),vec3f(.165,.221,.304),day);
  for (var i=0; i<46; i++) {
    let p = ray*depth;
    let dens = density(p,true);
    if(dens>.001) {
      let toward = solar.xyz;
      let od = .11*density(p+toward*.061,false)
             + .23*density(p+toward*.205,false)
             + .46*density(p+toward*.53,false)
             + .83*density(p+toward*1.12,false)
             + 1.56*density(p+toward*2.24,false);
      let clear = exp(-6.8*od);
      let silver = pow(1.-dens,2.)*.6;
      let ambient = shadowColor * (.45 + .57*smoothstep(1.,2.4,p.y)) + base*.039;
      let direct = light*(clear*(scatter+silver)+.42*exp(-1.35*od)+.09);
      let lit = mix(base,ambient+direct,exp(-.033*depth));
      let atten = exp(-dens*stepSize*10.);
      sum += trans*(1.-atten)*lit;
      trans *= atten;
      if(trans<.008) { break; }
    }
    depth += stepSize;
  }
  return sum + base*trans;
}

@compute @workgroup_size(8,8)
fn atmosphere(@builtin(global_invocation_id) id:vec3u) {
  let uv = (vec2f(id.xy)+.5)/vec2f(textureDimensions(sky));
  let a = 6.2831853*(uv.x-.5);
  let e = 1.5707963*uv.y*(.49+.51*uv.y);
  let ray = vec3f(sin(a)*cos(e),sin(e),cos(a)*cos(e));
  let sun = solar.xyz;
  let day = smoothstep(-.02, .30, sun.y);
  let amber = 1.-smoothstep(.05,.23,sun.y);
  let light = mix(vec3f(1.52,.505,.124),vec3f(1.3,1.18,1.01),1.-amber);
  let gamma = distance(ray,sun);
  let zenith = mix(vec3f(.012,.065,.158),vec3f(.024,.157,.435),day);
  let horizon = mix(vec3f(.78,.358,.168),vec3f(.61,.81,.91),day);
  let arch = pow(1.-min(1.,ray.y),3.9);
  let forward = exp(-gamma*1.85);
  var base = mix(zenith,horizon,exp(-ray.y*12.8));
  base += vec3f(.029,.121,.193)*arch + vec3f(.008,.052,.073)*forward;
  base += light*(.089+.37*amber)*forward*arch;
  base += light*.012 / (.014+gamma*gamma);
  // Wind-sheared cirrus, high above the lower cumulus layer.
  let p = ray.xz / max(.025,ray.y);
  let edge = noise(vec3f(p*.033,.305));
  let q = vec3f(p.x*.022,p.y*.095,.56)+edge.x*.069;
  let veil = noise(q).x + .32*noise(q*3.7).x + .12*noise(q*12.8).x;
  let cirrus = smoothstep(.71,1.02,veil)*smoothstep(.016,.17,ray.y);
  base = mix(base,base*.66+light*.72,.31*cirrus);
  let jitter = textureLoad(noiseMap,vec3u(id.xy%128u,3u),0).w;
  var col = clouds(ray,base,light,day,jitter);
  col += light*.0036/(.006+gamma*gamma);
  textureStore(sky,id.xy,vec4f(col,1.));
}
`;

function makeSky(gpu) {
  const {device, storageTexture, compute, buffer} = gpu;
  const field = storageTexture([128,128,128],'rgba8unorm',1,'3d');
  const sky = storageTexture([4096,1024,1],'rgba16float');
  const sun = buffer(16);
  const wrap = device.createSampler({
    addressModeU:'repeat',addressModeV:'repeat',addressModeW:'repeat',
    magFilter:'linear',minFilter:'linear',mipmapFilter:'linear',
  });
  const noise = compute(noiseCode,'noise',[field.createView()],32,32,32);
  const atmosphere = compute(skyCode,'atmosphere',[field.createView(),wrap,sun,sky.createView()],512,128);
  let first = true;
  function bake(encoder,direction) {
    device.queue.writeBuffer(sun,0,new Float32Array([...direction,0]));
    const pass = encoder.beginComputePass();
    if (first) noise(pass);
    first = false;
    atmosphere(pass);
    pass.end();
  }
  return {sky,field,wrap,bake};
}
