'use strict';

const V3 = {
  add: (a,b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]],
  sub: (a,b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]],
  scale: (a,k) => [a[0]*k,a[1]*k,a[2]*k],
  cross: (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]],
  unit: a => V3.scale(a,1/(Math.hypot(...a)||1)),
  mix: (a,b,k) => a.map((v,i) => v+(b[i]-v)*k),
};
function smooth(a,b,t){
  const v=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return v*v*(3-2*v);
}

// Cubic Hermite interpolation in seconds, with a shared tangent at each
// waypoint. Non-uniform timing lets the breach play in partial slow motion.
function track(points,t){
  let i=0;
  while(i<points.length-2 && t>points[i+1][0])i++;
  const a=points[Math.max(0,i-1)],b=points[i],c=points[i+1],d=points[Math.min(points.length-1,i+2)];
  const dt=c[0]-b[0], u=Math.min(1,Math.max(0,(t-b[0])/dt));
  const result=[];
  for(let k=1;k<b.length;k++){
    const m=(c[k]-a[k])*dt/(c[0]-a[0]), n=(d[k]-b[k])*dt/(d[0]-b[0]);
    result.push(b[k]+u*(m+u*(3*(c[k]-b[k])-2*m-n+u*(m+n-2*(c[k]-b[k])))));
  }
  return result;
}

// Time, centre of mass, pitch, roll and heading (from the forward Z axis).
const whaleTrack=[
  [0,-4,-17,16,1.07,.05,1.56],
  [1.35,-1.85,-8.1,16.8,1.12,.12,1.48],
  [2.0,-.38,-3.12,17,1.12,.22,1.44],
  [2.9,1.4,1.72,17.3,.99,.49,1.42],
  [3.8,3.18,4.03,17.62,.68,.77,1.40],
  [4.52,4.73,4.38,17.9,.31,.99,1.36],
  [5.25,6.25,3.24,18.27,-.09,1.08,1.34],
  [6.15,8.43,.18,18.86,-.47,.91,1.31],
  [7.05,10.9,-2.8,19.45,-.52,.48,1.34],
  [8.7,15,-5.35,20.24,-.29,.11,1.40],
  [12,24,-7.5,21.51,-.075,-.18,1.44],
  [15.7,35,-7.35,22.1,.044,-.08,1.55],
  [19,44.6,-6.96,21.9,-.06,.12,1.64],
  [25,61,-10.7,19,-.24,.05,1.85],
  [42,108,-21,1,-.08,.16,1.92]
];
const diveTrack=[
  [5.7,2.3,1.35,3.4],[7,3.6,1.19,5.7],[8.2,5.5,-.92,8.3],
  [9.9,11.8,-4.89,10.48],[12,20.58,-7.35,10.97],[15.8,30.24,-8.44,12.28],
  [18.2,33.1,-8.14,14.9],[20.7,35.1,-7.65,19.6],[24,35.98,-8.47,26.4],
  [28,36.69,-9.01,32.3],[32,35.41,-9.52,36.6],[35.9,35.35,-9.36,38.72],
  [39.5,34.82,-7.48,39.02],[43,33.07,-6.72,39.27],[46,32.79,-6.86,40.04],
  [51,32.12,-7.53,43.97],[56,30.8,-8.04,44.84],[59,30.44,-7.65,44.95],
  [65,31.12,-6.96,43.15],[72,32.61,-7.32,40.65],[76,32.68,-7.32,40.63]
];

function whalePose(t){
  const [x,y,z,pitch,roll,yaw]=track(whaleTrack,t);
  const swim=smooth(6.4,10,t);
  return {pos:[x,y+swim*.19*Math.sin(t*1.52),z], yaw,
    pitch:pitch+swim*.051*Math.cos(t*1.52), roll:roll+swim*.09*Math.sin(t*.9)};
}

function basis(yaw,pitch,roll) {
  const {sin,cos}=Math;
  const forward=[sin(yaw)*cos(pitch),sin(pitch),cos(yaw)*cos(pitch)];
  const level=[cos(yaw),0,-sin(yaw)];
  const vertical=[-sin(yaw)*sin(pitch),cos(pitch),-cos(yaw)*sin(pitch)];
  const right=level.map((v,i)=>cos(roll)*v+sin(roll)*vertical[i]);
  const up=vertical.map((v,i)=>cos(roll)*v-sin(roll)*level[i]);
  return {forward,right,up};
}

