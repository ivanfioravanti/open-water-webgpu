const frameLayout = /* wgsl */ `
struct Frame {
  eye: vec3f, time: f32,
  right: vec3f, aspect: f32,
  up: vec3f, fov: f32,
  forward: vec3f, swell: f32,
  sun: vec3f, wind: f32,
  size: vec2f, heading: f32, spread: f32,
  boat: vec3f, visible: f32,
  center: vec2f, story: f32, immersion: f32,
  whale: vec3f, underwater: f32,
  axis: vec3f, elapsed: f32,
}
`;
const frameCode=frameLayout + /* wgsl */ `
@group(0) @binding(0) var<uniform> f: Frame;
@group(0) @binding(1) var repeatSampler: sampler;
@group(0) @binding(2) var displ: texture_2d_array<f32>;
@group(0) @binding(3) var slope: texture_2d_array<f32>;
@group(0) @binding(4) var skyMap: texture_2d<f32>;
@group(0) @binding(5) var coast: texture_2d<f32>;
@group(0) @binding(6) var field: texture_3d<f32>;
@group(0) @binding(7) var sloop: texture_2d<f32>;

const TAU = 6.28318530718;
const tiles = vec3f(${periods.join(',')});
fn sat(x:f32) -> f32 {return clamp(x,0.,1.);}
fn sq(x:f32) -> f32 {return x*x;}
fn pow5(x:f32) -> f32 {return x*x*x*x*x;}

fn worldToClip(v:vec3f) -> vec4f {
  let w = dot(v,f.forward);
  return vec4f(dot(v,f.right)/(f.aspect*f.fov), dot(v,f.up)/f.fov, .08, w);
}

fn sunLight() -> vec3f {
  return mix(vec3f(1.,.372,.11), vec3f(1.,.938,.815),smoothstep(.035,.31,f.sun.y));
}

// Refraction bends the low sun toward the surface normal. Project a
// drifting patch of the moving surface down the light path.
fn snorkelLight() -> vec3f {
  return normalize(vec3f(f.sun.x*.76,.71+f.sun.y*.28,f.sun.z*.66));
}
fn deepBlue(ray:vec3f) -> vec3f {
  let above = smoothstep(-.53,.59,ray.y);
  let glow = pow(sat(dot(ray,snorkelLight())),9.);
  return mix(vec3f(.001,.017,.041),vec3f(.008,.228,.393),above*above)
         + glow*vec3f(.087,.401,.441);
}
fn projected(p:vec3f) -> vec2f {
  let l=snorkelLight();
  return p.xz-l.xz*p.y/l.y;
}
fn medium(p:vec3f,lit:vec3f) -> vec3f {
  let v=p-f.eye;
  let d=length(v);
  let r=v/max(.001,d);
  // Less suspended sediment in the sunlit layer above the wreck.
  let clear=smoothstep(74.,80.4,f.story)*smoothstep(-8.,-3.6,p.y);
  let trans=exp(-d*(1.-.46*clear)*vec3f(.141,.076,.061))*(1.-smoothstep(16.,28.,d));
  return mix(deepBlue(r),lit,trans);
}
`;

const shadowCode=/* wgsl */ `
@group(0) @binding(9) var rockDepth: texture_depth_2d;
@group(0) @binding(10) var swimDepth: texture_depth_2d;
@group(0) @binding(11) var shadowSampler: sampler_comparison;
@group(0) @binding(12) var lightField:texture_2d<f32>;
// Shear the scene along refracted sunlight onto the plane y = -9 m.
// Depth is monotonic along this ray, and constant for a horizontal floor.
fn inLight(w:vec3f)->vec3f {
  let l=snorkelLight();
  let plane=w.xz-(w.y+9.)*l.xz/l.y;
  return vec3f((plane-vec2f(33.,33.))/48.+.5,(2.-w.y)/34.);
}
`;

