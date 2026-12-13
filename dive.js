'use strict';

const animalCode = frameCode + shadowCode + pennantCode + /* wgsl */ `
@group(0) @binding(8) var reefMap: texture_2d<f32>;
@group(0) @binding(13) var reefDetail:texture_2d<f32>;

// Blend projections before applying relief, keeping the same physical
// scale on an overhang, a vertical face and the bed of the channel.
fn detailAt(q:vec3f,n:vec3f,level:f32)->vec4f {
  let a=n*n;
  let b=a*a;
  let weight=b/max(.001,b.x+b.y+b.z);
  return textureSampleLevel(reefDetail,repeatSampler,q.yz,level)*weight.x+
         textureSampleLevel(reefDetail,repeatSampler,q.zx,level)*weight.y+
         textureSampleLevel(reefDetail,repeatSampler,q.xy,level)*weight.z;
}
fn sunlight(p:vec3f)->f32 {
  let q=projected(p);
  let cloud=textureSampleLevel(field,repeatSampler,vec3f(q*.042,f.time*.009+.491),0.);
  let uv=(q+.31*cloud.xy)/17.;
  let blur=.00082+.000113*max(0.,-p.y);
  let a=vec2f(.934,.36)*blur;
  let b=vec2f(-a.y,a.x);
  let focus=textureSampleLevel(lightField,repeatSampler,uv,0.).x*.36+
    .16*(textureSampleLevel(lightField,repeatSampler,uv+a,0.).x+
         textureSampleLevel(lightField,repeatSampler,uv-a,0.).x+
         textureSampleLevel(lightField,repeatSampler,uv+b,0.).x+
         textureSampleLevel(lightField,repeatSampler,uv-b,0.).x);
  let contrast=.72-.39*smoothstep(1.,21.,-p.y);
  return mix(1.,min(5.,focus),contrast)*(.67+.53*smoothstep(.33,.72,cloud.x));
}
struct Model {
  @location(0) local: vec3f,
  @location(1) normal: vec3f,
  @location(2) color: vec3f,
  @location(3) props: vec4f,
  @location(4) origin: vec4f,
  @location(5) aim: vec4f,
  @location(6) up: vec4f,
  @location(7) motion: vec4f,
}
struct Surface {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) local: vec3f,
  @location(3) color: vec3f,
  @location(4) props: vec4f,
}

fn turn(p:vec2f,a:f32)->vec2f {
  return vec2f(p.x*cos(a)-p.y*sin(a),p.y*cos(a)+p.x*sin(a));
}

// Integrate the tangent of the tail stock instead of scaling the mesh
// vertically. The end of the spine pitches the entire pair of flukes.
fn whalePitch(d:f32,t:f32,swim:f32)->f32{
  let u=smoothstep(.12,5.72,d);
  let beat=(.46+.148*sin(t*.6))*sin(t-min(d,6.1)*.536-.36);
  let lift=.43+.098*sin(d*.68);
  return u*mix(lift,beat,swim)*(1.-.36*smoothstep(5.,6.24,d));
}
fn whaleSpine(d:f32,t:f32,swim:f32)->vec2f {
  var q=vec2f(0.);
  for(var i=0;i<6;i++){
    let theta=whalePitch(d*(f32(i)+.5)/6.,t,swim);
    q+=vec2f(cos(theta),sin(theta));
  }
  return -q*d/6.;
}

// Follow the curve of the patrol route through each turn. A travelling
// wave grows from the shoulders down to the much more flexible peduncle.
fn sharkAxis(x:f32,t:f32,drive:f32,curve:f32)->vec2f {
  let bend=.041+.457*smoothstep(.0,.704,-x);
  let a=curve*x+drive*bend*sin(t+5.24*x);
  return vec2f(cos(a),sin(a));
}
fn sharkSpine(x:f32,t:f32,drive:f32,curve:f32,axis:vec2f)->vec2f {
  // Four-point Gauss-Legendre quadrature over unit tangents keeps the
  // body length constant. The skull and fin tips continue tangentially.
  let s=clamp(x,-.782,.167);
  let ends=sharkAxis(.0694318*s,t,drive,curve)+sharkAxis(.9305682*s,t,drive,curve);
  let middle=sharkAxis(.3300095*s,t,drive,curve)+sharkAxis(.6699905*s,t,drive,curve);
  return s*(.1739274*ends+.3260726*middle)+(x-s)*axis;
}

fn deform(v:Model) -> Surface {
  let kind=v.motion.x;
  let size=v.origin.w;
  let clock=f.story*v.up.w+v.aim.w;
  var p=v.local;
  var n=v.normal;
  let x=p.x;
  let side=sign(p.z);
  let weight=v.props.w;
  if (kind==1.) {
    let swim=smoothstep(4.97,8.18,f.story);
    let t=clock+.22*sin(clock*.67);
    if(x<0. && weight==0.){
      let a=whalePitch(-x,t,swim);
      p=vec3f(whaleSpine(-x,t,swim)+turn(vec2f(0.,p.y),a),p.z);
      n=vec3f(turn(n.xy,a),n.z);
    }
    if(weight>0.){
      let swing=(-.19+.213*sin(t*.68-.73*weight)+.25*(1.-swim)+.07*side)*smoothstep(0.,.4,weight);
      let yz=turn(vec2f(p.y+.34,abs(p.z)-1.14),-swing);
      p=vec3f(x,yz.x-.34,side*(1.14+yz.y));
      n=vec3f(n.x,turn(n.yz,-swing*side));
    }
    if(size<.6){
      // Round out the calf's head and body, preserving the thin flukes.
      let girth=1.+.12*smoothstep(-4.,0.,x)+.11*smoothstep(2.7,5.9,x);
      let shape=vec3f(1.,girth,girth-.18*weight);
      p*=shape;
      n/=shape;
    }
  } else if (kind==2.) {
    let curve=v.motion.z;
    let beat=clock*.226+.33*sin(clock*.123);
    let t=clock+.49*sin(beat);
    let drive=.92-.36*smoothstep(.34,.99,-cos(beat))+.25*abs(curve);
    if(weight>0.) {
      // Lift the outside pectoral slightly in a turn. The tips flex
      // independently of the tail, about the attachment at the chest.
      let sweep=.16*curve+.061*side*sin(.47*t+side*.54-.63*weight);
      let pivot=vec2f(-.056,.101*side);
      let flex=sweep*smoothstep(.115,.58,weight);
      p=vec3f(x,pivot+turn(p.yz-pivot,flex));
      n=vec3f(n.x,turn(n.yz,flex));
    }
    let axis=sharkAxis(clamp(x,-.782,.167),t,drive,curve);
    let lateral=vec2f(-axis.y,axis.x);
    let spine=sharkSpine(x,t,drive,curve,axis)+p.z*lateral;
    let nxz=n.x*axis+n.z*lateral;
    p=vec3f(spine.x,p.y,spine.y);
    n=vec3f(nxz.x,n.y,nxz.y);
  } else if (kind==4.) {
    let phase=clock+x*6.7;
    let weightZ=max(0.,.35-x*1.72);
    let amp=.084*weightZ*weightZ;
    p.z+=amp*sin(phase);
    let sweep=atan(-.289*weightZ*sin(phase)+amp*6.7*cos(phase));
    let xz=turn(n.xz,sweep);
    n=vec3f(xz.x,n.y,xz.y);
  } else if (kind==3.) {
    if(weight>0.){
      // Flippers roll on the recovery stroke, then the trailing edge
      // flexes a fraction of a beat behind the shoulder on the downstroke.
      let t=clock+.66+.13*side*sin(.57*clock);
      let phase=t-.52*weight+.19*sin(t-.42);
      let flex=smoothstep(.073,.347,weight);
      let lift=flex*(-.186+.823*sin(phase));
      let sweep=-.236*sin(phase-.29)*flex;
      let twist=weight*(.16+.55*cos(phase));
      let pivot=vec3f(.387,-.052,.223);
      let q=vec3f(x,p.y,abs(p.z))-pivot;
      let chord=(.064+.054*weight)*sqrt(max(0.,1.-pow(weight,6.)))*cos(v.props.y*TAU);
      let bent=turn(vec2f(chord,q.y),twist);
      let xz=turn(vec2f(q.x-chord+bent.x,q.z),sweep);
      let zy=turn(vec2f(xz.y,bent.y),lift);
      p=(pivot+vec3f(xz.x,zy.y,zy.x))*vec3f(1.,1.,side);
      let xyNormal=turn(n.xy,twist);
      let xzNormal=turn(vec2f(xyNormal.x,n.z*side),sweep);
      let zyNormal=turn(vec2f(xzNormal.y,xyNormal.y),lift);
      n=vec3f(xzNormal.x,zyNormal.y,zyNormal.x*side);
    } else if(weight<0.) {
      let rudder=-weight*(.12*sin(.68*clock+side)+.025);
      p=vec3f(turn(p.xy+vec2f(.278,.045),rudder)-vec2f(.278,.045),p.z);
      n=vec3f(turn(n.xy,rudder),n.z);
    }
  } else if(v.props.z==22.) {
    let q=sin(f.time*1.29-5.3*v.props.x+v.props.y);
    p+=vec3f(.051*q,.043*cos(f.time*.91-6.*v.props.x),.119*q)*weight;
  } else if(v.props.z==21.) {
    p.z+=weight*.061*sin(f.time*.77+p.x*1.3+p.z*.9);
  } else if(v.props.z>13.5 && v.props.z<16.5) {
    p.x+=sq(max(0.,p.y))*sin(f.time*1.33+v.aim.w+p.z*2.)*select(.053,.195,v.props.z>15.);
  }
  let axes=mat3x3f(v.aim.xyz,v.up.xyz,cross(v.aim.xyz,v.up.xyz));
  let w=v.origin.xyz+axes*p*size;
  var color=v.color*v.motion.y;
  if(kind==0. && v.props.z>8.5 && v.props.z<16.5) {
    color*=.46+.54*smoothstep(-.08,.64,p.y);
    color*=.85+.3*fract(v.aim.w);
  }
  var props=v.props;
  // Once the flippers are posed, use that channel for the animal's size.
  if(kind==1.){props.w=size;}
  return Surface(worldToClip(w-f.eye),w,axes*n,v.local,color,props);
}

@vertex
fn model(v:Model)->Surface {
  return deform(v);
}

@vertex
fn shadowVertex(v:Model)->@builtin(position) vec4f {
  let q=inLight(deform(v).world);
  return vec4f((q.xy-.5)*vec2f(2.,-2.),q.z,1.);
}

fn visibility(w:vec3f,n:vec3f)->f32 {
  let q=inLight(w+n*.014);
  if(any(q.xy<vec2f(0.))||any(q.xy>vec2f(1.))){return 1.;}
  let depth=q.z-.00073;
  // The reef is cached for each sun angle. The second map follows the
  // deformed animals, so their shadows move and fold across the corals.
  var sum=0.;
  for(var i=0;i<4;i++){
    let a=f32(i)*1.570796+.321;
    let uv=q.xy+vec2f(cos(a),sin(a))*.000363;
    let seabed=textureSampleCompareLevel(rockDepth,shadowSampler,uv,depth);
    let wildlife=textureSampleCompareLevel(swimDepth,shadowSampler,uv,depth);
    sum+=seabed*wildlife;
  }
  return .25*sum;
}

fn noise3(p:vec3f)->vec4f {
  return textureSampleLevel(field,repeatSampler,p,0.);
}
fn hash2(p:vec2f) -> vec2f {
  var x=fract(p.xyx*vec3f(.1031,.103,.0973));
  x+=dot(x,x.yzx+33.33);
  return fract((x.xx+x.yz)*x.zy);
}
// Distances to the nearest scute centre and edge.
fn cells(p:vec2f,jitter:f32)->vec2f {
  let id=floor(p);
  var a=4.;
  var b=4.;
  for(var j=-1;j<=1;j++){
    for(var i=-1;i<=1;i++){
      let q=id+vec2f(f32(i),f32(j));
      let center=q+vec2f(.5+.22*cos(q.y*3.14159),.5)+(hash2(q)-.5)*jitter;
      let d=length(center-p);
      b=min(b,max(a,d));
      a=min(a,d);
    }
  }
  return vec2f(a,b-a);
}
// Mirror a single side of the shell. Five vertebrals share their seams
// with four staggered costals. A separate band forms the marginal plates.
fn turtleShell(p:vec3f,base:vec3f,fine:vec3f,grain:vec3f,texel:f32)->vec4f {
  let x=p.x/.504;
  let z=abs(p.z)/(.409*(1.+.19*x-.14*x*x));
  let uv=vec2f(x,z)+.018*(fine.xy-.5)+.006*(grain.xy-.5);
  let radial=length(uv);
  var q=vec2f(0.);
  var nearDist=2.;
  var second=2.;
  for(var i=0;i<9;i++){
    let dx=.176*(f32(i)-4.);
    let dz=select(0.,.514-.31*dx*dx,(i%2)==1);
    let delta=(uv-vec2f(dx,dz))*vec2f(1.,.815);
    let len=length(delta);
    second=min(second,max(nearDist,len));
    if(len<nearDist) {
      nearDist=len;
      q=delta;
    }
  }
  let suture=.856+.014*cos(x*16.)+.032*x*x;
  var seam=min((second-nearDist)*.5,suture-radial);
  if(radial>suture){
    let arc=fract(24.*atan2(uv.y,uv.x)/TAU+.5+.14*(radial-.9));
    q=vec2f((arc-.5)*.254,radial-.919);
    seam=min(min(arc,1.-arc)*.254,radial-suture);
  }
  // Growth rays spread from the older posterior edge of each plate.
  // Fade their converging ends before they become smaller than a pixel.
  let source=q+vec2f(.104,.023);
  let ray=atan2(source.y,source.x);
  let streaks=sin(ray*31.+2.63*sin(ray*11.)+fine.g*5.3+grain.r*1.96);
  let detail=1.-smoothstep(.002,.007,texel);
  let growth=cos(212.*length(q)+fine.z*6.7)*detail;
  let rayStrength=smoothstep(.036,.198,length(source))*detail;
  let amber=smoothstep(.28,.83,.49*fine.g+.092*streaks*rayStrength+.34*grain.r+.041*growth);
  let shell=mix(base*vec3f(.44,.56,.56),vec3f(.367,.239,.083),amber);
  let edge=1.-smoothstep(.0,.013,seam);
  let keratin=mix(shell,vec3f(.583,.432,.208),.55*edge)*(.33+.67*smoothstep(.0002,.0049,seam));
  // Marginal plates have a worn lip. Hairline abrasions accumulate on
  // their raised edges and along the older, exposed ridges of the dome.
  let scratches=noise3(p*vec3f(1.76,7.19,11.7)+fine.y*.013);
  let wear=smoothstep(.63,.88,scratches.z)*smoothstep(.42,.74,fine.x)*detail;
  let lip=smoothstep(.971,1.,radial);
  let color=mix(keratin,vec3f(.732,.598,.329),lip)*(.78+.42*grain.g);
  let height=.0021*smoothstep(.0,.032,seam)+.00019*growth+.00053*lip-.00061*wear;
  return vec4f(mix(color,vec3f(.48,.365,.176),.27*wear),height);
}

// Resolve a height field in world metres. Screen-space gradients carry
// the relief around moving joints and across parametrisation seams.
fn reliefNormal(n:vec3f,w:vec3f,h:f32)->vec3f {
  let dx=dpdx(w);
  let dy=dpdy(w);
  let dh=vec2f(dpdx(h),dpdy(h));
  let u=cross(dy,n);
  let v=cross(n,dx);
  let det=dot(dx,u);
  let slope=(dh.x*u+dh.y*v)*sign(det)/max(abs(det),1.e-9);
  return normalize(n-slope*inverseSqrt(1.+3.8*dot(slope,slope)));
}

fn shoal(c:vec3f,p:vec3f,species:f32)->vec3f {
  let x=p.x;
  let y=p.y;
  let black=vec3f(.003,.006,.012);
  let ivory=vec3f(.84,.799,.683);
  if(species<.5) {
    // Goldies have a fine violet line under the eye and a lighter throat.
    let cheek=(1.-smoothstep(.004,.014,abs(y+.022-.36*(x-.29))))*smoothstep(.063,.295,x);
    let belly=smoothstep(.01,.15,-y+.043*x);
    return mix(mix(c,vec3f(1.,.637,.326),belly),vec3f(.396,.129,.43),cheek);
  }
  if(species<1.5) {
    let bands=abs(sin(9.58*(x+.212*y-.59*y*y)+.58));
    let stripe=mix(black,c,smoothstep(.62,.668,bands));
    return mix(stripe,vec3f(1.,.58,.019),smoothstep(.13,.18,y-x*.88)*smoothstep(.02,.2,-x));
  }
  if(species<2.5) {
    let oval=length(vec2f((x+.011)*8.38,(y-.047)*22.4));
    let sweep=.052+.076*cos(5.16*(x-.074));
    let palette=1.-smoothstep(.053,.066,abs(y-sweep)-.027*cos(7.*x));
    let stripe=max(smoothstep(.015,.119,y)*.69,palette*smoothstep(.016,.085,.38-x));
    let blue=mix(c,black,stripe*smoothstep(.86,1.12,oval));
    return mix(blue,vec3f(.977,.67,.039),smoothstep(.205,.219,-x-abs(y)*1.44));
  }
  if(species<3.5){
    let silver=mix(ivory,c,smoothstep(-.041,.044,y));
    return mix(silver,vec3f(.828,.579,.148),1.-smoothstep(.003,.013,abs(y-.013)));
  }
  let lateral=1.-smoothstep(.001,.007,abs(y+.037-.027*sin(6.*x)));
  return mix(mix(c,vec3f(.974,.329,.018),smoothstep(.0,.19,y)),ivory,lateral*.27);
}

@fragment
fn shade(in:Surface)->@location(0) vec4f {
  let p=in.local;
  let w=in.world;
  let kind=i32(round(in.props.z));
  let view=f.eye-w;
  let d=length(view);
  let V=view/d;
  let surf=normalize(in.normal);
  var n=select(-surf,surf,dot(surf,V)>0.);
  let fine=noise3(p*1.67);
  let grain=noise3(p*6.4);
  let mottled=noise3(p*.392+fine.x*.022);
  var albedo=in.color;
  let rim=pow(1.-sat(dot(n,V)),3.);
  var shine=.055;
  let texel=max(length(dpdx(p)),length(dpdy(p)));
  var reliefHeight=0.;
  if(kind==1 || kind==2) {
    // Marbling, pale ventral patches, and longitudinal throat pleats.
    // Give the calf its own markings and much less accumulated wear.
    let mature=smoothstep(.32,.98,in.props.w);
    let clouds=noise3(p*.133+fine.y*.026+(1.-mature)*vec3f(.35,.11,.76));
    let detail=1.-smoothstep(.012,.041,texel);
    let barnacles=mature*smoothstep(.64,.856,fine.x+.16*(grain.g-.5));
    let speck=smoothstep(.707,.91,grain.g)*smoothstep(.403,.841,fine.g)*detail;
    albedo*=.39+.88*clouds.x+.34*mottled.g+.26*fine.g;
    albedo+=vec3f(.103*speck+.063*barnacles);
    let scars=noise3(p*vec3f(.239,3.71,3.71)+.039*mottled.b);
    let grazes=mature*smoothstep(.701,.89,scars.y)*smoothstep(.543,.721,mottled.z)*detail;
    albedo+=vec3f(.118,.12,.102)*grazes;
    reliefHeight=.0035*(fine.x-.5)+.0019*(scars.x-.5)*detail-.002*grazes;
    if(kind==2 && p.x< -5.25){
      let flecks=.39*clouds.y+.28*mottled.x+.22*fine.g+.11*grain.z;
      albedo=mix(albedo,vec3f(.014,.021,.031),smoothstep(.526,.713,flecks));
    }
    if(kind==1) {
      let a=in.props.y*TAU;
      let ventral=smoothstep(.25,.55,-cos(a)+.061*sin(4.21*p.x)+.83*(mottled.x-.5)+.54*(fine.x-.5)+.14*(grain.g-.5));
      let throat=smoothstep(-1.9,1.68,p.x);
      let pale=vec3f(.449,.472,.445)*(.39+.47*fine.x+.32*mottled.g+.21*grain.z);
      albedo=mix(albedo,pale,ventral*(.34+.66*throat));
      let pleat=-cos(40.*a+.32*sin(1.4*p.x));
      let furrows=smoothstep(.04,.51,-cos(a))*throat;
      albedo*=1.-.38*smoothstep(.52,1.,pleat)*furrows;
      reliefHeight-=.0061*furrows*smoothstep(.15,1.,pleat);
    }
    // Clusters of calcareous shells on the jaw, flippers and flukes.
    // Empty attachment scars leave a pale ring around a darker centre.
    let site=max(smoothstep(2.67,4.17,p.x),smoothstep(1.28,2.05,abs(p.z)));
    let colony=mature*site*detail*smoothstep(.518,.758,.64*mottled.g+.36*fine.x);
    if(colony>.001){
      let uv=select(vec2f(p.x,p.z+.34*p.y),vec2f(p.x,TAU*in.props.y),kind==1);
      let colonyUV=uv*10.7+.17*(fine.yz-.5);
      let seed=hash2(floor(colonyUV));
      let offset=fract(colonyUV)-.5-.34*(seed-.5);
      let radius=length(offset)/(.188+.117*seed.x);
      let ridges=cos(6.*atan2(offset.y,offset.x)+grain.r*1.7);
      let ring=smoothstep(.17,.57,radius)*(1.-smoothstep(.68,1.09,radius+.076*ridges));
      let shell=ring*colony;
      let pale=vec3f(.416,.367,.264)*(.65+.55*grain.g+.17*ridges);
      albedo=mix(albedo,pale,shell);
      reliefHeight+=.012*shell*smoothstep(.17,.53,seed.y);
    }
    shine=(.194+.263*clouds.y+.082*scars.x)*(1.-.68*colony);
  } else if(kind==3){
    // Broad reflection of the shallow water and a small highlight on the
    // cornea. Keep the iris visible through the middle of the reflection.
    let reflection=reflect(-V,n);
    let skyGlow=smoothstep(.41,.9,reflection.y);
    let glint=pow(sat(dot(reflection,snorkelLight())),92.);
    albedo+=vec3f(.57,.777,.857)*(.038*skyGlow+.45*glint+.047*rim);
    shine=.47;
  } else if(kind==4){
    // Denticles are aligned with the flow. Vary the gloss across the
    // flanks and soften small markings before they fall below a pixel.
    let detail=(1.-smoothstep(2.2,7.6,d))*(1.-smoothstep(.002,.009,texel));
    let denticles=noise3(p*vec3f(3.1,12.4,12.4));
    let torso=select(0.,1.,in.props.w< -.5);
    let flank=torso*smoothstep(.021,.056,abs(p.z));
    let line=p.y-(.029+.017*sin(5.3*p.x+.86)+.0018*(fine.x-.5));
    let canal=(1.-smoothstep(.0,.0034,abs(line)))*flank*(1.-smoothstep(.31,.43,p.x));
    let pores=smoothstep(.716,.89,grain.w)*smoothstep(.576,.652,p.x);
    let wear=smoothstep(.698,.878,denticles.x)*smoothstep(.43,.783,fine.y)*flank;
    let tone=.735+.205*mottled.g+.127*fine.g+.17*grain.r;
    albedo*=tone*(1.-detail*(.235*canal+.43*pores+.138*(.5-denticles.x)));
    albedo+=vec3f(.118,.126,.124)*wear*detail;
    // Broad reflection of the bright surface across the silver sides.
    let gloss=smoothstep(.12,.79,reflect(-V,n).y);
    albedo+=vec3f(.044,.069,.078)*gloss*flank;
    // Long, faint abrasions cross the denser patches of dermal denticles.
    let rub=noise3(p*vec3f(.553,10.34,7.2)+fine.x*.058);
    let scratch=smoothstep(.671,.871,rub.x)*flank*detail;
    albedo=mix(albedo,vec3f(.656,.619,.535),scratch*.41);
    reliefHeight=(.00064*denticles.x-.00039*canal-.00045*pores)*detail-.00043*scratch;
    shine=(.061+.139*flank)*(.72+.56*grain.g)*(1.-.61*scratch);
  } else if(kind==5) {
    let angle=(.5-abs(in.props.y-.5))*TAU;
    let facial=abs(in.props.w)<.0001;
    let uv=select(vec2f(p.x+.31*p.z,p.z)*vec2f(37.,25.),vec2f(26.*p.x,2.12*angle),facial);
    let spots=cells(uv+.187*(grain.xy-.5)+.12*(fine.xz-.5),.824);
    let scaleEdge=spots.y-.046*spots.x;
    let ivory=vec3f(.637,.536,.319)*(.53+.46*fine.g+.332*grain.r);
    var ink=smoothstep(.001,.118,scaleEdge);
    if(facial) {
      // The one pair of elongated prefrontal scales is separated by
      // a pale median seam. The lower jaw and throat are much lighter.
      let forehead=length(vec2f((p.x-.651)*28.,(angle-2.78)*2.84));
      ink=mix(ink,1.-smoothstep(.84,.99,forehead),1.-smoothstep(1.,1.095,forehead));
      ink*=smoothstep(.457,.555,p.x)*smoothstep(.89,1.71,angle);
      ink*=1.-smoothstep(.672,.697,p.x);
      albedo=mix(vec3f(.253,.199,.126),albedo,smoothstep(.43,.54,p.x));
    } else {
      let dorsal=sin(in.props.y*TAU);
      ink*=.26+.74*smoothstep(-.73,.16,dorsal);
      ink=mix(.745,ink,.52+.42*fine.g);
    }
    let neck=select(0.,1.-smoothstep(.403,.565,p.x),facial);
    albedo=mix(ivory*(1.-.57*neck),albedo*(.46+.83*fine.g+.392*grain.r),ink);
    let detail=1.-smoothstep(.002,.008,texel);
    let pebble=noise3(p*17.36);
    let ridge=(1.-smoothstep(.068,.691,spots.x))*ink;
    let wrinkles=neck*sin(347.*p.x+grain.y*2.75+angle*1.24);
    albedo*=1.+detail*(.177*(pebble.z-.5)+.068*wrinkles);
    reliefHeight=(.00082*ridge+.0004*ink+.00048*wrinkles+.00031*pebble.x)*detail;
    shine=.056+.036*ridge;
  } else if(kind==6) {
    let scute=turtleShell(p,albedo,fine.xyz,grain.xyz,texel);
    albedo=scute.rgb;
    reliefHeight=scute.w*(1.-smoothstep(.004,.014,texel));
    shine=.094+.076*grain.r;
  } else if(kind==17) {
    let pair=abs(p.z)+.003*(fine.g-.5);
    let boundary=abs(sin(18.9*p.x+1.36*pair+.33*sin(p.x*11.3)));
    let seam=min(pair,boundary*.052);
    albedo*=(.74+.29*fine.g+.14*grain.r)*(.67+.33*smoothstep(.0,.005,seam));
    reliefHeight=.0013*smoothstep(.0,.009,seam);
  } else if(kind==7){
    albedo=shoal(albedo,p,in.props.w);
    let row=floor(p.y*48.);
    let scales=fract(vec2f((p.x+.084*p.y)*38.+.5*row,p.y*48.))-.5;
    let scaleEdge=1.-smoothstep(.029,.17,abs(scales.x+.65*sq(scales.y)-.29));
    let detail=1.-smoothstep(.0038,.014,texel);
    let relief=detail*scaleEdge;
    albedo*=(.91+.19*grain.y-.116*relief)*(.72+.36*smoothstep(-.14,.05,p.y));
    // Overlapping scales catch a cyan or violet glint as the school banks.
    let facing=sat(dot(n,V));
    let flash=pow(sat(dot(n,normalize(V+snorkelLight()))),15.);
    let iridescence=.5+.5*cos(9.4*facing+11.8*p.y+grain.x*1.2);
    let hue=mix(vec3f(.213,.124,.307),vec3f(.041,.328,.339),iridescence);
    let silver=in.props.w==3.;
    albedo+=hue*flash*(.26+.5*relief)*select(.66,1.64,silver);
    reliefHeight=-.000147*relief;
    shine=select(.126,.322,silver)*(.89+.36*relief);
  } else if(kind==8 || kind==13) {
    let stone=kind==13;
    let warp=noise3(w*.12+fine.y*.014);
    let sand=select(smoothstep(.273,.547,albedo.r),0.,stone);
    let phase=8.38*p.z+.72*p.x+1.4*sin(2.38*p.x+.95*p.z)+.71*sin(.93*p.x-.3*p.z);
    let ripple=phase*2.+1.34*warp.g+.48*mottled.x;
    let grains=noise3(w*3.72);
    let close=1.-smoothstep(4.,12.,d);
    let level=log2(max(.01,1800.*f.fov*d/f.size.y));
    let q=.89*w+.033*(fine.yzx-.5);
    let grit=detailAt(q,n,level);
    // Broken shells and heavy grains collect along the lee side of ripples.
    let drift=smoothstep(.18,.85,.64*mottled.b+.26*cos(ripple-.72)+.27*warp.g);
    let chips=grit.b*drift;
    let sandBed=.839+.099*cos(ripple)+.116*warp.x+.24*(grains.w-.5)*close
      +.42*(grit.a-.5)-.27*grit.g*drift;
    let pores=smoothstep(.586,.8,grain.g*.77+.23*fine.b);
    let coralAlgae=smoothstep(.491,.713,mottled.y*.46+warp.b*.37+fine.y*.17);
    let rough=.266+.69*mottled.g+.417*fine.y+.49*grain.z-.29*pores-.46*grit.g;
    let pink=vec3f(.32,.092,.089)*(.53+.64*grains.z+.18*grain.y);
    let rock=mix(albedo*max(.115,rough),pink,coralAlgae*.81);
    let shell=mix(vec3f(.259,.147,.06),vec3f(.99,.909,.728),smoothstep(.28,.65,grains.y));
    albedo=mix(rock,mix(albedo*sandBed,shell,chips),sand);
    let bump=.32*(fine.yzx-.5)+.24*(grain.xyz-.5)+.11*(grains.wzx-.5);
    n=normalize(n+mix(bump,.079*(grains.xyz-.5)*close,sand));
    let pits=.008*fine.y+.004*grain.x-.0043*pores-.0034*grit.g;
    let bed=.006*cos(ripple)+.0024*chips+.00073*grit.a;
    reliefHeight=mix(pits,bed,sand);
    shine=.009+.112*chips*sand;
  } else if(kind>=18){
    let uv=in.props.xy;
    let detail=1.-smoothstep(3.7,12.4,d);
    let micro=1.-smoothstep(1.5,5.8,d);
    let warp=.42*mottled.g+.35*fine.g+.23*grain.r;
    if(kind==25) {
      // Recesses stay dark, with a little sediment in the bottom rebate.
      let sill=(1.-smoothstep(.0,.156,uv.y))*smoothstep(.42,.73,fine.y);
      albedo=albedo*(.34+.52*mottled.g)+sill*vec3f(.098,.118,.071);
      shine=.006;
    } else if(kind==21 || kind==22){
      // Seams and the warp of the weave follow the moving cloth.
      if(kind==22){albedo=pirateFlag(uv,albedo);}
      let edge=min(uv.x,min(uv.y,1.-uv.y));
      let hem=1.-smoothstep(.002,.009,abs(edge-.017));
      let panel=1.-smoothstep(.006,.028,abs(fract(uv.x*5.3+.12)-.5));
      let weave=cos(TAU*uv*vec2f(218.,157.));
      let worn=smoothstep(.64,.813,grain.y)*smoothstep(.39,.718,fine.g);
      let stain=.38+.53*mottled.x+.47*fine.r+.27*detail*(grain.b-.5);
      albedo*=stain*(1.-.19*hem-.166*panel-.46*worn+.092*micro*weave.x*weave.y);
      albedo+=vec3f(.066,.058,.031)*(.61*hem+worn);
      n=normalize(n+.093*(grain.xyz-.5)+micro*.056*vec3f(weave,0.));
      shine=.008;
    } else {
      if(kind==18 || kind==23 || kind==24){
        // Board-local coordinates follow the curved strakes. Grain bends
        // around knot hearts and splits along the dark latewood bands.
        var axis=select(p,p.yxz,kind==23);
        if(kind==24){axis=p.xzy;}
        let span=in.props.w;
        var heart=0.;
        var nail=0.;
        var rust=0.;
        if(span>0.){
          let end=min(uv.x,1.-uv.x)*span;
          let root=p.x-uv.x*span;
          let board=vec2f(uv.x*span,uv.y*.23);
          // Adjacent gallery planks have identical endpoints. Vary the
          // grain with their height even where every seam is aligned.
          let layer=p.y-board.y;
          let offset=cos(vec2f(7.3,10.6)*layer);
          let seed=.66*hash2(round(vec2f(root,span)*397.))+.17*(1.+offset);
          let delta=board-(.21+.58*seed)*vec2f(span,.23);
          let knot=delta*vec2f(7.6,21.);
          let bend=exp(-dot(knot,knot));
          heart=smoothstep(.61,.98,bend)*detail;
          axis.y=board.y+1.97*delta.y*bend;
          axis.z=layer+.37*seed.y;
          // Fasteners follow the ribs. Salt and iron oxides streak below.
          let rib=round((p.x+10.92)/.52);
          let dx=p.x+10.92-rib*.52;
          let dy=board.y-.113-.042*cos(rib*3.14+layer*13.4+seed.x*3.7);
          let radius=length(vec2f(dx,dy));
          nail=(1.-smoothstep(.011,.023,radius))*detail;
          let trail=vec2f(dx+.019*(grain.g-.5),max(dy,-.042));
          rust=(1.-smoothstep(.013,.062,length(trail)*(.46+grain.y)))*detail;
          let seam=min(end,min(uv.y,1.-uv.y)*.23);
          albedo*=.56+.44*smoothstep(.0,.014,seam);
        }
        let grainUV=axis*vec3f(.149,2.39,.782)+.032*(mottled.xyz-.5);
        let fibre=noise3(grainUV);
        let ray=axis.y+.14*axis.z+.037*fibre.g+.006*fine.b;
        let ring=cos(206.*ray);
        let split=smoothstep(.491,.713,fibre.b)*(1.-smoothstep(.026,.114,abs(fract(ray*14.8)-.5)));
        let bare=smoothstep(.511,.73,.67*fibre.g+.33*fine.x);
        let oak=mix(albedo,vec3f(.351,.201,.101),.39*bare);
        albedo=oak*(.39+.59*fibre.g+.57*fine.x+.162*ring*detail);
        albedo*=1.-.53*heart-.42*split*detail;
        albedo=mix(albedo,vec3f(.122,.042,.012),rust*.77);
        albedo=mix(albedo,vec3f(.018,.027,.021),nail);
        if(kind==24) {
          let seams=abs(fract(vec2f(p.z*4.38,p.x*.237+floor(p.z*4.38)*.395))-.5);
          albedo*=.34+.66*smoothstep(0.,.012,min((.5-seams.x)*.228,(.5-seams.y)*4.22));
        }
        n=normalize(n+(.231+detail*(split*.47+.17*ring))*(fibre.xyz-.5));
        shine=.016+.071*nail;
      } else if(kind==20){
        // Pitted brass shows through the verdigris in irregular islands.
        let oxide=.39*fine.x+.38*mottled.z+.23*grain.g;
        let patina=smoothstep(.41,.605,oxide);
        let pits=smoothstep(.615,.84,grain.y)*detail;
        let mineral=mix(vec3f(.013,.096,.082),vec3f(.117,.326,.206),grain.r);
        albedo=mix(albedo*(1.33-.91*pits),mineral,.84*patina);
        n=normalize(n+.39*pits*(grain.yzx-.5));
        shine=.031+.257*(1.-patina)*(1.-pits);
      } else {
        // Three twisted strands on each of the longer pieces of rigging.
        let braid=cos(TAU*(3.*uv.y-uv.x*in.props.w*18.));
        let lay=select(.0,detail,in.props.w>0.);
        albedo*=(.56+.62*grain.y)*(1.+.36*lay*braid);
        n=normalize(n+.163*lay*braid*vec3f(.62,.94,.31));
        shine=.009;
      }
      // Encrusting growth crosses seams and wraps around the fittings.
      // Pale calcareous lips surround darker, recessed shell openings.
      let cover=smoothstep(.486,.69,warp+.059*max(0.,n.y)-.043*smoothstep(4.,8.,p.y));
      let growth=mix(vec3f(.056,.091,.026),vec3f(.334,.116,.071),smoothstep(.31,.74,mottled.b));
      let stain=select(cover,cover*.33,kind==19);
      let shell=smoothstep(.544,.743,fine.g)*smoothstep(.543,.691,grain.g)*detail;
      let lip=1.-smoothstep(.681,.784,grain.g);
      albedo=mix(albedo,growth*(.38+.96*grain.b),.83*stain);
      albedo=mix(albedo,vec3f(.46,.352,.217)*(.071+.93*lip),shell);
      n=normalize(n+(.087+.363*stain+.54*shell)*(grain.xyz-.5));
    }
  } else if(kind>=9){
    // Corallites follow each colony's orientation. The coarser skeleton
    // remains visible even after individual polyps become subpixel.
    let pitch=select(1.26,1.94,kind==10 || kind==14);
    let local=p*pitch+.013*(fine.zxy-.5);
    let level=log2(max(.01,texel*1024.*pitch));
    let cup=detailAt(local,n,level);
    let near=1.-smoothstep(.004,.018,texel);
    let mineral=.521+.51*grain.y+.194*mottled.g+.23*fine.x;
    let edge=smoothstep(.43,.771,cup.r);
    albedo*=mineral*(.83+.62*cup.r-.225*cup.g);
    reliefHeight=.0023*(cup.r-.35)+.00084*(grain.r-.5);
    if(kind==12) {
      // Curved valleys in the brain coral, striped across the ridges.
      let a=36.*p+.93*sin(13.3*p.yzx+1.7)+1.21*(mottled.xyz-.5);
      let wrinkle=dot(sin(a),cos(a.zxy));
      let ridge=smoothstep(.033,.85,abs(wrinkle+.18*(fine.g-.5)));
      let septa=cos(179.*dot(p,vec3f(.53,-.83,.712))+7.3*mottled.x+3.7*fine.b);
      let centre=vec3f(.074,.124,.039)*(.37+.85*grain.x);
      albedo=mix(centre,albedo*(.89+.32*ridge+.17*septa*near),.16+.84*ridge);
      reliefHeight+=ridge*(.0058+.00084*septa*near);
    } else if(kind==11) {
      albedo*=1.-.83*cup.g;
      reliefHeight-=.0039*cup.g;
    } else if(kind==9){
      let arc=in.props.y*78.+mottled.b*8.+fine.x*1.67;
      let growth=sin(arc)+.39*sin(arc*2.83);
      albedo*=.98+.127*growth+.25*edge;
      albedo+=vec3f(.151,.083,.026)*edge;
      reliefHeight+=.00064*growth;
    } else if(kind==10 || kind==14){
      albedo+=vec3f(.256,.149,.089)*edge*(.47+smoothstep(.22,.69,p.y));
      albedo*=1.-.43*cup.g;
    } else if(kind==16){
      let vein=abs(in.props.x-.5);
      albedo*=.84+.27*smoothstep(.01,.17,vein)+.079*near*sin(61.*vein);
      reliefHeight=.00093*(1.-smoothstep(.04,.21,vein));
    }
    n=normalize(n+.21*(grain.xyz-.5));
    shine=.021;
  }
  n=reliefNormal(n,w,reliefHeight);
  if (f.underwater<.5) {
    let H=normalize(f.sun+V);
    let light=sunLight();
    let sun=sat(dot(n,f.sun));
    let spec=pow(sat(dot(n,H)),148.)*4.6+pow(sat(dot(n,H)),21.)*.43;
    let ambient=mix(vec3f(.122,.211,.249),vec3f(.556,.639,.716),.5+.5*n.y);
    let bounce=vec3f(.021,.066,.078)*sat(-n.y);
    // Wet skin reflects the same cloud field as the water around it.
    let reflected=reflect(-V,n);
    let azimuth=atan2(reflected.x,reflected.z)/TAU+.5;
    let elev=asin(clamp(reflected.y,0.,1.));
    let uv=vec2f(azimuth,clamp((sqrt(.2401+2.04*elev/1.5707963)-.49)/1.02,.002,.998));
    let sky=textureSampleLevel(skyMap,repeatSampler,uv,0.).rgb;
    let environment=mix(vec3f(.013,.083,.114),sky,smoothstep(-.18,.17,reflected.y));
    let coat=(.026+.66*pow5(1.-sat(dot(n,V))))*(.75+.52*fine.x);
    let glaze=environment*coat;
    let col=albedo*(ambient+light*sun*1.51)+light*spec*shine+glaze+bounce;
    return vec4f(col,1.);
  }
  let L=snorkelLight();
  let shadow=visibility(w,n);
  let sun=sat(dot(n,L));
  let high=sat(n.y*.5+.5);
  let top=smoothstep(-16.,-3.,w.y);
  let caustics=sunlight(w);
  var access=1.;
  // Nearby outcrops occlude diffuse light independently of the sun.
  if(w.z>20. && w.y< -5.) {
    let uv=(w.xz-vec2f(13.,15.))/46.;
    if(all(uv>vec2f(.02))&&all(uv<vec2f(.98))){
      let h0=textureSampleLevel(reefMap,repeatSampler,uv+vec2f(.011,0.),0.).r;
      let h1=textureSampleLevel(reefMap,repeatSampler,uv-vec2f(.011,0.),0.).r;
      let h2=textureSampleLevel(reefMap,repeatSampler,uv+vec2f(0.,.011),0.).r;
      let h3=textureSampleLevel(reefMap,repeatSampler,uv-vec2f(0.,.011),0.).r;
      let wall=vec4f(h0,h1,h2,h3)*24.-24.-w.y;
      access=1.-.137*dot(smoothstep(vec4f(-.14),vec4f(.79),wall),vec4f(1.));
    }
  }
  let ambient=vec3f(.246,.397,.469)*(.41+.69*high)*(.84+.16*shadow)*access;
  let bounce=vec3f(.118,.168,.173)*sq(1.-high)*access;
  let direct=vec3f(.868,1.14,1.082)*(.65+.55*top)*(.88*sun+.21*high)*caustics*shadow;
  let sheen=pow(sat(dot(n,normalize(V+L))),49.)*shine*(.23+.77*shadow);
  var color=albedo*(ambient+bounce+direct)+sheen*vec3f(.64,.941,1.)+rim*vec3f(.007,.024,.031);
  if(kind==9 || kind==10 || kind==14 || kind==16){
    // Thin living edges transmit some light from the far side.
    let back=sat(dot(-n,L));
    let rimLight=select(.24,.46,kind==16 || kind==14);
    color+=albedo*vec3f(1.,.781,.46)*rimLight*back*caustics*(.39+.61*shadow);
  }
  if(kind==21 || kind==22){
    color+=albedo*vec3f(.69,.69,.49)*(.35+.54*abs(dot(n,L)))*caustics;
  } else if(kind>=18){
    // Warm return from the sand and open water on the shaded broadside.
    color+=albedo*vec3f(.338,.242,.161)*(.48+.52*access);
  }
  // Sand redirects a cool, broad pool of light into the shaded walls.
  let channel=1.-smoothstep(2.2,6.,abs(w.x-36.));
  let reflected=channel*smoothstep(21.,29.,w.z)*(.27+.73*sat(-n.x*sign(w.x-36.)));
  color+=vec3f(.201,.253,.218)*albedo*reflected*(.39+.61*access);
  if(kind==1 || kind==2) {
    color+=vec3f(.012,.077,.109)*high*high*(.39+.64*shadow)*caustics;
  }
  let falloff=1.-.73*smoothstep(12.,23.,-w.y);
  return vec4f(medium(w,color*falloff),d);
}
`;

