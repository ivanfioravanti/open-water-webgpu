'use strict';

// Parametric surfaces share one indexed format. The last attribute carries
// texture coordinates, material and a joint weight for fins and flippers.
class MarineMesh {
  constructor(){
    this.vertices=new Float32Array(52*256);
    this.indices=new Uint32Array(8192);
    this.size=0;
    this.count=0;
    this.patches=[];
  }
  patch(m,n,point,color,material=0,joint=0) {
    const start=this.size, w=m+1;
    this.patches.push({start,m,n});
    this.size+=w*(n+1);
    while(this.vertices.length<this.size*13){
      const next=new Float32Array(this.vertices.length*2);
      next.set(this.vertices);this.vertices=next;
    }
    while(this.indices.length<this.count+m*n*6){
      const next=new Uint32Array(this.indices.length*2);
      next.set(this.indices);this.indices=next;
    }
    const v=this.vertices;
    for(let j=0;j<=n;j++)for(let i=0;i<=m;i++){
      const u=i/m, t=j/n, k=start+j*w+i, p=point(u,t);
      const c=typeof color==='function'?color(u,t,p):color;
      v.set(p,k*13);
      v.set(c,k*13+6);
      v[k*13+9]=u; v[k*13+10]=t; v[k*13+11]=material;
      v[k*13+12]=typeof joint==='function'?joint(u,t,p):joint;
      if(i&&j){
        const ix=this.indices,a=k-w-1;
        let h=this.count;
        ix[h++]=a;ix[h++]=a+1;ix[h++]=k;
        ix[h++]=a;ix[h++]=k;ix[h++]=k-1;
        this.count=h;
      }
    }
    // Wrap normals only across actual seams, keeping open blades smooth.
    function equal(a,b){
      a*=13;b*=13;
      return Math.abs(v[a]-v[b])+Math.abs(v[a+1]-v[b+1])+Math.abs(v[a+2]-v[b+2])<.00001;
    }
    for(let j=0;j<=n;j++)for(let i=0;i<=m;i++){
      const k=start+j*w+i;
      const uEdge=(i===0||i===m)&&equal(k-i,k-i+m);
      const vEdge=(j===0||j===n)&&equal(k-j*w,k+(n-j)*w);
      let l=k-(i?1:uEdge?1-m:0),r=k+(i<m?1:uEdge?1-m:0);
      let a=k-(j?w:vEdge?w*(1-n):0),b=k+(j<n?w:vEdge?w*(1-n):0);
      if(equal(a,b)){const d=i===0?1:-1;a+=d;b+=d}
      if(equal(l,r)){const d=j===0?w:-w;l+=d;r+=d}
      const x=v[r*13]-v[l*13],y=v[r*13+1]-v[l*13+1],z=v[r*13+2]-v[l*13+2];
      const X=v[b*13]-v[a*13],Y=v[b*13+1]-v[a*13+1],Z=v[b*13+2]-v[a*13+2];
      const dx=y*Z-z*Y,dy=z*X-x*Z,dz=x*Y-y*X;
      const length=Math.hypot(dx,dy,dz)||1;
      v[k*13+3]=dx/length;v[k*13+4]=dy/length;v[k*13+5]=dz/length;
    }
  }
  oval(center,axes,color,material=0,m=16,n=10,joint=0) {
    this.patch(m,n,(u,v)=>{
      const a=TAU*u, t=Math.PI*(v-.5), r=Math.cos(t);
      return [center[0]+axes[0]*Math.cos(a)*r,center[1]+axes[1]*Math.sin(t),center[2]+axes[2]*Math.sin(a)*r];
    },color,material,joint);
  }
  // A swept cross-section with two thickness axes (e.g. a tail or a fin).
  foil(steps,profile,section,color,material=0,joint=0,sides=12){
    this.patch(steps,sides,(u,v)=>{
      const [x,y,z,chord,thick]=profile(u);
      const c=chord*Math.cos(v*TAU), s=thick*Math.sin(v*TAU);
      if(section==='xz')return [x+c,y,z+s];
      if(section==='yz')return [x,y+c,z+s];
      return [x+c,y+s,z];
    },color,material,joint);
  }
  rod(a,b,r0,r1,c,mat=0,n=7){
    const axis=V3.unit(V3.sub(b,a));
    const side=V3.unit(V3.cross(axis,Math.abs(axis[1])<.95?[0,1,0]:[1,0,0]));
    const up=V3.cross(axis,side);
    this.patch(1,n,(u,v)=>{
      const r=r0+(r1-r0)*u;
      const x=r*Math.cos(v*TAU),y=r*Math.sin(v*TAU);
      const p=u?b:a;
      return [p[0]+side[0]*x+up[0]*y,p[1]+side[1]*x+up[1]*y,p[2]+side[2]*x+up[2]*y];
    },c,mat);
  }
  // Reuse positions, normals and colours at a reduced sampling rate for
  // distant instances. Always include both edges to close the seams.
  distantIndices(){
    const out=[];
    for(const {start,m,n} of this.patches){
      const tube=m===1;
      const cols=tube?1:Math.min(m,Math.max(3,Math.round(m/3)));
      const rows=tube?(n===4?4:3):Math.min(n,Math.max(2,Math.round(n/3)));
      const point=(x,y)=>start+Math.round(x*m/cols)+(m+1)*Math.round(y*n/rows);
      for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
        const a=point(i,j),b=point(i+1,j),c=point(i+1,j+1),d=point(i,j+1);
        out.push(a,b,c,a,c,d);
      }
    }
    return new Uint32Array(out);
  }
  upload(gpu){
    return {
      vertices:gpu.buffer(this.size*52,GPUBufferUsage.VERTEX,this.vertices.subarray(0,this.size*13)),
      indices:gpu.buffer(this.count*4,GPUBufferUsage.INDEX,this.indices.subarray(0,this.count)),
      count:this.count
    };
  }
}