const oceanCode = frameCode + /* wgsl */ `
fn environment(r:vec3f) -> vec3f {
  let azimuth = atan2(r.x,r.z)/TAU+.5;
  let elev = asin(clamp(r.y,0.,1.));
  let y = (sqrt(.2401+2.04*elev/1.5707963)-.49)/1.02;
  let drift = .0019*sin(f.time*.046)*smoothstep(0.,.5,r.y);
  let cloudUV = vec2f(azimuth+drift,clamp(y,.0005,.9995));
  let sky = textureSampleLevel(skyMap,repeatSampler,cloudUV,0.).rgb;
  let land = textureSampleLevel(coast,repeatSampler,vec2f(azimuth,clamp(elev*3.3953,.00131,.9986)),0.);
  let range = land.g*18.21/max(.001,land.a);
  let haze = 1.-exp(-range*.143);
  let granite = mix(vec3f(.008,.021,.024),vec3f(.062,.067,.075),land.b);
  let alpine = granite*(.39+land.r*sunLight()*4.) + land.r*sunLight()*.16;
  let hazeColor = mix(vec3f(.49,.34,.274),vec3f(.45,.63,.79),smoothstep(.04,.31,f.sun.y));
  let air = mix(vec3f(.062,.129,.215),hazeColor,sq(sq(haze))) * (1.29-.48*smoothstep(0.,.125,elev));
  return mix(sky,mix(alpine,air,haze),land.a);
}

@vertex
fn fullscreen(@builtin(vertex_index) id:u32) -> @builtin(position) vec4f {
  return vec4f(f32((id<<1u)&2u)*2.-1.,f32(id&2u)*2.-1.,0.,1.);
}

@fragment
fn skyFragment(@builtin(position) p:vec4f) -> @location(0) vec4f {
  let xy = (p.xy/f.size * 2.-1.)*vec2f(f.aspect,-1.)*f.fov;
  let ray = normalize(f.forward+f.right*xy.x+f.up*xy.y);
  if(f.underwater>.5){return vec4f(deepBlue(ray),48.);}
  let gamma = distance(ray,f.sun);
  let disc = 1.-smoothstep(.012,.013,gamma);
  let sun = sunLight()*(disc*42.+.00024/(.0003+sq(gamma)));
  return vec4f(environment(ray)+sun,1.);
}

struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) position: vec3f,
  @location(2) wake: vec3f,
}

// The patch of water in contact with the whale travels along her body.
// Start the wave at the same end and time as the corresponding spray.
// Return its slope, aeration and elevation together so the displaced
// silhouette, reflections and broken white edge stay in phase.
fn disturbance(pos:vec2f,landing:bool) -> vec4f {
  let axis=select(vec2f(.999,.045),vec2f(.993,.12),landing);
  let side=vec2f(-axis.y,axis.x);
  let offset=pos-select(vec2f(1.06,17.16),vec2f(8.48,18.68),landing);
  let x=dot(offset,axis);
  let z=dot(offset,side);
  let span=select(1.19,4.08,landing);
  let rate=select(.5,-.5,landing)/span;
  let u=sat(.5+x*rate);
  let delay=select(.62,1.22,landing);
  let age=f.story-select(1.58,5.41,landing)-delay*u*u*(3.-2.*u);
  if(age<=0. || abs(z)>16. || abs(x)>span+16.){return vec4f(0.);}
  let tip=sign(x)*max(abs(x)-span*.86,0.);
  let r=sqrt(.19+tip*tip+z*z);
  let speed=select(1.68,2.23,landing);
  let front=r-1.02-speed*age;
  let rise=sat(age/.56);
  let envelope=select(.218,.486,landing)*exp(-.627*age-.247*front*front);
  let amplitude=envelope*rise*rise*(3.-2.*rise);
  let wave=sin(2.94*front);
  let h=amplitude*wave;
  let slopeR=2.94*amplitude*cos(2.94*front)-.494*front*h;
  let slopeT=-speed*slopeR-.627*h+envelope*wave*(6./.56)*rise*(1.-rise);
  let gradient=(tip*axis+z*side)*(slopeR/r)-axis*slopeT*(6.*delay*rate*u*(1.-u));
  let ring=1.-smoothstep(.16,1.27,abs(front-.38));
  let pool=1.-smoothstep(1.32,3.44,r-.81*age);
  let air=smoothstep(0.,.48,age)*exp(-.44*max(0.,age-.96))*(.79*pool+.53*ring);
  return vec4f(gradient,air,h);
}

@vertex
fn oceanVertex(@location(0) coord:vec2f) -> Vertex {
  let distance = coord.y;
  let angle = f.heading + coord.x*f.spread;
  let uv = f.center + distance*vec2f(sin(angle),cos(angle));
  let a = textureSampleLevel(displ,repeatSampler,uv/tiles.x+.5/256.,0,0.);
  let b = textureSampleLevel(displ,repeatSampler,uv/tiles.y+.5/256.,1,0.);
  let disp = a.xyz*(1.-smoothstep(150.,1200.,distance))
           + b.xyz*(1.-smoothstep(9.,47.,distance));
  var pos = vec3f(uv.x,0.,uv.y) + disp;
  var wake=vec4f(0.);
  if(f.story>1.58 && f.story<12.) {
    wake=disturbance(pos.xz,false);
    if(f.story>5.41){wake+=disturbance(pos.xz,true);}
    wake*=1.-smoothstep(9.,12.,f.story);
    pos.y+=wake.w;
  }
  return Vertex(worldToClip(pos-f.eye),uv,pos,wake.xyz);
}

@vertex
fn sailVertex(@builtin(vertex_index) id:u32) -> Vertex {
  let uv = vec2f(f32(id%2u),f32(id/2u));
  let world = f.boat+vec3f(uv*vec2f(16.,-20.)+vec2f(-8.,18.),0.);
  return Vertex(worldToClip(world-f.eye),uv,world,vec3f(0.));
}
@fragment
fn sailFragment(in:Vertex) -> @location(0) vec4f {
  let h = f.fov*length(in.position-f.eye)*.5/f.size.y/vec2f(16.,20.);
  let q = vec2f(h.x,-h.y);
  let color = .25*(textureSampleLevel(sloop,repeatSampler,in.uv+h,0.)+
                   textureSampleLevel(sloop,repeatSampler,in.uv-h,0.)+
                   textureSampleLevel(sloop,repeatSampler,in.uv+q,0.)+
                   textureSampleLevel(sloop,repeatSampler,in.uv-q,0.));
  return color;
}

fn vesselReflection(uv:vec3f, ray:vec3f, sky:vec3f) -> vec3f {
  if (ray.z<.7 || f.visible<.5 || uv.z>=f.boat.z) {return sky;}
  let dir = f.boat-uv;
  let xy = ray.xy*(dir.z/ray.z) - dir.xy;
  let st = (xy-vec2f(-8.,18.))/vec2f(16.,-20.);
  if (any(abs(st-.5)>vec2f(.499))) {return sky;}
  let vessel = textureSampleLevel(sloop,repeatSampler,st,0.);
  return (1.-vessel.a)*sky + vessel.rgb;
}

fn sunVisibility(uv:vec2f,h:f32) -> f32 {
  var shade = 1.;
  var dist = .24;
  for(var i=0; i<8; i++) {
    let p = uv + f.sun.xz*dist;
    let height = textureSampleLevel(displ,repeatSampler,p/tiles.x+.5/256.,0,0.).y;
    let penumbra = .06+.048*dist;
    let delta = h + f.sun.y*dist - height;
    shade = min(shade,smoothstep(-penumbra,penumbra,delta+.04));
    dist *= 1.95;
  }
  return shade;
}

fn flecks(uv:vec2f,footprint:f32) -> vec4f {
  // The coarser patches move with the displaced water parcel. Smaller
  // cells tear into streaks in the wind and fade below the pixel footprint.
  let p = vec3f(uv.x, f.time*.082, uv.y);
  let q = textureSampleLevel(field,repeatSampler,p*.24,0.);
  let drift = vec3f(.063,-.046,.047)*f.time;
  let r = textureSampleLevel(field,repeatSampler,p*.86+q.zxy*.137+drift,0.);
  let s = textureSampleLevel(field,repeatSampler,p*2.41+r.yzx*.086+drift*2.8,0.);
  let visible = 1.-smoothstep(vec2f(.012,.004),vec2f(.098,.032),vec2f(footprint));
  let rim = 1.-smoothstep(.019,.135,abs(r.g-s.x));
  let lace = rim*(.45+.55*s.g);
  return vec4f(q.x,.5+visible.x*(r.x-.5),.5+visible.y*(s.z-.5),visible.y*lace);
}

@fragment
fn waterFragment(in:Vertex) -> @location(0) vec4f {
  let incident = in.position-f.eye;
  let d = length(incident);
  let V = -incident / d;
  let L = f.sun;
  let H = normalize(L+V);
  let pixel = d*2.*f.fov/f.size.y;
  let footprint = clamp(max(length(dpdx(in.uv)),length(dpdy(in.uv))),pixel,pixel*9.);
  let texel = sqrt(pixel*footprint);
  let lod = log2(256.*texel/tiles);
  let a = textureSampleLevel(slope,repeatSampler,in.uv/tiles.x+.5/256.,0,clamp(lod.x,0.,5.));
  let b = textureSampleLevel(slope,repeatSampler,in.uv/tiles.y+.5/256.,1,clamp(lod.y,0.,5.));
  let c = textureSampleLevel(slope,repeatSampler,in.uv/tiles.z+.5/256.,2,clamp(lod.z,0.,5.));
  let ripples = (1.-smoothstep(10.,48.,d));
  let chop = (1.-smoothstep(65.,280.,d));
  // Capillary waves die away in the lee of the taller crests.
  let windward = sat(.57+dot(a.xy,vec2f(.9,1.9)));
  var grad = a.xy + chop*b.xy*(.68+.33*windward) + ripples*c.xy*(.30+.61*windward) + in.wake.xy;
  // Resolve the shortest wavelets only near the lens. A rotated, sheared
  // sample breaks up repetition in the last band without fixing it to the camera.
  let detail = (1.-smoothstep(3.,13.,d))*(1.-smoothstep(.003,.012,texel));
  if(detail>0. && f.underwater<.5) {
    let axis=vec2f(.889,.458);
    let side=vec2f(-axis.y,axis.x);
    let st=vec2f(dot(in.uv,axis),dot(in.uv,side))*vec2f(1.89,1.46);
    let uv=st+.127*a.xy+vec2f(.104,.043)*f.time;
    let micro=textureSampleLevel(slope,repeatSampler,uv/tiles.z+.5/256.,2,clamp(lod.z+.87,0.,5.));
    grad+=detail*(.082+.26*windward)*(axis*micro.x+.77*side*micro.y);
  }
  let n = normalize(vec3f(-grad.x,1.,-grad.y));
  let nv = sat(dot(n,V));
  if(f.underwater>.5) {
    let cosView=sat(dot(-V,n));
    let transmission=smoothstep(.62,.695,cosView);
    let above=refract(-V,-n,1.333);
    let sunVis=pow(sat(dot(-V,snorkelLight())),19.);
    let wavering=pow(sat(dot(above,f.sun)),34.);
    let through=vec3f(.12,.58,.705)*(.52+.78*max(0.,above.y))
               + vec3f(1.,.946,.77)*(sunVis*.79+wavering*2.3);
    let back=vec3f(.003,.073,.139)*(.79+sunVis*1.29+.38*a.z);
    // Air beneath breaking crests scatters light across Snell's window.
    let foam=sat(in.wake.z+.61*a.w+.39*b.w*chop);
    let air=vec3f(.34,.666,.746)*(.82+.35*sunVis+.36*b.z+.23*c.z*ripples);
    let light=mix(mix(back,through,transmission),air,.72*foam);
    return vec4f(medium(in.position,light),d);
  }
  let R = reflect(-V,n);
  let reflection = environment(normalize(vec3f(R.x,max(.0,R.y),R.z)));
  var reflected = vesselReflection(in.position,R,reflection);
  if (f.story>1.6 && f.story<7.1 && R.z>0.) {
    let axis=f.axis;
    let closest=in.position-f.whale;
    let cosA=dot(R,axis);
    let along=clamp((dot(closest,axis)-dot(closest,R)*cosA)/max(.001,1.-cosA*cosA),-5.3,5.38);
    let q=axis*along-closest;
    let radius=1.43-smoothstep(1.,6.,abs(along-1.29))*.91;
    let hit=length(q-dot(q,R)*R);
    let reflectedBody=(1.-smoothstep(radius*.59,radius+.1,hit))*step(.0,dot(q,R))*smoothstep(-.32,.3,f.whale.y+along*axis.y);
    reflected=mix(reflected,vec3f(.044,.063,.073),reflectedBody*.89);
  }
  let shadow = sunVisibility(in.uv,in.position.y);
  let mask = smoothstep(-.165,.068,R.y+.029);
  // Unpolarized Fresnel reflectance at the air-to-water interface.
  let transmitted = sqrt(1.-sq(.75)*(1.-nv*nv));
  let rs = (.75*nv-transmitted)/(.75*nv+transmitted);
  let rp = (nv-.75*transmitted)/(nv+.75*transmitted);
  let fresnel = .5*(rs*rs+rp*rp);
  let light = sunLight();
  let noon = smoothstep(-.012,.22,L.y);

  // Back-lit crests transmit more light. Use a longer blue absorption
  // path for troughs and for facets viewed at grazing incidence.
  let backlight = pow(sat(-dot(normalize(V.xz),normalize(L.xz))),5.);
  let crest = smoothstep(-.26,.58,in.position.y+.51*a.z+.095*b.z);
  let transmission = (.2+.8*backlight)*crest*(.6+.4*shadow);
  let body = mix(vec3f(.0005,.009,.021),vec3f(.001,.103,.142),noon*.4);
  let caustic = vec3f(.002,.13,.114) * transmission * (.45+noon*.7);
  let scatter = body*(.46+.48*sat(dot(n,L))+.47*crest) + caustic;
  let horizonLight = mix(vec3f(.047,.117,.155),vec3f(.266,.248,.217),backlight);
  let bounced = scatter*.65 + horizonLight*(.42+.25*shadow);
  let sky = mix(bounced,reflected,mask);
  var color = mix(scatter,sky,fresnel*(.53+.22*mask));

  // Beckmann slope distribution. Transfer the variance lost in the
  // normal-map mip chain back into the width of the solar highlight.
  let variance = .00042 + sq(f.wind)*(.00062+.0041*smoothstep(-.5,3.2,lod.z)
                        +.007*smoothstep(-.8,3.,lod.y)+.009*smoothstep(-1.,3.,lod.x));
  let nh = max(.01,dot(n,H));
  let nl = sat(dot(n,L));
  let hv = sat(dot(H,V));
  let D = exp((nh*nh-1.)/(variance*nh*nh))/(3.141593*variance*sq(nh*nh));
  let F = .0204+.9796*pow5(1.-hv);
  let G = min(1.,2.*nh*min(nv,nl)/max(.001,hv));
  let spec = shadow*D*F*G / (4.*max(.04,nv));
  color += light*spec*(.91+.44*noon);

  let breaking = smoothstep(.26,.61,a.z+.78*b.z);
  let foamSeed = a.w*.81 + b.w*.41*chop + breaking*.81 + in.wake.z;
  if (foamSeed>.045) {
    let fleck = flecks(in.uv,texel);
    let erosion = dot(fleck.xyz-.5,vec3f(.97,.84,.65));
    let veil = smoothstep(.045,.56,foamSeed+erosion*.37)*sat((foamSeed-.045)*3.4);
    let coverage = smoothstep(.26,.74,foamSeed+erosion+.158*fleck.w)*sat((foamSeed-.045)*2.42);
    // Entrained air lingers beneath an eroding, brighter skin of bubbles.
    let milky = vec3f(.046,.219,.236)*(.63+.53*shadow);
    color = mix(color,milky,.48*veil*(1.-fresnel*.73));
    let bubbles = mix(.31,.79,fleck.z)+.17*fleck.w;
    let white = (vec3f(.32,.43,.56)+light*shadow*(nl+.2))*bubbles;
    let froth = (vec3f(.526,.705,.767)+light*(.142+.31*shadow))*max(.21,.89+erosion*.71);
    color = mix(color,mix(white,froth,sat(in.wake.z*2.1)),coverage);
  }
  // Blend unresolved distant wavelets into their mean reflected radiance.
  let farSea = mix(scatter,reflected,.28) + light*spec*.37;
  color = mix(color,farSea,smoothstep(14.,100.,d)*.58);
  let haze = 1.-exp(-.00135*d);
  let horizon = vec3f(.125,.204,.28) + .094*light*backlight;
  color = mix(color,horizon,haze*.72);
  return vec4f(color,1.);
}
`;

