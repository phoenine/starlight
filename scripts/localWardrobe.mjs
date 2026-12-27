import { readFileSync, readdirSync, createReadStream, statSync, realpathSync, cpSync, writeFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';

// Resolve sparse channels once, preserving animFindComp's previous-key /
// first-key / reference-pose fallback. Otherwise seeking can scan thousands
// of frames per bone on every tick.
function prepareFrames(THREE, decoded, base, idle) {
  const {frameData: data, frameCount: count, boneCount} = decoded;
  const q = new THREE.Quaternion();
  for (let bone = 0; bone < boneCount; bone++) {
    const start = bone * count * 10, end = start + count * 10;
    for (const [offset, key] of [[0,'scale'],[3,'rotation'],[7,'translation']]) {
      const fallback = base[bone][key];
      let first = start + offset;
      while (first < end && Number.isNaN(data[first])) first += 10;
      let value = first < end ? data.subarray(first, first + fallback.length) : fallback;
      for (let pos = start + offset; pos < end; pos += 10) {
        if (Number.isNaN(data[pos])) data.set(value, pos);
        else value = data.subarray(pos, pos + fallback.length);
      }
    }
    // Add contains local offsets, with no standalone body pose.
    if (idle) {
      const local = idle[bone];
      for (let pos = start; pos < end; pos += 10) {
        local.scale.toArray(data, pos);
        q.fromArray(data, pos+3).premultiply(local.rotation).normalize().toArray(data, pos+3);
        for (let k=0; k<3; k++) data[pos+7+k] += local.position.getComponent(k);
      }
    }
  }
}

export const wardrobeRoot = resolve('vendor/that-sky-outfit-preview');

// Wrap the local preview's classic scripts in one isolated scope. Do not start its
// DOM, renderer, camera or RAF loop. Always use the host application's THREE.
export function provider(root) {
  const read = file => readFileSync(resolve(root, 'js', file + '.js'), 'utf8');
  const wardrobe = read('wardrobe');
  const lightStart = wardrobe.indexOf('const ENV_PRESETS =');
  const lightEnd = wardrobe.indexOf('const ENV_ORDER', lightStart);
  if (lightStart < 0 || lightEnd < 0) throw Error('未找到光照预设');
  const actStart = wardrobe.indexOf('const DRESS_ACT_START =');
  const actEnd = wardrobe.indexOf('async function loadDressActCache', actStart);
  if (actStart < 0 || actEnd < 0) throw Error('未找到换装动作区间');
  const start = wardrobe.indexOf('const fetchCache =');
  const end = wardrobe.indexOf('let scene, camera', start);
  if (start < 0 || end < 0) throw Error('不兼容的 wardrobe.js，请检查资源项目版本');
  // Preserve the decoder's frame intervals and isolate sampling from the
  // wardrobe's default animation state. Each pack has its own frame origin.
  const mesh = read('mesh').replace('if (f1 < res.minFrame)',
    '(res.ranges ??= []).push([f1, f2]); if (f1 < res.minFrame)');
  const core = read('sky-core').replace('function computeAnimBoneMatrices(frameIdx)',
    'function computeAnimBoneMatrices(frameIdx, animState)');
  if (!mesh.includes('res.ranges') || !core.includes('computeAnimBoneMatrices(frameIdx, animState)'))
    throw Error('预览器动画接口已变更');
  return [
    'export function createProvider(THREE, fetch) {',
    prepareFrames.toString(),
    'const W = { worn: {} }, colorOn = true, wireframe = false, animState = {};',
    wardrobe.slice(actStart, actEnd), wardrobe.slice(lightStart, lightEnd), mesh, read('tex'), core, wardrobe.slice(start, end),
    `return {
      lights: ENV_PRESETS, loadTexture, buildSkinDepthMaterial, buildGeometry, buildPartFor, buildBoneMapping,
      async loadMeshParsed(file) {
        try { return await loadMeshParsed(file); }
        finally {
          fetchCache.delete('meshes/'+file);
          while (meshParseCache.size > 32) meshParseCache.delete(meshParseCache.keys().next().value);
        }
      },
      offset(mesh, item, worn) { W.worn = worn; applyWearOffsets(mesh, item); },
      async rig(id = 'PlayerAct', idle) {
        const pack = parseAnimPack(await fetchBytes('data/CharKidAnim'+id+'.animpack'));
        const decoded = decodeAnimation(pack);
        if (!decoded?.hasAnimation || !decoded.ranges?.length) throw Error('动画数据不可用');
        prepareFrames(THREE, decoded, animGetBoneSqtList(pack), idle);
        const state = {pack, decoded};
        const sample = frame => computeAnimBoneMatrices(frame - decoded.minFrame, state);
        return {
          pack, pose: sample(70), frameCount: decoded.frameCount,
          first: decoded.minFrame, last: decoded.maxFrame, ranges: decoded.ranges,
          dressRange: dressActRange, sample,
        };
      }
    }; }`
  ].join('\n');
}

const allowed = /^(?:icons\/[\w .()-]+\.png|meshes\/[\w .()-]+\.mesh|data\/(?:outfitdefs\.min\.json|CharKidAnim(?:PlayerAct|GroundAct|GroundState|Add)\.animpack|textures\/[\w .()-]+\.ktx))$/i;
export function localWardrobe() {
  const root = wardrobeRoot;
  function install(server) {
    server.middlewares.use((req, res, next) => {
      const url = req.url.split('?')[0];
      if (!url.startsWith('/wardrobe/')) return next();
      if (!['::1','127.0.0.1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) {
        res.statusCode = 403; return res.end();
      }
      try {
        const path = decodeURIComponent(url.slice('/wardrobe/'.length));
        if (path === 'provider.js') {
          res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
          return res.end(provider(root));
        }
        if (!allowed.test(path)) throw Error('Invalid resource');
        const file = realpathSync(resolve(root, path));
        if (!file.startsWith(realpathSync(root)+sep) || !statSync(file).isFile()) throw Error('Invalid path');
        res.setHeader('Content-Type', path.endsWith('.png') ? 'image/png' :
          path.endsWith('.json') ? 'application/json' : 'application/octet-stream');
        createReadStream(file).on('error', () => res.destroy()).pipe(res);
      } catch {
        res.statusCode = 404; res.end('Local wardrobe resource unavailable');
      }
    });
  }
  return {
    name: 'local-wardrobe',
    configureServer: install, configurePreviewServer: install,
    writeBundle({dir}) {
      const dest = resolve(dir,'wardrobe');
      for (const folder of ['data','icons','meshes']) cpSync(resolve(root,folder),resolve(dest,folder),{recursive:true});
      cpSync(resolve(root,'LICENSE'),resolve(dest,'LICENSE'));
      writeFileSync(resolve(dest,'provider.js'),provider(root));
    },
    generateBundle() {
      const files = ['models/landmark_home_portal.glb', 'models/landmark_prairie_temple.glb',
        'motion/base.glb', 'motion/extra.glb',
        // Fantasy Town GLBs reference this palette atlas by relative URI.
        'models/props/Textures/colormap.png'];
      for (const folder of ['nature', 'props']) {
        for (const name of readdirSync(resolve('public/models/' + folder)).filter(name => name.endsWith('.glb')).sort()) {
          files.push(`models/${folder}/` + name);
        }
      }
      for (const fileName of files) {
        this.emitFile({type:'asset', fileName, source:readFileSync('public/'+fileName)});
      }
    }
  };
}