function animalEye(mesh,pos,r,joint=0,iris=[.31,.18,.045]){
  const [x,y,z]=pos,side=Math.sign(z);
  mesh.oval(pos,[r*1.14,r*.95,r*.59],[.026,.035,.039],3,14,8,joint);
  mesh.oval([x,y,z+side*r*.41],[r*.86,r*.75,r*.29],iris,3,14,8,joint);
  mesh.oval([x+r*.07,y,z+side*r*.61],[r*.54,r*.6,r*.18],[.001,.003,.005],3,14,8,joint);
  mesh.oval([x+r*.28,y+r*.3,z+side*r*.768],[r*.155,r*.135,.04*r],[1,1,.95],3,6,4,joint);
}

function humpback() {
  const mesh=new MarineMesh(), rng=randomSource(982);
  const skin=[.019,.025,.033],white=[.661,.671,.629],dark=[.002,.003,.005];
  // Lengths in metres along the spine. A raised muscular tail stock narrows
  // in plan view, while the broad rostrum becomes flat in profile.
  const sections=[
    [-6.1,.105,.066,.075],[-5.77,.14,.188,.103],[-5.33,.176,.313,.152],
    [-4.55,.134,.487,.274],[-3.52,.11,.661,.493],[-2.79,.12,.834,.687],
    [-2.31,.128,.939,.836],[-1,.056,1.141,1.049],[.48,-.003,1.32,1.286],
    [1.92,-.032,1.366,1.4],[2.85,.002,1.235,1.347],[3.64,.025,.994,1.245],
    [4.77,.042,.796,1.064],[5.73,.089,.543,.86],[6.26,.156,.375,.636],
    [6.55,.206,.24,.405],[6.69,.223,.126,.19],[6.72,.228,.002,.003]
  ];
  function flank(x,a,lift=0) {
    const [h,ry,rz]=track(sections,x);
    const c=Math.cos(a),s=Math.sin(a);
    const head=smooth(2.15,3.6,x);
    const lip=.057+.112*Math.sin((x-3.59)*.94);
    const lower=1-smooth(lip-.055,lip+.015,c);
    const jaw=.039*Math.exp(-(((c-lip)*28)**2));
    const crown=(.05+.043*head)*Math.max(0,c)**15*smooth(1.7,3.47,x)*(1-smooth(5.85,6.69,x));
    const pleat=.008*Math.cos(40*a+.32*Math.sin(x*1.4))*smooth(0,.45,-c)
      *smooth(-2.05,.36,x)*(1-smooth(5.05,6.68,x));
    return [x,h+c*(ry+lift+pleat)+crown,
      s*(rz+lift+pleat+head*(.067*lower-.023-jaw)*Math.min(1.,rz*2.65))];
  }
  mesh.patch(154,176,(u,v)=>flank(6.72-12.82*u,TAU*v),skin,1);
  function knob(x,a,r){
    const p=flank(x,a,-.014);
    mesh.oval(p,[1.42*r,r,1.07*r],skin,2,11,6);
    if(rng()>.49) {
      const q=flank(x,a,.82*r);
      mesh.oval(q,[.035,.028,.031],[.32,.304,.248],2,8,5);
      mesh.oval(flank(x,a,r),[.014,.016,.016],dark,2,7,4);
    }
  }
  for(let i=0;i<9;i++)knob(3.45+i*.375,.025*(rng()-.5),.066+rng()*.044);
  for(const side of [-1,1]){
    // Three irregular rows of sensory tubercles around the jaws.
    for(let j=0;j<3;j++)for(let i=0;i<12;i++){
      const x=3.17+i*.298+rng()*.115+.079*j;
      const theta=[.61+.15*(x-4),1.21-.016*(x-3),1.83+.087*Math.sin(x*2.21)][j];
      knob(x,side*(theta+.12*(rng()-.5)),(.044+rng()*.05)*(j===2?.85:1));
    }
    mesh.patch(96,4,(u,v)=>{
      const x=2.74+3.95*u;
      const a=Math.acos(.057+.112*Math.sin((x-3.59)*.94));
      return flank(x,side*(a+.042*(v-.5)),.05);
    },dark);
    const eye=flank(2.58,side*1.69,.016);
    mesh.oval(eye,[.164,.108,.042],skin,2);
    animalEye(mesh,[eye[0],eye[1],eye[2]+side*.034],.054,0,[.127,.094,.061]);
    mesh.oval(flank(2.94,side*.114,.012),[.199,.06,.101],skin,2);
    mesh.oval(flank(2.94,side*.114,.058),[.17,.031,.058],dark);
    // The leading edge alone carries the large rounded bumps. The thin
    // trailing edge and fingertip twist back into the passing stream.
    mesh.patch(81,26,(u,v)=>{
      const c=Math.cos(v*TAU),s=Math.sin(v*TAU);
      const [x,y,z,chord,depth]=track([
        [0,1.34,-.21,.91,.466,.241],[.21,1.04,-.51,1.74,.592,.181],
        [.49,.21,-.94,2.77,.568,.129],[.78,-.91,-1.17,3.47,.421,.081],
        [.93,-1.62,-1.25,3.71,.235,.054],[1,-1.99,-1.22,3.8,.002,.002]
      ],u);
      const bump=(.101+.025*Math.cos(21*u))*Math.max(0,c)**3*(.49+.51*Math.cos(56*u+6*u*u))
        *smooth(.025,.18,u)*(1-smooth(.8,.99,u));
      return [x+chord*c+bump,y+depth*(1.+.33*c)*s-.14*chord*c*u,side*z];
    },(u,v)=>V3.mix(white,skin,smooth(-.2,.5,Math.sin(TAU*v))*(1-smooth(.16,.59,u+.07*Math.cos(TAU*v)))),2,u=>u);
    // Wide triangular flukes with a deep medial notch. Small scallops run
    // along the trailing edge only and fade at the outermost tips.
    mesh.patch(72,20,(u,v)=>{
      const z=2.47*u;
      const [lead,trail,depth]=track([
        [0,-5.44,-6.13,.125],[.12,-5.47,-6.44,.148],[.36,-5.61,-6.76,.146],
        [.68,-5.99,-6.73,.084],[.91,-6.54,-6.81,.041],[1,-6.976,-6.977,.001]
      ],u);
      const c=Math.cos(v*TAU)*.5+.5;
      const edge=(.023*Math.sin(77*u)+.012*Math.sin(143*u+.92))*Math.sin(Math.PI*u);
      return [(trail+edge)*(1-c)+lead*c,.134+depth*Math.sin(TAU*v)+.28*u*u-.08*(1-c),side*z];
    },(u,v)=>V3.mix(skin,white,smooth(.21,.57,-Math.sin(TAU*v))*(1-smooth(.84,.99,u))),2);
  }
  // The dorsal fin grows out of a low knuckle and hooks back at the tip.
  mesh.foil(32,u=>track([[0,-2.48,.869,0,.778,.216],[.36,-2.507,1.11,0,.41,.141],
     [.72,-2.645,1.378,0,.161,.062],[1,-2.881,1.531,0,.003,.001]],u),'xz',skin,2);
  return mesh;
}

