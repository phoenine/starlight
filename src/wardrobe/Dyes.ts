import * as THREE from 'three';
import type { Item } from './LocalWardrobe';

export const palette = {
  红:'#e96770', 橙:'#ffa467', 黄:'#ffdb67', 绿:'#73cb91', 青:'#58d2cb',
  蓝:'#749cf2', 紫:'#b48ae9', 粉:'#ffaccf', 黑:'#303041', 白:'#fffdf6',
};
export type CustomDye = `#${string}`;
export type DyeColor = keyof typeof palette | CustomDye;
export function isCustomDye(value: unknown): value is CustomDye {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

export function dyeHex(color: DyeColor) {
  return isCustomDye(color) ? color : palette[color];
}

export type Dye = { color: DyeColor; depth: number };
export type ItemDyes = Partial<Record<number,Dye>>;
export type Dyes = Record<string,ItemDyes>;
export const canDye = (slot: string) => ['body','wing','hat','horn'].includes(slot);

export function cleanDyes(input?: Dyes) {
  const result: Dyes = {};
  for (const [name,pair] of Object.entries(input ?? {})) {
    if (!/^CharSkyKid_/.test(name)) continue;
    for (let key=0;key<8;key++) {
      const d = pair?.[key];
      if (d && typeof d.color==='string' && (Object.hasOwn(palette,d.color) || isCustomDye(d.color)) && Number.isFinite(d.depth)) {
        (result[name] ??= {})[key] = {color:d.color,depth:THREE.MathUtils.clamp(d.depth,0,100)};
      }
    }
  }
  return result;
}

// The preview uses clamped, unflipped RGBA ramp textures. Classify in
// bind space once so the boundaries stay attached through every animation.
function sample(tex: THREE.DataTexture|null, u: number, v: number, out: THREE.Color) {
  if (!tex) return out.setRGB(1,1,1);
  const {width,height} = tex.image;
  const data = tex.image.data as Uint8Array;
  const x = THREE.MathUtils.clamp(Math.floor(u*width),0,width-1);
  const y = THREE.MathUtils.clamp(Math.floor(v*height),0,height-1);
  const i = (y*width+x)*4;
  return out.setRGB(data[i]/255,data[i+1]/255,data[i+2]/255);
}

function regions(item: Item, geo: THREE.BufferGeometry, diffuse: THREE.DataTexture|null, mask: THREE.DataTexture|null) {
  const {position,uv} = geo.attributes;
  const n = position.count;
  const masked = new Int8Array(n), hues = new Int8Array(n);
  const color = new THREE.Color(), hsl = {h:0,s:0,l:0};
  geo.computeBoundingBox();
  const bounds = geo.boundingBox!;
  for (let i=0;i<n;i++) {
    const x = Math.abs(position.getX(i)), y = position.getY(i);
    const u = uv?.getX(i) ?? 0, v = uv?.getY(i) ?? 0;
    sample(diffuse,u,v,color).getHSL(hsl);
    // Clothing meshes also contain the head and uncovered hands and legs.
    if (item.type==='body' && (y>12 || x>5.8 || y<0.45 ||
        (hsl.l<0.44 && (u>0.9 || (hsl.s<0.2 && (x>4.3 || y<4.4 || y>11.4)))))) {
      masked[i] = hues[i] = -1;
      continue;
    }
    hues[i] = hsl.s<0.19 || hsl.l>0.91 ? 0 : 1+Math.round(hsl.h*6)%6;
    if (mask) {
      const {r,g,b} = sample(mask,u,v,color);
      masked[i] = Math.max(r,g,b)<0.32 ? 0 : r>=g && r>=b ? 1 : g>=b ? 2 : 3;
    }
  }

  // Select broad regions by surface area, not vertex density (fine embroidery
  // often has more vertices than the entire garment). Leave minor details intact.
  const areas = new Float32Array(n);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const index = (i:number) => geo.index ? geo.index.getX(i) : i;
  for (let i=0;i<(geo.index?.count ?? n);i+=3) {
    const p = index(i), q = index(i+1), r = index(i+2);
    a.fromBufferAttribute(position,p);
    b.fromBufferAttribute(position,q).sub(a);
    c.fromBufferAttribute(position,r).sub(a);
    const area = b.cross(c).length();
    areas[p]+=area; areas[q]+=area; areas[r]+=area;
  }
  function rank(ids: Int8Array) {
    const parts = new Map<number,number>();
    for (let i=0;i<n;i++) if (ids[i]>=0) parts.set(ids[i],(parts.get(ids[i]) ?? 0)+areas[i]);
    const sorted = [...parts].sort((a,b)=>b[1]-a[1]);
    return sorted.filter(p=>p[1]>sorted[0][1]*0.055).map(p=>p[0]);
  }
  let ids = masked, keys = rank(ids);
  if (keys.length<2) { ids=hues; keys=rank(ids); }
  // Match small ramp variations to the same fabric when its hue is
  // unambiguous (for example the shaded red strip above the fur edging).
  const fabrics = new Map<number,number>();
  for (let i=0;i<n;i++) {
    const region = keys.indexOf(ids[i]);
    if (region<0 || region>1 || hues[i]<=0) continue;
    const old = fabrics.get(hues[i]);
    fabrics.set(hues[i],old===undefined || old===region ? region : -1);
  }
  const zones = new Int8Array(n).fill(-1);
  const height = bounds.max.y-bounds.min.y;
  const midX = (bounds.max.x+bounds.min.x)*0.5;
  const halfBand = (bounds.max.x-bounds.min.x)*0.135;
  for (let i=0;i<n;i++) {
    if (ids[i]<0) continue;
    let region = keys.indexOf(ids[i]);
    const x = position.getX(i), y = position.getY(i);
    if (keys.length<2) {
      const trim = item.type==='body' ? y>11.1 || Math.abs(x)>4.2 :
        y < bounds.min.y+height*(item.type==='wing' ? 0.16 : 0.3);
      region = trim ? 1 : 0;
    } else if (region<0 || region>1) region = fabrics.get(hues[i]) ?? -1;
    if (region<0 || region>1) continue;
    if (item.type==='body') {
      const sleeve = Math.abs(x)>1.65 && y>9.45;
      if (sleeve) zones[i]=(x<0 ? 1 : 2) + (region===1 ? 4 : 0);
      else if (region===1) zones[i]=y>10.7 ? 4 : 7;
      else zones[i]=y<7.4 ? 3 : 0;
    } else {
      const side = x<midX-halfBand ? 0 : x>midX+halfBand ? 2 : 1;
      zones[i]=region*3+side;
    }
  }
  return zones;
}

export const bodyZones = ['衣身','左袖','右袖','下装','衣领','左袖饰','右袖饰','衣饰'];
export const otherZones = ['左侧','中央','右侧','左饰边','中饰边','右饰边'];

const fragment = `
varying vec4 vZonesA;
varying vec4 vZonesB;
uniform vec4 uDyes[8];
int dyeZone() {
  // Use the dominant zone rather than interpolating numeric IDs: no
  // intermediate colors or accidental painting of the next panel.
  float best = 0.32;
  int id = -1;
  for (int i=0;i<4;i++) {
    if (vZonesA[i]>best) { best=vZonesA[i]; id=i; }
    if (vZonesB[i]>best) { best=vZonesB[i]; id=i+4; }
  }
  return id;
}
vec3 dyeSurface(vec3 original) {
  // Feather only at the seam between panels. The same smoothstep
  // applied to complementary weights keeps adjacent matching dyes seamless.
  vec4 a = smoothstep(vec4(0.33),vec4(0.67),vZonesA);
  vec4 b = smoothstep(vec4(0.33),vec4(0.67),vZonesB);
  vec4 dye = vec4(0.0);
  for (int i=0;i<4;i++) {
    dye += a[i]*uDyes[i] + b[i]*uDyes[i+4];
  }
  if (dye.a<=0.0) return original;
  float lightness = sqrt(clamp(dot(original,vec3(0.2126,0.7152,0.0722)),0.0,1.0));
  vec3 tint = dye.rgb/dye.a * (0.59 + 0.47*lightness);
  vec3 washed = mix(sqrt(max(original,vec3(0.0))),sqrt(tint),dye.a);
  return washed*washed;
}
`;

export function installDyes(item: Item, geo: THREE.BufferGeometry, mat: THREE.ShaderMaterial, mask: THREE.DataTexture|null) {
  const zones = regions(item,geo,mat.uniforms.uTex.value,mask);
  const groups = [new Uint8Array(zones.length*4),new Uint8Array(zones.length*4)];
  zones.forEach((id,i)=>{ if (id>=0) groups[id>>2][4*i+(id%4)]=1; });
  geo.setAttribute('zonesA',new THREE.BufferAttribute(groups[0],4));
  geo.setAttribute('zonesB',new THREE.BufferAttribute(groups[1],4));
  mat.uniforms.uDyes = {value:Array.from({length:8},()=>new THREE.Vector4(0,0,0,0))};
  mat.vertexShader = `
    attribute vec4 zonesA;
    attribute vec4 zonesB;
    varying vec4 vZonesA;
    varying vec4 vZonesB;
  `+mat.vertexShader.replace('vec3 pos = position;', 'vZonesA=zonesA; vZonesB=zonesB; vec3 pos = position;');
  mat.fragmentShader = fragment+mat.fragmentShader
    .replace('if (uHasColorOverride == 1) {','if (uHasColorOverride == 1) { hsvColor = dyeSurface(hsvColor);')
    .replace('base *= hsvColor;', 'base = dyeSurface(base * hsvColor);');
  return [...new Set(zones)].filter(id=>id>=0).sort((a,b)=>a-b);
}

export function applyDyes(mat: THREE.ShaderMaterial, dyes?: ItemDyes) {
  mat.uniforms.uDyes.value.forEach((uniform:THREE.Vector4,id:number)=>{
    const d = dyes?.[id];
    if (!d) return uniform.set(0,0,0,0);
    const c = new THREE.Color(dyeHex(d.color));
    const strength = d.depth/100;
    uniform.set(c.r*strength,c.g*strength,c.b*strength,strength);
  });
}