const finishCode = frameLayout + /* wgsl */ `
@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var linearClamp: sampler;
@group(0) @binding(2) var g1: texture_2d<f32>;
@group(0) @binding(3) var g2: texture_2d<f32>;
@group(0) @binding(4) var g3: texture_2d<f32>;
@group(0) @binding(5) var g4: texture_2d<f32>;
@group(0) @binding(6) var<uniform> f: Frame;
@group(0) @binding(7) var clouds: texture_3d<f32>;
@group(0) @binding(8) var wrap: sampler;

@group(0) @binding(9) var shafts:texture_2d<f32>;

// A depth-aware gather keeps light from bleeding over a silhouette.
// Adjust for a small difference in path length between adjacent rays.
fn waterLight(uv:vec2f,d:f32)->vec3f {
  let size=vec2i(textureDimensions(shafts));
  let p=uv*vec2f(size)-.5;
  let ij=vec2i(floor(p));
  let delta=fract(p);
  let path=min(24.,d);
  var light=vec3f(0.);
  var total=0.;
  for(var j=0;j<2;j++){
    for(var i=0;i<2;i++){
      let offset=vec2i(i,j);
      let beam=textureLoad(shafts,clamp(ij+offset,vec2i(0),size-1),0);
      let a=1.-abs(vec2f(offset)-delta);
      let w=(a.x*a.y+.12)/(1.+abs(beam.a-path)*3.3);
      let correction=clamp(path/max(.05,beam.a),.0,1.32);
      light+=w*correction*beam.rgb;
      total+=w;
    }
  }
  return light/total;
}
@vertex
fn fullscreen(@builtin(vertex_index) id:u32) -> @builtin(position) vec4f {
  return vec4f(f32((id<<1u)&2u)*2.-1.,f32(id&2u)*2.-1.,0.,1.);
}
fn film(x:vec3f) -> vec3f {
  return (x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);
}
// Both the normal camera and the water lens sample the same lit HDR scene.
fn develop(coords:vec2f) -> vec3f {
  var uv = coords;
  let wet=f.immersion*(1.-f.immersion)*4.;
  if(wet>.001) {
    let wobble=textureSampleLevel(clouds,wrap,vec3f(uv*.59,f.story*.31),0.).xy;
    uv+=.049*(wobble-.5)*wet;
  }
  let texel = 1./vec2f(textureDimensions(image));
  let original=textureSampleLevel(image,linearClamp,uv,0.);
  let center=original.rgb;
  let a = min(vec3f(4.),textureSampleLevel(image,linearClamp,uv+texel*.66,0.).rgb);
  let b = min(vec3f(4.),textureSampleLevel(image,linearClamp,uv-texel*.66,0.).rgb);
  var scene = .69*center+.155*(a+b);
  // Follow the near blacktip through the turn. Attenuate the background
  // by inverse depth and reject samples crossing the in-focus silhouette.
  let close=smoothstep(30.3,33.3,f.story)*(1.-smoothstep(34.,36.8,f.story));
  if(close>.001 && original.a>3.4) {
    let blur=close*smoothstep(3.4,10.,original.a);
    let scale=vec2f(f.size.y/f.size.x,1.)*.0031*blur;
    var sum=scene;
    var weight=1.;
    for(var i=0;i<8;i++){
      let t=f32(i)+.5;
      let q=vec2f(cos(2.4*t),sin(2.4*t))*sqrt(t*.125);
      let v=textureSampleLevel(image,linearClamp,uv+scale*q,0.);
      let amount=smoothstep(3.4,5.,v.a);
      sum+=amount*v.rgb;
      weight+=amount;
    }
    scene=sum/weight;
  }
  let g = textureSampleLevel(g1,linearClamp,uv,0.).rgb*.066
        + textureSampleLevel(g2,linearClamp,uv,0.).rgb*.054
        + textureSampleLevel(g3,linearClamp,uv,0.).rgb*.066
        + textureSampleLevel(g4,linearClamp,uv,0.).rgb*.087;
  var linear=scene*.92 + g*vec3f(1.,.75,.40);
  if(f.underwater>.5) {
    let scatter=1.-.47*smoothstep(74.,81.,f.story);
    linear=scene+scatter*waterLight(uv,original.a)+g*vec3f(.43,.87,1.);
  }
  return mix(linear,vec3f(.157,.529,.59),wet*wet*.86);
}
fn displayColor(linear:vec3f,p:vec4f)->vec4f {
  let offset=p.xy/f.size-.5;
  let vignette = 1.-.66*dot(offset,offset);
  let c = film(linear*vignette);
  let grain = fract(52.982*fract(dot(p.xy,vec2f(.06711,.005837))))-.5;
  return vec4f(pow(c,vec3f(.45455))+grain*.008,1.);
}
@fragment
fn finalColor(@builtin(position) p:vec4f) -> @location(0) vec4f {
  return displayColor(develop(p.xy/f.size),p);
}
`;