function reefShark(){
  const mesh=new MarineMesh();
  const {cos,sin,exp,PI,abs}=Math;
  const back=[.153,.141,.118], flank=[.364,.352,.304], belly=[.822,.819,.758];
  const black=[.005,.009,.014], shadow=[.035,.028,.022];
  // Approximate proportions of a 1.70 m blacktip reef shark after Garrick,
  // NOAA Technical Report NMFS Circular 445, table 48. A short, broad
  // snout flattens towards the tip. A small pit precedes the tail.
  const sections=[
    [-.683,.023,.014,.004],[-.638,.011,.035,.021],[-.598,.003,.033,.031],
    [-.577,.005,.038,.034],[-.444,.004,.047,.042],[-.323,.006,.056,.05],
    [-.202,.008,.069,.063],[-.083,.007,.088,.084],[.057,.007,.109,.102],
    [.186,.004,.119,.115],[.283,-.001,.116,.114],[.372,-.004,.104,.107],
    [.468,-.004,.088,.095],[.545,-.004,.069,.083],[.579,-.006,.059,.078],
    [.607,-.008,.048,.071],[.649,-.012,.031,.058],[.68,-.016,.02,.036],
    [.688,-.016,.01,.018],[.69,-.016,0,0]
  ];
  function trunk(x,a,lift=0){
    const [y,ry,rz]=track(sections,x);
    const c=cos(a),s=sin(a);
    // A low supraorbital ridge breaks up the profile above each eye.
    const brow=exp(-(((x-.569)*28)**2+((c-.43)*5.8)**2));
    const socket=exp(-(((x-.57)*52)**2+((c-.132)*4.3)**2));
    const flat=smooth(.419,.639,x);
    const lip=1+flat*.237*s*s;
    const snout=1+flat*.121*c*c;
    const cheek=.004*brow-.0037*socket;
    return [x,y+(ry+lift+cheek)*c*lip,(rz+lift+cheek)*s*snout];
  }
  // Concentrate the longitudinal rings around the mouth and orbit.
  mesh.patch(105,54,(u,v)=>trunk(.69-1.373*u*(.38+.62*u),v*TAU),(u,v,[x])=>{
    const depth=-cos(TAU*v);
    const band=smooth(-.288,-.102,x)*(1-smooth(.09,.248,x));
    const edge=.36+.215*band-.128*smooth(.453,.663,x)+.109*sin(8.3*x+.62);
    const grey=V3.mix(back,flank,smooth(-.79,.29,depth));
    const stripe=1-.59*band*exp(-(((depth-edge+.107)*5.74)**2));
    const pale=smooth(edge-.04,edge+.101,depth)*smooth(-.663,-.509,x);
    const root=.14*exp(-(((depth-.683)*6.4)**2+((x-.268)*9)**2));
    return V3.scale(V3.mix(V3.scale(grey,stripe),belly,pale),1-root);
  },4,-1);

  for(const side of [-1,1]){
    // The almond-shaped socket follows the cheek. Build up the curved
    // cornea in shallow layers so the eye also reads from the front.
    function orbit(x,a,rx,ra,base,h,color){
      mesh.patch(24,5,(u,v)=>{
        const q=cos(TAU*u)*v;
        return trunk(x+rx*q,side*(a+.018*q+ra*sin(TAU*u)*v*(1-.19*q*q)),base+h*(1-v*v));
      },color,3);
    }
    orbit(.571,1.443,.019,.188,.001,.005,[.078,.076,.071]);
    orbit(.573,1.447,.014,.168,.004,.0045,(u,v)=>
      V3.scale([.378,.319,.178],(.71+.19*cos(11*TAU*u))*(1-.52*smooth(.7,1,v))));
    orbit(.574,1.451,.0087,.122,.0076,.003,black);
    orbit(.577,1.377,.002,.03,.01,.0006,[.563,.693,.757]);
    // Dark labial furrow and lifted lower lip. At the chin both halves
    // meet along the centre line of the flattened rostrum.
    mesh.patch(32,9,(u,v)=>{
      const arc=2.112+(PI-2.112)*u+.094*sin(PI*u);
      const x=.479+.12*u*(2-u)-.005*(v-.5)*u;
      const fold=.01*smooth(0,.247,u)*(v-.37);
      return trunk(x-fold,side*(arc+.152*(v-.47)*sin(PI*u)),.001+.0022*exp(-(((v-.79)*6)**2))*sin(PI*u));
    },(u,v)=>V3.mix(shadow,belly,smooth(.39,.78,v)),0);
    mesh.patch(15,5,(u,v)=>trunk(.647+.007*sin(u*PI)-.016*u+.008*v*sin(u*PI),
      side*(1.977+.49*u),.0014+.002*smooth(.52,1,v)*sin(PI*u)),
      (u,v)=>V3.mix(shadow,belly,smooth(.49,.95,v)),0);
    // Five slits, with the last two shorter and above the fin insertion.
    for(let i=0;i<5;i++){
      const extent=.624+.055*sin(i*PI*.25)-.099*smooth(2,4,i);
      mesh.patch(15,6,(u,v)=>{
        const a=1.259+.009*i+extent*u;
        const curve=sin(u*PI);
        const x=.409-.021*i+.0053*curve-.011*v*curve-(.011-.002*i)*u;
        return trunk(x,side*a,.0009+.0026*curve*exp(-(((v-.8)*4.3)**2)));
      },(u,v)=>V3.mix(shadow,flank,.073+.88*smooth(.22,.87,v)),4);
    }
    // Swept pectorals with a drooped tip and curved trailing edge.
    const wing=[
      [0,.374,.163,.031],[.18,.336,.127,.021],[.37,.29,.127,.014],
      [.59,.235,.114,.009],[.79,.174,.079,.005],[.971,.095,.056,.002],[1,.065,.063,.0004]
    ];
    mesh.patch(30,18,(u,v)=>{
      const [front,rear,h]=track(wing,u);
      const c=cos(v*TAU),s=sin(v*TAU);
      const camber=h*s*(1+.38*c)+.012*c*(1-u);
      return [rear+(front-rear)*(.5+.5*c),-.054-.106*u+.014*sin(PI*u)+camber,side*(.066+.263*u)];
    },(u,v)=>{
      const a=cos(v*TAU);
      const base=V3.mix(V3.mix(flank,back,smooth(.03,.64,u)),belly,smooth(.06,.42,-sin(v*TAU)));
      const tip=u+.059*a;
      const band=V3.mix(base,belly,.39*smooth(.726,.819,tip));
      return V3.mix(band,black,Math.max(.65*smooth(.91,1,-a),smooth(.791,.863,tip)));
    },4,u=>u);
    mesh.foil(18,u=>[-.178-.069*u,-.045-.046*u,side*(.026+.079*u),
      .064*(1-u**1.6)+.001,.014*(1-u)+.001],'xy',
      (u,v)=>V3.mix(sin(v*TAU)>0?flank:belly,black,smooth(.75,.95,u)),4);
  }

  // Curved leading edge and a long, free rear point to the first dorsal.
  const dorsal=[
    [0,.237,-.091,.03],[.135,.202,-.072,.029],[.245,.147,-.024,.024],
    [.49,.107,-.012,.017],[.749,.059,-.019,.012],
    [.934,.013,-.042,.006],[1,-.036,-.041,.0007]
  ];
  mesh.foil(36,u=>{
    const [front,rear,r]=track(dorsal,u);
    return [(front+rear)*.5,.079+.193*u,0,.5*(front-rear),r];
  },'xz',(u,v)=>{
    const h=u-.039*cos(v*TAU);
    const pale=V3.mix(back,belly,smooth(.494,.652,h));
    return V3.mix(pale,black,smooth(.662,.706,h));
  },4,0,18);
  for(const side of [-1,1]){
    mesh.foil(20,u=>[-.414-.046*u+(side>0?.01:.024)*sin(PI*u),.006+side*(.038+.07*u),0,
      .065*(1-u)**1.48+.003,.013*(1-u)+.001],'xz',
      u=>V3.mix(side===1?back:flank,black,smooth(.64,.79,u)),4);
  }

  // One contiguous caudal fin, with an asymmetric fork and subterminal
  // notch. Each row is height, leading edge, trailing edge and half-width.
  const tail=[
    [-.171,-.78,-.784,.0004],[-.151,-.736,-.781,.004],[-.087,-.673,-.769,.01],
    [-.048,-.631,-.741,.017],[-.013,-.601,-.728,.024],[.018,-.592,-.739,.024],
    [.064,-.648,-.806,.019],[.115,-.722,-.886,.012],[.144,-.772,-.928,.009],
    [.157,-.793,-.937,.008],[.165,-.807,-.907,.007],[.174,-.822,-.94,.006],
    [.194,-.86,-.971,.005],[.227,-.939,-1.002,.004],[.236,-.964,-1.008,.002],
    [.243,-1.006,-1.01,.0004]
  ];
  mesh.foil(84,u=>{
    const y=-.171+.414*u;
    const [front,rear,r]=track(tail,y);
    return [(front+rear)*.5,y,0,.5*(front-rear),r];
  },'xz',(u,v)=>{
    const a=cos(v*TAU);
    const base=V3.mix(flank,back,smooth(.18,.67,u));
    const root=smooth(.89,1,a)*(1-smooth(.0,.12,Math.abs(u-.4)));
    const edge=smooth(.91,.993,abs(a))*.82*(1-root);
    const tip=Math.max(1-smooth(.177,.245,u+.039*a),smooth(.895,.968,u+.018*a));
    const pale=V3.mix(base,belly,.55*(1-smooth(.226,.316,u+.039*a)));
    return V3.mix(pale,black,Math.max(tip,edge));
  },4,0,16);
  return mesh;
}

