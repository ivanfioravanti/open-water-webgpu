'use strict';
const canvas = document.getElementById('sea');
const statusEl = document.getElementById('status');
const settings = {wind:.85, swell:.85, height:1.35, sun:.118, yaw:0, pitch:-.098, zoom:1, playing:true,boat:true,loop:false};
let stopped = false;
let requestDraw = () => {};
function report(error) {
  stopped = true;
  statusEl.hidden = false;
  statusEl.textContent += (error.message || String(error)) + '\n';
  console.error(error);
}
window.addEventListener('error', e => report(e.error || e.message));
window.addEventListener('unhandledrejection',e=>report(e.reason));

function setup(device) {
  const modules = new Map(), checks = [];
  function shader(code,label) {
    if (!modules.has(code)) {
      const module = device.createShaderModule({code,label});
      modules.set(code,module);
      if (module.getCompilationInfo) checks.push(module.getCompilationInfo().then(info=>{
        for(const m of info.messages) {
          if(m.type==='error') report(label+' '+m.lineNum+' '+m.message+' '+code.split('\n')[m.lineNum-1]);
        }
      }));
    }
    return modules.get(code);
  }
  function buffer(size,usage=GPUBufferUsage.UNIFORM,data) {
    const b = device.createBuffer({size,usage:usage|GPUBufferUsage.COPY_DST});
    if(data)device.queue.writeBuffer(b,0,data);
    return b;
  }
  function storageTexture(size,format,mipLevelCount=1,dimension='2d') {
    return device.createTexture({size,format,mipLevelCount,dimension,
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING});
  }
  function bind(pipeline,args) {
    const entries = args.map((arg,binding) => arg && ({
      binding,resource:arg instanceof GPUBuffer ? {buffer:arg} : arg
    })).filter(Boolean);
    return device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries});
  }
  function compute(code,entryPoint,args,...workgroups) {
    const pipeline = device.createComputePipeline({layout:'auto',label:entryPoint,
      compute:{module:shader(code,entryPoint),entryPoint}});
    const group = bind(pipeline,args);
    return pass => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0,group);
      pass.dispatchWorkgroups(...workgroups);
    };
  }
  function render(code,vert,frag,format,extra={}) {
    const module = shader(code,frag);
    return device.createRenderPipeline({
      label:frag,layout:'auto',vertex:{module,entryPoint:vert,buffers:extra.buffers||[]},
      fragment:{module,entryPoint:frag,targets:[{format,blend:extra.blend}]},
      primitive:extra.primitive, depthStencil:extra.depthStencil,
    });
  }
  return {device,checks,buffer,storageTexture,shader,bind,compute,render};
}

// The projected spacing of concentric rings stays close to constant from
// under the camera to the horizon, even as the camera drifts or turns.
function oceanGrid(gpu) {
  const cols=680, rows=390;
  const vertices = new Float32Array((rows+1)*(cols+1)*2);
  const indices = new Uint32Array(rows*((cols+1)*2+1));
  let v=0, k=0;
  for(let j=0;j<=rows;j++){
    const r=j===0 ? 0 : .12*Math.pow(15500,j/rows);
    for(let i=0;i<=cols;i++) {
      vertices[v++]=2*i/cols-1;
      vertices[v++]=r;
      if (j<rows) {
        indices[k++]=j*(cols+1)+i;
        indices[k++]=(j+1)*(cols+1)+i;
      }
    }
    if(j<rows)indices[k++]=0xffffffff;
  }
  return {
    vertex:gpu.buffer(vertices.byteLength,GPUBufferUsage.VERTEX,vertices),
    index:gpu.buffer(indices.byteLength,GPUBufferUsage.INDEX,indices),
    count:k
  };
}

const playhead={seconds:0,seeked:true,chapter:-1,fadeIn:false};
const endTitle=document.getElementById('ending');
const chapters=Array.from(document.querySelectorAll('[data-time]'));
function seekJourney(seconds){
  playhead.seconds=Math.max(0,Math.min(filmEnd,seconds));
  playhead.fadeIn=false;
  playhead.seeked=true;
  settings.yaw=0;
  settings.pitch=-.098;
  settings.zoom=1;
  requestDraw();
}
let mixAmbient=()=>{};
function setPlaying(value){
  settings.playing=value;
  const button=document.getElementById('play');
  const label=value?'Pause':'Play';
  button.setAttribute('aria-pressed',String(value));
  button.setAttribute('aria-label',label);
  button.title=label+' (Space)';
}

