'use strict';

// All measurements follow the keel. The forefoot lies deeper in the sand
// and the port rail has settled toward the approaching camera.
const wreckSite=pose([36.4,-14.32,55.25],1,1.19,-.054,-.189,0,0,0);
const wreckBeam=V3.cross(wreckSite.slice(4,7),wreckSite.slice(8,11));
function wreckPoint([x,y,z]){
  return [0,1,2].map(i=>wreckSite[i]+x*wreckSite[i+4]+y*wreckSite[i+8]+z*wreckBeam[i]);
}
// Distance from the furrow scoured out of the bottom by the hull.
function keelDistance(x,z){
  const dx=x-wreckSite[0],dz=z-wreckSite[2];
  const along=Math.max(0,Math.abs(.928*dx+.372*dz)-9.2);
  return Math.hypot(along,.928*dz-.372*dx+.58);
}

function galleon(plant){
  const mesh=new MarineMesh(),rand=randomSource(18921);
  const {sin,cos,abs,max,min,sqrt,ceil}=Math;
  const wood=[.248,.115,.043],timber=[.105,.048,.019],deck=[.392,.244,.119],
        dark=[.024,.014,.009],patina=[.184,.222,.127],ochre=[.365,.197,.061],
        blue=[.036,.059,.049],red=[.162,.061,.03],brass=[.455,.259,.072];
  const variation=(c,k=.46)=>V3.scale(c,1+k*(rand()-.5));
  const grow=(p,r)=>plant(wreckPoint(p),r);
  // Build square-section beams with separate face normals. Project the
  // section against a stable reference direction to keep the edges straight.
  function beam(a,b,w,h,c,kind=18){
    const axis=V3.unit(V3.sub(b,a));
    const u=V3.scale(V3.unit(V3.cross(axis,abs(axis[1])<.94?[0,1,0]:[1,0,0])),w*.5);
    const v=V3.scale(V3.unit(V3.cross(u,axis)),h*.5);
    for(const s of [-1,1]){
      const edge=(a,b)=>V3.add(V3.scale(u,a),V3.scale(v,b));
      mesh.patch(1,1,(t,k)=>V3.add(t?b:a,edge(s,2*k-1)),c,kind);
      mesh.patch(1,1,(t,k)=>V3.add(t?b:a,edge(2*k-1,s)),c,kind);
      mesh.patch(1,1,(t,k)=>V3.add(s<0?a:b,edge(2*t-1,2*k-1)),V3.scale(c,.74),kind);
    }
  }
  function line(points,r,c,mat=18,n=6){
    for(let i=1;i<points.length;i++)mesh.rod(points[i-1],points[i],r,r,c,mat,n);
  }
  const stations=[[-11,2.47],[-9.4,2.82],[-7,3.06],[-3.9,3.31],[1,3.42],
    [4.7,3.33],[7.2,3.02],[9.5,2.28],[11,1.27],[11.9,.16],[12,.032]];
  function width(x,y){
    const beam=track(stations,x)[0];
    const bilge=sqrt(max(.001,1-(1-min(1,y/3.31))**2));
    return .03+beam*bilge*(1-.041*max(0,y-3.2));
  }
  function sheer(x){return .44*(x/11)**4+.14*Math.max(0,-x/11);}
  const flank=(x,y,s,offset=0)=>[x,y,s*(width(x,y)+offset)];
  const decks=[[-11,-7.88,7.25],[-7.88,-5.4,6.10],[-5.4,6.36,4.42],[6.36,12,5.4]];
  const level=x=>decks.find(d=>x<=d[1])[2];
  const port=[-8.85,-6.75,-4.65,-2.55,-.45,4.78,6.88,8.98];
  // Planks follow the sheer line. Missing strakes and staggered splinters
  // expose the frames, a flooded hold and dark recessed ports.
  for(const s of [-1,1]){
    for(let row=0;row<20;row++){
      const y=.13+.231*row;
      const gaps=[];
      if(row>=12&&row<=14)for(const x of port)gaps.push([x-.394,x+.394]);
      if(row>=5 && row<=18 && s===-1){
        const r=1.73*sqrt(max(0,1-((row-12)/7.8)**2));
        gaps.push([2.24-r+.39*rand(),2.24+r-.17*rand()]);
      }
      if(s===1&&row>14)gaps.push([-4+rand(),-.2-rand()]);
      gaps.push([12,12]);gaps.sort((a,b)=>a[0]-b[0]);
      let a=-11;
      const strip=(x0,x1)=>{
        const color=variation(row<6?timber:wood,.66);
        const steps=ceil((x1-x0)*2.65);
        const irregularity=rand()*.019;
        // Static boards use the spare joint channel for their true length,
        // so fasteners and cracks stay the same size on short repairs.
        mesh.patch(steps,3,(u,v)=>{
          const x=x0+(x1-x0)*u, h=y+.233*v+sheer(x);
          return flank(x,h,s,irregularity+.021*sin(v*Math.PI));
        },(u,v)=>V3.scale(color,(.57+.53*sin(Math.PI*v))*(.89+.2*rand())),18,x1-x0);
      };
      for(const [b,end] of gaps){
        while(b-a>.06){
          const stop=min(b,a+3.3+rand()*3.79);
          strip(a,stop);
          a=stop+.007;
        }
        a=max(a,end);
      }
    }
    for(let x=-10.92;x<11.97;x+=.52){
      const broken=s<0&&x>.77&&x<3.7;
      const top=broken?1.35+3.57*rand():4.82+sheer(x);
      const points=Array.from({length:9},(_,k)=>flank(x,.28+(top-.28)*k/8,s,-.105));
      line(points,.132,variation(timber),23,6);
      if(broken)beam(points[8],V3.add(points[8],[rand()*.4,.24+rand()*.63,.07]),.11,.129,wood,23);
    }
    for(const x of port){
      const lower=2.901+sheer(x),upper=lower+.693;
      for(const dx of [-.421,.421])beam(flank(x+dx,lower-.05,s,.02),flank(x+dx,upper+.05,s,.02),.102,.124,timber,23);
      for(const y of [lower,upper])beam(flank(x-.46,y,s,.039),flank(x+.46,y,s,.039),.163,.095,variation(ochre),18);
      mesh.patch(5,2,(u,v)=>flank(x-.46+.92*u,lower+v*.72,s,-.16),dark,18);
      if(rand()<.54){
        const angle=rand()*1.05+.59;
        const lid=V3.add(flank(x,upper,s,.072),[0,-.37*cos(angle),s*.37*sin(angle)]);
        mesh.patch(5,4,(u,v)=>V3.add(lid,[.84*(u-.5),.74*(v-.5)*cos(angle),-s*.74*(v-.5)*sin(angle)]),red,18);
        for(const dx of [-.247,.247])mesh.rod(flank(x+dx,upper,s,.09),
          V3.add(lid,[dx,-.32*cos(angle),s*(.32*sin(angle)+.018)]),.034,.032,patina,20);
      }
    }
    // Waling timbers, interrupted by the torn-out section of the hull.
    for(const [y,r,c] of [[1.84,.137,timber],[2.54,.108,wood],[2.68,.044,ochre],
                          [3.85,.127,timber],[4.02,.06,ochre],[4.54,.112,blue],[4.68,.084,ochre]]){
      let last=null;
      for(let i=0;i<=92;i++){
        const x=i*.25-11;
        if(s===-1&&x>.71&&x<3.84&&y<4.1){last=null;continue}
        const p=flank(x,y+sheer(x),s,.042);
        if(last)mesh.rod(last,p,r,r,c,18,6);
        if(s===-1&&i%3===0&&rand()<.36)grow(p,.12+.31*rand());
        last=p;
      }
    }
  }

  // Bow and stern castles step up from an open waist. Separate boards,
  // uneven rail posts and fallen beams keep the broken edges legible.
  for(const [a,b,h] of decks){
    const count=ceil((b-a)*4.4);
    mesh.patch(count,24,(u,v)=>{
      const x=a+(b-a)*u;
      return [x,h+.21*(x/11)**4-.07*(2*v-1)**2,(2*v-1)*width(x,h)];
    },(u,v)=>V3.scale(deck,.73+.31*rand()),24);
    for(const s of [-1,1]){
      const rows=max(1,Math.round((h-4.04)/.224));
      for(let i=0;i<rows;i++){
        if(h<5)continue;
        const y=4.05+(h-3.94)*i/rows;
        mesh.patch(count,3,(u,v)=>{
          const x=a+u*(b-a);
          return flank(x,y+(h-3.94)*v/rows+.14*(x/11)**4,s,.024*sin(v*Math.PI)+.018);
        },(u,v)=>V3.scale(i===rows-2?red:i%5===1?blue:wood,.47+.61*sin(v*Math.PI)),18,b-a);
      }
      const edge=(x,y)=>flank(x,h+.14*(x/11)**4+y,s,.067);
      for(const y of [.02,.18,.66,.93]){
        const rad=y===.02?.107:y===.66?.039:.069;
        let last=null;
        for(let i=0;i<=count;i++){
          const x=a+(b-a)*i/count;
          const gap=(x>1.1&&x<4.33)||(x> -4.31&&x< -3.14)||(x>8.25&&x<9.97)
            ||(x> -9.3&&x< -8.1)||(x> -7.32&&x< -6.1);
          if(y>.1&&gap&&s<0){last=null;continue}
          const p=edge(x,y);
          if(last)mesh.rod(last,p,rad,rad,y===.66?wood:ochre,18,6);
          last=p;
        }
      }
      const steps=ceil((b-a)/.46);
      for(let i=0;i<=steps;i++){
        const x=a+(b-a)*i/steps;
        const gap=s<0&&((x>1.1&&x<4.33)||(x> -4.31&&x< -3.14)||(x>8.25&&x<9.97)
          ||(x> -9.3&&x< -8.1)||(x> -7.32&&x< -6.1));
        const top=gap?.07+.32*rand():.94;
        const foot=edge(x,0),tip=edge(x,top);
        beam(foot,tip,.102,.097,variation(wood),23);
        if(!gap)mesh.oval(tip,[.082,.101,.082],ochre,20,6,4);
        if(i%2===0&&rand()<.7)grow(foot,.3+.6*rand());
      }
    }
    for(const x of [a,b]){
      if(h<5)continue;
      const low=x===-11?.45:4.31;
      mesh.patch(22,16,(u,v)=>{
        const y=low+(h+.14-low)*v;
        return [x,y,(u*2-1)*width(x,y)];
      },(u,v)=>V3.scale(timber,.56+.74*v),18);
    }
  }
  // Projecting quarter galleries with recessed lights, mullions, curved
  // pediments, a balustrade and the remnants of old gilded mouldings.
  const fouling=randomSource(22738);
  function gallery(a,b,facing,h,n){
    function at(t,y,d=0){
      const w=V3.mix(a,b,t);
      return [w[0]+d*facing[0],h+y,w[2]+d*facing[2]];
    }
    const frame=(u,v,x,y,r,c=ochre,d=.09)=>mesh.rod(at(u,v,d),at(x,y,d),r,r,c,20,6);
    mesh.patch(n,4,(u,v)=>at(u,-.12+1.46*v),blue,18);
    for(let j=0;j<n;j++){
      const t=j/n;
      const pt=(u,y,d=.047)=>at(t+u/n,y,d);
      const arch=u=>.829+.197*sin(u*Math.PI);
      mesh.patch(8,2,(u,v)=>pt(.088+u*.824,.13+v*arch(u)),[.013,.022,.018],25);
      // Only a few of the lead strips remain across the empty frames.
      for(let row=0;row<5;row++){
        for(let col=0;col<3;col++){
          const u=.096+col*.269,y=.138+.183*row;
          if((row+col+j)%5===1 || (j===3 && row>0))continue;
          const diagonal=(row+col)%2;
          mesh.rod(pt(u,y+.183*diagonal,.082),pt(u+.269,y+.183*(1-diagonal),.082),
            .012,.011,patina,20,5);
        }
      }
      for(let i=0;i<9;i++){
        const u=i/9,v=(i+1)/9;
        mesh.rod(pt(.088+.824*u,.13+arch(u),.12),pt(.088+.824*v,.13+arch(v),.12),.043,.043,brass,20);
      }
      for(const u of [.094,.5,.906]){
        if(u===.5&&rand()<.33)continue;
        const r=u===.5?.018:.044;
        mesh.rod(pt(u,.08,.11),pt(u,.13+arch(u),.11),r,r,ochre,20);
      }
      frame(t,.48,t+1/n,.48,.024,wood);
      frame(t,-.09,t,1.28,.071,timber);
      mesh.rod(pt(0,-.08,.198),pt(0,-.81,-.265),.083,.091,wood,23);
      if(j%2===0)grow(pt(.5,1.32,.126),.27+.34*rand());
      const p=pt(.5,-.249,.19);
      grow(p,.26+.51*rand());
    }
    for(const y of [-.22,-.059,1.28,1.39])frame(0,y,1,y,.077,y<0?wood:ochre,.169);
    // Small colonies cling to the forward lip of the exposed sills.
    // A fluted wall rises to pale valves enclosing a recessed aperture.
    if(facing[2]<0)for(let j=0;j<11;j++){
      const u=.06+.87*fouling(),y=j%3?-.059:1.39;
      for(let i=0;i<5;i++){
        const t=u+(fouling()-.5)*.067;
        const r=.018+.027*fouling(),dy=.049*cos(i*2.4);
        const shell=V3.scale([.53,.448,.282],.62+.55*fouling());
        mesh.patch(8,3,(s,v)=>{
          const k=Math.round(v*3),a=s*TAU;
          const w=r*[1,.731,.422,.32][k]*(1+.13*cos(a*4));
          return at(t+w*cos(a)/3.41,y+dy+w*sin(a),.211+r*[0,1.37,1.45,.87][k]);
        },(s,v)=>V3.scale(shell,[.46,1,1.38,.063][Math.round(v*3)]),11);
      }
    }
    for(let i=0;i<=n*2;i++){
      if(i===3||i===4)continue;
      frame(i/(2*n),-.145,i/(2*n),.281,.029,ochre,.326);
    }
    frame(0,.28,1/n,.28,.049,wood,.326);
    frame(2.5/n,.28,1,.28,.049,wood,.326);
    beam(at(0,-.154),at(1,-.154),.77,.135,wood);
  }
  for(const s of [-1,1]){
    gallery([-11.29,0,s*2.46],[-7.91,0,s*2.91],[0,0,s],5.955,5);
    for(const x of [-10.9,-9.68,-8.23]){
      const z=width(x,6.1);
      beam([x,4.43,s*(z+.068)],[x,5.87,s*(z+.615)],.183,.214,timber,23);
    }
  }
  gallery([-11.3,0,-2.46],[-11.3,0,2.46],[-1,0,0],5.955,7);
  for(const s of [-1,1]){
    const curve=[];
    for(let i=0;i<=16;i++){
      const t=i/16;
      curve.push([-11.26,8.345-.79*t+.125*sin(t*TAU),s*t*2.47]);
    }
    line(curve,.086,brass,20);
    beam([-11.31,6.99,s*2.34],[-11.31,8.18,s*2.34],.128,.145,timber,23);
    mesh.oval([-11.31,8.14,s*2.34],[.17,.27,.17],patina,20);
  }
  mesh.oval([-11.32,7.91,0],[.18,.545,.438],brass,20);
  mesh.oval([-11.425,7.91,0],[.108,.407,.329],red,18);
  // Curved beakhead, stays and a banded bowsprit, half buried rudder.
  const butt=[9.6,5.9,0],end=[16.7,7.85,0];
  mesh.rod(butt,end,.207,.077,wood,18,12);
  for(let i=0;i<11;i++){
    const t=.11+.079*i;
    mesh.rod(V3.mix(butt,end,t),V3.mix(butt,end,t+.013),.225-.127*t,.225-.127*t,timber,19);
  }
  for(const s of [-1,1]){
    for(const offset of [0,.36,.78]){
      const curve=[];
      for(let i=0;i<=16;i++){
        const u=i/16;
        curve.push([10.17+3.99*u,4.26+offset+.58*u+1.27*u*u,s*(1.77*(1-u)**2+.104)]);
      }
      line(curve,.063,ochre);
    }
    mesh.rod([11.6,2.27,s*.51],[15.98,7.65,0],.058,.039,timber,19);
    for(let i=0;i<7;i++){
      const t=i/7;
      beam([10.17+3.99*t,4.26+.58*t+1.27*t*t,s*(1.77*(1-t)**2+.104)],
        [10.17+3.99*t,5.04+.58*t+1.27*t*t,s*(1.77*(1-t)**2+.104)],.093,.083,timber,23);
    }
  }
  beam([-11.17,.1,0],[-11.24,5.41,0],.49,.53,timber,23);
  for(let i=0;i<4;i++)beam([-11.17-i*.19,.19,0],[-11.21-i*.19,3.1-i*.25,0],.21,.24,wood,23);
  for(let i=0;i<14;i++){
    const x=rand()*9-4.54;
    const a=[x,4.44+rand()*.25,-1.87+rand()*2.1];
    beam(a,[x+rand()*2.4-1,4.46,2*rand()],.18,.12,variation(wood));
    if(i%3===0)grow(a,.38+rand()*.4);
  }
  // Detached timbers in the sand are in the same coordinate frame.
  for(let i=0;i<27;i++){
    const x=rand()*16-9.9,z=-3.31-3.04*rand();
    const leg=(x,z)=>{
      let y=2;
      for(let k=0;k<3;k++){
        const p=wreckPoint([x,y,z]);
        y+=reefFloor(p[0],p[2])-p[1]+.053;
      }
      return [x,y,z];
    };
    const a=leg(x,z),b=leg(x+.67+2.46*rand(),z+.74-rand()*1.88);
    beam(a,b,.125+rand()*.17,.129,variation(wood));
    if(i%3===0)grow(a,.21+rand()*.55);
  }
  // Encrusted seams and small ledges retain a horizontal upper surface,
  // even where the supporting timber lies at an angle.
  for(let i=0;i<69;i++){
    const x=-10.9+rand()*20.47;
    const y=rand()<.55?2.65+sheer(x):level(x)+.088;
    if(x>.6&&x<3.83)continue;
    const base=flank(x,y,-1,.065);
    for(let j=0;j<1+4*rand();j++){
      const r=.068+.192*rand(),b=V3.add(base,[(rand()-.5)*.49,(rand()-.5)*.34,-.07]);
      const color=rand()<.42?[.35,.123,.059]:[.168,.145,.047];
      mesh.patch(13,4,(u,v)=>{
        const a=u*TAU,w=r*v*(1+.12*cos(6*a+j)+.088*sin(3*a));
        return V3.add(b,[w*cos(a),.27*w*v+.024*sin(5*a)*v,w*sin(a)]);
      },(u,v)=>V3.mix(color,[.668,.534,.297],.49*smooth(.72,1,v)),9);
    }
  }
  rigGalleon(mesh);
  return {mesh,places:[wreckSite]};
}
