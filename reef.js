'use strict';

function reefFloor(x,z){
  const {sin,cos,exp}=Math;
  const channel=x-36-.85*sin(z*.54);
  const distance=Math.abs(channel);
  const ridge=smooth(22.8,29,z)*smooth(1.35,5.46,distance);
  const far=smooth(48,57,z);
  const depth= -25.4+13.39*smooth(12,26,z)+.26*cos(z*.73+.47*sin(x))+.23*sin(.82*x+.15*z);
  const wall=2.45+1.52*sin(.52*z+.7*x)+.78*cos(1.03*z-.27*x)+.39*sin(2.17*x+2.39*z)+.16*cos(4.1*z-6.2*x);
  const knoll=exp(-(((distance-3.78)**2)*.43))*Math.max(.16,sin(.99*z+.71*x));
  const reef=depth+ridge*(wall+1.92*knoll)+far*(2.8+sin(x*.83)+.6*cos(x*.78+z*1.42));
  if(z<37 || z>72)return reef;
  // A sand apron with channels eroded on either side of the keel.
  const r=keelDistance(x,z);
  const apron=-12.99+.16*sin(x*.81+z*.58)+.09*cos(1.8*z)+.34*exp(-((r-2.28)**2));
  const open=1-smooth(4.4,9.1,r);
  return reef+(apron-reef)*open;
}

