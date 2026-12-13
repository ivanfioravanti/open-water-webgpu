// A small sloop. Render it orthographically in its own space so both
// primary and secondary rays can see the same moving rig and hull.
const sailCode = /* wgsl */ `
@group(0) @binding(0) var<uniform> pose: vec4f;

struct Out {
  @builtin(position) clip:vec4f,
  @location(0) pos:vec3f,
  @location(1) material:vec4f,
  @location(2) cloth:vec2f
}
@vertex
fn project(@location(0) local:vec3f,@location(1) mat:vec4f,@location(2) cloth:vec2f) -> Out {
  var p = local;
  let heel = pose.y;
  let pitch = pose.x;
  let heading = pose.z;
  p = vec3f(p.x,p.y*cos(heel)-p.z*sin(heel),p.y*sin(heel)+p.z*cos(heel));
  p = vec3f(p.x*cos(pitch)-p.y*sin(pitch),p.x*sin(pitch)+p.y*cos(pitch),p.z);
  p = vec3f(p.x*cos(heading)-p.z*sin(heading),p.y,p.x*sin(heading)+p.z*cos(heading));
  return Out(vec4f(p.x/8.,(p.y-8.)/10.,p.z*.052+.5,1.),p,mat,cloth);
}
@fragment
fn illuminate(v:Out) -> @location(0) vec4f {
  let normal = normalize(cross(dpdx(v.pos),dpdy(v.pos)));
  let n = select(-normal,normal,normal.z<0.);
  let L = normalize(vec3f(.52,pose.w,.86));
  let light = mix(vec3f(1.,.48,.15),vec3f(1.,.95,.88),smoothstep(.015,.29,pose.w));
  let diffuse = clamp(dot(n,L),0.,1.);
  var col = v.material.rgb*(vec3f(.32,.37,.43)+light*diffuse);
  if (v.material.w > 0.) {
    let backlight = abs(dot(n,L));
    let seam = smoothstep(.46,.5,abs(fract(v.cloth.y*12.+v.cloth.x*.29)-.5));
    let rim = smoothstep(.465,.5,abs(v.cloth.x-.5));
    let fold = sin(6.283*(v.cloth.y*12.+v.cloth.x*.29));
    let tint = mix(vec3f(.13,.157,.18),vec3f(.063,.075,.085),v.cloth.x);
    col = v.material.rgb*(tint + light*(.16+1.35*pow(backlight,1.7)));
    col *= (1.-.15*seam-.11*rim+.03*fold);
  }
  return vec4f(col+vec3f(.009,.014,.018),1.);
}
`;

