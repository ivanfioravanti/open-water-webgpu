'use strict';

// A short stereo score, rendered once when audio is enabled. Keeping a sample
// clock for the calls, reflections and drop preserves their transients on a
// slow display. A sine table keeps the initial render inexpensive.
function endingScore(context,master) {
  const rate=12000, tau=2*Math.PI, start=71, end=99.4;
  const wave=new Float32Array(65536);
  for(let i=0;i<wave.length;i++)wave[i]=Math.sin(i*tau/wave.length);
  const sin=a=>wave[(a*(65536/tau))&65535];
  const score=context.createBuffer(2,Math.round((end-start)*rate),rate);
  const left=score.getChannelData(0),right=score.getChannelData(1);
  const index=t=>Math.round((t-start)*rate);
  // Repeatable turbulence and pitch drift keep the same sound on replay.
  const random=randomSource(82411);
  const air=()=>2*random()-1;

  // Open fifths rising from the ocean floor. Pairs of slightly detuned
  // partials move across the field as the camera pulls away.
  function swell(hz,gain,inAt,peak,outAt) {
    const base=index(inAt), count=index(outAt)-base;
    const w=tau*hz, drift=tau*(.06+.00072*hz);
    for(let i=0;i<count;i++){
      const t=i/rate;
      const level=gain*smooth(0,peak-inAt,t)*(1-smooth(peak-inAt,outAt-inAt,t));
      const body=sin(w*t)+.17*sin(2*w*t+.8*sin(t+hz));
      left[base+i]+=level*(body+.44*sin((w+drift)*t));
      right[base+i]+=level*(body+.44*sin((w-drift)*t));
    }
  }
  swell(73.42,.034,71,76,86);
  swell(110,.023,71.8,78,87);
  swell(164.81,.018,75,82,89);
  swell(220,.017,78,85,91);
  swell(293.66,.018,revealTime,86,92);
  swell(369.99,.012,82,87.8,92);
  swell(659.26,.007,84,89,93.3);

  // A low, creaking call and a shorter, higher answer. Vary the pitch
  // and vocal colour together, with a little flutter on the descent.
  function call(at,length,hz,level,pan,fall) {
    const base=index(at);
    let phase=0, breath=0, drift=0;
    for(let i=0;i<length*rate;i++) {
      const t=i/rate, u=t/length;
      const rise=smooth(0,.39,u),bend=smooth(.33,1,u);
      const pitch=1+.83*rise-fall*bend+.033*sin(t*6)+.015*sin(t*24);
      breath+=.257*(air()-breath);
      drift+=.0014*(air()-drift);
      phase+=tau*hz*pitch*(1+.37*drift+.004*sin(47*t))/rate;
      const envelope=smooth(0,.19,u)*(1-smooth(.45,1,u));
      const throat=.48+.17*sin(t*4.8)+.1*sin(t*29);
      const pressure=phase+.031*breath+.159*sin(phase*.49+.71*bend);
      const grain=.6+.4*sin(53*t+3*sin(t*6));
      const song=sin(pressure)+throat*sin(2*pressure)+.23*rise*sin(3*pressure+.7)
        +.13*bend*sin(phase*.5)+.094*grain*sin(5*pressure+.32*sin(18*t));
      const v=level*envelope*(song+.074*breath)*(.87+.13*grain);
      left[base+i]+=(1-pan)*v;
      right[base+i]+=(1+pan)*v;
    }
  }
  call(73.65,3.8,108,.052,-.19,1.08);
  call(77.12,2.37,246,.031,.22,.62);
  call(79.86,3.98,81,.026,-.06,.82);

  // A tiny cavity closes at contact. Its resonant pitch rises as it
  // contracts, leaving a soft chord spreading out with the rings.
  function splash(at,strength,frequency){
    const hit=index(at);
    let wash=0, rumble=0;
    for(let i=0;i<rate*.38;i++){
      const t=i/rate;
      wash+=.34*(air()-wash);
      rumble+=.071*(wash-rumble);
      const thud=sin(tau*(138*t-233*t*t))*Math.exp(-37*t);
      const bubble=sin(tau*frequency*(t+1.73*t*t))*Math.exp(-35*t);
      const spray=(wash*.063+rumble*.268)*Math.exp(-17*t);
      const v=strength*smooth(0,.0008,t)*(.124*bubble+.049*thud+spray);
      left[hit+i]+=v;
      right[hit+i]+=v;
    }
  }
  splash(impactTime,1,621);
  splash(impactTime+.023,.47,1271);
  splash(impactTime+.126,.21,1715);
  splash(impactTime+1.018,.126,1371);
  swell(73.42,.041,impactTime,94.26,98.4);
  swell(146.83,.022,impactTime,94.12,98.7);
  swell(220,.019,impactTime+.05,94.6,98.8);
  swell(587.33,.009,impactTime+.02,94.04,97.9);
  swell(880,.005,impactTime+.15,94.5,97.3);

  // Scattered returns, with different path lengths on either side.
  for(let i=0;i<left.length;i++) {
    if(i>4261) {
      left[i]+=.177*right[i-1877]+.118*left[i-4261]+.142*left[i-763]-.09*right[i-1021];
      right[i]+=.164*left[i-2267]+.132*right[i-3613]+.137*right[i-631]-.093*left[i-1331];
    }
    const fade=1-smooth(97.5,end,start+i/rate);
    left[i]*=fade;
    right[i]*=fade;
  }
  // Start the transient separately at contact so frame drops during the
  // fall cannot play it early. Crossfade on seeks and clock discontinuities.
  let voice;
  return (s,playing)=>{
    const now=context.currentTime, ring=s>=impactTime;
    const active=playing && s>=start && s<end;
    if(voice) {
      if(active && voice.ring===ring && Math.abs(now-voice.epoch-s)<.16)return;
      voice.gain.setTargetAtTime(0,now,.01);
      voice.source.stop(now+.06);
      voice=null;
    }
    if(!active)return;
    const offset=ring && s<impactTime+.05 ? impactTime : s;
    const source=context.createBufferSource(), volume=context.createGain();
    source.buffer=score;
    volume.gain.value=offset===impactTime ? 1 : 0;
    volume.gain.setTargetAtTime(1,now,.01);
    source.connect(volume).connect(master);
    source.start(now,offset-start,(ring?end:impactTime)-offset);
    voice={source,gain:volume.gain,epoch:now-offset,ring};
  };
}

