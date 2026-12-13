// Three overlapping wave-number bands. The same travelling modes that feed
// the inverse transforms also let us follow a water parcel without readback.
const TAU = Math.PI * 2;
const N = 256;
const periods = [141, 17, 1.93];

function randomSource(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function spectrum() {
  const random = randomSource(274117);
  const data = new Float32Array(N * N * periods.length * 4);
  const probes = [];
  for (const [band, period] of periods.entries()) {
    const dk = TAU / period;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const kx = (i < N/2 ? i : i - N) * dk;
      const kz = (j < N/2 ? j : j - N) * dk;
      const k = Math.hypot(kx, kz);
      if (!k || k > 108 * dk) continue;
      const direction = Math.atan2(kx, kz);
      // Variance of the surface slope per log interval of wave number.
      // A narrow, long-period swell passes under a broader local wind sea.
      const lobe = (angle, spread) => {
        const d = Math.acos(Math.cos(direction - angle));
        return Math.exp(-0.5 * (d / spread)**2) / (spread * Math.sqrt(TAU));
      };
      const swell = 0.006 * Math.exp(-((Math.log(k / 0.265) / 0.44)**2)) * lobe(-2.85, 0.29);
      const wind = 0.0066 * Math.exp(-((0.49 / k)**2)) * (k + 0.6)**-0.085
          * lobe(-2.25, 0.53 + 0.46 * k / (k + 9));
      const cross = 0.002 * Math.exp(-((0.95 / k)**2)) * lobe(1.7, 0.85);
      const fade = x => { x = Math.max(0, Math.min(1, x)); return x*x*(3 - 2*x); };
      const high = 1 - fade((k / dk - 72) / 36);
      const low = band === 0 ? 1 : fade((k * periods[band - 1] / TAU - 72) / 36);
      const power = (swell + wind + cross) * high * low * Math.exp(-((k / 280)**2));
      if (power < 1e-12) continue;
      const a = Math.sqrt(-2 * Math.log(1 - random()) * power) * dk / (k*k);
      const phase = random() * TAU;
      const omega = Math.sqrt(9.81 * k + 0.000074 * k*k*k);
      const offset = ((band * N + j) * N + i) * 4;
      data[offset] = a * Math.cos(phase) * 0.5;
      data[offset + 1] = a * Math.sin(phase) * 0.5;
      data[offset + 2] = omega;
      if (band === 0 && k < 1.8) probes.push({kx, kz, k, a, phase, omega});
    }
  }
  function floatAt(x, z, t, radius) {
    let y = 0, dx = 0, dz = 0, sx = 0, sz = 0;
    for (const mode of probes) {
      const {kx, kz, k, a, phase, omega} = mode;
      const angle = kx*x + kz*z + phase - t*omega;
      const amp = a / (1 + (k*radius)**2);
      const slope = -amp * Math.sin(angle);
      y += amp * Math.cos(angle);
      dx += slope * kx / k;
      dz += slope * kz / k;
      sx += slope * kx;
      sz += slope * kz;
    }
    return {y, dx, dz, sx, sz};
  }
  return { data, floatAt };
}

const fftCode = /* wgsl */ `
const PI = 3.14159265359;
const N = 256u;
@group(0) @binding(0) var<uniform> params: vec4f;
@group(0) @binding(1) var<storage, read> inputData: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> intermediate: array<vec4f>;
@group(0) @binding(3) var outputTex: texture_storage_2d_array<rgba16float, write>;
var<workgroup> line: array<vec4f, 256>;

fn mulI(v: vec2f) -> vec2f { return vec2f(-v.y,v.x); }

fn propagate(id: vec3u) -> vec4f {
  let idx = id.z * N * N;
  let v = vec2f(vec2i((id.xy + 128u) % N) - 128);
  let a = inputData[idx + id.y * N + id.x];
  let b = inputData[idx + ((N-id.y)%N)*N + (N-id.x)%N];
  let th = params.x * max(a.z,b.z);
  let h = cos(th) * (a.xy + b.xy*vec2f(1,-1)) + sin(th)*mulI(b.xy*vec2f(1,-1) - a.xy);
  let dir = v / max(1.0,length(v));
  let lateral = mulI(h) * params.y;
  // Two complex transforms carry the three real displacement fields.
  return vec4f(h + mulI(lateral)*dir.x, lateral*dir.y);
}

fn butterflies(i: u32) {
  for (var width = 1u; width < N; width *= 2u) {
    workgroupBarrier();
    let x = i % width;
    let lo = 2u*i - x;
    let hi = lo + width;
    let phase = PI * f32(x) / f32(width);
    let l = line[lo];
    let r = line[hi];
    let v = r*cos(phase) + r.yxwz*vec4f(-1,1,-1,1)*sin(phase);
    line[lo] = l+v;
    line[hi] = l-v;
  }
  workgroupBarrier();
}

@compute @workgroup_size(128)
fn rows(@builtin(local_invocation_index) i: u32, @builtin(workgroup_id) row: vec3u) {
  let p = vec3u(i,row.x,row.y);
  line[reverseBits(i)>>24u] = propagate(p);
  line[reverseBits(i+128u)>>24u] = propagate(p+vec3u(128,0,0));
  butterflies(i);
  let addr = (row.y * N + i) * N + row.x;
  intermediate[addr] = line[i];
  intermediate[addr + 128u*N] = line[i+128u];
}

@compute @workgroup_size(128)
fn columns(@builtin(local_invocation_index) i: u32, @builtin(workgroup_id) row: vec3u) {
  let addr = (row.y * N + row.x)*N + i;
  line[reverseBits(i)>>24u] = inputData[addr];
  line[reverseBits(i+128u)>>24u] = inputData[addr+128u];
  butterflies(i);
  let amp = vec3f(params.z,params.w,params.w)[row.y];
  for(var j=i; j<N; j+=128u) {
    textureStore(outputTex,vec2u(row.x,j),row.y,line[j].yxzw * amp);
  }
}
`;

