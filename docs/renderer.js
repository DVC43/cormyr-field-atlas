import {clamp} from './world.js';
const svgScale=1.8; // Vertical exaggeration applies only to the viewing transform.
export class MapRenderer{
 constructor(canvas, world, images, catalog) {
  this.canvas = canvas;
  this.world = world;
  this.images = images;
  this.catalog = catalog;
  this.base = 'artwork';
  this.layers = {biome: true, forms: false, contour: false};
  for (const layer of catalog.layers) {
    this.layers[layer.id] = !layer.id.endsWith('-labels');
  }
  this.cam = {x: world.w/2, y: world.h/2, zoom:1, yaw:0, pitch:0};
  this.gl = canvas.getContext('webgl', {alpha:true, antialias:true, preserveDrawingBuffer:false});
  if (this.gl) this.initGL();
  else this.ctx = canvas.getContext('2d');
  const maxTexture = this.gl ? this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) : 4096;
  const deviceLimit = matchMedia('(max-width:690px)').matches ? 2560 : 4096;
  const width = Math.min(images.artwork.naturalWidth, maxTexture, deviceLimit);
  this.texCanvas = document.createElement('canvas');
  this.texCanvas.width = width;
  this.texCanvas.height = Math.round(width * catalog.size[1] / catalog.size[0]);
  this.compose();
 }
 initGL(){const g=this.gl;const makeShader=(type,source)=>{const s=g.createShader(type);g.shaderSource(s,source);g.compileShader(s);if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(s));return s};
  const vert='attribute vec3 pos; uniform vec2 size,center,screen,cs,tilt; uniform float sc; varying vec2 uv; void main(){vec2 d=pos.xy-center;float u=cs.x*d.x-cs.y*d.y;float v=cs.y*d.x+cs.x*d.y;float h=pos.z*'+(svgScale/5280).toFixed(9)+';uv=pos.xy/size;gl_Position=vec4(u*sc*2.0/screen.x,(-v*tilt.x+h*tilt.y)*sc*2.0/screen.y,-(v*tilt.y+h*tilt.x)/1500.0,1.0);}';
  const frag='#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nvarying vec2 uv; uniform sampler2D tex;void main(){gl_FragColor=texture2D(tex,uv);}';
  const prog=g.createProgram();g.attachShader(prog,makeShader(g.VERTEX_SHADER,vert));g.attachShader(prog,makeShader(g.FRAGMENT_SHADER,frag));g.linkProgram(prog);if(!g.getProgramParameter(prog,g.LINK_STATUS))throw Error(g.getProgramInfoLog(prog));g.useProgram(prog);
  const nx=249,ny=Math.min(247,Math.max(35,Math.round(nx*this.world.h/this.world.w))),verts=[],idx=[];
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const x=i*this.world.w/(nx-1),y=j*this.world.h/(ny-1);verts.push(x,y,this.world.z(x,y));if(i&&j){const p=j*nx+i;idx.push(p-nx-1,p-nx,p,p-nx-1,p,p-1)}}
  this.idx=idx.length;const v=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,v);g.bufferData(g.ARRAY_BUFFER,new Float32Array(verts),g.STATIC_DRAW);const l=g.getAttribLocation(prog,'pos');g.enableVertexAttribArray(l);g.vertexAttribPointer(l,3,g.FLOAT,false,0,0);const ib=g.createBuffer();g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,ib);g.bufferData(g.ELEMENT_ARRAY_BUFFER,new Uint16Array(idx),g.STATIC_DRAW);
  this.uniforms={};for(const k of ['size','center','screen','cs','tilt','sc'])this.uniforms[k]=g.getUniformLocation(prog,k);this.texture=g.createTexture();g.bindTexture(g.TEXTURE_2D,this.texture);for(const p of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(g.TEXTURE_2D,p,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);g.enable(g.DEPTH_TEST);g.depthFunc(g.LEQUAL);
 }
 compose() {
  const canvas = this.texCanvas;
  const ctx = canvas.getContext('2d', {willReadFrequently: !this.gl});
  const draw = image => {
    if (image) ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const relief = this.layers.biome ? this.images.terrain : this.images.relief;
  draw(this.base === 'artwork' ? this.images.artwork : (relief || this.images.artwork));
  if (this.base === 'artwork' && this.images.artworkDetail) {
    const [x,y,w,h] = this.catalog.artworkDetail.bounds;
    const [left,top] = this.catalog.origin;
    const sx = canvas.width / this.catalog.size[0], sy = canvas.height / this.catalog.size[1];
    ctx.drawImage(this.images.artworkDetail, (x-left)*sx, (y-top)*sy, w*sx, h*sy);
  }
  for (const art of this.overlays || []) {
    if (!this.layers[art.id]) continue;
    ctx.save();
    ctx.globalAlpha = art.opacity;
    ctx.drawImage(art.image, art.x*canvas.width/100, art.y*canvas.height/100,
      art.width*canvas.width/100, art.height*canvas.height/100);
    ctx.restore();
  }
  if (this.layers.forms) draw(this.images.forms);
  if (this.layers.contour) draw(this.images.contour);
  // Borders, routes, symbols and type retain the stacking order of the DM plate.
  for (const layer of this.catalog.layers) {
    if (this.layers[layer.id]) draw(this.images[layer.id]);
  }
  if (this.gl) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  } else this.texPixels = null;
 }
 resize(w,h,dpr){this.w=w;this.h=h;this.dpr=dpr;this.canvas.width=Math.round(w*dpr);this.canvas.height=Math.round(h*dpr);this.scaleBase=Math.min(w/this.world.w,h/this.world.h)}
 home(fill=false){this.cam={x:this.world.w/2,y:this.world.h/2,zoom:fill?clamp(Math.max(this.w/this.world.w,this.h/this.world.h)/this.scaleBase,1,2.8):.96,yaw:0,pitch:0}}
 get scale(){return this.scaleBase*this.cam.zoom}
 trig(){const c=this.cam;return [Math.cos(c.yaw),Math.sin(c.yaw),Math.cos(c.pitch),Math.sin(c.pitch)]}
 project(x,y,z=this.world.z(x,y)){const c=this.cam,s=this.scale,[a,b,t,p]=this.trig(),dx=x-c.x,dy=y-c.y;return [this.w/2+(a*dx-b*dy)*s,this.h/2+((b*dx+a*dy)*t-z*svgScale/5280*p)*s]}
 worldAt(sx,sy){const c=this.cam,s=this.scale,[a,b,t,p]=this.trig(),u=(sx-this.w/2)/s,v=(sy-this.h/2)/s;let yv=v/t,x,y;
  for(let i=0;i<6;i++){x=c.x+a*u+b*yv;y=c.y-b*u+a*yv;if(!p)break;yv=(v+this.world.z(x,y)*svgScale/5280*p)/t}
  return [x,y]
 }
 inside(point){return point[0]>=0&&point[1]>=0&&point[0]<=this.world.w&&point[1]<=this.world.h}
 pan(dx,dy){const [a,b,t]=this.trig(),s=this.scale;this.cam.x=clamp(this.cam.x-(a*dx+b*dy/t)/s,-this.world.w*.12,this.world.w*1.12);this.cam.y=clamp(this.cam.y-(-b*dx+a*dy/t)/s,-this.world.h*.12,this.world.h*1.12)}
 zoom(f,x=this.w/2,y=this.h/2){const before=this.worldAt(x,y);this.cam.zoom=clamp(this.cam.zoom*f,.52,14);const after=this.worldAt(x,y);this.cam.x=clamp(this.cam.x+before[0]-after[0],0,this.world.w);this.cam.y=clamp(this.cam.y+before[1]-after[1],0,this.world.h)}
 draw(){const c=this.cam,[a,b,t,p]=this.trig();if(this.gl){const g=this.gl,u=this.uniforms;g.viewport(0,0,this.canvas.width,this.canvas.height);g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);g.uniform2f(u.size,this.world.w,this.world.h);g.uniform2f(u.center,c.x,c.y);g.uniform2f(u.screen,this.w,this.h);g.uniform2f(u.cs,a,b);g.uniform2f(u.tilt,t,p);g.uniform1f(u.sc,this.scale);g.drawElements(g.TRIANGLES,this.idx,g.UNSIGNED_SHORT,0);return}
  const ctx=this.ctx;ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,this.canvas.width,this.canvas.height);if(!p){const [ox,oy]=this.project(0,0,0),s=this.scale*this.dpr;ctx.setTransform(a*s,b*s,-b*s,a*s,ox*this.dpr,oy*this.dpr);ctx.drawImage(this.texCanvas,0,0,this.world.w,this.world.h);return}
  // Inverse-map the height field on devices where WebGL is unavailable.
  const tex=this.texCanvas,world=this.world,tw=tex.width,th=tex.height;if(!this.texPixels)this.texPixels=new Uint32Array(tex.getContext('2d').getImageData(0,0,tw,th).data.buffer);const f=Math.min(1,1400/Math.max(this.w,this.h)),sw=Math.max(1,Math.floor(this.w*f)),sh=Math.max(1,Math.floor(this.h*f));
  this.cpuCanvas??=document.createElement('canvas');if(this.cpuCanvas.width!==sw||this.cpuCanvas.height!==sh){this.cpuCanvas.width=sw;this.cpuCanvas.height=sh;this.cpuImage=this.cpuCanvas.getContext('2d').createImageData(sw,sh)}
  const pixels=new Uint32Array(this.cpuImage.data.buffer),cw=world.cols-1,ch=world.rows-1,inv=1/(f*this.scale);
  const rgba=this.texPixels;
  const sample=(x,y)=>{
    const tx=x*(tw-1),ty=y*(th-1),ix=Math.floor(tx),iy=Math.floor(ty);
    const u=tx-ix,v=ty-iy,offset=iy*tw+ix,offsetB=Math.min(iy+1,th-1)*tw+ix;
    const right=ix<tw-1?1:0,s0=rgba[offset],s1=rgba[offset+right],s2=rgba[offsetB],s3=rgba[offsetB+right];
    const a=(1-u)*(1-v),b=u*(1-v),c=(1-u)*v,d=u*v;
    const r=(s0&255)*a+(s1&255)*b+(s2&255)*c+(s3&255)*d;
    const g=((s0>>>8)&255)*a+((s1>>>8)&255)*b+((s2>>>8)&255)*c+((s3>>>8)&255)*d;
    const blue=((s0>>>16)&255)*a+((s1>>>16)&255)*b+((s2>>>16)&255)*c+((s3>>>16)&255)*d;
    return (255<<24)|(Math.round(blue)<<16)|(Math.round(g)<<8)|Math.round(r);
  };
  for(let j=0;j<sh;j++){const v=(j-sh/2)*inv;for(let i=0;i<sw;i++){const u=(i-sw/2)*inv;let d=v/t,x=0,y=0;for(let k=0;k<4;k++){x=(c.x+a*u+b*d)/world.w;y=(c.y-b*u+a*d)/world.h;if(x<0||y<0||x>1||y>1)break;d=(v+world.elev[Math.round(y*ch)*world.cols+Math.round(x*cw)]*svgScale/5280*p)/t}
   pixels[j*sw+i]=(x<0||x>1||y<0||y>1)?0:sample(x,y)}}
  this.cpuCanvas.getContext('2d').putImageData(this.cpuImage,0,0);ctx.drawImage(this.cpuCanvas,0,0,this.canvas.width,this.canvas.height);
 }
}