// Filtered, independently modulated noise bands give the low swell and
// the closer wash different rhythms without loading an audio track.
function createSurf() {
  const context = new AudioContext();
  const master = context.createGain();
  master.gain.value=0;
  const water=context.createBiquadFilter();
  water.type='lowpass';
  water.Q.value=.3;
  water.frequency.value=16500;
  const surf=context.createGain();
  surf.gain.value=0;
  surf.connect(water).connect(master).connect(context.destination);
  const score=endingScore(context,master);
  const seconds=14;
  const noise=context.createBuffer(2,seconds*context.sampleRate,context.sampleRate);
  for(let ch=0;ch<2;ch++) {
    const samples=noise.getChannelData(ch);
    for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1;
  }
  function layer(hz,level,rate,q,offset) {
    const source=context.createBufferSource();
    source.buffer=noise;
    source.loop=true;
    const tone=context.createBiquadFilter();
    tone.type='bandpass';
    tone.Q.value=q;
    tone.frequency.value=hz;
    const volume=context.createGain();
    volume.gain.value=level;
    source.connect(tone).connect(volume).connect(surf);
    for(const [speed,destination,amount] of [
      [rate,volume.gain,level*.62],[rate*1.72,volume.gain,level*.32],
      [rate*.77,tone.frequency,hz*.36]
    ]) {
      const lfo=context.createOscillator(), depth=context.createGain();
      depth.gain.value=amount;
      lfo.frequency.value=speed;
      lfo.connect(depth).connect(destination);
      lfo.start();
    }
    source.start(0,offset);
    return volume.gain;
  }
  layer(92,.6,.109,1.14,0);
  layer(335,.19,.177,.82,5);
  layer(1030,.063,.23,.6,10);
  layer(4300,.022,.31,.55,4);
  const spray=layer(1790,0,.2,.55,2);
  const impact=layer(78,0,.1,.83,7);
  const wash=layer(296,0,.17,.57,9);
  const breeze=layer(2150,0,.13,2.6,11);
  // Follow the simulation clock so seeking and pausing also control the splash.
  // Smooth each change on the audio clock to avoid clicks between frames.
  let last,lastImmersion;
  mixAmbient=(s,immersion,playing)=>{
    if(context.state==='suspended')return;
    const time=playing ? (s>=12 && s<71 ? 12 : s) : -1;
    if(last===time && lastImmersion===immersion)return;
    last=time;
    lastImmersion=immersion;
    score(s,playing);
    const cue=playing && s<12 ? s : -1;
    const pulse=(start,rise,tail)=>smooth(start,start+rise,cue)*Math.exp(-Math.max(0,cue-start-rise)/tail);
    const launch=pulse(1.64,.66,.91);
    const crash=pulse(5.52,.37,1.04)+.5*pulse(6.12,.22,.71);
    const plunge=pulse(7.35,.31,.82);
    const now=context.currentTime;
    // Leave a breath of air around the hanging drop, then silence before contact.
    const ocean=(1-.79*smooth(71,87,s))*(1-smooth(87.8,93.1,s));
    surf.gain.setTargetAtTime(playing?ocean:0,now,.035);
    breeze.setTargetAtTime(.12*smooth(81.5,86.5,s)*(1-smooth(89,92.5,s)),now,.065);
    water.frequency.setTargetAtTime(16500*Math.pow(.019,immersion),now,.056);
    spray.setTargetAtTime(.15*launch+.26*crash,now,.042);
    impact.setTargetAtTime(.37*launch+1.12*crash+.8*plunge,now,.032);
    wash.setTargetAtTime(.25*launch+.49*crash+.74*plunge,now,.057);
  };
  let suspend;
  return async enabled=>{
    clearTimeout(suspend);
    if(enabled) {
      await context.resume();
      last=undefined;
      requestDraw();
    }
    master.gain.setTargetAtTime(enabled?.78:0,context.currentTime,.12);
    if(!enabled) suspend=setTimeout(()=>context.suspend(),800);
  };
}