const slopeCode = /* wgsl */ `
@group(0) @binding(0) var displ: texture_2d_array<f32>;
@group(0) @binding(1) var slope: texture_storage_2d_array<rgba16float,write>;
@group(0) @binding(2) var<storage,read_write> foam: array<f32>;
@group(0) @binding(3) var<uniform> tick: vec4f;
fn d(p:vec3u) -> vec3f { return textureLoad(displ,p.xy % 256u,p.z,0).xyz; }

@compute @workgroup_size(8,8)
fn derive(@builtin(global_invocation_id) p: vec3u) {
  let scale = 128.0 / vec3f(${periods.join(',')})[p.z];
  let dx = (d(p+vec3u(1,0,0)) - d(p+vec3u(255,0,0))) * scale;
  let dz = (d(p+vec3u(0,1,0)) - d(p+vec3u(0,255,0))) * scale;
  let jac = (1.+dx.x)*(1.+dz.z)-dz.x*dx.z;
  let n = cross(dz+vec3f(0,0,1),dx+vec3f(1,0,0));
  let ix = (p.z*256u + p.y)*256u + p.x;
  let breaking = smoothstep(0.29,0.55,1.-jac);
  let history = max(foam[ix]*exp(-tick.x*(1.1+2.5*f32(p.z))),breaking);
  foam[ix] = history;
  textureStore(slope,p.xy,p.z,vec4f(-n.xz/max(0.38,n.y),1.-jac,history));
}
`;

const mipCode = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var dst: texture_storage_2d_array<rgba16float,write>;
@compute @workgroup_size(8,8)
fn halve(@builtin(global_invocation_id) p:vec3u) {
  let s = p.xy*2u;
  let a = textureLoad(src,s,p.z,0) + textureLoad(src,s+vec2u(1,0),p.z,0);
  let b = textureLoad(src,s+vec2u(0,1),p.z,0) + textureLoad(src,s+vec2u(1,1),p.z,0);
  textureStore(dst,p.xy,p.z,0.25*(a+b));
}
`;

function makeWaves(gpu) {
  const {device, buffer, storageTexture, compute} = gpu;
  const {data, floatAt} = spectrum();
  const seeds = buffer(data.byteLength, GPUBufferUsage.STORAGE, data);
  const temp = buffer(data.byteLength, GPUBufferUsage.STORAGE);
  const history = buffer(data.byteLength/4, GPUBufferUsage.STORAGE);
  const params = buffer(16);
  const tick = buffer(16);
  const displ = storageTexture([N,N,3], 'rgba16float');
  const slopes = storageTexture([N,N,3], 'rgba16float', 6);
  const level = i => slopes.createView({baseMipLevel:i,mipLevelCount:1});
  const rows = compute(fftCode,'rows',[params,seeds,temp],N,3);
  const columns = compute(fftCode,'columns',[params,temp,null,displ.createView()],N,3);
  const derive = compute(slopeCode,'derive',[displ.createView(),level(0),history,tick],32,32,3);
  const mips = Array.from({length:5},(_,i) => compute(mipCode,'halve',[level(i),level(i+1)],16>>i,16>>i,3));
  function update(encoder,time,dt,swell,wind) {
    device.queue.writeBuffer(params,0,new Float32Array([time,1.15,swell,wind]));
    device.queue.writeBuffer(tick,0,new Float32Array([dt,0,0,0]));
    const pass = encoder.beginComputePass();
    rows(pass);
    columns(pass);
    derive(pass);
    for (const dispatch of mips) dispatch(pass);
    pass.end();
  }
  return {displ, slopes, floatAt, update};
}