function greenTurtle(){
  const mesh=new MarineMesh(),{sin,cos,abs,exp,sqrt,PI}=Math;
  const olive=[.158,.116,.045],skin=[.103,.079,.046],ivory=[.749,.64,.398],dark=[.013,.008,.005];
  // One metre adult carapace. The two sides meet at a thin, continuous
  // lip, tapering at the tail and opening slightly above the neck.
  function shell(u,r,upper){
    const a=u*TAU, c=cos(a), s=sin(a);
    const margin=r**13, root=exp(-((s*4)**2))*smooth(.7,1,c);
    const x=.504*c*r-.024*margin*root;
    const z=.409*s*r*(1+.19*c*r-.14*(c*r)**2);
    const rim=.019*c*r+.021*margin*root+.0065*(s*r)**2;
    const height=Math.max(0,1-r*r);
    const dome=.184*height**.81*(1+.26*c*r)+.003*height*sin(8*a)*r*r;
    // The plastron narrows around the four flipper sockets.
    const inset=smooth(.50,.83,abs(c))*r**3;
    const bottom=-.107*height**.55*(1-.72*inset);
    return [x,rim+(upper?dome:bottom),z];
  }
  mesh.patch(120,44,(u,v)=>shell(u,v,true),olive,6);
  mesh.patch(96,26,(u,v)=>shell(u,v,false),ivory,17);

  // Neck, cranium and blunt muzzle share one skin. Cross sections store
  // height of centre, vertical radius and half width.
  const profile=[
    [.334,.001,.015,.046],[.382,-.006,.071,.137],[.423,-.005,.071,.107],
    [.462,-.003,.066,.079],[.503,.007,.06,.066],[.542,.019,.069,.075],
    [.594,.026,.076,.081],[.635,.024,.072,.075],[.668,.018,.059,.064],
    [.688,.019,.046,.051],[.697,.021,.037,.04],[.702,.022,.022,.024],
    [.705,.014,.008,.009],[.706,.011,0,0]
  ];
  function head(x,a,lift=0){
    const [h,ry,rz]=track(profile,x);
    const fold=.0021*sin(308*x+1.6*sin(a*4))*smooth(.39,.438,x)*(1-smooth(.49,.55,x));
    const brow=.0048*exp(-(((x-.639)/.028)**2+((cos(a)-.54)/.24)**2));
    const r=lift+fold+brow;
    const muzzle=smooth(.635,.696,x);
    const lip=.0021*exp(-((abs(a)-1.85)**2)/.018)*muzzle;
    return [x-lip,h+(ry+r)*cos(a)*(1+.34*muzzle*sin(a)**2), (rz+r-lip)*sin(a)];
  }
  mesh.patch(112,56,(u,v)=>head(.706-.372*(1-u)**1.45,TAU*(v-.5)),skin,5);
  for(const side of [-1,1]){
    // Follow the cheek rather than mounting a sphere on its side.
    function spot(x,a,rx,ra,lift,color,mat=0,base=0){
      mesh.patch(30,6,(u,v)=>{
        const l=cos(TAU*u)*v;
        return head(x+rx*l,side*(a+ra*sin(TAU*u)*v*(1-.2*l*l)-.033*l),base+lift*(1-v*v));
      },color,mat);
    }
    spot(.637,1.262,.023,.261,.0048,[.167,.119,.057]);
    spot(.638,1.262,.0183,.195,.0058,dark,3,.002);
    spot(.639,1.262,.012,.166,.004,[.115,.067,.022],3,.0047);
    spot(.64,1.262,.0083,.121,.0034,[.001,.002,.002],3,.006);
    spot(.644,1.191,.002,.023,.0008,[.48,.56,.573],3,.009);
    spot(.698,.57,.0035,.134,.0011,dark,0,.0008);
    // The horny jaw edge runs from the cheek to the centre of the snout.
    mesh.patch(35,3,(u,v)=>{
      const x=.618+.088*(1-(1-u)**2);
      const lipWidth=.051+.165*u**4;
      const p=head(x,side*(1.998-.162*sin(PI*u)+lipWidth*(v-.5)+.4*u**8),.0018);
      p[0]+=.0021*smooth(.45,.85,u);
      return p;
    },dark);
    // The shoulder exits beneath the front rim. A broad, curved leading
    // edge sweeps back to a narrow tip with a thin flexible trailing edge.
    const blade=[
      [0,.324,-.03,.091,.02,.019],[.091,.36,-.046,.192,.07,.057],
      [.16,.387,-.052,.237,.073,.049],
      [.34,.436,-.054,.36,.072,.033],[.51,.425,-.061,.486,.09,.027],
      [.68,.361,-.069,.613,.102,.021],[.85,.25,-.076,.747,.085,.015],
      [.96,.15,-.09,.825,.05,.009],[1,.075,-.097,.841,0,0]
    ];
    mesh.patch(54,26,(u,v)=>{
      const [x,y,z,rx,ry]=track(blade,u);
      const c=cos(TAU*v),s=sin(TAU*v);
      const claw=.011*exp(-(((u-.427)*58)**2))*Math.max(0,c)**14;
      const chord=rx*c+claw;
      return [x+chord,y+ry*s*(1+.3*c)+.013*(1-c*c)*u*(1-u**9),side*(z+chord*.32*u)];
    },(u,v)=>V3.mix(skin,ivory,.19*(1-sin(TAU*v))),5,u=>u);
    // Hind limbs are broad, short steering paddles. Negative joint
    // weights keep their small corrective strokes separate from the arms.
    mesh.patch(32,22,(u,v)=>{
      const foot=sin(PI*u)**.7;
      const width=(.045+.077*foot)*sqrt(1-u**3);
      return [-.278-.328*u+.035*cos(TAU*v)*foot,
              -.043-.027*u+sin(TAU*v)*(.036*(1-u)+.009*foot),
              side*(.134+.104*u-.019*u*u+cos(TAU*v)*width)];
    },skin,5,u=>-u);
  }
  mesh.foil(12,u=>[-.378-.155*u,-.029-.029*u,0,.03*(1-u),.044*(1-u)],'yz',ivory,17);
  return mesh;
}

