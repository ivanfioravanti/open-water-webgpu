'use strict';

const revealTime=80.5, releaseTime=91.18, impactTime=93.6, filmEnd=101;

// A continuous slow motion ramp. The surface, swimmers, shadows and camera
// all use this clock, while the outer lens and audio keep real film time.
function oceanTime(s){
  if(s<=81)return s;
  // Ease from real time to a tenth speed so the flukes keep moving.
  const dt=Math.min(s,impactTime)-81;
  return 81+.1*dt-1.17*Math.expm1(-dt/1.3);
}

function filmFade(s,loop,fadeIn){
  const out=loop&&s<filmEnd?1-smooth(99.1,100.82,s):1;
  return {
    title:smooth(94.65,96.8,s)*out,
    scale:.965+.035*smooth(94.6,100,s),
    scene:(1-smooth(96.55,99.75,s))*(fadeIn?smooth(0,1.1,s):1)
  };
}

const finaleCode=finishCode+ropeCode+/* wgsl */ `
const release=${releaseTime};
const impact=${impactTime};
const gold=vec3f(1.,.51,.19);
const sunbeam=vec3f(1.,.755,.435);

fn sq(x:f32)->f32 {return x*x;}
fn bell(x:f32)->f32 {return exp(-x*x);}
fn grain3(p:vec3f)->vec3f {
  return textureSampleLevel(clouds,wrap,p,0.).xyz-.5;
}

// Defocused highlights on individual facets. Each cell owns one image
// of the aperture, with a brighter edge and a slow change in intensity.
fn discs(p:vec2f,t:f32)->f32 {
  let cell=floor(p);
  var v=fract(cell.xyx*vec3f(.1031,.11369,.13787));
  v+=dot(v,v.yzx+19.19);
  let seed=fract((v.xxy+v.yzz)*v.zyx);
  let r=.083+.316*seed.z;
  let q=(fract(p)-.5-(seed.xy-.5)*(.97-2.*r))/r;
  let d=length(q);
  let light=smoothstep(.34,.99,.5+.5*sin(31.*seed.x+(.7+seed.y*1.4)*t));
  return light*(1.-smoothstep(.71,1.19,d))*(.68+.36*bell((d-.81)*6.));
}

fn evening(p:vec2f,sun:vec2f,t:f32)->vec3f {
  let delta=p-sun;
  let measure=length(delta*vec2f(.79,1.));
  let wisp=grain3(vec3f(p*vec2f(.27,1.75),.46+t*.0018));
  let cirrus=grain3(vec3f(p*vec2f(.43,2.94)+wisp.xy*.069,.866+t*.0011));
  let glow=exp(-measure*4.2);
  let haze=vec3f(.56,.215,.085)+gold*(.81*glow+.33*wisp.y);
  let upper=vec3f(.025,.099,.167)+vec3f(.401,.16,.082)*glow;
  var c=mix(haze,upper,smoothstep(-.14,.48,p.y+wisp.x*.08));
  let cloud=bell((p.y-.19)*5.)*smoothstep(-.17,.28,.78*wisp.x+.34*cirrus.g);
  c=mix(c,vec3f(.183,.077,.05)+sunbeam*(.33*glow+.06*cirrus.g),.43*cloud);
  c+=gold*glow*(.55+.45*wisp.x)+sunbeam*2.3*bell(measure*10.);
  c+=vec3f(5.,4.12,2.6)*(1.-smoothstep(.021,.071,length(delta)));
  return c;
}

// Local water coordinates are projected onto a plane at a grazing angle.
// Sample the radial derivative of a dispersive capillary wave packet so
// the rings bend the reflected light instead of painting lines on the sea.
fn waveSlope(r:f32,age:f32)->f32 {
  let trail=r-.298*age;
  let width=.047+.086*age;
  let phase=trail*92.+42.*trail*trail/(age+.45)+age*5.7;
  let spread=exp(-.69*age)/sqrt(.91+5.9*r);
  let wave=.26*bell(trail/width)*cos(phase);
  let swell=.32*bell((trail-.061)/(.04+.049*age))*cos(36.*trail-2.9);
  let back=.14*bell((r-.21*age+.079)/(.047+.06*age))*cos(65.*r-15.*age);
  return (wave+swell+back)*spread*smoothstep(0.,.028,r)*smoothstep(0.,.11,age);
}

fn satinSea(p:vec2f,sun:vec2f,horizon:f32,t:f32,focus:f32)->vec3f {
  let h=max(.001,horizon-p.y);
  let x=p.x-sun.x;
  let distanceUV=vec2f(p.x,p.y-horizon);
  let bands=grain3(vec3f(distanceUV*vec2f(.41,2.3),t*.012));
  let dx=x+.118*bands.x;
  let glitter=bell(dx/(.17+.19*h));
  let sunset=exp(-h*3.3);
  var blurred=mix(vec3f(.014,.054,.081),vec3f(.23,.13,.082),sunset);
  blurred*=.85+.56*bands.x;
  blurred+=gold*(.43*glitter+.107*bell(dx*2.))*(.3+bands.x*.47+sunset);
  let scatter=distanceUV+vec2f(.014*sin(.57*t),.008*cos(.43*t));
  let dots=discs(scatter*8.8+vec2f(-3.41,.53),t)*.76
          +discs(scatter*14.7+vec2f(19.64,-5.58),t*1.1)*.77
          +discs(scatter*24.8+vec2f(9.3,-8.18),t*.81)*.35;
  blurred+=dots*(sunbeam*glitter*glitter*1.85+gold*glitter*.22+vec3f(.009,.012,.014));
  if(focus<.001 || h<.055){return blurred;}

  let q=vec2f(p.x,(p.y+.164)*3.28)*(horizon+.164)/h;
  let fine=grain3(vec3f(q*vec2f(1.35,2.15)+vec2f(.05,t*.008),.3+t*.013));
  let chop=grain3(vec3f(q*vec2f(3.62,5.3)+fine.x*.06,t*.016));
  let ripples=grain3(vec3f(q*vec2f(8.,11.6)+fine.zy*.023,t*.023));
  let roughness=(.021+.028*f.wind);
  var slope=roughness*(fine.xy+.47*chop.zx+.24*ripples.zx+.88*bands.xy);
  let r=length(q);
  let age=max(0.,t-impact);
  let radius=r+.015*r*fine.z+.007*chop.x;
  let wake=waveSlope(radius,age)+.19*waveSlope(radius,max(.0,age-1.018));
  slope+=q/max(.001,r)*wake;
  let reflected=vec2f(x,.21*h-.085)+slope*2.4;
  let streak=bell(reflected.x*4.)*bell(reflected.y*13.);
  let spec=bell(length(reflected*vec2f(8.3,32.)));
  let edge=bell((reflected.y+.04)*24.);
  var c=mix(vec3f(.007,.026,.042),vec3f(.042,.119,.155),
    smoothstep(-.08,.11,reflected.y));
  c+=edge*(.066+.07*sunset)*vec3f(1.,.69,.48);
  c+=gold*(.16*bell(x*2.6)+.42*streak)+sunbeam*(3.9*spec);
  c+=vec3f(.054,.074,.086)*bell((reflected.y-.1)*12.);
  // Dim the water under the approaching bead. A tight caustic runs
  // round the closing cavity and catches the far rim of the splash.
  let cavity=bell(r/(.068+age*.079))*bell((age-.157)*6.1)*smoothstep(.0,.077,age);
  let closing=bell((r-.045-.154*age)*69.)*bell((age-.216)*6.);
  let glint=.36+.64*clamp(.55+q.x/max(r,.01)*.53-.46*q.y/max(r,.01),0.,1.);
  c+=vec3f(.39,.47,.56)*closing*glint;
  c*=1.-.79*cavity;
  let sharp=focus*(1.-smoothstep(.33,1.68,abs(q.y)))*smoothstep(.05,.19,h);
  return mix(blurred,c,sharp);
}

// On the port side the rolled edge of a sail and two stays are far
// beyond the plane of focus. Their motion follows the heel of the boat.
fn rig(c:vec3f,screen:vec2f,t:f32,rack:f32)->vec3f {
  let lift=smoothstep(89.5,91.8,t);
  let p=screen-vec2f(.019*sin(.93*t),.082*lift+.69*rack);
  if(p.x>-.21 || rack>.99){return c;}
  let cloth=p.x+.68-p.y*.438;
  let seam=bell((cloth+.014)*21.);
  let sail=(1.-smoothstep(-.059,.071,cloth))*smoothstep(.006,.112,p.y+.15*(p.x+.65));
  let pleat=.5+.5*sin(56.*(p.y+.135*p.x+.15*p.x*p.x));
  let fabric=vec3f(.58,.33,.18)*(.79+.39*p.y+.057*pleat)+vec3f(.063,.052,.049);
  var k=mix(c,fabric,sail*.81);
  let stitch=bell((cloth+.082)*16.)*sail;
  k+=sunbeam*(seam*.29+stitch*.049)*sail;
  let stay=bell((p.x+.838-.79*p.y)*33.)+.76*bell((p.x+.742-.73*p.y)*46.);
  let clew=bell((p.y+.16*(p.x+.65)-.019)*24.)*(1.-smoothstep(-.062,.018,cloth));
  let sheet=bell((p.y+.16*(p.x+.65)-.024)*36.)*(1.-smoothstep(-.66,-.21,p.x));
  k=mix(k,vec3f(.027,.029,.035),min(.86,.35*stay+.37*clew+.34*sheet));
  let cable=bell((p.x+.727-.648*p.y)*50.)*(1.-smoothstep(.047,.1,p.y));
  k=mix(k,vec3f(.023,.026,.029),.37*cable);
  let warmEdge=bell((p.y+.16*(p.x+.65)-.056)*37.)*sail;
  return mix(k+.19*sunbeam*warmEdge,c,smoothstep(.23,.98,rack));
}

fn sunset(p:vec2f,t:f32,fall:f32)->vec3f {
  let follow=smoothstep(.025,.91,fall);
  let horizon=mix(-.047+.091*smoothstep(89.5,91.8,t),.225,follow);
  let sun=vec2f(.373-.054*follow,.123-.029*follow);
  let pos=p-vec2f(0.,horizon);
  let width=mix(.071,.034,follow);
  var c=evening(pos,sun,t);
  if(pos.y<width){
    let sea=satinSea(p,sun,horizon,t,smoothstep(.32,1.,fall));
    c=mix(sea,c,smoothstep(-width,width,pos.y));
  }
  // The low silhouette of the coast falls well outside the focal plane.
  let ridge=grain3(vec3f(.35*p.x,.74,.146));
  let ridgeY=.021+.105*ridge.x+.038*ridge.y;
  let land=smoothstep(.08,.65,abs(p.x-.29))*(1.-smoothstep(ridgeY-.062,ridgeY+.047,pos.y));
  c=mix(c,vec3f(.032,.046,.061),land*.79*smoothstep(-.055,.013,pos.y));
  return rig(c,p,t,follow)+gold*(.079*bell((p.x-sun.x)*4.)+.037*bell(length(pos-sun)*3.6));
}

// Radius squared of a surface of revolution. A spherical belly blends
// into a liquid bridge. At pinch-off the thread recoils into the drop.
fn profile(y:f32,top:f32,pinch:f32,loose:f32)->f32 {
  let join=.29+.62*loose;
  if(y<join || loose>=.999){return 1.-y*y;}
  let shoulder=sqrt(1.-join*join);
  let height=mix(top-.195,1.,loose);
  let neck=.169*(1.-pinch);
  let l=height-join;
  let u=clamp((y-join)/l,0.,1.);
  let base=mix(shoulder,neck,u*u*(3.-2.*u))-(join/shoulder)*l*u*sq(1.-u);
  let rad=base+.89*sq(u)*sq(1.-u)*(1.-loose);
  let lip=.28*sq(max(0.,(y-top+.195)/.216))*(1.-loose);
  return sq(rad+lip);
}

// The still water reflects a thin bright horizon, the dark line above
// and the sun at grazing incidence. Use the same environment in the spray.
fn glints(n:vec3f,light:vec3f)->vec3f {
  let ray=reflect(vec3f(0.,0.,1.),n);
  let d=length(ray-light);
  let facing=clamp(-n.z,0.,1.);
  let fresnel=.0204+.9796*pow(1.-facing,5.);
  let rim=1.-facing;
  let cord=bell((ray.y-.74-.21*ray.z)*8.);
  var sky=mix(vec3f(.009,.038,.065),vec3f(.45,.59,.72),smoothstep(-.065,.15,ray.y));
  sky=mix(sky,vec3f(.028,.019,.013),cord*.89);
  sky+=gold*(.97*bell((ray.y-.053)*12.)+.47*bell((ray.x-.46)*3.7));
  let spot=bell(d*5.6)*8.6+bell(d*15.)*125.;
  let crescent=bell((rim-.5)*27.)*bell((ray.x+.71)*5.)*smoothstep(-.23,.76,ray.y);
  sky+=vec3f(.96,.59,.18)*bell((ray.y+.09+.07*ray.x)*59.)*1.69*smoothstep(.24,.64,rim);
  return sky*fresnel+sunbeam*(fresnel*spot+rim*rim*.064)
    +vec3f(.96,1.15,1.27)*crescent*.52;
}

fn bead(bg:vec3f,p:vec2f,r:vec2f,light:vec3f,pixel:f32)->vec3f {
  let q=p/r;
  let dist=length(q);
  let aa=pixel/min(r.x,r.y);
  if(dist>1.+aa){return bg;}
  let n=normalize(vec3f(q.x,q.y*r.x/r.y,-sqrt(max(.00001,1.-dist*dist))));
  let stripe=bell((q.y+.45+q.x*q.x*.37)*5.);
  let c=glints(n,light)+vec3f(.014,.068,.095)+gold*(.07+.44*stripe)+.35*bg;
  return mix(bg,c,1.-smoothstep(1.-aa,1.+aa,dist));
}

fn waterLens(q:vec2f,n:vec3f,plain:vec2f,span:f32,amount:f32,light:vec3f,fall:f32)->vec3f {
  // Trace the entering ray to the far interface of a unit sphere. Blend
  // that angular deflection with the upright image of the distant reef.
  let inside=refract(vec3f(0.,0.,1.),n,1./1.333);
  let farSide=reflect(n,inside);
  let ray=refract(inside,-farSide,1.333);
  let rim=1.-max(0.,-n.z);
  let bent=mix(q,-1.94*ray.xy,.42);
  let uv=mix(plain,.5+bent*span*min(1.,f.aspect)/vec2f(f.aspect,-1.),amount);
  // The environment takes over in the last few degrees at the perimeter.
  let v=abs(uv-.5);
  let limit=max(v.x,v.y);
  let boundary=smoothstep(.462,.684,limit);
  let neck=smoothstep(.58,1.084,q.y);
  let crop=max(neck*amount,boundary*smoothstep(.02,.51,amount));
  let dispersion=(uv-.5)*(.009*rim*amount);
  var sea=vec3f(0.);
  let through=1.-smoothstep(.38,.97,fall);
  if(through>0. && crop<1.){
    // Roll off magnification near the finite bounds of the camera image.
    let spill=max(vec2f(0.),v-.426);
    let folded=.5+sign(uv-.5)*(min(v,vec2f(.426))+.074*spill/(.074+spill));
    let coords=mix(uv,folded,smoothstep(0.,.29,amount));
    sea=develop(coords);
    let basic=textureSampleLevel(image,linearClamp,coords,0.).rgb;
    let red=textureSampleLevel(image,linearClamp,coords+dispersion,0.).r;
    let blue=textureSampleLevel(image,linearClamp,coords-dispersion,0.).b;
    sea+=.68*vec3f(red-basic.r,0.,blue-basic.b);
    sea*=mix(vec3f(1.),vec3f(.91,1.12,1.21),amount);
  }
  let amber=bell((ray.y-.48)*6.)*bell((ray.x-.46)*3.1);
  let inverted=mix(vec3f(.01,.049,.077),vec3f(.47,.18,.057),smoothstep(-.21,.21,ray.y));
  let shade=mix(vec3f(.019,.060,.079),vec3f(.31,.124,.043),smoothstep(.28,.81,ray.x));
  let rimLight=bell((ray.y-.104)*31.)*(.65+.25*sin(13.*ray.x))*(1.-neck);
  let salt=bell((ray.y-.31-.12*ray.x)*34.)*bell((q.x+.74)*13.);
  let outer=mix(inverted+sunbeam*(amber*1.74+.18*bell(ray.y*14.)),shade,neck)
    +gold*rimLight*.86;
  let interior=mix(outer,sea,through*(1.-crop));
  let liquid=interior*(1.-amount*smoothstep(.18,.77,rim)*.968);
  let frost=bell((q.y-.832+q.x*.18)*44.)*bell((q.x+.244)*9.);
  let arc=bell((rim-.657)*16.)*(.14+.86*bell((q.y+.65)*3.))*bell((q.x+.59)*2.2);
  let caustic=vec3f(.51,.87,1.)*(.113*bell((rim-.75)*22.)+arc*1.46);
  let sparkle=glints(n,light)*(1.-.71*neck)+caustic+sunbeam*(salt*.69+frost*.21);
  return max(vec3f(0.),liquid+amount*sparkle);
}

fn hangingDrop(bg:vec3f,screen:vec2f,uv:vec2f,t:f32,scale:f32,fall:f32,light:vec3f,pixel:f32)->vec3f {
  let pull=smoothstep(${revealTime},88.1,t);
  let opening=.72*length(vec2f(f.aspect,1.))/scale;
  let distance=smoothstep(.05,.996,fall);
  let radius=exp(mix(log(opening),log(.231),pull))*(1.-.82*distance);
  let pinch=smoothstep(release-.68,release,t);
  let acc=smoothstep(88.75,release+.11,t);
  let loose=smoothstep(release,release+.325,t);
  let dt=max(0.,t-release);
  let shape=1.298+.036*sin((t-84.)*1.86)+acc*.454;
  let osc=.128*cos(12.6*dt)*exp(-2.44*dt);
  let stretch=mix(1.+.088*acc,1.+osc,loose);
  let size=radius*vec2f(inverseSqrt(stretch),stretch);
  let height=shape*radius;
  // Tilt down ahead of the drop, hold its release in focus, then follow
  // the accelerating fall. The rope moves up and out of the shot first.
  let anticipate=smoothstep(89.5,91.8,t);
  let anchor=.222+.006*sin(1.48*t)+.227*anticipate;
  let rise=(anchor-.231*shape)*pull;
  let track=sin(3.14159*fall);
  let mid=mix(rise,.042,smoothstep(0.,.56,fall))+.029*track;
  let center=vec2f((-.04+.012*sin(t*.91))*pull*(1.-smoothstep(.03,.96,fall)),
    mid-.1645*fall*fall*fall-.26*max(t-impact,0.));
  let line=center.y+height+radius*(.56*dt+6.4*dt*dt);
  let tilt=.145+.022*sin(.87*t);
  let fromLine=(screen-vec2f(center.x,line))/radius;
  let ropeScale=.535;
  let ropeUV=vec2f(fromLine.x,fromLine.y-fromLine.x*tilt)/ropeScale;
  let q=(screen-center)/size;
  let aa=pixel/radius;
  var c=bg;

  // Follow the drop down, racking focus from the rope to its reflection.
  if(fall>.28){
    let above=.164+center.y;
    let mirror=vec2f(q.x,(screen.y+.164+above*.94)/radius);
    let wobble=grain3(vec3f(screen*vec2f(1.9,12.),t*.09));
    let d=length(mirror+wobble.xy*vec2f(.59,.17));
    let intensity=smoothstep(.4,.86,fall)*(1.-smoothstep(-.182,-.157,screen.y));
    c=mix(c,vec3f(.011,.039,.055)+gold*.31*bell((d-.74)*5.),
      intensity*.67*(1.-smoothstep(.52,1.48,d)));
    c*=1.-.65*bell(q.x*.85)*bell((screen.y+.164)*65.)*smoothstep(.75,1.,fall);
  }
  if(ropeUV.y>-.73 && ropeUV.y<3.){
    let softness=1.+.042*ropeUV.x*ropeUV.x;
    let rope=wetRope(ropeUV,light,softness*aa/ropeScale);
    // Water hangs below several different strands. The tiny unbroken drops
    // each reflect the sky and the sun, with the rope occluding their tops.
    let r=ropeUV;
    c=bead(c,r-vec2f(-2.66,.198),vec2f(.071,.118),light,aa/ropeScale);
    c=bead(c,r-vec2f(2.18,.231),vec2f(.078,.11),light,aa/ropeScale);
    c=bead(c,r-vec2f(4.26,.493),vec2f(.108,.159),light,aa/ropeScale);
    if(pinch>0.){
      let remnant=vec2f(.135,.121)*(.81+.19*exp(-dt*5.)*cos(dt*21.));
      let beadPos=fromLine-vec2f(0.,.021);
      c=mix(c,bead(c,beadPos,remnant,light,aa),pinch);
    }
    let soaked=bell(ropeUV.x*2.77)*bell((ropeUV.y-.04)*4.);
    let damp=rope.rgb*(1.-.44*soaked)+vec3f(.19,.71,.92)*soaked*.037*rope.a;
    c=damp+c*(1.-rope.a);
  }
  let top=(line-center.y+tilt*(screen.x-center.x)*smoothstep(.88,1.2,q.y))/size.y;
  if(abs(q.x)<1.+aa && q.y>=-1.-aa && q.y<=top+aa){
    let h=profile(q.y,top,pinch,loose);
    let d=h-q.x*q.x;
    let slope=250.*(profile(q.y-.001,top,pinch,loose)-profile(q.y+.001,top,pinch,loose));
    let edge=d/(2.*max(.038,length(vec2f(q.x,slope))));
    if(edge> -aa && h>0.){
      let slant=tilt*smoothstep(.88,1.2,q.y)*(1.-loose);
      let n=normalize(vec3f(q.x-slant*slope,slope*size.x/size.y,-sqrt(max(.000001,d))));
      let zoom=radius*(1.+.125*pull);
      let span=.5*(zoom+.512+sqrt(sq(zoom-.512)+.0018));
      let power=smoothstep(0.,.66,pull);
      let drop=waterLens(q,n,uv,span,power,light,fall);
      c=mix(c,drop,smoothstep(-aa,aa,edge));
    }
  }
  return c;
}

// The splash is a thin, flared sheet seen obliquely. Intersect the far
// and near walls separately, with different lobes breaking off the lip.
fn sheet(bg:vec3f,p:vec2f,a:f32,side:f32,pixel:f32,light:vec3f)->vec3f {
  let crest=sin(3.14159*a);
  let radius=.031+.122*sqrt(a);
  let flare=.392*crest;
  let x=clamp(p.x/(radius+flare*max(0.,p.y)),-1.,1.);
  let z=side*sqrt(max(.000001,1.-x*x));
  let foot=z*radius*.313;
  let u=p.y-foot;
  let theta=atan2(z,x);
  let fingers=pow(.5+.5*sin(13.*theta+1.1*cos(7.*theta)),2.);
  let ripple=sin(31.*theta-1.37*a)*cos(11.*theta+3.6*a);
  let height=crest*(.032+.021*fingers+.008*sin(6.*theta+.25)+.005*cos(theta*17.+a)+.003*ripple);
  let w=radius+flare*u;
  let border=min(w-abs(p.x),height-u);
  if(border< -pixel*2. || u<-.015){return bg;}
  let ridge=bell((u-height+.002)/.004);
  let edge=smoothstep(-.011,.008,u)*smoothstep(-pixel,pixel,border);
  let bend=clamp(u/max(.001,height),0.,1.);
  let n=normalize(vec3f(x+.125*sin(21.*theta+.48*bend)+.088*ripple,
    .15+.49*bend-.26*fingers+.19*ripple,-abs(z)-.02));
  let highlight=bell((n.x-.42)*9.)+bell((n.x+.83)*11.);
  let body=vec3f(.017,.057,.077)+gold*.141+glints(n,light);
  let brightSide=.67+.39*x+.15*side;
  let glass=mix(bg,body,.38+.32*bend)+gold*highlight*.54*brightSide;
  let trim=(sunbeam*(.24+fingers*1.14)+vec3f(.17,.23,.29))*ridge*brightSide*(1.+.42*ripple);
  return mix(bg,glass+trim,edge*smoothstep(.02,.39,crest));
}

fn rebound(bg:vec3f,p:vec2f,age:f32,light:vec3f,pixel:f32)->vec3f {
  if(age<0. || age>1.14 || abs(p.x)>.262 || p.y<-.124 || p.y>.23){return bg;}
  var c=bg;
  let a=age/.49;
  if(a<1.){c=sheet(c,p,a,1.,pixel,light);}
  let height=.128*bell((age-.437)*7.6)*smoothstep(.175,.31,age);
  if(p.y>-.017 && p.y<height && height>.0001){
    let u=max(0.,p.y/height);
    let cut=smoothstep(.384,.478,age)*smoothstep(.43,1.,u);
    let spread=.013+.088*pow(1.-u,2.8)+.003*smoothstep(.65,1.,u);
    let width=spread*smoothstep(.0,.053,height)*(1.-cut);
    let nx=clamp((p.x-.004*u*u)/max(.0001,width),-1.,1.);
    let n=normalize(vec3f(nx,1.54*sq(1.-u)+cut*.6,-sqrt(1.001-nx*nx)));
    let sheen=glints(n,light)+vec3f(.021,.064,.076)+sunbeam*(.55*bell((nx-.43+.2*u)*6.)+.068);
    let cover=smoothstep(-.017,.021,p.y)*(1.-smoothstep(width-pixel,width+pixel,abs(p.x-.004*u*u)));
    c=mix(c,sheen,cover*(1.-smoothstep(.91,1.,u)*cut));
  }
  if(age>.204 && age<1.04){
    let lift=.18-1.019*sq(age-.596);
    let r=.0165*(1.-smoothstep(.423,.51,age)*.28);
    let py=mix(height,lift,smoothstep(.415,.511,age));
    let beadCenter=vec2f(.004+.036*max(0.,age-.46),py);
    let visible=smoothstep(-.018,.029,py)*smoothstep(.204,.321,age);
    let reflected=p+vec2f(-beadCenter.x,.49*beadCenter.y);
    let ghost=length(reflected/vec2f(1.31,.63));
    c=mix(c,vec3f(.049,.086,.128)+.19*gold*bell((ghost-r)*183.),visible*.48*bell(ghost/(r*1.47)));
    c=mix(c,bead(c,p-beadCenter,vec2f(r,r*1.17),light,pixel),visible);
  }
  if(a<1.){c=sheet(c,p,a,-1.,pixel,light);}
  if(age<.53){
    for(var j=0;j<16;j++){
      let i=f32(j);
      let seed=fract(i*.618+.1);
      let z=sin(i*2.4);
      let tau=max(0.,age-.032-.044*seed);
      let point=vec2f(cos(i*2.4)*(.046+(.37+.205*seed)*tau),
        (.565+seed*.412)*tau-2.32*tau*tau+(.026+.092*tau)*z);
      let radius=(.0019+.0037*seed)*smoothstep(.0,.058,tau);
      let visible=smoothstep(-.004,.021,point.y-(.026+.092*tau)*z);
      if(visible>.01 && radius>.0005){
        c=mix(c,bead(c,p-point,vec2f(radius),light,pixel),visible);
      }
    }
  }
  return c;
}

@fragment
fn lastDrop(@builtin(position) p:vec4f) -> @location(0) vec4f {
  let uv=p.xy/f.size;
  let t=f.elapsed;
  let scale=min(1.,f.aspect);
  let screen=(uv-.5)*vec2f(f.aspect,-1.)/scale;
  let pixel=1./(f.size.y*scale);
  let light=normalize(vec3f(.48,.42,.76));
  let fall=clamp((t-release)/(impact-release),0.,1.);
  var c=sunset(screen,t,fall);
  if(t<impact+.18){
    let drop=hangingDrop(c,screen,uv,t,scale,fall,light,pixel);
    let wet=max(smoothstep(impact+.045,impact+.178,t),
      smoothstep(impact,impact+.046,t)*(1.-smoothstep(-.17,-.15,screen.y)));
    c=mix(drop,c,wet);
  }
  c=rebound(c,screen+vec2f(0.,.164),t-impact,light,pixel);
  let dim=1.-smoothstep(impact+.97,impact+3.69,t)*.815;
  // Let the lettering emerge against the darker part of the reflections.
  c*=1.-.43*smoothstep(impact+1.,impact+2.88,t)*bell(length(screen*vec2f(2.63,6.4)));
  return displayColor(max(vec3f(0.),c*dim),p);
}
`;