function journey(waves,s,aspect,settings) {
  const {sin,cos,atan2,hypot}=Math;
  s=Math.min(s,83.5);
  const time=5.6+s;
  const drift=smooth(69,77,s);
  const path=track(diveTrack,s);
  path[0]+=drift*.74*sin((s-76)*.146);
  path[2]+=drift*.63*sin((s-76)*.216);
  path[1]+=.12*sin(s*1.2)*smooth(9,12,s);
  // Give the flukes space on portrait screens without stretching the lens.
  const portrait=1-smooth(.41,.595,aspect);
  path[2]-=3.6*portrait*smooth(8.45,11.5,s)*(1-smooth(15.5,20.55,s));
  // Back out of the channel, then drift alongside the returning pair.
  // The ship falls into the blue behind them as we tilt up to the light.
  const reunion=smooth(71.8,80.75,s);
  if(reunion>0){
    const [lateral]=track([[71.8,32.4],[76,33.15],[79.5,33.85],[81,34.13],[83.5,36.1]],s);
    // Rise above the turtles and shark patrol before settling back down.
    const height=-4.9-2.08*smooth(77.05,81.5,s)+.054*sin(s*.91);
    path[0]+=reunion*(lateral-path[0]);
    path[1]+=smooth(71.8,76.6,s)*(height-path[1]);
    path[2]+=reunion*(27.32+.21*cos(s*.8)-path[2]);
  }
  const water=smooth(5.65,8.33,s);
  const x=(1-water)*3.2*sin(.067*time)+water*path[0];
  const z=(1-water)*4.2*sin(.083*time)+water*path[2];
  const ocean=water<1?waves.floatAt(x,z,time,.66):{dx:0,dz:0,sx:0,sz:0,y:0};
  const scale=settings.swell*(1-water);
  const offset=(settings.height-1.35)*(1-smooth(5.15,7.7,s));
  const eye=[x+ocean.dx*scale*1.15, path[1]+offset+ocean.y*scale,z+ocean.dz*scale*1.15];
  const whale=whalePose(s);
  const [wx,wy,wz]=V3.sub(whale.pos,eye);
  const entrance=smooth(.9,3.25,s), departure=smooth(16.05,21.72,s);
  const pitchCue=track([[0,-.098],[1.35,-.05],[2.56,.104],[3.85,.201],
    [4.6,.196],[5.65,.104],[6.85,-.142],[8,-.265],[10,-.2]],s)[0];
  // Turn briefly with the first turtle before returning to the channel.
  const turtle=smooth(22.6,24.84,s)*(1-smooth(24.84,27.83,s));
  const wreck=smooth(35.5,41.6,s);
  const [pan,tiltWreck]=track([[35,.22,.1],[40,.1,-.083],[44,.13,-.148],
    [48,.135,-.083],[52,.116,-.059],[56,.17,-.049],[60,.388,.014],
    [66,.236,-.127],[72,.108,-.119],[76,.095,-.121]],s);
  const turn=track([[29,0],[31.6,-.277],[32.8,-.145],[33.5,.097],
    [34.8,.393],[36,.39],[38.7,.025],[41,0]],s)[0];
  const escort=smooth(28.7,32.7,s)*(1-smooth(33.8,37.8,s));
  let reefYaw=(1-wreck)*(.074*sin(s*.45)+.237*turtle+turn)+wreck*pan+.068*drift*sin((s-76)*.18);
  let reefPitch=(1-wreck)*(-.064+.053*sin((s-22)*.56)-.027*turtle+.059*escort)
    +wreck*tiltWreck+drift*.027*cos(s*.3);
  if(reunion>0){
    const [turnBack,lookUp]=track([[71.8,.092,-.135],[75,-.235,.041],[77,-.32,.168],
      [79,-.181,.218],[81,-.022,.295],[83.5,.095,.317]],s);
    const lift=smooth(71.8,75,s);
    reefYaw+=lift*(turnBack-reefYaw);
    reefPitch+=lift*(lookUp-reefPitch);
  }
  const aim=atan2(wx,wz);
  const broadside=smooth(8.2,11.1,s)*(1-smooth(15.7,18.9,s));
  const yaw=settings.yaw+(1-departure)*(entrance*aim+.013*sin(time*.29))+departure*reefYaw-.075*broadside;
  const follow=smooth(7.95,10,s);
  const tilt=pitchCue*(1-follow)+atan2(wy,hypot(wx,wz))*follow;
  const pitch=Math.max(-1.18,Math.min(1.22,settings.pitch+.098+tilt*(1-departure)+reefPitch*departure
    +scale*(ocean.sz*cos(yaw)+ocean.sx*sin(yaw))*.185));
  const roll=scale*(ocean.sx*cos(yaw)-ocean.sz*sin(yaw))*.166+.009*sin(time*.67)
    -.054*Math.sin(departure*Math.PI);
  const wide=.102*wreck*(1-.79*smooth(46,53,s)*(1-smooth(61,71,s)));
  const lens=Math.max(.468+.044*smooth(6,10,s)+.023*broadside-.118*escort+wide,
    Math.min(1.41,(.46+.18*entrance+.132*broadside-.062*escort+.31*wreck)/aspect));
  // Fit the same circular patch of blue water to the screen's short axis.
  const fov=((1-reunion)*lens+reunion*.713/Math.min(1,aspect))/settings.zoom;
  const lowest=cos(pitch)-Math.abs(sin(pitch))*fov;
  const spread= s>6.85&&s<9.35 ? Math.PI :
    Math.min(Math.PI,atan2(aspect*fov,lowest)+.58+Math.max(0,.4-lowest)*2.9);
  const depth=eye[1]-ocean.y*settings.swell;
  const under=s>7 && depth<0;
  const immersion=s>6.8 ? 1-smooth(-.52,.66,depth):0;
  return {...basis(yaw,pitch,roll),eye,yaw,fov,spread,center:[x,z],under,immersion,whale,time};
}