function reefFish(species) {
  const mesh=new MarineMesh();
  // Anthias, bannerfish, surgeonfish, silvery fusiliers and yellow tangs.
  // Normalise nose to tail so each school can set its own length in metres.
  const [height,girth,fork,eye,fin,base]=[
    [.161,.079,.18,.042,[.784,.153,.066],[.902,.183,.037]],
    [.284,.071,.129,.044,[.977,.669,.038],[.812,.812,.679]],
    [.207,.086,.186,.033,[.063,.155,.372],[.019,.171,.545]],
    [.085,.054,.111,.028,[.24,.44,.431],[.452,.677,.696]],
    [.222,.074,.178,.032,[.844,.527,.023],[.89,.649,.026]]
  ][species];
  const {sin,cos}=Math;
  const deep=species===1||species===4;
  const tip=deep?.118:.06;
  const profile=[
    [-.308,.094],[-.259,.228],[-.17,.59],[-.054,.908],[.104,1],
    [.196,.91],[.306,.673],[.404,deep?.26:.376],[.47,tip],[.475,.002]
  ];
  function flank(x,a,lift=0){
    const h=track(profile,x)[0],y=(deep?-.068:-.019)*smooth(.18,.446,x);
    return [x,y+(height*h+lift)*cos(a),(girth*h+lift)*sin(a)];
  }
  mesh.patch(28,18,(u,v)=>flank(.475-.783*u,v*TAU),base,7,species);
  const finColor=species===2?[.94,.61,.023]:fin;
  for(const side of [-1,1]){
    const x=deep?.339:.341;
    const [ex,ey,ez]=flank(x,1.203*side);
    mesh.oval([ex,ey,ez],[eye,eye,.009],[.21,.163,.064],3,9,5);
    mesh.oval([ex+.002,ey,ez+.007*side],[.74*eye,.74*eye,.006],[.003,.007,.008],3,9,5);
    mesh.patch(6,1,(u,v)=>flank(.398+.074*u,side*(1.678-.084*u+v*.063),.002),[.067,.041,.026]);
    mesh.patch(8,1,(u,v)=>flank(.218+.036*cos(3.46*u)+v*.01,side*(.91+u*1.34),.002),V3.scale(base,.46));
    // Curved caudal rays meet in a fork, independent of the dorsal fin.
    mesh.patch(11,3,(u,v)=>{
      const lead=-.263-(deep?.21:.262)*u**1.03;
      const rear=-.381-(deep?.097:.157)*u**1.84;
      return [lead*(1-v)+rear*v,side*fork*u,.012*v*sin(4*u)];
    },(u,v)=>V3.scale(finColor,(.56+.53*v)*(.93+.07*cos(31*u))));
    mesh.patch(16,4,(u,v)=>{
      const x=-.252+.517*u, s=track(profile,x)[0];
      const rise=height*(deep?.35:.27)*sin(Math.PI*u)**.64;
      return [x-v*(.049+.086*sin(Math.PI*u)),side*(height*s*.91+v*rise),.004*sin(18*u)*v];
    },(u,v)=>V3.scale(fin,.65+.43*v));
    mesh.foil(7,u=>[.155-.164*u,-height*(.08+.23*u),side*(girth*.76+.062*u),
      .041*(1-u)+.003,.009*(1-u)+.001],'xy',V3.mix(base,fin,.54),0,0,6);
  }
  if(species===1) mesh.foil(14,u=>[.051-.414*u*u,.251+.323*u,0,.048*(1-u)+.002,.006*(1-u)+.001],'xz',[.81,.794,.683],0,0,6);
  return mesh;
}

