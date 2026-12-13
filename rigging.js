'use strict';

// The emblem lives in the cloth's UV space, so it folds with the fly.
const pennantCode=/* wgsl */ `
fn crossbone(p:vec2f)->f32 {
  let b=abs(vec2f(.914*p.x+.406*p.y,.914*p.y-.406*p.x));
  let shaft=max(b.x-.35,b.y-.027);
  let ends=length(b-vec2f(.345,.027))-.038;
  return min(shaft,ends);
}
fn pirateFlag(uv:vec2f,base:vec3f)->vec3f {
  let thread=.003*sin(129.*uv.x+43.*uv.y)+.002*cos(71.*uv.y);
  let p=vec2f((uv.x-.413)*1.58,uv.y-.696)+thread;
  let bones=min(crossbone(p),crossbone(vec2f(-p.x,p.y)));
  let q=vec2f(abs(p.x),p.y+.36);
  let cranium=length(vec2f(q.x,(q.y+.037)*1.14))-.219;
  let cheek=length(q-vec2f(.117,.072))-.067;
  let jaw=max(q.x+.14*q.y-.146,abs(q.y-.14)-.073);
  let skull=min(min(cranium,cheek),jaw);
  let socket=length(vec2f(q.x-.093,(q.y-.044+.31*q.x)*1.14))-.069;
  let nose=max(q.x-.36*q.y+.003,abs(q.y-.089)-.041);
  let teeth=max(abs(fract(q.x*21.)-.5)-.093,.167-q.y);
  let holes=min(min(socket,nose),teeth);
  let ink=min(bones,max(skull,-holes));
  return mix(vec3f(.927,.832,.601),base,smoothstep(-.005,.005,ink));
}
`;

