'use strict';

// The line is measured in drop radii. Each strand follows a helix around
// the sagging centreline. The smaller yarns wind in the opposite direction.
const ropeCode=/* wgsl */ `
fn ropeHash(k:f32)->f32 {
  var h=fract(k*.1031);
  h*=h+33.33;
  return fract(h*(h+h));
}
fn ropeNoise(k:f32)->f32 {
  let u=fract(k);
  return mix(ropeHash(floor(k)),ropeHash(floor(k)+1.),u*u*(3.-2.*u));
}

// A close whipping of waxed twine follows the tangent of the line.
// The finishing turn crosses the other turns before tucking under them.
fn ropeWhipping(uv:vec2f,slope:f32,light:vec3f,aa:f32)->vec4f {
  let x=uv.x;
  let y=uv.y;
  let arc=atan2(y,sqrt(max(.001,.768*.768-y*y)));
  let wrap=x+.021*arc+.006*sin(y*6.+x*17.)+.005*sin(11.*y+6.*x);
  let index=floor(wrap/.116+.5);
  let centre=clamp(index,-4.,4.)*.116;
  let turn=(wrap-centre)/.061;
  let hitch=x+.24*arc+.066*sin(arc*2.3);
  let crossTurn=abs(hitch)<.061;
  let u=select(turn,hitch/.061,crossTurn);
  let crown=sqrt(max(.0,1.-u*u));
  let base=.639+.007*sin(23.*x+5.*y)+.002*sin(69.*x+42.*y);
  let radius=base+.061*crown+select(0.,.024,crossTurn);
  let coverage=min(radius-abs(y),.525-abs(wrap));
  if(coverage< -aa){return vec4f(0.);}

  let a=normalize(vec3f(1.,slope,0.));
  let b=vec3f(-a.y,a.x,0.);
  let h=clamp(y/radius,-1.,1.);
  let z=sqrt(max(.0,1.-h*h));
  let radial=b*h-vec3f(0.,0.,z);
  let plane=b*z+vec3f(0.,0.,h);
  let side=normalize(a+plane*select(.027,.42,crossTurn));
  let angle=atan2(u,crown);
  let phase=angle*3.2+arc*24.+centre*12.+.22*sin(27.*arc+centre);
  let detail=aa/max(.11,crown);
  let fiber=mix(.5,ropeNoise(5.74*phase+sin(phase)*1.16),1.-smoothstep(.0017,.008,detail));
  let wax=mix(.5,ropeNoise(phase*1.41+5.3*y),1.-smoothstep(.006,.019,detail));
  let relief=.21*sin(phase)*(1.-smoothstep(.009,.024,detail))+.23*(fiber-.5);
  let n=normalize(side*(u+crown*relief)+radial*(crown-u*relief));
  let occlusion=select(.43+.57*smoothstep(.06,.15,abs(hitch)),1.,crossTurn);
  let ao=(.15+.85*crown)*occlusion*(.62+.48*wax+.48*(fiber-.5));
  let sun=vec3f(1.,.71,.41);
  let twine=mix(vec3f(.29,.18,.088),vec3f(.58,.413,.225),wax);
  let facing=max(0.,dot(n,light));
  let fill=mix(vec3f(.11,.23,.39),vec3f(.68,.74,.88),.5+.5*h);
  let halfV=normalize(light-vec3f(0.,0.,1.));
  let shine=pow(max(0.,dot(n,halfV)),52.);
  let rim=pow(1.-z,3.);
  let c=twine*(fill+sun*(3.14*facing+.07)) + sun*(1.45*shine+.13*rim)+vec3f(.05,.09,.15)*rim;
  return vec4f(c*ao,1.)*smoothstep(-aa,aa,coverage);
}

fn wetRope(p:vec2f,light:vec3f,pixel:f32)->vec4f {
  let x=p.x;
  let sag=inverseSqrt(1.+.054*x*x);
  let y=p.y-(.611+.042*x*x*sag);
  let aa=max(.0001,pixel*.72);
  if(abs(y)>.88+aa){return vec4f(0.);}
  let dy=.042*x*sag*(1.+sag*sag);
  let wAxis=sqrt(1.+dy*dy);
  let wrapUV=vec2f((x+4.2)*wAxis+y*dy/wAxis,y/wAxis);
  var whipping=vec4f(0.);
  if(abs(wrapUV.x)<.67+aa){
    whipping=ropeWhipping(wrapUV,dy,light,aa);
    if(whipping.a==1.){return whipping;}
  }
  let twist=1.46*x+.058*sin(2.18*x)+3.24;
  let rate=1.46+.126*cos(2.18*x);
  let side=select(-1.,1.,y>0.);
  let baseRadius=.308+.006*ropeNoise(x*95.);
  var edge=-1.;
  var depth=2.;
  var axis=vec2f(0.);
  var radial=vec2f(0.);
  var strand=0.;
  var width=0.;
  var outer=0.;

  // Intersect the front faces of the three locally tilted cylinders.
  // The apparent half-width grows when a strand crosses the line obliquely.
  for(var j=0;j<3;j++){
    let angle=twist+2.0943951*f32(j);
    let center=.351*vec2f(cos(angle),sin(angle));
    let slope=vec2f(dy,0.)+rate*vec2f(-center.y,center.x);
    let crown=.5+.5*cos(40.71*x+3.2*angle);
    let r=baseRadius+.01*crown+.011*ropeNoise(x*14.+f32(j)*33.);
    let w=sqrt(1.+slope.x*slope.x);
    let v=(y-center.x)/w;
    let h=sqrt(max(0.,r*r-v*v));
    let z=center.y-v*slope.x*slope.y/w-h*sqrt(1.+dot(slope,slope))/w;
    edge=max(edge,side*center.x+w*r);
    let margin=(r-abs(v))*w;
    if(margin > -aa && z<depth){
      depth=z;
      axis=slope;
      radial=vec2f(v,-h)/r;
      strand=f32(j);
      width=w;
    }
    outer=max(outer,margin+aa);
  }

  // A few unravelled ends taper into the backlight. Other fibres still
  // have both ends caught in the rope and stand up in narrower loops.
  let gap=abs(y)-edge;
  var lint=0.;
  if(gap<.19+aa && gap>-.06-aa){
    for(var j=0;j<4;j++){
      let s=x*(2.1+1.93*f32(j))+11.065*f32(j)+.71*side;
      let id=floor(s)+164.*f32(j)+82.5*side;
      let rnd=ropeHash(id);
      let u=select(fract(s),1.-fract(s),ropeHash(id+6.)>.5);
      let arc=4.*u*(1.-u);
      let free=ropeHash(id+2.)>.53;
      let lift=select(arc*(.56+.77*u),u*(1.72-.72*u),free);
      let curl=.025*sin(u*7.+id)+.008*sin(16.*u+5.*id);
      let d=abs(gap+.019-lift*(.032+.122*rnd*rnd*rnd+curl));
      let r=(.0018+.0028*ropeHash(id+7.))*(1.-.57*u);
      let spread=max(aa,r);
      let coverage=max(0.,1.-d/(spread+r))*r/spread;
      let taper=smoothstep(.0,.38,arc);
      lint=max(lint,coverage*taper*(.11+.61*ropeHash(id+4.)));
    }
  }
  let sun=vec3f(1.,.71,.41);
  let hairs=vec4f(sun*(.79+.57*side*light.y+.53*light.x),1.)*lint;
  if(outer==0.){return whipping+hairs*(1.-whipping.a);}

  let tangent=normalize(vec3f(1.,axis));
  let up=vec3f(-axis.x,1.,0.)/width;
  let forward=cross(tangent,up);
  let normal=radial.x*up+radial.y*forward;
  let across=radial.x*forward-radial.y*up;
  let angle=atan2(radial.x,-radial.y);
  // Roll the surface of each strand out into yarn and fibre coordinates.
  // Each yarn has a rounded crown, a steep cut at its edge, and a second
  // family of finer threads whose pitch varies along its length.
  let coord=angle*.318+.79*x+.69*strand+.008*sin(10.*x+4.*angle);
  let footprint=pixel*(.79+1./max(.07,-radial.y));
  let yarn=coord*8.2+.032*sin(19.*x+7.*angle)+.15*ropeNoise(coord*7.+x*2.);
  let phase=6.2831853*yarn;
  let groove=.5-.5*cos(phase);
  let showYarn=1.-smoothstep(.032,.092,footprint);
  let showFiber=1.-smoothstep(.008,.026,footprint);
  let along=x-.25*angle;
  let fiber=yarn*11.-.57*sin(phase)+.27*sin(40.*x+9.*angle)+.27*sin(59.*along);
  let grain=(ropeNoise(fiber)-.5)*showFiber;
  let stain=mix(.5,ropeNoise(1.14*yarn+1.45*along),showYarn);
  let thread=mix(.5,ropeNoise(.43*fiber-2.8*along),1.-smoothstep(.014,.043,footprint));
  let flaxEnd=ropeNoise(103.*x+48.*angle);
  let floss=normalize(across+tangent*.79);
  let bump=(.39*sin(phase)-.13*sin(2.*phase))*showYarn;
  let n=normalize(normal+floss*(bump+.73*grain+.38*(thread-.5)*showYarn)
                  +tangent*((flaxEnd-.5)*.5*showFiber+(stain-.5)*.24));

  // Longer loose fibres skim across the surface and cast tiny shadows.
  let comb=coord*22.+.32*sin(21.*x+4.*angle)+.09*sin(38.*along)+.17*sin(48.*x+3.*angle);
  let combID=floor(comb);
  let height=fract(comb)-.37-.26*ropeHash(combID);
  let loose=smoothstep(.22,.73,ropeNoise(8.*along+combID*13.));
  let spread=clamp(footprint*9.,.047,.25);
  let hair=max(0.,1.-abs(height)/spread)*.047/spread*loose*showYarn;
  let strandShadow=max(0.,1.-abs(height+.13)/(spread+.06))*loose*showYarn;

  // Strand contact, warm transmitted sunlight and cool skylight reflected
  // from the wet underside. A water film adds a narrow second specular lobe.
  let radius=length(vec2f(y,depth));
  let open=smoothstep(.394,.651,radius);
  let ao=(.14+.86*open)*(1.-.48*groove*groove*showYarn)*(1.-.28*strandShadow);
  let soaked=1.-smoothstep(.13,.61,length(p*vec2f(.81,1.47))+.08*grain+.1*(thread-.5));
  let value=max(.17,.72+.45*stain+grain*.88+(thread-.5)*.63*showYarn
                 +.23*(flaxEnd-.5)*showFiber)*ao*(1.-.54*soaked);
  let flax=mix(vec3f(.22,.10,.039),vec3f(.47,.287,.13),stain)*value;
  let sky=.5+.5*n.y;
  let fill=mix(vec3f(.16,.34,.52),vec3f(.58,.73,.91),sky);
  let facing=max(0.,dot(n,light));
  let view=vec3f(0.,0.,-1.);
  let halfV=normalize(light+view);
  let spec=max(0.,dot(halfV,n));
  let rim=1.-max(0.,-n.z);
  let glint=pow(spec,24.)*1.12+pow(spec,148.)*5.2;
  let backlight=smoothstep(.11,.98,.55*n.y+.84*light.y+.22*light.x);
  var rgb=flax*(fill+sun*(3.6*facing+.42*backlight));
  rgb+=sun*(glint+rim*rim*(.067+.52*backlight))*ao;
  let reflection=reflect(-view,n);
  let horizon=pow(max(0.,1.-abs(reflection.y-.18)),10.);
  rgb+=vec3f(.24,.38,.46)*ao*(.04+rim*rim)*horizon;
  rgb+=vec3f(.019,.043,.065)*ao*(.26+rim*rim)*(1.-sky)*(1.+1.4*soaked);

  rgb+=sun*hair*(.28+.6*backlight+.76*ropeHash(combID+7.))*ao;
  rgb+=soaked*vec3f(.06,.13,.17)*ao*pow(max(0.,-n.y),6.);

  // Small beads cling to the outer fibres. Each cell gives a curved
  // water normal for the point reflection and a darker refracted centre.
  let cell=vec2f(x,y)*8.6;
  let id=dot(floor(cell),vec2f(1.,103.));
  let offset=fract(cell)-.255-.49*vec2f(ropeHash(id+5.),ropeHash(id+1.));
  let size=ropeHash(id+3.);
  let r=.026+size*size*size*.183;
  let d=length(offset);
  let wet=1.-smoothstep(r-aa*8.6,r+aa*8.6,d);
  if(wet>0. && size>.34 && ropeHash(id+8.)>.41){
    let uv=offset/r;
    let bead=normalize(vec3f(uv,-sqrt(max(.0,1.-dot(uv,uv))))+.32*normal);
    let gleam=pow(max(0.,dot(bead,halfV)),12.);
    let sparkle=pow(max(0.,dot(bead,reflect(light,view))),8.);
    let lens=.25+.56*max(0.,-bead.z);
    let water=rgb*lens+sun*(4.8*gleam+1.35*sparkle)+vec3f(.14,.29,.41)*abs(bead.y)*.56;
    rgb=mix(rgb,water,wet*ao*smoothstep(.61,2.7,r/(aa*8.6)));
  }
  let alpha=smoothstep(0.,2.*aa,outer);
  let shadow=.34+.66*smoothstep(.5,.67,abs(wrapUV.x));
  let line=hairs+vec4f(rgb*shadow,1.)*(alpha*(1.-lint));
  return whipping+line*(1.-whipping.a);
}
`;
