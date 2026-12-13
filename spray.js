'use strict';

// Each particle's trajectory is a function of its emission time. Seeking
// through the breach reconstructs the spray and bubble wake in one frame.
const sprayCode=frameCode + shadowCode + /* wgsl */ `
struct Bead {
  @builtin(position) pos:vec4f,
  @location(0) st:vec2f,
  @location(1) tint:vec4f,
  @location(2) bubble:f32
}
fn seed(ix:u32) -> f32 {
  var n=ix*747796405u+2891336453u;
  n=((n>>((n>>28u)+4u))^n)*277803737u;
  return f32((n>>22u)^n)*2.3283064e-10;
}
@vertex
fn emit(@builtin(instance_index) id:u32,@builtin(vertex_index) vertex:u32)->Bead {
  let ix=id*11u;
  let a=seed(ix);
  let b=seed(ix+1u);
  let c=seed(ix+2u);
  let d=seed(ix+3u);
  let e=seed(ix+4u);
  let g=seed(ix+5u);
  let h=seed(ix+6u);
  let time=f.story;
  var point=vec3f(0.);
  var radius=.01;
  var height=1.;
  var color=vec3f(1.);
  var opacity=0.;
  var bubble=0.;
  if(f.underwater<.5 && id>=56800u) {
    // Short-lived spindrift. Follow the same wave parcels and compression
    // as the crest foam instead of moving a spray layer with the camera.
    let q=vec2f(a,b)*24.;
    let offset=fract((q-f.center)/24.+.5)-.5;
    let uv=f.center+offset*24.;
    let st=uv/tiles.x+.5/256.;
    let ts=uv/tiles.y+.5/256.;
    let swell=textureSampleLevel(displ,repeatSampler,st,0,0.).xyz;
    let chop=textureSampleLevel(displ,repeatSampler,ts,1,0.).xyz;
    let broad=textureSampleLevel(slope,repeatSampler,st,0,0.);
    let short=textureSampleLevel(slope,repeatSampler,ts,1,0.);
    let crest=smoothstep(.242,.47,broad.z+.78*short.z);
    let life=fract(c+f.time*(1.93+.72*d));
    let age=life*(.206+.19*g);
    let wind=vec2f(-.97,-.52)*age*f.wind;
    let loft=4.905*age*(.206+.19*g-age);
    point=vec3f(uv.x+wind.x,loft,uv.y+wind.y)+swell+chop;
    radius=.0011+.0062*e*e;
    height=1.+abs(life-.5)*.78;
    opacity=crest*4.*life*(1.-life)*(1.-smoothstep(.31,.49,length(offset)));
    color=vec3f(.36,.56,.68)+sunLight()*(.46+1.7*h);
  } else if(f.underwater<.5) {
    let impact=id>4800u && id<16400u;
    let start=select(1.58,5.41,impact);
    let age=time-start-b*select(1.83,1.29,impact);
    let t=max(0.,age)*.789;
    let angle=a*TAU;
    let outDir=vec2f(cos(angle),sin(angle));
    let jet=.86+.162*sin(angle*12.+b*.61)+.126*cos(angle*31.);
    let speed=(1.86+2.87*d)*jet*select(.7,1.,impact);
    let vy=(1.29+6.63*pow(c,1.52))*jet*select(.957,1.19,impact);
    let locus=select(vec2f(-.11+2.41*b,17.15),vec2f(12.53-8.16*b,19.14-b),impact);
    let xy=locus+outDir*(.828+g*.716+speed*t)+vec2f(.47*t,0.);
    point=vec3f(xy.x,.04+vy*t-4.905*t*t,xy.y);
    let haze=h<.18;
    radius=select(.004+.036*pow(e,3.),.092+.284*e,haze);
    height=select(1.+abs(vy-9.81*t)*.156,1.,haze);
    color=mix(vec3f(.51,.767,.841),vec3f(1.73,1.46,.947),g);
    opacity=smoothstep(-.02,.09,age)*smoothstep(-.06,.36,point.y)*select(.93,.153,haze);
    // Rivulets and droplets shed by the skin as the whale clears the water.
    if(id>=16400u && id<27600u) {
      let lag=fract(b+time*(.691+.217*h));
      let along=(a-.49)*12.1;
      let girth=1.38-.93*smoothstep(1.,6.,abs(along-1.14));
      let side=select(-1.,1.,g>.5);
      let offset=vec3f(-lag*(.89+.56*d), -girth*(.46+.44*e)-4.54*lag*lag,
                       side*girth*(.52+.56*g)+lag*(h-.5));
      point=f.whale+along*f.axis+offset;
      radius=.002+.012*c*c;
      height=1.15+lag*3.44;
      let life=smoothstep(.0,.17,lag)*(1.-smoothstep(.7,1.,lag));
      opacity=smoothstep(2.4,3.39,time)*(1.-smoothstep(4.94,6.2,time))*.72*
        smoothstep(.04,.43,point.y)*life;
    }
    // Denser, correlated streams ventilate and break apart beside the
    // flukes. Vary launch time along the length of the impact cavity.
    if(id>=27600u) {
      let landing=id>=41700u;
      let stream=id/79u;
      let seedA=seed(stream);
      let seedB=seed(stream+317u);
      let angle=TAU*seedA+.11*(a-.5);
      let dir=vec2f(cos(angle),sin(angle));
      let life=time-select(2.79,5.46,landing)-seedB*select(.991,1.24,landing)-.37*b;
      let tau=max(life,.0)*.76;
      let speed=1.4+1.87*seed(stream+107u)+.93*(d-.5);
      let launch=select(6.8,8.72,landing)*(.54+.62*seed(stream+801u))*(.88+.24*c);
      let source=select(vec2f(.69+.93*seedB,17.25),
                        vec2f(13.22-9.05*seedB,19.49-seedB*1.13),landing);
      let pos=source+dir*(.51+.35*g+speed*tau)+vec2f(.53*tau,0.);
      point=vec3f(pos.x,.082+launch*tau-4.905*tau*tau,pos.y);
      radius=select(.004+.014*e,.029+.11*e,h<.138);
      height=1.+abs(launch-9.81*tau)*.161;
      color=mix(vec3f(.66,.767,.88),vec3f(2.1,1.81,1.36),.74*g+.26*seedA);
      opacity=smoothstep(.0,.072,life)*smoothstep(.0,.37,point.y)*select(.78,.125,h<.138);
    }
  } else if(id<8000u){
    // Plankton in a wrapping volume. Positions stay in world space as the
    // camera moves, so nearby motes drift past with strong parallax.
    let offset=vec3f(a,b,c)*27.+vec3f(.18*sin(g*TAU+time*.32),.059*time,.143*time);
    let rel=fract((offset-f.eye)/27.+.5)-.5;
    point=f.eye+rel*27.;
    let flow=textureSampleLevel(field,repeatSampler,point*.081+vec3f(.0,.013*time,0.),0.);
    point+=(flow.yzx-.5)*.36;
    let cloud=textureSampleLevel(field,repeatSampler,vec3f(projected(point)*.042,.491+f.time*.009),0.);
    let sun=textureSampleLevel(lightField,repeatSampler,(projected(point)+.31*cloud.xy)/17.,0.).r;
    let lit=(.46+.67*cloud.x)*min(2.7,sun);
    let tumble=sin(g*TAU+time*(.44+1.52*h));
    radius=.0018+.008*e*e;
    height=.65+.62*tumble*tumble;
    opacity=(1.-smoothstep(.28,.5,length(rel)))*(.14+.48*d)*smoothstep(.09,.48,-point.y);
    color=mix(vec3f(.306,.61,.674),vec3f(.654,.73,.582),h)*(.24+.89*lit);
    // A nearby flake falls out of focus crossing the camera dome.
    let blur=1.-smoothstep(.38,1.64,distance(point,f.eye));
    radius*=1.+1.7*blur;
    opacity*=1.-.842*blur;
  } else {
    let age=time-5.77-1.69*c;
    let t=max(0.,age);
    // Air pulled under in eddies along the re-entry scar. Larger
    // bubbles rise first and wobble more as they accelerate upward.
    let pocket=id/39u;
    let angle=seed(pocket)*TAU+.84*(a-.5);
    let r=sqrt(.73*seed(pocket+19u)+.27*b)*3.19;
    let phase=angle+time*(1.1+1.17*d);
    let drift=sin(phase*3.25)*(.037+.058*h);
    point=vec3f(8.65+1.68*r*cos(angle)+.46*sin(4.*d+t)+drift,
                -.79-(1.-exp(-1.87*t))*5.74*e+t*(.31+.63*h),
                18.74+r*sin(angle)+.21*sin(t+g)+.06*cos(phase*2.42));
    radius=.004+.039*h*h*h;
    opacity=smoothstep(0.,.41,age)*(1.-smoothstep(2.3,7.,t))*.61;
    if(id>13800u) {
      let trail=fract(a+time*.279);
      let wander=vec3f(.57*sin(h*TAU+time*2.),.63*sin(5.*e+time*.8),.35*cos(b*9.+time));
      point=f.whale-f.axis*(5.4+8.6*trail)+vec3f((d-.5)*1.3,.15+2.7*trail+b,2.7*(e-.5))+wander;
      opacity=.41*(1.-smoothstep(9.2,14.37,time))*b*smoothstep(0.,.2,trail)*(1.-smoothstep(.71,1.,trail));
      radius=.003+.023*g*g;
    }
    if(id>15600u){
      point=vec3f(5.68+7.*(a-.5)+.19*sin(phase),-1.38+(b-.5)*5.+(time-8.)*1.17,
                  9.04+3.4*c+.18*cos(phase));
      radius=.007+.041*pow(h,4.);
      opacity=.82*(1.-smoothstep(7.97,9.81,time));
    }
    bubble=1.;
    height=.88+.145*sin(time*4.71+d*TAU);
    color=vec3f(.516,.881,1.06);
    opacity*=smoothstep(0.,.42,-point.y);
  }
  let st=vec2f(f32(vertex%2u),f32(vertex/2u))*2.-1.;
  let dist=distance(point,f.eye);
  let minRad=.83*f.fov*dist/f.size.y;
  opacity*=min(1.,radius/max(minRad,.00001))*smoothstep(.19,.61,dist);
  radius=max(radius,minRad);
  let p=point+radius*(st.x*f.right+st.y*height*f.up);
  return Bead(worldToClip(p-f.eye),st,vec4f(color,opacity),bubble);
}
@fragment
fn drop(in:Bead)->@location(0) vec4f {
  let r=length(in.st);
  let soft=sq(1.-sat(r));
  if(in.bubble>.5){
    // Total internal reflection starts at about 75% of the projected
    // radius. The glint follows the refracted sun as the lens turns.
    let L=snorkelLight();
    let lensLight=normalize(vec2f(dot(L,f.right),dot(L,f.up))+vec2f(.0001));
    let bright=dot(in.st,lensLight);
    let rim=smoothstep(.67,.798,r)*(1.-smoothstep(.91,1.,r));
    let edge=exp(-680.*sq(r-.739));
    let glint=exp(-67.*dot(in.st-.57*lensLight,in.st-.57*lensLight));
    let reflected=deepBlue(reflect(f.forward,normalize(in.st.x*f.right+in.st.y*f.up
      -sqrt(max(.001,1.-r*r))*f.forward)));
    let tint=reflected*.81+in.tint.rgb*(.17+.5*sq(bright)+.43*edge);
    let alpha=sat(in.tint.a*(.86*rim+.65*edge+glint+.066*soft));
    return vec4f((tint+vec3f(2.13,2.46,2.64)*glint)*alpha,alpha);
  }
  let alpha=sat(in.tint.a*soft*1.65);
  return vec4f(in.tint.rgb*alpha,alpha);
}
`;

function makeSpray(gpu,uniforms,depthStencil,sky,waves,lightField) {
  const pipeline=gpu.render(sprayCode,'emit','drop','rgba16float',{
    primitive:{topology:'triangle-strip'},depthStencil:{...depthStencil,depthWriteEnabled:false},
    blend:{
      color:{srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'},
      alpha:{srcFactor:'zero',dstFactor:'one',operation:'add'}
    }
  });
  const group=gpu.bind(pipeline,[uniforms,sky.wrap,waves.displ.createView(),waves.slopes.createView(),
    null,null,sky.field.createView(),null,null,null,null,null,lightField]);
  return (pass,t,under)=>{
    pass.setPipeline(pipeline);
    pass.setBindGroup(0,group);
    if(under)pass.draw(4,t<15?18100:8000);
    else if(t<1.53)pass.draw(4,9200,0,56800);
    else pass.draw(4,66000);
  };
}