// All fittings share the hull's local coordinates, including its list.
function rigGalleon(mesh) {
  const {sin,cos,PI}=Math;
  const {add,sub,mix,scale,unit,cross}=V3;
  const rng=randomSource(5739);
  const tar=[.043,.031,.019],hemp=[.159,.103,.046],oak=[.194,.089,.04];
  const iron=[.056,.054,.036],heart=[.267,.156,.083],linen=[.446,.356,.216];

  // Sag under the weight of a wet line, with a small lateral drift.
  function line(a,b,r=.023,sag=.08,slip=0) {
    const axis=unit(sub(a,b));
    const e=scale(unit(cross(axis,Math.abs(axis[0])>.95?[0,0,1]:[1,0,0])),r);
    const g=cross(axis,e);
    mesh.patch(sag>.2?10:5,4,(u,v)=>{
      const p=add(mix(a,b,u),scale([-.12*slip,-sag,slip],4*u*(1-u)));
      return add(p,add(scale(e,cos(v*TAU)),scale(g,sin(v*TAU))));
    },r>.027?tar:hemp,19,Math.hypot(...sub(a,b)));
  }
  function mast(x,y,dx,h,dz,r) {
    const at=u=>[x+u*dx,y+h*u,dz*u];
    const rad=u=>r*(1-.274*u);
    mesh.rod(at(-.07),at(1),rad(-.07),rad(1),oak,23,18);
    // Ragged end grain around the splintered top of each stump.
    const cuts=Array.from({length:26},()=>rng()**2*1.86+.021);
    mesh.patch(26,2,(u,v)=>{
      const L=cuts[Math.round(u*26)%26];
      const k=v===0?.726:v===.5?.695:.024;
      return add(at(1),scale([k*cos(u*TAU),v===.5?L:-.008,k*sin(u*TAU)],r));
    },(u,v)=>v===.5?heart:oak,23);
    const band=(u,d,l,c,m)=>mesh.rod(at(u),at(u+l/h),rad(u)+d,rad(u)+d,c,m,14);
    for(let i=0;i<4;i++){
      const u=.06+i*.269;
      band(u,.023,.103,iron,20);
      for(let j=0;j<(i%2?2:5);j++)band(u+(.106+j*.046)/h,.017,.041,hemp,19);
    }
    return at;
  }
  const main=mast(-1.24,4.42,-.47,7.62,.16,.257);
  const mizzen=mast(-6.66,6.1,-.92,4.27,.64,.169);
  const fore=mast(7.1,5.4,1.31,3.54,-.57,.203);

  // The remains of a fighting top, with missing staves on the near side.
  const hub=main(.641);
  const edge=(a,r,h)=>add(hub,[r*cos(a),h,r*sin(a)]);
  for(let i=0;i<19;i++) {
    if(i===14 || i===15 || i===17)continue;
    const a=TAU*i/19,b=TAU*(i+.961)/19;
    const reach=i===13?.543:.93;
    mesh.patch(2,1,(u,v)=>edge(a+(b-a)*u,.17+reach*v,.022*v),scale(oak,.72+.46*rng()),18);
    mesh.rod(edge(a,.18,-.46),edge(a,.17+reach,.027),.078,.041,oak,23,5);
    if(reach<.7)continue;
    const top=.445-.12*rng();
    mesh.rod(edge(a,1.09,0),edge(a,1.16,top),.046,.04,heart,23,5);
    for(const h of [.068,top])mesh.rod(edge(a,1.09+h*.15,h),edge(b,1.09+h*.15,h),.042,.042,oak,18,5);
  }

  // Shrouds fan out to paired deadeyes. Rungs stop at torn sections.
  function shrouds(mast,t,start,end,count,steps,side) {
    const anchors=[],heads=[];
    for(let i=0;i<count;i++) {
      const v=i/(count-1);
      const foot=mix(start,end,v);
      foot[2]*=side;
      const head=add(mast(t),[.48*(v-.5),0,.14*side]);
      const lower=mix(foot,head,.054),upper=mix(foot,head,.121);
      mesh.rod(foot,lower,.032,.031,iron,20,5);
      for(const q of [lower,upper])mesh.oval(q,[.093,.093,.056],hemp,19,8,5);
      for(const s of [-1,1]){
        const offset=[s*.051,0,0];
        mesh.rod(add(lower,offset),add(upper,offset),.015,.015,tar,19,4);
      }
      line(upper,head,.031,.035);
      anchors.push(upper);
      heads.push(head);
    }
    for(let i=1;i<=steps;i++) {
      const u=.88*i/(steps+1);
      if(rng()<.133)continue;
      const missing=rng()<.18?1:0;
      const a=mix(anchors[missing],heads[missing],u);
      const b=mix(anchors[count-1],heads[count-1],u);
      line(a,b,.016,.024+.026*rng());
    }
  }
  for(const side of [-1,1]){
    shrouds(main,.63,[-3.36,4.34,3.07],[-.94,4.34,3.12],side<0?6:4,9,side);
    shrouds(mizzen,.812,[-9.21,7.19,2.41],[-7.98,7.19,2.53],4,8,side);
    if(side<0)shrouds(fore,.86,[4.58,4.31,2.81],[6,4.31,2.64],4,9,side);
  }
  line(mizzen(.86),main(.14),.032,.32,-.22);
  line(main(.762),fore(.144),.037,.65,.34);
  line(main(.894),fore(.88),.028,.31,.13);
  line(fore(.907),mix([9.6,5.9,0],[16.7,7.85,0],.897),.034,.44,-.21);
  line(fore(.63),[11.23,5.31,0],.021,.26,.28);

  // Yards carried down at different angles by broken lifts. Only uneven
  // ribbons remain of the sailcloth, with a bolt rope along the head.
  function yard(mast,t,dir,half,r) {
    const root=add(mast(t),[.218,0,0]);
    const at=u=>add(root,scale(dir,u));
    for(const s of [-1,1]){
      mesh.rod(at(0),at(s*half),r,r*.44,oak,18,11);
      for(const u of [.14,.74,.91]){
        const d=r*(1.14-.56*u);
        mesh.rod(at(s*half*u),at(s*(half*u+.113)),d,d,tar,19,9);
      }
      line(mast(t+.051),at(.56*s),.04,.12,.065);
    }
    return at;
  }
  const great=yard(main,.533,[-.34,.241,.909],5.41,.164);
  const lateen=yard(mizzen,.604,[-.785,.61,.113],3.22,.112);
  const fallen=yard(fore,.446,[-.218,-.392,.894],4.72,.147);
  line(main(.807),great(4.89),.028,.215,-.17);
  line(great(-4.91),[4.03,4.54,-3.06],.019,.51,-.41);
  line(lateen(3.14),[-10.47,7.14,-1.91],.025,.32,.06);
  line(fore(.87),fallen(-4.31),.032,.12,.08);
  line(fore(.87),fallen(3.42),.024,.45,-.11);
  for(const [from,length] of [[great(-3.31),2.44],[great(3.68),2.02],[fallen(-4.5),1.43],[lateen(2.86),2.18],[fore(.86),2.13]]){
    const end=add(from,[.23,-length,-.53]);
    line(from,end,.025,.34,.28);
    mesh.oval(end,[.067,.107,.052],oak,18,7,5);
  }
  function scrap(yard,x,y,length,peak) {
    const edge=Array.from({length:38},(_,i)=>{
      const u=i/37;
      return length*(.12+.88*Math.max(0,1-1.28*Math.abs(u-peak)))*(.63+.37*rng())*(i%8===5?.35:1);
    });
    const color=scale(linen,.66+.42*rng());
    mesh.patch(37,12,(u,v)=>{
      const t=x+u*(y-x),hang=v*edge[Math.round(u*37)],w=hang/length;
      const swell=sin(PI*w)*.22+w*(.13*sin(22*u)+.06*sin(46*u));
      return add(yard(t),[swell+.21*hang,-hang,-.061*hang+.1*sin(9*u)*v]);
    },(u,v)=>scale(color,(.72+.29*v)*(.79+.21*sin(27*u+v))),21,(u,v)=>v*v);
    line(yard(x),yard(y),.026,.17,.15);
  }
  scrap(great,-5.16,-3.22,1.39,.83);
  scrap(great,-2.74,-.31,.79,.23);
  scrap(great,.79,4.87,2.75,.88);
  scrap(fallen,-4.33,-1.56,2.17,.64);
  scrap(fallen,.67,3.93,1.34,.18);
  scrap(lateen,-.24,2.92,2.23,.88);

  // Preserve the insignia as the outer fabric tears into narrow tails.
  const tears=Array.from({length:43},(_,j)=>.033*rng()+.052*(1+cos(j*.71))+
    ([8,19,20,31,39].includes(j)?.17:0));
  const cloth=[.008,.011,.014];
  mesh.patch(46,42,(u,v)=>{
    const x=u-Math.max(0,(u-.658)/.342)*tears[Math.round(v*42)];
    const fold=.156*sin(7.5*x+1.54*v)+.058*sin(18*x-4*v);
    const wear=.04*sin(23*x+3*v)*x+.089*sin(7*x+2*v)*x;
    return add(main(.994-.278*v),[-3.16*x+.44*x*fold,-.42*x+wear,
      1.43*x+.17*sin(PI*x)+fold*x]);
  },cloth,22,u=>u);

  // Fused crusts of calcareous growth and small shelves on the exposed
  // sides of submerged timbers. Each colony grows from a spar's surface.
  function crust(spar,lo,hi,r,n) {
    const axis=unit(sub(spar(hi),spar(lo)));
    const e=unit(cross(axis,[1,0,0])),g=cross(axis,e);
    for(let i=0;i<n;i++){
      const u=lo+(hi-lo)*rng(),a=TAU*rng();
      const c=mix([.483,.127,.053],[.194,.221,.081],rng());
      for(let j=0;j<6;j++){
        const p=a+.83*sin(j*2.4);
        const q=add(spar(u+.171*rng()),add(scale(e,r*cos(p)),scale(g,r*sin(p))));
        const d=.038+.072*rng();
        mesh.oval(q,[d,.79*d,d],scale(c,.57+.92*rng()),13,7,4);
        if(j!==0 || i%2)continue;
        mesh.patch(19,3,(s,t)=>{
          const b=TAU*s,m=t*(.165+.036*cos(5*b)+.013*sin(9*b));
          return add(q,[m*cos(b),t*t*(.05+.035*sin(b*4)),m*sin(b)]);
        },(s,t)=>mix(c,[.709,.413,.199],t**4),9);
      }
    }
  }
  crust(main,.016,.314,.208,7);
  crust(mizzen,.012,.37,.147,5);
  crust(fore,.02,.41,.173,4);
  crust(great,-5.37,-3.2,.094,7);
  crust(fallen,-4.35,-2.33,.087,5);
  crust(lateen,.52,2.85,.078,4);
}
