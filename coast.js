// Rasterize the far field in cylindrical coordinates. Store material and
// range, leaving haze, sun colour and reflections to the rendering pass.
function makeCoast(device) {
  const width = 8192, height = 384;
  const pixels = new Uint8Array(width * height * 4);
  const rand = randomSource(9918);
  const table = Float32Array.from({length:65536}, () => rand() - .5);
  function noise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const k = (ix + iy * 191) & 65535;
    x -= ix; y -= iy;
    x *= x*(3-2*x); y *= y*(3-2*y);
    const a = table[k]*(1-x) + table[(k+1)&65535]*x;
    const b = table[(k+191)&65535]*(1-x) + table[(k+192)&65535]*x;
    return a + (b-a)*y;
  }
  const layers = [
    // range, relief, angular extent, outline of the spine
    [1.4,.042,-1.17,-.475,[0,.5,.6,1.1,.9,1.5,1.12,.89,.61,.66,.48,.23,0,.12,0]],
    [3.0,.082,-1.43,-.355,[0,.42,.55,.87,1.45,1.7,1.25,.82,1.1,.9,.92,.55,.14,.19,0]],
    [5.3,.125,-1.62,-.221,[0,.51,.82,.63,1.2,1.6,1,1.13,1.29,.85,.71,.33,.18,.24,.05,0]],
    [9.1,.143,-1.07,-.103,[0,.4,.67,.87,1.1,1.32,1.,1.08,.83,.77,.49,.39,.16,.12,0]],
    [15,.074,-.43,.106,[0,.77,1.12,.85,.78,.96,.62,.75,.46,.49,.28,.12,0]],
    [8.4,.047,.49,1.65,[0,.17,.44,.42,.76,1.04,1.,1.6,1.15,.86,1.1,.8,.54,.39,.24,0]],
    [3.4,.039,.625,1.27,[0,.29,.17,.43,.7,.67,1.32,1.03,.76,.48,.37,0]],
    [4.3,.1,1.02,2.08,[0,.52,.33,.96,.69,1.05,.68,.69,.51,.27,.11,0]],
    [8.1,.151,-2.97,-1.33,[0,.33,.73,.99,1.03,.84,.8,.31,.58,.56,.53,.64,.35,.21,0]],
    [2.6,.069,-2.33,-1.6,[0,.15,.11,.19,.68,.47,.82,.52,.31,0]]
  ];
  layers.sort((a,b) => a[0]-b[0]);
  const skyline = new Int32Array(width);
  for (const [range,relief,left,right,profile] of layers) {
    const previous = new Float32Array(285);
    for(let x = Math.ceil((left/TAU+.5)*width); x < (right/TAU+.5)*width; x++) {
      const angle = (x/width-.5)*TAU;
      const u = (angle-left)/(right-left);
      const v = u*(profile.length-1);
      const n = Math.floor(v);
      const peak = profile[n] + (profile[n+1]-profile[n])*(v-n);
      const scale = Math.min(1.,peak*4);
      let former = 0;
      for(let j=0;j<285;j++){
        const depth = j/284;
        const a = angle*10 + 12*range;
        const b = depth*2.25 + range*7;
        const crest = 1.-Math.abs(depth-.53)*1.88;
        const x0 = a+.36*noise(a,b);
        const detail = .345*noise(x0*2,b*2) + .26*noise(x0*5,b*4) + .122*noise(x0*13,b*9)
                    + .063*noise(x0*29,b*18) + .028*noise(x0*63,b*43) + .013*noise(x0*121,b*83);
        const elev = (peak*crest + scale*detail - .08)*relief*.76;
        const dx = (elev-previous[j])*width/TAU;
        const dz = (elev-former)*284/.225;
        former = previous[j] = elev;
        const projected = Math.floor((elev + (range<5 ? .002*rand()*scale:0))*width/TAU);
        if (projected < skyline[x]) continue;
        const shade = Math.max(0, (.17-dx*Math.sin(.26-angle)-dz*Math.cos(.26-angle))/Math.hypot(1,dx,dz));
        const rock = Math.min(1, Math.max(0, .74*Math.hypot(dx,dz)-.65));
        for(let y = skyline[x];y <= projected; y++) {
          const off = 4*(y*width+x);
          pixels[off] = 255*shade*(.29+.42*rand());
          pixels[off+1] = range*(.88+.24*depth)*14;
          pixels[off+2] = 255*rock*rand();
          pixels[off+3] = 255;
        }
        skyline[x] = projected+1;
      }
    }
  }
  const tex = device.createTexture({size:[width,height],format:'rgba8unorm',
    usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING});
  device.queue.writeTexture({texture:tex},pixels,{bytesPerRow:4*width},[width,height]);
  return tex;
}