function makeWildlife(gpu,uniforms,sky,depthStencil,lightField) {
  const {device}=gpu;
  const buffers=[
    {arrayStride:52,attributes:[
      {shaderLocation:0,offset:0,format:'float32x3'},
      {shaderLocation:1,offset:12,format:'float32x3'},
      {shaderLocation:2,offset:24,format:'float32x3'},
      {shaderLocation:3,offset:36,format:'float32x4'}
    ]},
    {arrayStride:64,stepMode:'instance',attributes:[4,5,6,7].map((shaderLocation,i)=>({
      shaderLocation,format:'float32x4',offset:i*16
    }))}
  ];
  const pipeline=gpu.render(animalCode,'model','shade','rgba16float',{buffers,depthStencil});
  const cast=device.createRenderPipeline({
    label:'Refracted sunlight',layout:'auto',
    vertex:{module:gpu.shader(animalCode,'shadow'),entryPoint:'shadowVertex',buffers},
    depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less',
      depthBias:2,depthBiasSlopeScale:1.21}
  });
  const castGroup=gpu.bind(cast,[uniforms]);
  const depthMap=n=>device.createTexture({
    size:[n,n],format:'depth24plus',
    usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT
  }).createView();
  const cached=depthMap(3072),moving=depthMap(2048);
  const comparison=device.createSampler({compare:'less-equal',magFilter:'linear',minFilter:'linear'});
  function shadowPass(encoder,view){
    const pass=encoder.beginRenderPass({
      colorAttachments:[],
      depthStencilAttachment:{view,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}
    });
    pass.setPipeline(cast);
    pass.setBindGroup(0,castGroup);
    return pass;
  }
  const {terrain,pieces,wreck}=sanctuary();
  const {atlas,floor:clearance}=reefHeights(pieces);
  const heightMap=device.createTexture({size:[512,512],format:'r8unorm',
    usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  device.queue.writeTexture({texture:heightMap},atlas,{bytesPerRow:512},[512,512]);
  const group=gpu.bind(pipeline,[uniforms,sky.wrap,null,null,sky.sky.createView(),null,sky.field.createView(),null,
    heightMap.createView(),cached,moving,comparison,lightField,makeReefTexture(gpu)]);
  const residentPoses=reefResidents(clearance);

  // Match worldToClip and the 28 m attenuation limit in medium(). The side
  // planes are oblique, so the margin grows with the field of view.
  function frustum({eye,forward,right,up,fov,aspect,under},light){
    if(!under)return {depth:()=>0};
    const width=fov*aspect,hx=Math.hypot(1,width),hy=Math.hypot(1,fov);
    function depth(p,r){
      const x=p[0]-eye[0],y=p[1]-eye[1],z=p[2]-eye[2];
      const d=x*forward[0]+y*forward[1]+z*forward[2];
      if(d+r<.08 || x*x+y*y+z*z>(28+r)**2 ||
        Math.abs(x*right[0]+y*right[1]+z*right[2])>d*width+r*hx ||
        Math.abs(x*up[0]+y*up[1]+z*up[2])>d*fov+r*hy)return -Infinity;
      return d*fov;
    }
    // A hidden animal can still cast into the frame. Reject it only
    // across planes from which the refracted ray points farther away.
    const clip=[];
    if(light){
      const L=[light[0]*.76,.71+light[1]*.28,light[2]*.66];
      const x=V3.scale(forward,width),y=V3.scale(forward,fov);
      for(const n of [forward,V3.add(x,right),V3.sub(x,right),V3.add(y,up),V3.sub(y,up)]){
        if(n[0]*L[0]+n[1]*L[1]+n[2]*L[2]>0)clip.push(V3.unit(n));
      }
    }
    function casts(p,r){
      const x=p[0]-eye[0],y=p[1]-eye[1],z=p[2]-eye[2];
      for(const n of clip)if(x*n[0]+y*n[1]+z*n[2]< -r-.08)return false;
      return true;
    }
    return {depth,casts};
  }
  function radius(mesh){
    const v=mesh.vertices;
    let max=0;
    for(let i=0;i<mesh.size*13;i+=13){
      const y=v[i+1],mat=v[i+11];
      const sway=(mat===14 ? .053 : mat===16 ? .195 : 0)*Math.max(0,y)**2;
      max=Math.max(max,(Math.abs(v[i])+sway)**2+y*y+v[i+2]**2);
    }
    return Math.sqrt(max);
  }
  function fixed(poses){
    const data=new Float32Array(16*poses.length);
    for(let i=0;i<poses.length;i++)data.set(poses[i],i*16);
    return gpu.buffer(data.byteLength,GPUBufferUsage.VERTEX,data);
  }
  function batch(mesh,capacity,detailRange,padding=0,staticPoses=null) {
    const data=mesh.upload(gpu);
    const r=radius(mesh)+padding;
    const coarse=detailRange && mesh.distantIndices();
    const lod=coarse && gpu.buffer(coarse.byteLength,GPUBufferUsage.INDEX,coarse);
    const all=staticPoses && fixed(staticPoses);
    const instance=gpu.buffer(capacity*64,GPUBufferUsage.VERTEX);
    const staging=new Float32Array(capacity*16);
    const distant=[],hidden=[];
    let near=0,total=0;
    // Partition once. Hidden swimmers still cast shadows on visible coral.
    // Static shadows use their own immutable buffer for the entire reef.
    function prepare(view,poses=staticPoses){
      near=distant.length=hidden.length=0;
      for(const p of poses){
        const depth=view.depth(p,p[3]*r);
        if(depth===-Infinity) {
          if(!all && view.casts(p,p[3]*r))hidden.push(p);
        }else if(lod && depth>detailRange*p[3]){
          distant.push(p);
        }else staging.set(p,16*near++);
      }
      total=near;
      for(const p of distant)staging.set(p,16*total++);
      for(const p of hidden)staging.set(p,16*total++);
      if(total)device.queue.writeBuffer(instance,0,staging,0,16*total);
    }
    function draw(pass,shadow=false){
      // Include hidden casters in shadow passes. Only distant and
      // off-screen animals need the lower-detail shadow silhouette.
      const fixedShadow=shadow && all;
      const count=fixedShadow ? capacity : shadow ? total : near+distant.length;
      if(!count)return;
      const full=fixedShadow || !lod ? count : near;
      pass.setVertexBuffer(0,data.vertices);
      pass.setVertexBuffer(1,fixedShadow || instance);
      if(full){
        pass.setIndexBuffer(data.indices,'uint32');
        pass.drawIndexed(data.count,full);
      }
      if(count>full){
        pass.setIndexBuffer(lod,'uint32');
        pass.drawIndexed(coarse.length,count-full,0,0,full);
      }
    }
    return {prepare,draw};
  }

  // Reorder the terrain grid into contiguous tiles. The main view skips
  // entire tiles without changing any seam vertices or uploading indices.
  function seabed(mesh){
    const {m,n}=mesh.patches[0],v=mesh.vertices;
    const tiles=[],indices=new Uint32Array(mesh.count);
    let offset=0;
    for(let j=0;j<n;j+=20)for(let i=0;i<m;i+=25){
      const x1=Math.min(i+25,m),y1=Math.min(j+20,n),start=offset;
      let low=Infinity,high=-Infinity;
      for(let y=j;y<=y1;y++){
        for(let x=i;x<=x1;x++){
          const h=v[13*(x+y*(m+1))+1];
          low=Math.min(low,h);
          high=Math.max(high,h);
        }
        if(y===y1)break;
        const k=6*(i+y*m),count=6*(x1-i);
        indices.set(mesh.indices.subarray(k,k+count),offset);
        offset+=count;
      }
      const a=13*(i+j*(m+1)),b=13*(x1+y1*(m+1));
      const p=[(v[a]+v[b])*.5,(low+high)*.5,(v[a+2]+v[b+2])*.5];
      const r=.5*Math.hypot(v[b]-v[a],high-low,v[b+2]-v[a+2]);
      tiles.push({p,r,start,end:offset});
    }
    mesh.indices=indices;
    const data=mesh.upload(gpu);
    const world=fixed([pose([0,0,0],1,Math.PI/2,0,0,0,0,0)]);
    return (pass,view)=>{
      pass.setVertexBuffer(0,data.vertices);
      pass.setVertexBuffer(1,world);
      pass.setIndexBuffer(data.indices,'uint32');
      if(!view){pass.drawIndexed(data.count);return;}
      let start=0,end=0;
      for(const tile of tiles){
        if(view.depth(tile.p,tile.r)===-Infinity)continue;
        if(tile.start!==end){
          if(start<end)pass.drawIndexed(end-start,1,start);
          start=tile.start;
        }
        end=tile.end;
      }
      if(start<end)pass.drawIndexed(end-start,1,start);
    };
  }
  const cetacean=batch(humpback(),2,0,1);
  const turtles=batch(greenTurtle(),3,6,.35);
  const sharks=batch(reefShark(),5,8,.13);
  const shoals=Array.from({length:5},(_,i)=>batch(reefFish(i),520,6.2,.15));
  const floor=seabed(terrain);
  const reef=pieces.filter(p=>p.places.length).map(({mesh,places})=>batch(mesh,places.length,4.7,0,places));
  if(wreck)reef.push(batch(wreck.mesh,wreck.places.length,0,.5,wreck.places));
  let lastAngle;
  function prepare(encoder,s,camera,sun,light){
    const {whale,under}=camera;
    const view=frustum(camera,light);
    const whales=s<33 ? [pose(whale.pos,1,whale.yaw,whale.pitch,whale.roll,1,0,1.57)]
      : s>=53 ? reunionPoses(s) : [];
    cetacean.prepare(view,whales);
    if(under){
      const animals=residentPoses(s,camera.eye);
      turtles.prepare(view,animals.turtles);
      sharks.prepare(view,animals.sharks);
      for(let i=0;i<5;i++)shoals[i].prepare(view,animals.fish[i]);
      if(lastAngle!==sun){
        const pass=shadowPass(encoder,cached);
        floor(pass);
        for(const part of reef)part.draw(pass,true);
        pass.end();
        lastAngle=sun;
      }
      const pass=shadowPass(encoder,moving);
      cetacean.draw(pass,true);
      turtles.draw(pass,true);
      sharks.draw(pass,true);
      for(const part of shoals)part.draw(pass,true);
      pass.end();
    }
    return pass=>{
      pass.setPipeline(pipeline);
      pass.setBindGroup(0,group);
      cetacean.draw(pass);
      if(under){
        turtles.draw(pass);
        sharks.draw(pass);
        for(const part of shoals)part.draw(pass);
        for(const part of reef){
          part.prepare(view);
          part.draw(pass);
        }
        floor(pass,view);
      }
    };
  }
  return {prepare,shadows:[cached,moving,comparison,lightField]};
}