function controls() {
  const byId=id=>document.getElementById(id);
  const panel=byId('panel'), tune=byId('tune'), play=byId('play');
  const sound=byId('sound'), full=byId('fullscreen');
  const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  const defaults={...settings};
  for(const b of chapters)b.onclick=()=>seekJourney(Number(settings.playing?b.dataset.time:b.dataset.still));
  byId('replay').onclick=()=>{
    seekJourney(0);
    if(!settings.playing)play.click();
  };
  let idle, audio, listening=false;
  function wake(){
    document.body.classList.remove('idle');
    clearTimeout(idle);
    if(panel.hidden) idle=setTimeout(()=>document.body.classList.add('idle'),3400);
  }
  function openPanel(show) {
    panel.hidden=!show;
    tune.setAttribute('aria-expanded',String(show));
    wake();
  }
  function pressed(button,value,label) {
    button.setAttribute('aria-pressed',String(value));
    button.setAttribute('aria-label',label);
  }
  tune.onclick=()=>openPanel(panel.hidden);
  byId('close').onclick=()=>openPanel(false);
  play.onclick=()=>{
    if(!settings.playing&&playhead.seconds>=filmEnd)seekJourney(0);
    setPlaying(!settings.playing);
    requestDraw();
  };
  sound.onclick=async()=>{
    try {
      audio ||= createSurf();
      listening=!listening;
      await audio(listening);
      pressed(sound,listening,listening?'Mute ocean sounds':'Enable ocean sounds');
    } catch(error) {
      listening=false;
      sound.title='Audio unavailable';
      console.warn(error);
    }
  };
  if (!document.fullscreenEnabled) full.hidden=true;
  full.onclick=async()=>{
    try {
      if(document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { full.hidden=true; }
  };
  document.addEventListener('fullscreenchange',()=>pressed(full,!!document.fullscreenElement,
    document.fullscreenElement?'Leave fullscreen':'Enter fullscreen'));

  const sliders=['wind','swell','height'];
  const suns=[...document.querySelectorAll('[data-sun]')];
  function sync() {
    for(const key of sliders){
      const input=byId(key);
      input.value=settings[key];
      document.querySelector('output[for="'+key+'"]').textContent=key==='height'?
        settings[key].toFixed(2)+' m':Math.round(settings[key]*100)+'%';
    }
    for(const b of suns)b.setAttribute('aria-pressed',String(Number(b.dataset.sun)===settings.sun));
    byId('boat').checked=settings.boat;
    byId('loop').checked=settings.loop;
    requestDraw();
  }
  for(const key of sliders) byId(key).oninput=e=>{
    settings[key]=e.target.valueAsNumber;
    sync();
  };
  for(const b of suns)b.onclick=()=>{settings.sun=Number(b.dataset.sun);sync()};
  byId('boat').onchange=e=>{settings.boat=e.target.checked;requestDraw()};
  byId('loop').onchange=e=>{settings.loop=e.target.checked;requestDraw()};
  byId('reset').onclick=()=>{
    Object.assign(settings,defaults,{playing:settings.playing});
    seekJourney(0);
    sync();
  };

  function look(dx,dy) {
    settings.yaw-=dx;
    settings.pitch=clamp(settings.pitch+dy,-.67,.56);
    requestDraw();
  }
  const pointers=new Map();
  function span() {
    const [a,b]=pointers.values();
    return Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
  }
  function zoom(ratio){
    settings.zoom=clamp(settings.zoom*ratio,.76,2.4);
    requestDraw();
  }
  canvas.onpointerdown=e=>{
    openPanel(false);
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,e);
  };
  canvas.onpointermove=e=>{
    const p=pointers.get(e.pointerId);
    if(!p)return;
    if(pointers.size===2){
      const before=span();
      pointers.set(e.pointerId,e);
      zoom(span()/before);
    } else {
      const scale=1.12/(innerHeight*settings.zoom);
      look((e.x-p.x)*scale,(e.y-p.y)*scale);
      pointers.set(e.pointerId,e);
    }
  };
  canvas.onlostpointercapture=e=>pointers.delete(e.pointerId);
  canvas.onwheel=e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.001))};
  function recenter(){
    Object.assign(settings,{yaw:defaults.yaw,pitch:defaults.pitch,zoom:1});
    requestDraw();
  }
  canvas.ondblclick=recenter;
  window.addEventListener('keydown',e=>{
    if(e.metaKey||e.altKey||e.ctrlKey)return;
    if(e.code==='Escape')openPanel(false);
    if(e.target.matches('input,button')&&['Space','Enter','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))return;
    const key=e.key.toLowerCase();
    if(key===' '&&!e.repeat){e.preventDefault();play.click()}
    if(key==='m'&&!e.repeat)sound.click();
    if(key==='r')recenter();
    if(key==='s'&&!e.repeat)seekJourney(settings.playing?31.45:33.5);
    if(['1','2','3','4','5'].includes(key))chapters[Number(key)-1].click();
    if(key==='home')byId('replay').click();
    if(key==='f'&&!full.hidden&&!e.repeat)full.click();
    if(key==='arrowleft')look(.045,0);
    if(key==='arrowright')look(-.045,0);
    if(key==='arrowup')look(0,.04);
    if(key==='arrowdown')look(0,-.04);
    wake();
  });
  for(const ev of ['pointermove','pointerdown','focusin','wheel'])window.addEventListener(ev,wake,{passive:true});
  for (const button of document.querySelectorAll('button')) {
    button.addEventListener('click',e=>{if(e.detail>0)button.blur()});
  }
  const query=new URLSearchParams(location.search);
  settings.loop=query.has('loop');
  if(query.has('at')){
    seekJourney(Number(query.get('at'))||0);
    if(query.has('paused'))play.click();
  }
  wake();
  sync();
}
controls();