function sanctuary(){
  const {sin,cos,abs,max,min,pow,PI}=Math;
  const rng=randomSource(98061);
  const pieces=[];
  function piece(geometry){
    const model={mesh:geometry,places:[]};
    pieces.push(model);
    return (p,scale,angle,tint=1,pitch=0,roll=0)=>{
      model.places.push(pose(p,scale,angle,pitch,roll,0,rng()*8,0,tint));
    };
  }
  const terrain=new MarineMesh(),columns=225,rows=280;
  const stride=13*(columns+1);
  terrain.patch(columns,rows,(u,v)=>{
    // Coarser terrain beyond the reef continues into the blue.
    const x=13.5+45*u+62*(2*u-1)**13;
    const z=5+56*v+54*(2*v-1)**13;
    const sand=(1-smooth(1.2,3.51,abs(x-36)))*smooth(23,28,z);
    const phase=8.38*z+.72*x+1.4*sin(2.38*x+.95*z)+.71*sin(.93*x-.3*z);
    const ripples=.015*cos(phase)+.006*sin(phase*1.73);
    return [x,reefFloor(x,z)+sand*ripples,z];
  },(u,v,[x,y,z])=>{
    const sides=max(0,reefFloor(x-1.1,z-.42)+reefFloor(x+1,z+.66)-2*y);
    const occlusion=1/(1+.72*sides);
    const rock=smooth(.14,2.14,y+12.05)*smooth(1.,4.,abs(x-36));
    return V3.scale(V3.mix([.666,.619,.44],[.156,.157,.094],rock),occlusion);
  },8);

  // Anchor small pieces on the rendered triangles, including the coarser
  // parts of the mesh where sampling the analytic height can leave gaps.
  function cell(x,z) {
    const v=terrain.vertices;
    function locate(value,offset,stride,count){
      let lo=0,hi=count;
      while(hi-lo>1){
        const m=(hi+lo)>>1;
        if(v[m*stride+offset]<value)lo=m;else hi=m;
      }
      const a=v[lo*stride+offset];
      return [lo,(value-a)/(v[hi*stride+offset]-a)];
    }
    return [...locate(x,0,13,columns),...locate(z,2,stride,rows)];
  }
  function ground(x,z){
    const v=terrain.vertices;
    const [i,u,j,w]=cell(x,z);
    const k=13*i+j*stride+1;
    const p=v[k],q=v[k+13],r=v[k+stride],s=v[k+stride+13];
    return u>w?p+u*(q-p)+w*(s-q):p+w*(r-p)+u*(s-r);
  }

  const detail=randomSource(1482);
  const sites=randomSource(592);
  // Knobby reef limestone with water-worn notches and patches of pink
  // coralline algae. Store a few upper-face vertices for colony anchors.
  function stone(seed){
    const rock=new MarineMesh(), anchors=[],sides=[];
    const warp=x=>Math.sign(x)*pow(abs(x),.73);
    rock.patch(31,18,(u,v)=>{
      const a=u*TAU,b=(v-.5)*PI;
      const x=warp(cos(a)*cos(b)),z=warp(sin(a)*cos(b)),y=warp(sin(b));
      const undercut=1-.21*Math.exp(-((y-.1)**2)*14);
      const form=undercut+.15*sin(6*x+seed)*sin(6*z)+.095*cos(13*z+4*x+seed)*sin(6*y)
        +.06*cos(19*x-23*z-6*y)+.044*sin(35*x+11*y+22*z+seed);
      const relief=.071*sin(9*x-3*y)*cos(10*z+seed)+.052*cos(18*z+3*x+seed);
      const p=[x*form+.132*y,.74*y+relief+.09*sin(seed)*x,.83*z*form];
      if(v>.64 && v<.92 && u<1 && Math.hypot(p[0],p[2])<.79)anchors.push(p);
      if(v>.44 && v<.67 && u<1)sides.push(p);
      return p;
    },(u,v,[x,y,z])=>{
      const crust=smooth(-.55,.6,sin(6*x+seed)*cos(8*y-3*z)+.54*sin(16*z-14*y));
      return V3.scale(V3.mix([.171,.172,.077],[.274,.121,.091],crust),(.48+.64*v)*(.57+.87*detail()));
    },13);
    // Fused crusts on steep surfaces share the underlying stone colour.
    const low=rock.distantIndices();
    for(let i=0;i<13;i++){
      const index=((6+Math.floor(detail()*8))*32+Math.floor(detail()*31))*13;
      const p=V3.scale(Array.from(rock.vertices.subarray(index,index+3)),.952);
      const w=.12+.174*detail(),c=Array.from(rock.vertices.subarray(index+6,index+9));
      rock.patch(9,5,(u,v)=>{
        const a=TAU*u,b=PI*(v-.5);
        const r=w*(1+.18*sin(4*a)*cos(b*3.4)+.089*cos(7*a)*sin(5*b));
        return [p[0]+r*cos(a)*cos(b),p[1]+.45*r*sin(b),p[2]+.8*r*sin(a)*cos(b)];
      },(u,v)=>V3.scale(c,.65+.46*v+.24*detail()),13);
    }
    // Relief smaller than the coarse spacing blends into the rock face.
    rock.distantIndices=()=>low;
    return {place:piece(rock),anchors,sides};
  }
  const rocks=[0,1,2].map(i=>stone(i*43));

  // Acropora grows out into a thicket with clusters of small, almost
  // parallel branchlets. Give each branch a blunt pale growing tip.
  function staghorn(color,tip,spread){
    const mesh=new MarineMesh();
    const low=[];
    function shoot(start,q,w,r,base,cap,root=mesh.size){
      // The distant mesh uses a triangular cross section and subsumes
      // the small terminal corallite in the end of its parent branch.
      const off=mesh.size;
      mesh.rod(start,q,w,r,u=>V3.mix(base,cap,u),10,6);
      for(let k=0;k<3;k++){
        const next=4*((k+1)%3);
        const a=off+4*k,b=off+next,c=root+4*k,d=root+next;
        low.push(c,a+1,b+1,c,b+1,d);
      }
    }
    for(let i=0;i<13;i++){
      const a=i*2.4,r=.58*Math.sqrt((i+.4)/13);
      const x=r*cos(a),z=r*sin(a);
      const y=.337+.17*detail()-.41*r*r;
      const knee=[x*.69,y*.51,z*.69], end=[x,y,z];
      shoot([.17*x,-.091,.17*z],knee,.074,.051,color,color);
      shoot(knee,end,.054,.039,color,V3.scale(color,1.25));
      for(let j=0;j<6;j++){
        const angle=j*2.4+a,reach=j===0?.012:.077+.11*detail();
        const start=V3.mix(knee,end,j===0?.94:.04+.83*detail());
        const height=.104+.149*detail()+.15*(y-start[1]);
        const q=[start[0]+reach*cos(angle)+x*spread,start[1]+height,start[2]+reach*sin(angle)+z*spread];
        const w=.018+.022*detail();
        const pale=V3.mix(color,tip,.48+.49*detail());
        const shoulder=V3.mix(color,pale,.35);
        const root=mesh.size;
        mesh.rod(start,q,w*1.22,w*.64,u=>V3.mix(color,shoulder,u),10,6);
        // Short secondary spurs turn upward towards the light.
        for(let k=0;k<3;k++){
          const d=k===0?0:.023+.053*detail(),a=angle+2.58*k;
          const p=k===0?q:V3.mix(start,q,.48+.31*detail());
          const e=[p[0]+d*cos(a),p[1]+.036+.087*detail(),p[2]+d*sin(a)];
          const width=w*(k===0?.664:.54);
          if(k===0){
            shoot(p,e,width,width*.52,shoulder,pale,root);
            mesh.rod(e,[e[0],e[1]+.009,e[2]],width*.52,.001,pale,10,4);
          } else mesh.rod(p,e,width,.002,u=>V3.mix(shoulder,pale,u),10,4);
        }
      }
    }
    mesh.distantIndices=()=>new Uint32Array(low);
    return mesh;
  }

  // Reticulated sea fans. Shared junctions and irregular transverse
  // connections make a lacy sheet instead of an array of isolated twigs.
  function fan(color,tip){
    const mesh=new MarineMesh();
    const low=[];
    function vein(p,q,w,r,c){
      // At a distance a thin vein only needs its silhouette in the plane
      // of the fan. Keep the full reticulated pattern at both resolutions.
      const k=mesh.size;
      mesh.rod(p,q,w,r,c,14,4);
      const dz=i=>abs(mesh.vertices[13*(k+i)+2]-p[2]);
      const a=dz(0)<dz(2)?k:k+2;
      low.push(a,a+1,a+5,a,a+5,a+4);
    }
    let prev=[[0,-.062,0]];
    for(let row=1;row<=11;row++){
      const n=Math.floor(3+row*2.83),arr=[];
      const c=V3.mix(color,tip,(row/11)**1.45);
      const width=.022*(1.-row/12)**1.48+.0035;
      for(let j=0;j<n;j++){
        const a=2.42*((j+detail()*.54)/(n-.46)-.5);
        const r=(row+detail()*.58)/11;
        const x=.92*r*sin(a),y=r*(.19+.91*cos(a))+.04*sin(a*8);
        const q=[x,y,.076*sin(7*x)*sin(3*y)+.03*sin(11*y+4*x)];
        arr.push(q);
        const source=prev[Math.round((prev.length-1)*j/(n-1))];
        vein(source,q,width*1.38,width,c);
        if(j>0 && row>3 && detail()<.54)vein(arr[j-1],q,width*.55,width*.62,c);
      }
      prev=arr;
    }
    mesh.distantIndices=()=>new Uint32Array(low);
    return mesh;
  }

  // Wide table corals alternate with foliaceous colonies. Each has a
  // different axis of growth, rim scalloping, cup depth and number of tiers.
  function shelves(base,edge,count){
    const mesh=new MarineMesh();
    for(let i=0;i<count;i++){
      const angle=i*2.39+detail()*.55, r=(count===2?.787:.493)*(.79+.35*detail());
      const offset=count===2?.135:.29+.12*detail();
      const ox=offset*cos(angle),oz=offset*sin(angle);
      const h=.133+.335*(i+.35*detail())/count;
      const depth=count===2?.039:.099+.121*detail();
      mesh.rod([0,-.18,0],[ox,h+.01,oz],.14,.086,base,9);
      mesh.patch(count===2?59:34,7,(u,v)=>{
        const a=TAU*u;
        const f=r*v*(1+.12*sin(3*a+i)+.063*sin(10*a+.56*i)+.042*cos(17*a+i)+.025*cos(a*27+i));
        const curl=.047*sin(5*a+i)+.023*cos(12*a+7*v)+.011*sin(21*a+2*i);
        return [ox+cos(a)*f,h+v*(depth*v+curl*v+.063*cos(a-angle)),oz+sin(a)*f*.89];
      },(u,v)=>V3.mix(V3.scale(base,(.61+.66*v)*(.84+.32*detail())),edge,smooth(.85,1,v)*.82),9);
    }
    return mesh;
  }

  function tubes(color) {
    const mesh=new MarineMesh();
    for(let i=0;i<7;i++){
      const a=i*2.38,w=.071+detail()*.063,h=.33+.535*detail();
      const r=.161*(i!==0);
      const radii=[.57,.89,1.02,1.06,.95,.78,.73,.59,.03];
      const heights=[-.19,.23,.69,.921,1,.999,.941,.64,.33];
      mesh.patch(17,8,(u,v)=>{
        const k=Math.round(8*v),ang=u*TAU;
        const radius=w*radii[k]*(1+.085*sin(ang*3+i)+.047*cos(7*ang+v*4));
        const y=h*heights[k],lean=r*(1+.93*y+.99*y*y);
        return [lean*cos(a)+radius*cos(ang),y+.014*cos(ang*3+i)-.067*y*cos(ang-a),
          lean*sin(a)+radius*sin(ang)];
      },(u,v)=>V3.scale(color,[.39,.74,1,1.03,1.41,1.28,.45,.082,.004][Math.round(v*8)]),11);
    }
    return mesh;
  }
  function brain(color) {
    const mesh=new MarineMesh();
    for(let i=0;i<4;i++){
      const angle=i*2.4,w=i===0?.58:.228+.095*detail(),offset=i===0?0:.47;
      mesh.patch(i===0?34:16,i===0?15:8,(u,v)=>{
        const a=u*TAU,b=-.43+(PI*.5+.43)*v;
        const x=cos(a)*cos(b),y=sin(b),z=sin(a)*cos(b);
        const r=w*(1+.079*cos(7*x+3*z+i)*sin(6*z+5*y)+.041*cos(18*x-9*z));
        return [offset*cos(angle)+r*x,r*(.92*y+.086),offset*sin(angle)+r*z*.93];
      },(u,v)=>V3.scale(color,.69+.47*v),12);
    }
    return mesh;
  }
  function grass(){
    const mesh=new MarineMesh();
    for(let k=0;k<23;k++){
      const a=k*2.4,w=.018+.02*detail(),r=.24*detail(),h=.29+detail()*.67;
      mesh.patch(2,6,(u,v)=>{
        const s=r+.46*v*v,twist=a+.94*v;
        const blade=w*(u-.5)*(1-v**4);
        return [s*cos(a)+blade*sin(twist)+.21*v*v,h*(v-.26*v**3)-.039,s*sin(a)-blade*cos(twist)];
      },(u,v)=>V3.mix([.017,.038,.004],[.294,.411,.071],v),16);
    }
    return mesh;
  }
  const stags=[
    staghorn([.527,.171,.059],[1.04,.601,.299],.23),
    staghorn([.264,.106,.198],[.778,.459,.873],.068),
    staghorn([.189,.291,.213],[.646,.844,.695],.176)
  ].map(piece);
  const fans=[fan([.358,.034,.028],[1.08,.34,.091]),
    fan([.435,.052,.144],[1.017,.298,.442])].map(piece);
  const plates=[shelves([.396,.188,.047],[.992,.68,.33],2),
    shelves([.129,.297,.198],[.625,.823,.643],4),
    shelves([.479,.123,.067],[1.05,.51,.335],6)].map(piece);
  const sponge=[tubes([.777,.244,.032]),tubes([.311,.112,.31])].map(piece);
  const boulder=[brain([.483,.31,.088]),brain([.231,.35,.149])].map(piece);
  const meadow=piece(grass());
  const pick=array=>array[Math.floor(rng()*array.length)];
  function plant(pos,scale){
    const kind=rng();
    const group=kind<.31?stags:kind<.56?plates:kind<.73?boulder:kind<.84?sponge:kind<.918?fans:null;
    const angle=group===fans?PI*.5+(rng()-.5)*1.15:rng()*TAU;
    const distance=abs(pos[0]-36);
    const factor=group===fans?.78+.42*smooth(2.15,3.91,distance):group===sponge?.78:1.;
    const roll=(rng()-.5)*.41;
    (group?pick(group):meadow)(pos,min(scale,.77+.42*smooth(2.1,3.6,distance))*factor,angle,.81+rng()*.45,(rng()-.5)*.38,roll);
  }
  const ledges=[],perches=[];
  for(let i=0;i<530;i++){
    const x=36+(rng()-.5)*30,z=25+rng()*31;
    const side=abs(x-36-.85*sin(z*.54));
    if(side<2.53&&z<49)continue;
    const raw=(.54+rng()**1.83*1.37)*(.79+.21*smooth(2.53,4.5,side));
    // Exposed shoulders alongside the channel break down into smaller
    // outcrops. Keep the larger overhangs beyond the central swim lane.
    const r=min(raw,.93+.99*smooth(3.52,5.39,abs(x-36))),angle=TAU*rng();
    const p=[x,ground(x,z)-.285*r,z];
    const rock=pick(rocks);
    rock.place(p,r,angle,.61+rng()*.61);
    if(side<6.18 && z<53 && r>.69){
      for(let j=0;j<4;j++){
        const [a,b,c]=rock.sides[Math.floor(sites()*rock.sides.length)];
        const dx=a*sin(angle)-c*cos(angle),dz=a*cos(angle)+c*sin(angle);
        if((x-36)*dx<0 || dz<-.56)ledges.push([x+.92*r*dx,p[1]+r*b,z+.92*r*dz]);
      }
    }
    if(r>.76 && abs(x-36)<5.13 && z<51){
      for(let j=0;j<rock.sides.length;j+=11){
        const [a,b,c]=rock.sides[j];
        const dx=a*sin(angle)-c*cos(angle),dz=a*cos(angle)+c*sin(angle);
        if((x-36)*dx>0 || dz>.15 || b<-.18)continue;
        const sx=x+.967*r*dx,sy=p[1]+r*b,sz=z+.967*r*dz;
        if(sy>ground(sx,sz)+.15)perches.push([sx,sy,sz]);
      }
    }
    for(let n=0;n<4;n++){
      const [a,b,c]=pick(rock.anchors);
      plant([x+r*(a*sin(angle)-c*cos(angle)),p[1]+(b-.026)*r,z+r*(a*cos(angle)+c*sin(angle))],
        (.36+rng()*.777)*min(r,1.28));
    }
  }
  for(let i=0;i<680;i++){
    const z=24+rng()*31;
    const x=36+.85*sin(z*.54)+(i%2?-1:1)*(1.64+rng()**1.5*8.25);
    plant([x,ground(x,z)-.027,z],.19+.73*rng());
  }

  // Shell fragments and coral rubble accumulate in small drifts against
  // the sides of the channel, leaving the middle mostly open sand.
  const rubble=new MarineMesh();
  for(let i=0;i<13;i++){
    const a=2.4*i,r=i===0?0:.27+detail()*.65,w=i===0?.34:.034+.146*detail();
    const c=detail()<.53?[.437,.368,.26]:[.707,.614,.506];
    rubble.oval([cos(a)*r,-.026,sin(a)*r],[w,w*.48,w*.72],c,13,6,4);
  }
  const drift=piece(rubble);
  for(let i=0;i<454;i++){
    const z=23+rng()*29;
    const x=36+.85*sin(z*.54)+(i%2?-1:1)*3.44*rng()**.61;
    const p=[x,ground(x,z),z];
    drift(p,.087+.281*rng()**1.9,rng()*TAU,.73+.47*rng());
    if(i%7===0)meadow(p,.204+.337*rng(),rng()*TAU);
  }
  // Trailing colonies hang over the steep faces alongside the channel.
  for(let i=0;i<190;i++) {
    const z=25+rng()*27,side=i%2?1:-1;
    const x=36+.85*sin(z*.54)+side*(2.29+rng()*1.31);
    const scale=.43+.52*rng();
    pick(i%3?plates:stags)([x,ground(x,z)-.048,z],scale,side*1.57,.79+rng()*.41,side*.27,.08);
  }
  for(const p of ledges){
    const kind=rng(),group=kind<.16?fans:kind<.4?sponge:kind<.58?boulder:plates;
    const angle=group===fans?PI*.5+(rng()-.5)*1.3:TAU*rng();
    pick(group)(p,.29+.57*rng(),angle,.99+.36*rng(),.38*(rng()-.5),.42*(rng()-.5));
  }
  for(const p of perches){
    const kind=rng(),group=kind<.24?sponge:kind<.44?fans:kind<.84?plates:boulder;
    pick(group)(p,.36+.49*rng(),PI*.5+(rng()-.5)*1.63,.79+.42*rng(),Math.sign(p[0]-36)*.48,.15);
  }
  // Clear the footprint without changing the seed sequence of the outer
  // reef. Colonies attached to the timbers share the same instanced meshes.
  for(const part of pieces){
    part.places=part.places.filter(([x,y,z,r])=>{
      if(z<39)return true;
      if(keelDistance(x,z)<3.45+.68*r)return false;
      return Math.hypot((x-31.1)*.87,z-45.3)>1.52+.97*r;
    });
  }
  const wreck=galleon(plant);
  // Bake local contact darkening into the sand. A soft, maximum-weight
  // footprint avoids black spots where several colonies meet.
  const ao=new Float32Array(terrain.size),vertices=terrain.vertices;
  for(const {mesh,places} of pieces){
    const mat=mesh.vertices[11];
    if(mat===16 || mat===14)continue;
    for(const [x,y,z,size] of places){
      const radius=size*(mat===13?1.27:.79);
      if(radius<.22)continue;
      const [i0,,j0]=cell(x-radius,z-radius);
      const [i1,,j1]=cell(x+radius,z+radius);
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const k=i+(columns+1)*j;
        const d=(vertices[k*13]-x)**2+(vertices[k*13+1]-y)**2+(vertices[k*13+2]-z)**2;
        ao[k]=max(ao[k],.47*(1-smooth(.02,1,d/(radius*radius))));
      }
    }
  }
  for(let i=0;i<ao.length;i++){
    for(let c=6;c<9;c++)vertices[13*i+c]*=1-ao[i];
  }
  return {terrain,pieces,wreck};
}