function sloopMesh() {
  const vertices = [];
  const teak=[.19,.094,.043,0], dark=[.02,.034,.046,0], white=[.88,.81,.71,0];
  const line=[.041,.032,.023,0], brass=[.52,.33,.12,0];
  function patch(cols,rows,pos,material){
    function vertex(i,j) {
      const u=i/cols, v=j/rows;
      vertices.push(...pos(u,v),...material,u,v);
    }
    for(let j=0;j<rows;j++) for(let i=0;i<cols;i++) {
      vertex(i,j); vertex(i+1,j); vertex(i,j+1);
      vertex(i,j+1); vertex(i+1,j); vertex(i+1,j+1);
    }
  }
  function rope(a,b,w,mat=line) {
    const x=b[0]-a[0], y=b[1]-a[1], r=Math.hypot(x,y)||1;
    patch(1,1,(s,t)=>[a[0]+t*x+(s-.5)*w*y/r,a[1]+t*y-(s-.5)*w*x/r,a[2]+t*(b[2]-a[2])],mat);
  }
  function deck(u) {
    return .96+.16*(u-.45)**2+.18*u**5;
  }
  function hull(u,v,side) {
    const x=-6.4+u*12.9;
    const width=(.96*Math.sqrt(1-u)+1.31*Math.sin(Math.PI*u));
    return [x+(.9-1.84*u)*v*v,deck(u)-2.1*v,side*width*Math.sqrt(1-v*v)];
  }
  for(const side of [1,-1]) {
    patch(36,8,(u,v)=>hull(u,v,side),[.012,.038,.063,0]);
    patch(36,1,(u,v)=>hull(u,v*.083,side).map((p,i)=>i===2?p*1.016:p),white);
    patch(36,1,(u,v)=>hull(u,.132+v*.023,side).map((p,i)=>i===2?p*1.014:p),brass);
    for(let i=0;i<16;i++) {
      const a=hull(i/16,0,side),b=hull((i+1)/16,0,side);
      const high=([x,y,z])=>[x,y+.54,z];
      rope(a,high(a),.034);
      rope(high(a),high(b),.024);
    }
    patch(6,1,(u,v)=>[-3.3+5.8*u+(.88-1.55*u)*v,.96+v*.57,side*(1.32-.21*v)],white);
    for(let i=0;i<5;i++) patch(1,1,(u,v)=>[-2.59+.77*u+i*.87+.1*v,1.12+.25*v,side*1.3],dark);
    for (const y of [7.2,11.75]) {
      rope([.38,y,0],[.19,y-.05,side*.99],.076,teak);
    }
    rope([.39,16.6,0],[.19,11.7,side*.99],.029);
    rope([.19,11.7,side*.99],[-.38,1,side*1.77],.032);
  }
  patch(32,1,(u,v)=>hull(u,0,2*v-1),teak);
  patch(1,8,(u,v)=>hull(0,v,2*u-1),teak);
  rope([.48,.95,0],[.37,16.98,0],.192,teak);
  rope([.41,.97,-.12],[.31,16.98,-.12],.057,dark);
  rope([.44,2.44,0],[-5.75,2.71,-1.25],.19,teak);
  rope([.36,16.7,0],[-6.26,1.06,0],.034);
  rope([.36,16.51,0],[6.42,1.15,0],.044);
  rope([.4,14.23,.1],[5.5,1.25,.1],.026);
  rope([-5.67,2.69,-1.25],[-5.29,1.1,-.6],.047);
  rope([.38,16.8,0],[.38,17.45,0],.041);
  patch(10,1,(u,v)=>[.35-1.03*u,17.29-.41*v*(1-u)-.17*u,.25*Math.sin(6*u)], [.88,.064,.017,0]);
  patch(26,26,(u,v)=>{
    const width=5.91*(1-v)**.87+.086;
    const belly=Math.sin(Math.PI*u)*Math.sqrt(1-v);
    return [.285-.11*v-u*width,2.57+13.86*v+.34*u*(1-v),-1.23*u*(1-v)-1.32*belly];
  },[1.09,1.04,.925,1]);
  patch(22,26,(u,v)=>{
    const width=4.96*(1-v)**1.09;
    return [6.29-5.79*v-width*u,1.36+14.84*v+.89*u*(1-v),
           -1.82*u*(1-v)-.98*Math.sin(Math.PI*u)*(1-v)**.78];
  },[.98,.948,.821,1]);
  return new Float32Array(vertices);
}

function makeSail(gpu) {
  const {device}=gpu;
  const mesh=sloopMesh();
  const vertex=gpu.buffer(mesh.byteLength,GPUBufferUsage.VERTEX,mesh);
  const pose=gpu.buffer(16);
  const size=[384,480];
  const texture=device.createTexture({size,format:'rgba16float',
    usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
  const depth=device.createTexture({size,format:'depth24plus',usage:GPUTextureUsage.RENDER_ATTACHMENT});
  const pipeline=gpu.render(sailCode,'project','illuminate','rgba16float',{
    buffers:[{arrayStride:36,attributes:[
      {shaderLocation:0,offset:0,format:'float32x3'},
      {shaderLocation:1,offset:12,format:'float32x4'},
      {shaderLocation:2,offset:28,format:'float32x2'}
    ]}],
    depthStencil:{format:'depth24plus',depthCompare:'less',depthWriteEnabled:true}
  });
  const group=gpu.bind(pipeline,[pose]);
  function paint(encoder,waves,t,swell,sun) {
    const x=-49+4.4*Math.sin(t*.036), z=113+2*Math.sin(t*.079);
    const sea=waves.floatAt(x,z,t,2.4);
    const bank=-.139 + .041*Math.sin(t*.92)+sea.sz*swell;
    const pitch=.022+sea.sx*swell*.85;
    device.queue.writeBuffer(pose,0,new Float32Array([pitch,bank,-.235+.055*Math.sin(t*.31),sun]));
    const pass=encoder.beginRenderPass({
      colorAttachments:[{view:texture.createView(),loadOp:'clear',storeOp:'store'}],
      depthStencilAttachment:{view:depth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'}
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0,group);
    pass.setVertexBuffer(0,vertex);
    pass.draw(mesh.length/9);
    pass.end();
    return [x+sea.dx*swell,sea.y*swell,z+sea.dz*swell];
  }
  return {texture,paint};
}