// A pose is passed to the GPU as an origin, two axes and swim parameters.
// Body waves run nose to tail. Turtles have a separate stroke cycle.
function pose(pos,scale,yaw,pitch,roll,kind,phase,rate,tint=1){
  const {forward,up}=basis(yaw,pitch,roll);
  return [...pos,scale,...forward,phase,...up,rate,kind,tint,0,0];
}
// The calf takes the near lane just above her shoulder. A shorter, quicker
// stroke lets it draw level, then settle back into her slipstream.
function reunionPoses(t){
  const {sin,cos}=Math;
  const u=Math.min(t,83.5)-81;
  const x=34.3+1.45*u, z=40.8-.18*u;
  const beat=1.21*u+.46, flutter=1.92*u-1.43;
  const mother=pose([x,-3.78+.14*sin(beat),z],1,1.673,
    .046*cos(beat)+.015,-.018+.086*sin(.76*u),1,2.14,1.21);
  const calf=pose([x-.38+.65*sin(.67*u+.65),-1.95+.14*sin(flutter),z-3.92+.31*sin(.88*u)],
    .389,1.694-.15*cos(.88*u),.084*cos(flutter)+.042,-.12+.154*sin(.93*u),1,1.8,1.92,1.46);
  return [mother,calf];
}
function cruise(path,t,scale,kind,phase,rate,bank=0,tint=1){
  // A long body spans several metres of the path. Use its full length to
  // estimate the heading so the snout won't pitch at every small obstacle.
  const span=kind===2?1.38:kind===3?1.03:.154;
  const p=path(t),before=path(t-span),after=path(t+span);
  const [x,y,z]=V3.sub(after,before);
  const tilt=Math.atan2(y,Math.hypot(x,z));
  const limit=kind===4?.76:kind===2?.22:.28;
  const result=pose(p,scale,Math.atan2(x,z),limit*Math.tanh(tilt/limit),bank,kind,phase,rate,tint);
  if(kind===2){
    // Signed curvature of the three sampled points, in local body units.
    // A positive bend turns the nose towards cross(forward,up).
    const a=p[0]-before[0],b=p[2]-before[2],c=after[0]-p[0],d=after[2]-p[2];
    const length=Math.hypot(a,b)*Math.hypot(c,d)*Math.hypot(x,z);
    result[14]=Math.max(-.52,Math.min(.52,2*scale*(a*d-b*c)/Math.max(.01,length)));
  }
  return result;
}