// A top-down height atlas is shared by the fish steering and the lighting
// pass. Splat the real triangle vertices (including the coral crowns), then
// extend the peaks out into the water for gentle avoidance.
function reefHeights(pieces) {
  const n=512, step=46/n, heights=new Float32Array(n*n);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++)
    heights[j*n+i]=reefFloor(13+(i+.5)*step,15+(j+.5)*step);
  for(const {mesh,places} of pieces){
    const v=mesh.vertices;
    for(const p of places){
      const side=V3.cross(p.slice(4,7),p.slice(8,11));
      for(let i=0;i<mesh.size*13;i+=13){
        const x=v[i]*p[3], y=v[i+1]*p[3], z=v[i+2]*p[3];
        const u=Math.floor((p[0]+x*p[4]+y*p[8]+z*side[0]-13)/step);
        const w=Math.floor((p[2]+x*p[6]+y*p[10]+z*side[2]-15)/step);
        if(u<0 || u>=n || w<0 || w>=n)continue;
        const j=w*n+u;
        heights[j]=Math.max(heights[j],p[1]+x*p[5]+y*p[9]+z*side[1]);
      }
    }
  }
  // Two separable passes construct a sloped envelope above sharp features.
  function spread(field,loss){
    for(let i=0;i<n;i++){
      const start=i*n;
      for(let j=1;j<n;j++)field[start+j]=Math.max(field[start+j],field[start+j-1]-loss);
      for(let j=n-2;j>=0;j--)field[start+j]=Math.max(field[start+j],field[start+j+1]-loss);
      for(let j=1;j<n;j++)field[j*n+i]=Math.max(field[j*n+i],field[(j-1)*n+i]-loss);
      for(let j=n-2;j>=0;j--)field[j*n+i]=Math.max(field[j*n+i],field[(j+1)*n+i]-loss);
    }
  }
  spread(heights,.24);
  const atlas=Uint8Array.from(heights,x=>Math.round(Math.max(0,Math.min(1,1+x/24))*255));
  spread(heights,.069);
  const blurred=heights.slice();
  for(let i=0;i<2;i++){
    for(let j=6;j<n-6;j++)for(let k=6;k<n-6;k++){
      const idx=j*n+k;
      blurred[idx]=.28*heights[idx]+.18*(heights[idx-5]+heights[idx+5]+heights[idx-5*n]+heights[idx+5*n]);
    }
    heights.set(blurred);
  }
  function floor(x,z){
    const u=(x-13)/step-.5,v=(z-15)/step-.5;
    const i=Math.floor(u),j=Math.floor(v),s=u-i,t=v-j,idx=j*n+i;
    return (heights[idx]*(1-s)+heights[idx+1]*s)*(1-t)+(heights[idx+n]*(1-s)+heights[idx+n+1]*s)*t;
  }
  return {atlas,floor};
}