function advanceFilm(dt){
  if(settings.playing&&!playhead.seeked)playhead.seconds+=dt;
  if(playhead.seconds>=filmEnd){
    if(settings.playing&&settings.loop){
      seekJourney(0);
      playhead.fadeIn=true;
    } else if(settings.playing){
      playhead.seconds=filmEnd;
      setPlaying(false);
    }
  }
  const s=playhead.seconds;
  const {title,scale,scene}=filmFade(s,settings.loop,playhead.fadeIn);
  endTitle.style.opacity=String(title);
  endTitle.style.visibility=title>0?'visible':'hidden';
  endTitle.style.transform='scale('+scale+')';
  canvas.style.opacity=String(scene);
  return s;
}

async function init(){
  const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
  if(!adapter) throw Error('WebGPU is unavailable. Open this file in a WebGPU browser with hardware acceleration enabled.');
  const device=await adapter.requestDevice();
  device.addEventListener('uncapturederror',e=>report(e.error));
  device.lost.then(info=>report('WebGPU device lost. Reload the page to reconnect. '+info.message));
  const gpu=setup(device);
  const ctx=canvas.getContext('webgpu');
  const format=navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({device,format,alphaMode:'opaque'});
  const waves=makeWaves(gpu);
  const sky=makeSky(gpu);
  const coast=makeCoast(device);
  const grid=oceanGrid(gpu);
  const uniforms=gpu.buffer(160);
  const sloop=makeSail(gpu);
  const hdr='rgba16float';
  const depthStencil={format:'depth24plus',depthWriteEnabled:true,depthCompare:'greater-equal'};
  const backdrop=gpu.render(oceanCode,'fullscreen','skyFragment',hdr,{depthStencil});
  const surface=gpu.render(oceanCode,'oceanVertex','waterFragment',hdr,{
    buffers:[{arrayStride:8,attributes:[{shaderLocation:0,format:'float32x2',offset:0}]}],
    primitive:{topology:'triangle-strip',stripIndexFormat:'uint32'},depthStencil
  });
  const blend={srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'};
  const vessel=gpu.render(oceanCode,'sailVertex','sailFragment',hdr,{
    primitive:{topology:'triangle-strip'},depthStencil,blend:{color:blend,alpha:blend}
  });
  const caustics=makeCaustics(gpu,uniforms,sky.wrap,waves);
  const animals=makeWildlife(gpu,uniforms,sky,depthStencil,caustics.target);
  const droplets=makeSpray(gpu,uniforms,depthStencil,sky,waves,caustics.target);
  const post=gpu.render(finaleCode,'fullscreen','finalColor',format);
  const macro=gpu.render(finaleCode,'fullscreen','lastDrop',format);
  const env=[uniforms,sky.wrap,null,null,sky.sky.createView(),coast.createView()];
  const skyGroup=gpu.bind(backdrop,env);
  env[2]=waves.displ.createView();
  env[3]=waves.slopes.createView();
  env[6]=sky.field.createView();
  env[7]=sloop.texture.createView();
  const sailGroup=gpu.bind(vessel,[uniforms,sky.wrap,null,null,null,null,null,env[7]]);
  const oceanGroup=gpu.bind(surface,env);

  let scene,depth,finalGroup,macroGroup,glare,shafts;
  function resize() {
    const w=innerWidth, h=innerHeight;
    const ratio=Math.min(devicePixelRatio,Math.sqrt(3900000/(w*h)),device.limits.maxTextureDimension2D/Math.max(w,h));
    canvas.width=Math.max(1,Math.round(w*ratio));
    canvas.height=Math.max(1,Math.round(h*ratio));
    const size=[canvas.width,canvas.height];
    scene?.destroy();
    depth?.destroy();
    scene=device.createTexture({size,format:hdr,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
    depth=device.createTexture({size,format:'depth24plus',usage:GPUTextureUsage.RENDER_ATTACHMENT});
    glare?.destroy();
    glare=makeGlare(gpu,scene);
    shafts?.destroy();
    shafts=makeShafts(gpu,scene,uniforms,sky,animals.shadows);
    const inputs=[...glare.inputs,uniforms,sky.field.createView(),sky.wrap,shafts.view];
    finalGroup=gpu.bind(post,inputs);
    macroGroup=gpu.bind(macro,inputs);
    requestDraw();
  }
  resize();
  window.addEventListener('resize',resize);
  await Promise.all(gpu.checks);

  let previous, lastSun;
  let scheduled=false;
  requestDraw=()=>{
    if(!scheduled&&!stopped) {
      scheduled=true;
      requestAnimationFrame(frame);
    }
  };
  function frame(now){
    scheduled=false;
    if(stopped)return;
    const dt=previous===undefined ? 0 : Math.min(.05,(now-previous)*.001);
    previous=now;
    const s=advanceFilm(dt);
    const story=oceanTime(s);
    const chapter=s<7.76?0:s<20.36?1:s<40?2:s<71.8?3:4;
    if(playhead.chapter!==chapter){
      playhead.chapter=chapter;
      chapters.forEach((button,i)=>button.setAttribute('aria-current',i===chapter?'step':'false'));
    }
    const aspect=canvas.width/canvas.height;
    // Gently center the reunion even if the viewer looked around at the wreck.
    const free=1-smooth(71.8,80.5,s);
    const camera=journey(waves,story,aspect,{...settings,yaw:free*settings.yaw,
      pitch:-.098+free*(settings.pitch+.098),zoom:1+free*(settings.zoom-1)});
    camera.aspect=aspect;
    const {eye,right,up,forward,fov,yaw,spread,center,time:t,under,whale,immersion}=camera;
    const axis=basis(whale.yaw,whale.pitch,0).forward;
    mixAmbient(s,immersion*(1-smooth(82,87,s)),settings.playing);
    const {swell,sun,wind}=settings;
    const az=.257;
    const light=[Math.sin(az)*Math.cos(sun),Math.sin(sun),Math.cos(az)*Math.cos(sun)];
    const encoder=device.createCommandEncoder();
    const boat=settings.boat&&!under ? sloop.paint(encoder,waves,t,swell,sun) : [0,0,0];
    device.queue.writeBuffer(uniforms,0,new Float32Array([
      ...eye,t,...right,aspect,...up,fov,...forward,swell,...light,wind,
      canvas.width,canvas.height,yaw,spread,...boat,Number(settings.boat),...center,story,immersion,
      ...whale.pos,Number(under),...axis,s
    ]));
    if(sun!==lastSun) {
      sky.bake(encoder,light);
      lastSun=sun;
    }
    // Once the drop merges with the sea the macro shot is self-contained.
    if(s<impactTime){
      waves.update(encoder,t,playhead.seeked ? 30 : settings.playing ? dt : 0,swell,wind);
      if(under)caustics.draw(encoder);
      const wildlife=animals.prepare(encoder,story,camera,sun,light);
      const pass=encoder.beginRenderPass({
        colorAttachments:[{view:scene.createView(),loadOp:'clear',storeOp:'store'}],
        depthStencilAttachment:{view:depth.createView(),depthClearValue:0,depthLoadOp:'clear',depthStoreOp:'discard'}
      });
      pass.setPipeline(backdrop);
      pass.setBindGroup(0,skyGroup);
      pass.draw(3);
      pass.setPipeline(surface);
      pass.setBindGroup(0,oceanGroup);
      pass.setVertexBuffer(0,grid.vertex);
      pass.setIndexBuffer(grid.index,'uint32');
      pass.drawIndexed(grid.count);
      if(settings.boat&&!under) {
        pass.setPipeline(vessel);
        pass.setBindGroup(0,sailGroup);
        pass.draw(4);
      }
      wildlife(pass);
      droplets(pass,story,under);
      pass.end();
      if(under)shafts.draw(encoder);
      glare.draw(encoder);
    }
    playhead.seeked=false;
    const finish=encoder.beginRenderPass({colorAttachments:[
      {view:ctx.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
    finish.setPipeline(s<revealTime?post:macro);
    finish.setBindGroup(0,s<revealTime?finalGroup:macroGroup);
    finish.draw(3);
    finish.end();
    device.queue.submit([encoder.finish()]);
    if (settings.playing) requestDraw();
  }
  if(!stopped)statusEl.hidden=true;
  requestDraw();
}
init().catch(report);