function reefResidents(clearance){
  if(!clearance) clearance=reefHeights(sanctuary().pieces).floor;
  function swim(x,y,z,room) {
    const bottom=clearance(x,z)+room;
    const safe=(bottom+y+Math.hypot(bottom-y,.37))*.5;
    return [x,safe,z];
  }
  const rand=randomSource(4456);
  const swarms=[];
  for(let i=0;i<32;i++){
    const species=[0,1,2,3,4,0,3,0][i%8];
    const count=species===3?57:8+Math.floor(rand()*14);
    const x=36+(rand()-.5)*9;
    const y=species===3?-5.1-2.38*rand():-7.97-rand()*2.57;
    // Shoals congregate along the exposed face of the wreck. Keep their
    // full swimming radius clear of the side galleries and shrouds.
    const z=Math.min(26+rand()*28,46.07+.4*(x-36));
    for(let j=0;j<count;j++){
      swarms.push({species,x:x+(rand()-.5)*3,y:y+(rand()-.5)*1.7,z:z+(rand()-.5)*2.55,
        radius:1.68+rand()*.54,speed:(.18+(i%4)*.073)*(i%3===0?-1:1),offset:i*4.17+rand()*.4,
        phase:rand()*7,size:[.114,.194,.213,.158,.165][species]*(.78+.42*rand()),tint:.67+rand()*.54});
    }
  }
  return function residents(t,eye){
    const {sin,cos}=Math;
    const turtles=[],sharks=[],fish=Array.from({length:5},()=>[]);
    for(let i=0;i<3;i++){
      const phase=[(t-23.66)*.246,(t-27.76)*.171+Math.PI,(t-37)*.166][i];
      // After crossing the channel, the second turtle wheels back along
      // the inner reef, clear of the camera's lingering position.
      const y=[-8.85,-9.04,-9.21+.84*smooth(27,33,t)*(1-smooth(34,39,t))][i];
      turtles.push(cruise(s=>{
        const a=phase+(s-t)*[.246,.171,.166][i];
        const z=[31.49,37.52-1.89*smooth(32,45,s),44.28][i];
        return swim(36.13+3.36*sin(a),y+.29*sin(a*2+.92)+.059*sin(2.13*s+i),z-1.66*cos(a)+(i===0?-.693:.39)*sin(a*2),.62);
      },t,[1.04,.875,.977][i],3,i*2.4+.077,[1.785,2.1,1.91][i],.134*sin(phase)-.236*cos(phase)));
    }
    for(let i=0;i<5;i++){
      // The near blacktip glides into a broadside pass, then banks
      // toward the stern. The others patrol at different depths.
      // The two shallow patrols peel away as the whales cross the channel.
      const y=[-7.46+1.42*smooth(29,38,t),-7.54,-6.83,-9.56,-5.25-2.12*smooth(72,79,t)][i];
      const k=[-.199,.196,-.184,.179,.21][i];
      const phase=k*(t-[23.82,27.6,46.15,33.84,24.8][i]);
      sharks.push(cruise(s=>{
        const a=phase+(s-t)*k;
        const z=[30.72,39.5-4.5*smooth(34,46,s),47.16,0,36][i];
        if(i===2) return swim(36+5.56*sin(a),y+.29*cos(a*2)+.81*smooth(51,55,s),
          z+.83*cos(a)+.42*sin(a),.7);
        if(i===3){
          const leave=smooth(36,48,s);
          return swim(36+6.15*sin(a)+4.3*smooth(46,59,s),y+.19*sin(a*2.3)+2.58*leave,
            39.86+3.6*(1-cos(a))+.15*sin(2*a)+3.35*smooth(51,65,s),.61);
        }
        const outer=i===0?2.12*smooth(77,83.5,s):0;
        return swim(36+5.94*sin(a)+outer,y+.294*sin(1.96*a+i),z+2.35*cos(a)+1.28*sin(a),.68);
      },t,[1.092,1.023,1.132,1.172,1.057][i],2,3.4*i,[3.74,4.12,3.81,3.54,4.17][i],
      .071*sin(phase)-.115*Math.sign(k)*Math.abs(sin(phase))**4,.93+.041*i));
    }
    const larger=turtles.concat(sharks);
    for(const m of swarms){
      if(m.z<eye[2]-26 || m.z>eye[2]+28)continue;
      fish[m.species].push(cruise(s=>{
        const a=m.offset+s*m.speed;
        let x=m.x+m.radius*sin(a)+.089*cos(1.9*s+m.phase);
        let z=m.z+1.54*cos(a)+.127*sin(2*s+m.phase);
        let y=m.y+.41*cos(1.7*a)+.062*sin(s*1.7+m.phase);
        // Part the shoal around passing animals. Resolve displacement in
        // their moving frame so fish slide past the tips of the flippers.
        for(const p of larger){
          const dx=x-p[0],dy=y-p[1],dz=z-p[2];
          const dist2=dx*dx+dy*dy+dz*dz;
          if(dist2>3.24) continue;
          const along=dx*p[4]+dy*p[5]+dz*p[6];
          const relY=dy-.58*along*p[5];
          const away=1.-smooth(.08,1.45,dist2-.41*along*along);
          const amount=away*.88/Math.sqrt(.016+dist2);
          x+=(dx-.58*along*p[4])*amount;
          y+=relY*amount;
          z+=(dz-.58*along*p[6])*amount;
        }
        // Schools give the camera a small berth.
        const dx=x-eye[0],dy=y-eye[1],dz=z-eye[2];
        const range=Math.hypot(dx,dy,dz);
        const avoid=(1.-smooth(.21,1.34,range))*.84/Math.max(.036,range);
        return swim(x+avoid*dx,y+avoid*dy,z+avoid*dz,.23);
      },t,m.size,4,m.phase,(8.7+m.tint*3.6)*(.18/m.size)**.42,.115*sin(t+m.phase),m.tint));
    }
    return {fish,turtles,sharks};
  };
}
