// 3D view of the tabletop. It draws the same board the 2D view shows: the map (turned and cropped
// the same way) is the ground, fog lies over it, tokens stand on it (as a 3D model when the DM gave
// them one) and the DM's scenery models sit where they were placed. It reads everything from the
// tabletop (ctx) and changes nothing itself: moves go back through ctx, which saves them the same
// way the 2D view does, so the server's rules still decide who may move what.
import { readHeights, makeLand } from './land3d.js';
import { quicken } from './pointfind.js';
import { graphics, howToDraw } from './gfx3d.js';
import { modelLoader } from './glb.js';
import { readFigure, standFigure } from './figure3d.js';
import { steady } from './steady.js';

let seaSharp = 0; // how sharp the sea could be drawn here last time, so the next one starts there
export { modelLoader };
let T = null;

const W = 100; // world width of the visible part of the map

export async function open3d(wrap, ctx) {
  T = T || await import('../../vendor/three-3d.js');
  const loader = await modelLoader(T);
  // lean: this device has modest graphics, so the picture is made with less work: plainer light on the
  // pieces, no smoothing of edges, and only as many dots as an ordinary screen while things move.
  const how = howToDraw(), lean = how.lean;
  const renderer = new T.WebGLRenderer({ antialias: !lean, powerPreference: 'high-performance' }); // (a computer with two graphics cards uses the fast one)
  renderer.setPixelRatio(Math.min(lean ? 1.5 : 2, devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  // Near things first, then the ground, then the gaming table, so that what is hidden behind is never coloured in.
  const depth = r => r.object === ground ? 1 : r.material.isMeshBasicMaterial ? 2 : 0;
  renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || depth(a) - depth(b) || a.z - b.z || a.id - b.id);
  renderer.domElement.className = 'v3d-canvas';
  wrap.append(renderer.domElement);
  const ui = document.createElement('div'); ui.className = 'v3d-ui';
  ui.innerHTML = '<button class="small" data-v3="left" title="Turn your own view (nobody else\'s)" aria-label="Turn my view left">↶</button><button class="small" data-v3="right" title="Turn your own view (nobody else\'s)" aria-label="Turn my view right">↷</button><button class="small" data-v3="reset" title="Back to the starting view">⟲ View</button><button class="small" data-v3="top" title="Look straight down">⬇ Top</button><span class="seg v3d-sea" hidden role="group" aria-label="Views of the sea"><button class="small" data-v3="ships" title="Both ships in the picture">⛵ Ships</button><button class="small" data-v3="deck" title="Close to your own deck">🧍 Deck</button><button class="small" data-v3="film" title="The view turns to the action by itself, unless you are moving it">🎬 Follow</button></span><span class="v3d-hint">Your view is your own: drag or Q E to turn · W A S D or right-drag to move · Z up, X down · scroll to zoom · R turns a piece · ✏️ to draw</span>';
  wrap.append(ui);

  const scene = new T.Scene(); scene.background = new T.Color('#0b1620');
  const camera = new T.PerspectiveCamera(42, 1, 0.5, 6000);
  const hemi = new T.HemisphereLight(0xfff3dc, 0x1c2b38, 1.6); scene.add(hemi);
  const sun = new T.DirectionalLight(0xffffff, 2.2); sun.position.set(-60, 140, 80); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, far: 400 });
  sun.shadow.normalBias = 0.1; // without it, models shadow themselves in rings and stripes
  scene.add(sun, sun.target);
  const controls = new T.OrbitControls(camera, renderer.domElement);
  controls.maxPolarAngle = Math.PI / 2 - 0.04; controls.minDistance = 5; controls.maxDistance = 600; controls.screenSpacePanning = false;

  const ground = new T.Mesh(new T.PlaneGeometry(1, 1), lean ? new T.MeshLambertMaterial({ color: 0xffffff }) : new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  let fogCv = document.createElement('canvas'), fogTex = null;
  const fog = new T.Mesh(ground.geometry, new T.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  fog.rotation.x = -Math.PI / 2; fog.position.y = 0.05; fog.renderOrder = 2; scene.add(fog);
  const flat = ground.geometry, landG = new T.Group(); scene.add(landG);
  // A picture seen from above has nothing to show on an upright wall, so walls and quays get courses.
  const wallU = { uCourse: { value: 0 } };
  ground.material.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, wallU);
    sh.vertexShader = 'varying vec3 vLW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform float uCourse;\nvarying vec3 vLW;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      if (uCourse > 0.0) {
        vec3 fn = normalize(cross(dFdx(vLW), dFdy(vLW))); float steep = 1.0 - smoothstep(0.22, 0.42, abs(fn.y));
        float row = vLW.y / uCourse, along = (abs(fn.x) > abs(fn.z) ? vLW.z : vLW.x) / (uCourse * 2.2) + 0.5 * mod(floor(row), 2.0);
        vec2 e = abs(fract(vec2(along, row)) - 0.5); float gap = max(smoothstep(0.41, 0.48, e.y), smoothstep(0.455, 0.485, e.x));
        float tone = 0.86 + 0.28 * fract(sin(dot(floor(vec2(along, row)), vec2(12.99, 78.23))) * 43758.5);
        diffuseColor.rgb *= mix(1.0, tone * (1.0 - 0.45 * gap), steep);
      }`);
  };
  let land = null; // the board's hills and water (land3d.js), or null on a flat map
  const tokensG = new T.Group(), propsG = new T.Group(); scene.add(tokensG, propsG);
  let mapKey = '', D = 60, crop = { x: 0, y: 0, w: 1, h: 1 }, cellW = 4, dirty = true, dead = false;
  const tokObjs = new Map(), propObjs = new Map(), models = new Map();
  let sea = null, seaMod = null; // a board at sea: moving water and ships (sea3d.js)
  let table = null; // the gaming table the board lies on (gametable.js); a board at sea has the open water instead
  const dense = Math.min(lean ? 1.5 : 2, devicePixelRatio || 1), gfx = graphics({ wrap, ui, renderer, how, reopen: () => ctx.reopen(), apply: () => useGfx(), tryOut: q => tryOut(q) });
  const tableFits = () => { if (!table) return; table.show(!sea, ground.visible); table.fit(W, D); if (!sea) controls.maxDistance = 300 * table.scale(); };

  // map fraction (0..1 of the whole map) <-> world
  const toWorld = (x, y) => [((x - crop.x) / crop.w - 0.5) * W, ((y - crop.y) / crop.h - 0.5) * D];
  const toMap = (wx, wz) => [Math.max(0, Math.min(1, crop.x + (wx / W + 0.5) * crop.w)), Math.max(0, Math.min(1, crop.y + (wz / D + 0.5) * crop.h))];
  // Turning the camera draws the picture again but not the shadows: those cost as much as the picture
  // itself and only change with the pieces, the land or the fog.
  let shade = true;
  const look = () => { dirty = true; }, redraw = () => { dirty = shade = true; };
  // While a board fills up, models arrive in quick succession: one new picture for a handful of them.
  let late = 0; const arrived = () => { late ||= setTimeout(() => { late = 0; if (!dead) redraw(); }, 120); };

  function size() { const r = wrap.getBoundingClientRect(); if (!r.width) return false; renderer.setSize(r.width, r.height); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); return true; }
  function resize() { if (size()) look(); }
  const ro = new ResizeObserver(resize); ro.observe(wrap);
  let homeAt = null, dialsHere = false;
  function home(top = false) {
    if (sea && !top) { sea.whole(); return; }
    const s = Math.max(W, D), far = !top && dialsHere ? 1.36 : 1; // (tall turning scenery has to be seen up to its top)
    camera.position.set(0, top ? s * 1.15 : s * 0.66 * far, top ? 0.01 : s * 0.92 * far); controls.target.set(0, far > 1 ? s * 0.17 : 0, top ? 0 : -s * 0.05); controls.update(); look(); homeAt = top ? null : camera.position.clone();
  }
  ui.querySelector('[data-v3=reset]').onclick = () => home();
  ui.querySelector('[data-v3=top]').onclick = () => home(true);
  // Turns only this person's camera a quarter turn around the spot it looks at.
  const spin = deg => { const off = camera.position.clone().sub(controls.target), a = deg * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
    camera.position.set(controls.target.x + off.x * c - off.z * sn, camera.position.y, controls.target.z + off.x * sn + off.z * c); controls.update(); look(); };
  ui.querySelector('[data-v3=left]').onclick = () => spin(-90);
  ui.querySelector('[data-v3=right]').onclick = () => spin(90);
  controls.addEventListener('change', look);

  // ---------------------------------------------------------------- ground and fog
  // Gives the ground its hills, or makes it flat again. The fog lies over the same shape.
  let simp = null; // leaves out the points of the land that make no difference
  function setLand(l) {
    for (const m of [...landG.children]) { landG.remove(m); m.geometry.dispose(); m.material.dispose(); }
    if (ground.geometry !== flat) ground.geometry.dispose();
    land = l; heights.clear(); wallU.uCourse.value = l ? cellW * 0.32 : 0; ground.geometry = l ? l.surface(simp) : flat; ground.castShadow = !!l;
    fog.geometry = ground.geometry; if (!l) return;
    for (const g of l.sides()) { const m = new T.Mesh(g, new T.MeshStandardMaterial({ map: ground.material.map, color: 0x8d8478, roughness: 1, side: T.DoubleSide })); m.receiveShadow = true; landG.add(m); }
  }
  // Where the pointer's line of sight meets the ground.
  const floor = v => (land && land.hit(ray.ray, v)) || ray.ray.intersectPlane(plane, v);
  // A board at sea has no map: the water is the ground. Squares are 5 feet, like on deck.
  async function toSea() {
    seaMod = seaMod || await import('./sea3d.js'); if (dead || !ctx.sea?.()) return;
    const b = ctx.board(); D = W * 0.625; ground.scale.set(W, D, 1); fog.scale.set(W, D, 1); ground.visible = false; setLand(null); cellW = W / crop.w / (b.grid || 200);
    gridU.uGridOn.value = 1; gridU.uGridS.value = cellW;
    const c = sun.shadow.camera; c.left = c.bottom = -34; c.right = c.top = 34; c.updateProjectionMatrix(); sun.shadow.normalBias = 0.03;
    controls.minDistance = 2.5; controls.maxDistance = 170; camera.near = 0.2; camera.far = 2400; camera.updateProjectionMatrix();
    const fresh = !sea;
    if (fresh) { sea = seaMod.openSea({ T, scene, camera, controls, renderer, sun, hemi, propObjs, tokObjs, ctx, cell: () => cellW, squares: () => ctx.board()?.grid || 200, dragging: () => drag?.k === 'prop' ? drag.item.id : null }); seaUi(true); tableFits(); }
    await syncPieces(); if (fresh) sea.whole(0.01); ctx.seaReady?.(sea);
  }
  function leaveSea() {
    if (!sea) return; sea.close(); sea = null; tableFits(); camera.clearViewOffset(); seaUi(false); ctx.seaReady?.(null);
    hemi.color.set(0xfff3dc); hemi.groundColor.set(0x1c2b38); hemi.intensity = 1.6; sun.color.set(0xffffff); sun.intensity = 2.2; sun.position.set(-60, 140, 80); sun.shadow.normalBias = 0.1;
    controls.minDistance = 5; controls.maxDistance = 600; camera.near = 0.5; camera.far = 6000; camera.updateProjectionMatrix();
    for (const o of propObjs.values()) { propsG.remove(o); freePiece(o); } propObjs.clear(); for (const o of tokObjs.values()) { tokensG.remove(o); freePiece(o); } tokObjs.clear();
  }
  function seaUi(on) { ui.querySelector('.v3d-sea').hidden = !on; ui.classList.toggle('sea', on); if (on) { const f = ui.querySelector('[data-v3=film]'); f.classList.toggle('on', sea.filming()); f.setAttribute('aria-pressed', sea.filming()); } }
  ui.querySelector('[data-v3=ships]').onclick = () => sea?.whole();
  ui.querySelector('[data-v3=deck]').onclick = () => sea?.deck();
  ui.querySelector('[data-v3=film]').onclick = () => { if (!sea) return; sea.film(!sea.filming()); seaUi(true); };

  async function buildGround() {
    const b = ctx.board(); if (!b) return;
    crop = ctx.crop();
    const key = [ctx.mapUrl(), b.rotation, JSON.stringify(crop), b.grid, !!ctx.sea?.()].join('|');
    if (key === mapKey) return;
    const first = !mapKey; mapKey = key;
    if (ctx.sea?.()) { await toSea(); return; }
    leaveSea();
    const [img, high] = await Promise.all([ctx.mapUrl(), ctx.landUrl?.()].map(async u => { try { u = await u; return u ? await loadImage(u) : null; } catch { return null; } }));
    if (dead || key !== mapKey) return;
    const rot = b.rotation || 0, [dw, dh] = img ? (rot % 180 ? [img.naturalHeight, img.naturalWidth] : [img.naturalWidth, img.naturalHeight]) : [1600, 1000];
    D = W * (dh * crop.h) / (dw * crop.w);
    ground.scale.set(W, D, 1); fog.scale.set(W, D, 1);
    cellW = W / crop.w / (b.grid || 25);
    const lines = b.grid && !ctx.printedGrid?.(); // (some maps have their squares printed)
    gridU.uGridOn.value = lines ? 1 : 0; gridU.uGridS.value = cellW;
    gridU.uGridO.value.set(-crop.x / crop.w * W - W / 2, -crop.y / crop.h * D - D / 2);
    if (img) {
      const k = Math.min(1, 4096 / Math.max(dw * crop.w, dh * crop.h));
      const cv = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(dw * crop.w * k)), height: Math.max(1, Math.round(dh * crop.h * k)) });
      const g = cv.getContext('2d');
      g.scale(k, k); g.translate(-crop.x * dw, -crop.y * dh);
      if (rot === 90) { g.translate(dw, 0); g.rotate(Math.PI / 2); } else if (rot === 180) { g.translate(dw, dh); g.rotate(Math.PI); } else if (rot === 270) { g.translate(0, dh); g.rotate(-Math.PI / 2); }
      g.drawImage(img, 0, 0);
      // The grid is drawn into the map picture, so fog covers it like the rest of the map.
      if (lines) {
        g.setTransform(1, 0, 0, 1, 0, 0); const lw = Math.max(1.25, cv.width / 700);
        const step = dw / b.grid * k, ox = ((-crop.x * dw * k) % step + step) % step, oy = ((-crop.y * dh * k) % step + step) % step;
        g.beginPath();
        for (let x = ox; x <= cv.width; x += step) { g.moveTo(x, 0); g.lineTo(x, cv.height); }
        for (let y = oy; y <= cv.height; y += step) { g.moveTo(0, y); g.lineTo(cv.width, y); }
        g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = lw * 2.4; g.stroke();
        g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = lw; g.stroke();
      }
      const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = Math.min(lean ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
      ground.material.map?.dispose(); ground.material.map = tex; ground.material.color.set(0xffffff);
    } else { ground.material.map = null; ground.material.color.set('#c8b88f'); }
    ground.material.needsUpdate = true;
    if (high && !simp) { simp = await import('../../vendor/meshopt/simplifier.js').then(async m => { await m.MeshoptSimplifier.ready; return m.MeshoptSimplifier; }).catch(() => null); if (dead) return; }
    setLand(img && high && !rot ? makeLand(T, readHeights(high), { W, D, cell: cellW, crop }) : null);
    sun.shadow.camera.left = -W * 0.7; sun.shadow.camera.right = W * 0.7; sun.shadow.camera.top = D * 0.7; sun.shadow.camera.bottom = -D * 0.7; sun.shadow.camera.updateProjectionMatrix();
    tableFits(); if (first) home();
    drawFog(); syncPieces(); redraw();
  }

  let foggy = false; // the fog as the pieces are drawn now
  function shadowsForFog() {
    if (foggy !== fogU.uFogOn.value > 0.5) { foggy = !foggy; for (const o of propObjs.values()) o.traverse(c => { if (c.isMesh) [c.material].flat().forEach(m => { if (m.userData.piece) m.needsUpdate = true; }); }); }
    const on = !noShadow(); for (const o of propObjs.values()) o.traverse(c => { if (c.userData.fogHide) c.castShadow = on; });
  }
  function drawFog() {
    const src = ctx.fogCanvas(); if (!src || !src.width) { fog.visible = false; fogU.uFogOn.value = 0; shadowsForFog(); redraw(); return; }
    fog.visible = true;
    const w = Math.max(1, Math.round(src.width * crop.w)), h = Math.max(1, Math.round(src.height * crop.h));
    // A texture can't change size once uploaded, so a new size gets a new texture.
    if (!fogTex || fogCv.width !== w || fogCv.height !== h) {
      fogTex?.dispose(); fogCv = Object.assign(document.createElement('canvas'), { width: w, height: h });
      fogTex = new T.CanvasTexture(fogCv); fogTex.colorSpace = T.SRGBColorSpace; fog.material.map = fogTex; fog.material.needsUpdate = true;
      fogU.uFogTex.value = fogTex;
    }
    fogU.uFogOn.value = 1; fogU.uFogWD.value.set(W, D); shadowsForFog();
    const g = fogCv.getContext('2d'); g.clearRect(0, 0, w, h);
    g.drawImage(src, crop.x * src.width, crop.y * src.height, crop.w * src.width, crop.h * src.height, 0, 0, w, h);
    fogTex.needsUpdate = true; redraw();
  }
  // ---------------------------------------------------------------- models
  function loadModel(id) {
    const fig = id.startsWith('fig:'), m = fig || ctx.models().find(x => x.id === id); if (!m) return null;
    if (!models.has(id)) models.set(id, (async () => {
      if (fig) { const o = await readFigure(T, id, await ctx.figureUrl(id)); await smallerPictures(o); return o; }
      const url = await ctx.modelUrl(m); if (!url) throw new Error('No access to the model');
      const gltf = await loader.loadAsync(url);
      await smallerPictures(gltf.scene);
      gltf.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      return gltf.scene;
    })());
    return models.get(id);
  }
  // Models no piece on this board uses any more are dropped, with their pictures: a table that has
  // shown a few boards would otherwise fill the graphics card and slow everything down. (The files
  // stay on this device, so coming back is quick.)
  function dropUnused() {
    const used = new Set([...ctx.tokens().map(t => t.model_id || ctx.figure(t)?.id), ...ctx.props().map(p => p.model_id)]);
    for (const [id, p] of models) if (!used.has(id)) { models.delete(id); decks.delete(id); p.then(src => src.traverse(o => { o.geometry?.dispose(); [o.material].flat().forEach(freeMaterial); }), () => {}); }
  }
  // What a removed piece alone used. Its shapes and pictures belong to the model, which others may share.
  // (A little later, so the next board can go on using the same shaders instead of building them again.)
  function freePiece(o) {
    setTimeout(() => o.traverse(c => { const own = c.isSprite || !inModel(c, o); if (own && !c.isSprite) c.geometry?.dispose(); [c.material].flat().forEach(mt => own ? freeMaterial(mt) : mt?.dispose()); }), 5000);
  }
  const inModel = (c, top) => { for (; c && c !== top; c = c.parent) if (c.userData.model) return true; return false; };
  // The board's grid, drawn on the tops of scenery (decks, roofs, floors, treetops) so
  // squares can be counted up there too. Lines are in world space, lined up with the map's grid.
  const gridU = { uGridOn: { value: 0 }, uGridS: { value: 4 }, uGridO: { value: new T.Vector2() } };
  // Fog of war on scenery: each model reads the fog picture where it stands, so a big model (a ship,
  // a building) appears piece by piece as the fog over it clears. "hide" pieces are left out where
  // players' fog is solid; "shape" pieces stay as a dark outline in the fog. The DM sees everything,
  // shaded where players can't see.
  const fogU = { uFogOn: { value: 0 }, uFogTex: { value: new T.CanvasTexture(Object.assign(document.createElement('canvas'), { width: 1, height: 1 })) }, uFogWD: { value: new T.Vector2(1, 1) } };
  const FOG_VS = ['varying vec3 vGW;\nvarying vec3 vGN;\n', '#include <worldpos_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvGN = normalize(mat3(modelMatrix) * objectNormal);'];
  const fogAt = 'float fogA() { if (uFogOn < 0.5) return 0.0; vec2 fu = vec2(vGW.x / uFogWD.x + 0.5, 0.5 - vGW.z / uFogWD.y); if (fu.x < 0.0 || fu.x > 1.0 || fu.y < 0.0 || fu.y > 1.0) return 0.0; return texture2D(uFogTex, fu).a; }\n';
  const FOG_FS = 'uniform float uFogOn;\nuniform sampler2D uFogTex;\nuniform vec2 uFogWD;\n';
  // A piece that is hidden in fog casts no shadow for players while the board has fog, so its
  // shadow can't give it away.
  const noShadow = () => fogU.uFogOn.value > 0.5 && !ctx.dmView();
  // Each piece draws its own grid, lined up with its biggest flat top (a ship's deck, a roof, a
  // stage) and turning with it, so whole squares fill that top edge to edge. pu holds the piece's
  // grid: uLP its centre on the table, uLR its turn (cos, sin), uLO where its squares start and uLS
  // the square size, both in the piece's own frame.
  function patched(mt, grid, mode, pu) {
    if (!mt || !(mt.isMeshStandardMaterial || mt.isMeshLambertMaterial)) return mt;
    const key = (grid ? 'g' : '') + mode;
    let cache = pu.mats.get(mt); if (!cache) pu.mats.set(mt, cache = {});
    if (cache[key]) return cache[key];
    const g = mt.clone(); g.userData.piece = true;
    // On a board without fog the fog is left out altogether: a surface that may have holes (discard)
    // can't hide what is behind it before that is coloured in. shadowsForFog() builds them afresh.
    g.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, gridU, fogU, pu.u);
      sh.vertexShader = FOG_VS[0] + sh.vertexShader.replace('#include <worldpos_vertex>', FOG_VS[1]);
      sh.fragmentShader = 'uniform float uGridOn;\nuniform vec2 uLP;\nuniform vec2 uLR;\nuniform vec2 uLO;\nuniform vec2 uLS;\n' + FOG_FS + 'varying vec3 vGW;\nvarying vec3 vGN;\n' + fogAt + sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
        ${grid ? `if (uGridOn > 0.5 && normalize(vGN).y > 0.6) {
          vec2 d = vGW.xz - uLP, lc = vec2(d.x * uLR.x - d.y * uLR.y, d.x * uLR.y + d.y * uLR.x);
          vec2 gc = (lc - uLO) / uLS, gd = abs(fract(gc - 0.5) - 0.5) / max(1.5 * fwidth(gc), vec2(1e-4));
          gl_FragColor.rgb *= 1.0 - 0.72 * (1.0 - min(min(gd.x, gd.y), 1.0));
        }` : ''}
        ${!foggy ? '' : 'float fa = fogA();\n' + (mode === 'hide' ? 'if (fa > 0.9) discard;\n        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.043, 0.086, 0.125), fa * 0.6);' : 'gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.06, 0.11, 0.16), fa * 0.72);')}`);
    };
    g.customProgramCacheKey = () => 'piece-' + key + (foggy ? '-fog' : '');
    return (cache[key] = g);
  }
  // A copy of a model, scaled so its footprint is `across` world units wide, standing on y = 0.
  async function placeModel(id, across, see) {
    const p = loadModel(id); if (!p) return null;
    const src = await p.catch(e => { console.warn('3D model failed to load:', e.message); return null; }); if (!src || dead) return null;
    const obj = src.clone(true);
    const box = new T.Box3().setFromObject(obj), size = box.getSize(new T.Vector3()), mid = box.getCenter(new T.Vector3());
    const k = across / Math.max(size.x, size.z, 1e-6);
    const holder = new T.Group(); holder.userData.model = true; holder.userData.foot = [size.x * k, size.z * k]; obj.position.set(-mid.x, -box.min.y, -mid.z); holder.add(obj); holder.scale.setScalar(k);
    return finish(holder, see);
  }
  function finish(holder, see) {
    if (see < 1) holder.traverse(o => { if (o.isMesh) { o.material = (Array.isArray(o.material) ? o.material : [o.material]).map(mt => { const c = mt.clone(); c.transparent = true; c.opacity = see; return c; }); if (o.material.length === 1) o.material = o.material[0]; } });
    if (lean) holder.traverse(o => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(plainer) : plainer(o.material); });
    quicken(T, holder); return holder;
  }
  // A player's own figure (figure3d.js). A person is narrow, so it is sized by height, not by footprint.
  async function placeFigure(fig, across, see) {
    const src = await loadModel(fig.id).catch(e => { console.warn('Figure failed to load:', e.message); return null; }); if (!src || dead) return null;
    return finish(standFigure(T, src, across, fig.turn), see);
  }
  // The same surface without the costly shine.
  const plain = new WeakMap();
  function plainer(m) {
    if (!m?.isMeshStandardMaterial) return m; let p = plain.get(m); if (p) return p;
    p = new T.MeshLambertMaterial({ color: m.color, map: m.map, emissive: m.emissive, emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity, side: m.side, transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, vertexColors: m.vertexColors, flatShading: m.flatShading });
    p.name = m.name; plain.set(m, p); return p;
  }
  // The piece's biggest flat top: upward-facing faces grouped by height, the height with the most
  // area wins, and its outline (in the piece's own frame) sets the squares: as many whole squares as
  // fit across it, stretched or squeezed a little so they meet both edges.
  function deckGrid(m, cell) {
    m.updateMatrixWorld(true);
    const bins = new Map(), a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), ab = new T.Vector3(), ac = new T.Vector3();
    const box = new T.Box3().setFromObject(m), bin = Math.max(0.02, (box.max.y - box.min.y) / 200);
    m.traverse(o => {
      if (!o.isMesh || !o.geometry?.attributes?.position) return;
      const pos = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : pos.count;
      for (let i = 0; i + 2 < n; i += 3) {
        const [i0, i1, i2] = idx ? [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)] : [i, i + 1, i + 2];
        a.fromBufferAttribute(pos, i0).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(pos, i1).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(pos, i2).applyMatrix4(o.matrixWorld);
        ab.subVectors(b, a); ac.subVectors(c, a); ab.cross(ac); const area2 = ab.length(); if (area2 < 1e-9) continue;
        if (Math.abs(ab.y) / area2 < 0.95) continue; // flat enough to stand on
        const k = Math.round((a.y + b.y + c.y) / 3 / bin);
        let e = bins.get(k); if (!e) bins.set(k, e = { area: 0, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity });
        e.area += area2 / 2;
        for (const v of [a, b, c]) { e.x0 = Math.min(e.x0, v.x); e.x1 = Math.max(e.x1, v.x); e.z0 = Math.min(e.z0, v.z); e.z1 = Math.max(e.z1, v.z); }
      }
    });
    let best = null, bk = 0;
    for (const [k, e] of bins) { const near = (bins.get(k - 1)?.area || 0) + (bins.get(k + 1)?.area || 0); if (!best || e.area + near > best.score) { best = { score: e.area + near }; bk = k; } }
    const r = { x0: box.min.x, x1: box.max.x, z0: box.min.z, z1: box.max.z };
    if (best) { r.x0 = r.z0 = Infinity; r.x1 = r.z1 = -Infinity; for (const k of [bk - 1, bk, bk + 1]) { const e = bins.get(k); if (!e) continue; r.x0 = Math.min(r.x0, e.x0); r.x1 = Math.max(r.x1, e.x1); r.z0 = Math.min(r.z0, e.z0); r.z1 = Math.max(r.z1, e.z1); } }
    const fit = (lo, hi) => { const w = hi - lo, n = Math.max(1, Math.round(w / cell)), sz = Math.abs(w / n - cell) <= cell * 0.25 ? w / n : cell; return [(lo + hi) / 2 - n * sz / 2, sz]; };
    const [ox, sx] = fit(r.x0, r.x1), [oz, sz] = fit(r.z0, r.z1);
    return { ox, oz, sx, sz };
  }
  // Going through every face is slow, so each model's answer is remembered for its size.
  const decks = new Map();
  function deckOf(id, m, across) {
    const key = across.toFixed(4) + '|' + cellW.toFixed(4); let by = decks.get(id); if (!by) decks.set(id, by = new Map());
    if (!by.has(key)) by.set(key, deckGrid(m, cellW)); return by.get(key);
  }
  function label(text, color = '#f6ecd3') {
    const cv = Object.assign(document.createElement('canvas'), { width: 256, height: 64 }), g = cv.getContext('2d');
    g.font = '700 30px "Alegreya Sans", sans-serif'; const w = Math.min(248, g.measureText(text).width + 24);
    g.fillStyle = 'rgba(11,22,32,.8)'; g.beginPath(); g.roundRect((256 - w) / 2, 10, w, 44, 12); g.fill();
    g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 33, 236);
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
    const s = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, transparent: true })); s.renderOrder = 5; return s;
  }
  // A place's name on its own, floating above the spot (no token). The picture is as wide as the
  // name, so a long one stays readable and clicks land only on the label itself.
  function nameTag(t, across, see) {
    const text = t.label + (t.hidden ? ' (hidden)' : ''), cv = document.createElement('canvas'), g = cv.getContext('2d'), font = '700 60px "Alegreya Sans", sans-serif';
    g.font = font; const w = cv.width = Math.min(1400, Math.ceil(g.measureText(text).width) + 52), h = cv.height = 92;
    g.font = font; g.fillStyle = 'rgba(11,22,32,.82)'; g.beginPath(); g.roundRect(0, 0, w, h, 26); g.fill();
    g.fillStyle = '#f6ecd3'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 3, w - 40);
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
    const s = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, transparent: true, opacity: see < 1 ? 0.65 : 1 })), k = across * 0.4 / h;
    s.renderOrder = 5; s.scale.set(w * k, h * k, 1); s.position.y = across * 1.1; return s;
  }
  function standee(t, across, see) {
    const cv = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), g = cv.getContext('2d');
    g.fillStyle = t.color; g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.fill();
    g.lineWidth = 6; g.strokeStyle = '#f6ecd3'; g.stroke();
    g.fillStyle = '#fff'; g.font = '700 44px Cinzel, Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ctx.initials(t.label), 64, 68);
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
    const s = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, opacity: see })); s.scale.setScalar(across); s.position.y = across * 0.62; return s;
  }

  // ---------------------------------------------------------------- tokens and scenery
  async function syncPieces() {
    const sel = ctx.selectedProp(), cast = []; // cast: all that decides where the shadows fall
    // A piece being dragged stays in hand, also when a fresh list brings its old place.
    const held = drag?.at && heldItem(); if (held) Object.assign(held, drag.at);
    // tokens
    const toks = ctx.tokens(), seen = new Set();
    // A piece that arrives before its model does is drawn plain, and once more when the model is there.
    const have = new Set(ctx.models().map(x => x.id)), known = id => !id || have.has(id);
    for (const t of toks) {
      seen.add(t.id);
      const only = ctx.labelOnly(t), fig = t.model_id ? null : ctx.figure(t), sig = [t.model_id || fig?.id, known(t.model_id), fig?.turn, t.size, t.color, t.label, t.hidden, only, cellW].join('|');
      let o = tokObjs.get(t.id);
      if (!o || o.userData.sig !== sig) {
        if (o) { tokensG.remove(o); freePiece(o); }
        o = new T.Group(); o.userData = { kind: 'token', id: t.id, sig, only }; tokObjs.set(t.id, o); tokensG.add(o);
        const across = Math.max(0.6, t.size * cellW), see = t.hidden ? 0.45 : 1;
        if (only) o.add(nameTag(t, across, see)); else {
        const base = new T.Mesh(new T.CylinderGeometry(across * 0.46, across * 0.5, Math.max(0.15, across * 0.06), 32), new T.MeshStandardMaterial({ color: t.color, transparent: see < 1, opacity: see }));
        base.position.y = Math.max(0.15, across * 0.06) / 2; base.castShadow = true; o.add(base);
        const tag = label(t.label + (t.hidden ? ' (hidden)' : '')); tag.scale.set(across * 2.2, across * 0.55, 1); o.add(tag);
        if (t.model_id || fig) (fig ? placeFigure(fig, across, see) : placeModel(t.model_id, across * 0.9, see)).then(m => { if (m && tokObjs.get(t.id) === o) { o.add(m); const h = new T.Box3().setFromObject(m).getSize(new T.Vector3()).y; tag.position.y = h + across * 0.4; arrived(); } else if (!m && tokObjs.get(t.id) === o) { o.add(standee(t, across, see)); tag.position.y = across * 1.45; redraw(); } });
        else { o.add(standee(t, across, see)); tag.position.y = across * 1.45; }
        }
      }
      o.userData.turn = -(t.turn || 0) * Math.PI / 180; if (!sea) o.rotation.y = o.userData.turn; // (a ship's deck turns too: sea3d.js adds the two)
      if (sea) { const [x, z] = toWorld(t.x, t.y); o.position.x = x; o.position.z = z; } // (elsewhere it is put in place below, once the scenery is)
      o.visible = inCrop(t); cast.push(sig, o.visible, t.turn);
    }
    for (const [id, o] of tokObjs) if (!seen.has(id)) { tokensG.remove(o); tokObjs.delete(id); freePiece(o); }
    applyLit();
    // scenery
    const props = ctx.props(), seenP = new Set();
    for (const p of props) {
      seenP.add(p.id);
      const link = ctx.linkLabel?.(p) || '', sig = [p.model_id, known(p.model_id), p.size, p.hidden, p.grid !== false, p.fog_mode, link, cellW].join('|');
      let o = propObjs.get(p.id);
      if (!o || o.userData.sig !== sig) {
        if (o) { propsG.remove(o); freePiece(o); }
        o = new T.Group(); o.userData = { kind: 'prop', id: p.id, sig, grid: p.grid !== false }; propObjs.set(p.id, o); propsG.add(o);
        const across = Math.max(0.2, p.size * cellW);
        // A clickable footprint so the DM can grab it before (or without) the model.
        const pad = new T.Mesh(new T.CylinderGeometry(across / 2, across / 2, 0.08, 40), new T.MeshBasicMaterial({ color: 0xe0b24f, transparent: true, opacity: 0, depthWrite: false }));
        pad.position.y = 0.06; pad.userData.pad = true; o.add(pad);
        if (link) { const tg = label('🚪 ' + link, '#ffe7a6'); tg.position.y = across * 0.9 + cellW; tg.scale.set(cellW * 4, cellW, 1); tg.userData.linkTag = true; o.add(tg); }
        const mode = p.fog_mode === 'shape' ? 'shape' : 'hide', grid = p.grid !== false;
        const pu = o.userData.pu = { mats: new WeakMap(), u: { uLP: { value: new T.Vector2() }, uLR: { value: new T.Vector2(1, 0) }, uLO: { value: new T.Vector2() }, uLS: { value: new T.Vector2(cellW, cellW) } } };
        const fix = mt => patched(mt, grid, mode, pu);
        placeModel(p.model_id, across, p.hidden ? 0.45 : 1).then(m => { if (m && propObjs.get(p.id) === o) { m.userData.body = true;
          const dg = o.userData.deck = deckOf(p.model_id, m, across); pu.u.uLO.value.set(dg.ox, dg.oz); pu.u.uLS.value.set(dg.sx, dg.sz);
          m.traverse(c => { if (c.isMesh) { c.material = Array.isArray(c.material) ? c.material.map(fix) : fix(c.material); if (mode === 'hide') { c.userData.fogHide = true; c.castShadow = !noShadow(); } } }); findDials(o, m); findDoors(o, m); o.add(m); if (o.userData.solid) syncPieces(); arrived(); } });
      }
      o.userData.solid = !!p.solid; putProp(o, p); turnDials(o, p); moveDoors(o, p); cast.push(sig, p.x, p.y, p.turn, p.lift);
      const pad = o.children.find(c => c.userData.pad); if (pad) { pad.visible = sel === p.id; pad.material.opacity = 0.45; } // (clicks find it even when it isn't drawn)
    }
    for (const [id, o] of propObjs) if (!seenP.has(id)) { propsG.remove(o); propObjs.delete(id); freePiece(o); }
    dropUnused(); hints();
    // Scenery is in place now, so set how high each token stands.
    if (sea) sea.placed(); // (ships and whoever is aboard ride the water)
    else for (const t of toks) { const o = tokObjs.get(t.id); if (o) putToken(o, t); }
    const key = cast.join('|'); if (sea || key !== castKey) { castKey = key; redraw(); } else look();
  }
  let castKey = '';
  // ---------------------------------------------------------------- parts that turn
  // A model's node named 'dial<n>_<places>_<what it is>' turns about its own middle, one place at a time,
  // like a ring in a stone frame. How far each has been turned is the piece's `dials`, the same for everyone.
  const spinning = new Set(); let spunT = 0;
  function findDials(o, m) {
    const found = []; m.traverse(c => { const n = /^dial(\d)_(\d+)_(\w+)$/.exec(c.name); if (n) { c.userData = { ...c.userData, dial: +n[1] }; found[+n[1]] = { node: c, step: Math.PI * 2 / Math.max(2, +n[2]), name: n[3].replace(/_/g, ' '), at: 0, goal: 0, slow: 170, put: v => { c.rotation.z = v; } }; } });
    if (!found.length) return; o.userData.dials = found; const p = ctx.props().find(x => x.id === o.userData.id); if (p) turnDials(o, p, true); hints();
  }
  function turnDials(o, p, now = false) {
    for (const [n, d] of (o.userData.dials || []).entries()) {
      if (!d) continue; const goal = -(p.dials?.[n - 1] || 0) * d.step; if (goal === d.goal && !now) continue;
      moveTo(d, goal, now);
    }
  }
  // A door is a model with nodes named 'door<n>_<swing|slide|rise|sink>_<how far>': swing in degrees, the others
  // in centimeters, 'm' in front of the number for the other way. Whether it is open is the piece's `is_open`.
  function findDoors(o, m) {
    const found = []; m.traverse(c => { const n = /^door\d_(swing|slide|rise|sink)_(m?)(\d+)$/.exec(c.name); if (!n) return;
      const [, how, minus, much] = n, far = (minus ? -1 : 1) * much, axis = how === 'slide' ? 'x' : 'y', rest = how === 'swing' ? c.rotation.y : c.position[axis];
      const put = how === 'swing' ? v => { c.rotation.y = rest + v * far * Math.PI / 180; } : v => { c.position[axis] = rest + v * far / (how === 'sink' ? -100 : 100); if (how === 'sink') c.visible = v < 0.99; }; // (a sunken door is gone, not seen under the table)
      found.push({ node: c, at: 0, goal: 0, put }); });
    if (!found.length) return; o.userData.doors = found; const p = ctx.props().find(x => x.id === o.userData.id); if (p) moveDoors(o, p, true);
  }
  function moveDoors(o, p, now = false) { for (const d of o.userData.doors || []) { const goal = p.is_open ? 1 : 0; if (goal !== d.goal || now) moveTo(d, goal, now); } }
  // Brings a ring or a door leaf to its new place, a little at a time.
  function moveTo(d, goal, now) {
    d.goal = goal; if (now || calm.matches) { d.at = goal; d.put(goal); spinning.delete(d); redraw(); } else { if (!spinning.size) spunT = performance.now(); spinning.add(d); look(); }
  }
  function spinOn(now) {
    const dt = now - spunT; spunT = now;
    for (const d of spinning) { const left = d.goal - d.at; d.at += left * (1 - Math.exp(-dt / (d.slow || 320))); if (Math.abs(left) < 0.004) { d.at = d.goal; spinning.delete(d); } d.put(d.at); }
    if (spinning.size) look(); else redraw(); // (the shadows once, at the end)
  }
  const anyDials = () => ctx.canTurnDials?.() && [...propObjs.values()].some(o => o.userData.dials);
  const hintEl = ui.querySelector('.v3d-hint'), hint0 = hintEl.textContent;
  function hints() {
    const here = [...propObjs.values()].some(o => o.userData.dials); if (here !== dialsHere) { dialsHere = here; if (homeAt && camera.position.distanceTo(homeAt) < 0.01) home(); } // (unless this person already moved their view)
    hintEl.textContent = (anyDials() ? 'Click a ring to turn it, Shift-click to turn it back · ' : '') + hint0;
  }
  const inCrop = t => t.x >= crop.x - 1e-6 && t.x <= crop.x + crop.w + 1e-6 && t.y >= crop.y - 1e-6 && t.y <= crop.y + crop.h + 1e-6;
  function putProp(o, p) {
    const [x, z] = toWorld(p.x, p.y);
    o.position.set(x, (land && !sea ? land.stand(x, z, p.size * cellW * 0.35) : 0) + p.lift * cellW, z); o.rotation.y = -p.turn * Math.PI / 180;
    if (o.userData.pu) { o.userData.pu.u.uLP.value.set(x, z); o.userData.pu.u.uLR.value.set(Math.cos(o.rotation.y), Math.sin(o.rotation.y)); }
  }
  function putToken(o, t) { const [x, z] = toWorld(t.x, t.y); slide(o, x, standY(x, z, Math.max(0.6, t.size * cellW) * 0.35), z); }

  // ---------------------------------------------------------------- pieces on the move
  // Tokens hop from square to square and other people's moves arrive a few times a second, so a token
  // slides to its new place instead of jumping there.
  const sliding = new Set(), calm = matchMedia('(prefers-reduced-motion: reduce)'); let slidT = 0;
  function slide(o, x, y, z) {
    const p = o.position, u = o.userData, d = Math.hypot(p.x - x, p.y - y, p.z - z);
    if (!u.placed || calm.matches || d < 1e-3) { if (d > 1e-3) redraw(); p.set(x, y, z); u.placed = true; if (sliding.delete(o)) settle(o); return; }
    u.goal = { x, y, z }; if (!sliding.size) slidT = performance.now(); if (!sliding.has(o)) { sliding.add(o); raise(o); } look();
  }
  function slideOn(now) {
    const k = 1 - Math.exp(-(now - slidT) / 65); slidT = now;
    for (const o of sliding) {
      if (tokObjs.get(o.userData.id) !== o) { sliding.delete(o); continue; }
      const p = o.position, g = o.userData.goal; p.x += (g.x - p.x) * k; p.y += (g.y - p.y) * k; p.z += (g.z - p.z) * k;
      if (Math.hypot(p.x - g.x, p.y - g.y, p.z - g.z) < 0.01) { p.set(g.x, g.y, g.z); sliding.delete(o); settle(o); }
    }
    look();
  }
  // All shadows on the board are drawn together, which takes as long as the picture itself. So a piece
  // on the move gives up its shadow for a soft dark spot under it, and the shadows are drawn once more
  // when it is put down.
  let spotTex = null;
  function raise(o) {
    const u = o.userData; if (u.aloft || sea) return; u.aloft = []; o.traverse(c => { if (c.castShadow) { u.aloft.push(c); c.castShadow = false; } });
    if (!spotTex) { const cv = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), g = cv.getContext('2d'), f = g.createRadialGradient(32, 32, 8, 32, 32, 32); f.addColorStop(0, 'rgba(0,0,0,.6)'); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); spotTex = new T.CanvasTexture(cv); }
    const foot = o.children.find(c => c.userData.foot)?.userData.foot || [cellW, cellW], s = new T.Mesh(new T.PlaneGeometry(foot[0] * 1.3, foot[1] * 1.3), new T.MeshBasicMaterial({ map: spotTex, transparent: true, depthWrite: false }));
    s.rotation.x = -Math.PI / 2; s.position.y = cellW * 0.03; s.raycast = () => {}; o.add(s); u.spot = s; redraw();
  }
  function settle(o) {
    const u = o.userData; if (!u.aloft || (drag?.moved && drag.id === u.id)) return;
    for (const c of u.aloft) c.castShadow = !c.userData.fogHide || !noShadow(); u.aloft = null;
    o.remove(u.spot); u.spot.geometry.dispose(); u.spot.material.dispose(); u.spot = null; redraw();
  }
  // One piece moved: only what that changes is worked out again.
  function moved(kind, item) {
    const o = (kind === 'token' ? tokObjs : propObjs).get(item.id); if (sea || !o) { syncPieces(); return; }
    if (kind === 'token') { o.visible = inCrop(item); putToken(o, item); }
    else { putProp(o, item); if (item.solid) for (const t of ctx.tokens()) { const k = tokObjs.get(t.id); if (k) putToken(k, t); } }
    look();
  }

  // ---------------------------------------------------------------- solid scenery
  // Tokens stand on top of solid scenery, like a ship's deck. Each token looks straight down at a
  // few spots across its base and takes the middle height, so a mast or rail under one edge of the
  // base doesn't lift it up; only surfaces that face upwards count.
  const down = new T.Raycaster(), dn = new T.Vector3(0, -1, 0), from = new T.Vector3(), nrm = new T.Vector3();
  const solidBodies = () => { const out = []; for (const o of propObjs.values()) if (o.userData.solid) for (const c of o.children) if (c.userData.body) out.push(c); return out; };
  function topAt(x, z, bodies) {
    const low = land ? land.at(x, z) : 0;
    from.set(x, 500, z); down.set(from, dn);
    for (const h of down.intersectObjects(bodies, true)) {
      if (!h.face) continue;
      nrm.copy(h.face.normal).transformDirection(h.object.matrixWorld);
      if (nrm.y > 0.5) return Math.max(low, h.point.y);
    }
    return low;
  }
  // Looking down through a detailed model is slow, and most tokens stand still, so each spot's height
  // is remembered until any solid scenery is added, removed, moved, turned, resized or lifted.
  // Scenery that isn't under the spot at all is skipped.
  const heights = new Map(); let solidKey = '', solids = [];
  function solidsNow() {
    const bodies = solidBodies(), key = bodies.map(b => { const o = b.parent; return [b.uuid, o.position.x, o.position.y, o.position.z, o.rotation.y].join(); }).join('|');
    if (key !== solidKey) {
      solidKey = key; heights.clear(); propsG.updateMatrixWorld(true);
      solids = bodies.map(body => ({ body, box: new T.Box3().setFromObject(body) }));
    }
    return solids;
  }
  function standY(x, z, r) {
    const low = land && !sea ? land.stand(x, z, r) : 0, all = solidsNow(); if (!all.length) return low;
    const bodies = all.filter(({ box: b }) => x + r >= b.min.x && x - r <= b.max.x && z + r >= b.min.z && z - r <= b.max.z).map(s => s.body);
    if (!bodies.length) return low;
    const spot = x.toFixed(3) + ',' + z.toFixed(3) + ',' + r.toFixed(3);
    if (heights.has(spot)) return heights.get(spot);
    if (heights.size > 4000) heights.clear();
    const y = lookDown(x, z, r, bodies); heights.set(spot, y); return y;
  }
  function lookDown(x, z, r, bodies) {
    const ys = [topAt(x, z, bodies)];
    for (let i = 0; i < 8; i++) ys.push(topAt(x + Math.cos(i * Math.PI / 4) * r, z + Math.sin(i * Math.PI / 4) * r, bodies));
    ys.sort((a, b) => a - b); return ys[4];
  }

  // ---------------------------------------------------------------- dragging pieces
  // Only the DM handles scenery, so for players it never gets in the way of their token.
  const ray = new T.Raycaster(), plane = new T.Plane(new T.Vector3(0, 1, 0), 0), v2 = new T.Vector2(), hit = new T.Vector3();
  const pointer = e => { const r = renderer.domElement.getBoundingClientRect(); v2.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(v2, camera); };
  const owner = o => { while (o && !o.userData?.kind) o = o.parent; return o; };
  let drag = null;
  const itemOf = h => { const u = owner(h.object).userData; return (u.kind === 'token' ? ctx.tokens() : ctx.props()).find(x => x.id === u.id); };
  // A mast or rail that can't be moved doesn't get in the way of the token just behind it.
  // A floating label is drawn over everything, so the DM's click takes the label that shows there.
  function past(hits) {
    const tag = hits.find(x => owner(x.object).userData.only); if (tag) return tag;
    const h = hits[0]; if (!h || owner(h.object).userData.kind !== 'prop' || !itemOf(h)?.locked) return h;
    return hits.find(x => owner(x.object).userData.kind === 'token' && x.distance < h.distance + cellW * 3) || h;
  }
  // The DM's Reveal / Hide tools paint fog where the pointer meets the board or a piece of scenery
  // (the deck of a ship, not the ground under it).
  const bodies = () => { const out = []; for (const o of propObjs.values()) if (o.visible) for (const c of o.children) if (c.userData.body) out.push(c); return out; };
  function surfaceAt(e) {
    pointer(e);
    const top = ray.intersectObjects(bodies(), true)[0];
    if (top) hit.copy(top.point); else if (!floor(hit)) return null;
    if (Math.abs(hit.x) > W / 2 + 1e-6 || Math.abs(hit.z) > D / 2 + 1e-6) return null;
    const [x, y] = toMap(hit.x, hit.z); return { x, y };
  }
  // What a click can take hold of. Players can't move scenery or place names, so those never get in
  // the way of their own token.
  function handles() {
    const dm = ctx.canEditProps();
    return ray.intersectObjects(dm ? [tokensG, propsG] : [tokensG], true).filter(h => { const o = owner(h.object); return o?.visible && (dm || !o.userData.only || ctx.canMoveToken(itemOf(h))); });
  }
  // The turning part under a spot of the screen, unless something stands in front of it.
  function dialAt(e) {
    if (!anyDials()) return null; pointer(e);
    const h = ray.intersectObjects([tokensG, propsG], true).find(x => !x.object.userData.pad && !x.object.isSprite && owner(x.object)?.visible); if (!h) return null;
    const o = owner(h.object); let c = h.object; while (c && c !== o && !c.userData.dial) c = c.parent;
    const n = c && c !== o && c.userData.dial; return n ? { id: o.userData.id, n, name: o.userData.dials[n].name } : null;
  }
  // A click turns a part (Shift: back). On a piece the DM can still move, a click takes hold of the piece
  // instead, so there it turns from the right-click menu.
  let press = null, hoverT = 0;
  const clicks = d => d && !(ctx.canEditProps() && !ctx.props().find(p => p.id === d.id)?.locked);
  // ✏️ Draw: dragging draws on the map, instead of turning the camera or moving a piece.
  // (Before the other listeners, because it keeps the press from them.)
  renderer.domElement.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.ctrlKey || !ctx.drawTool?.()) return;
    controls.enabled = false; renderer.domElement.setPointerCapture(e.pointerId); ctx.drawDown(e); e.stopImmediatePropagation(); e.preventDefault();
    const free = u => { if (u.pointerId !== e.pointerId) return; controls.enabled = true; for (const k of ['pointerup', 'pointercancel']) renderer.domElement.removeEventListener(k, free); };
    for (const k of ['pointerup', 'pointercancel']) renderer.domElement.addEventListener(k, free);
  }, { capture: true });
  renderer.domElement.addEventListener('pointerdown', e => {
    press = null; if (e.button !== 0 || e.ctrlKey || !e.isPrimary || ctx.fogTool?.()) return;
    const d = dialAt(e); if (clicks(d)) press = { ...d, x: e.clientX, y: e.clientY, at: Date.now() };
  }, { capture: true });
  renderer.domElement.addEventListener('pointerup', e => {
    const p = press; press = null; if (!p || !e.isPrimary || Date.now() - p.at > 500 || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) return;
    ctx.turnDial(p.id, p.n, e.shiftKey ? -1 : 1);
  });
  renderer.domElement.addEventListener('pointermove', e => {
    if (e.buttons || e.pointerType === 'touch' || Date.now() - hoverT < 90) return; hoverT = Date.now();
    const c = clicks(dialAt(e)) ? 'pointer' : ''; if (renderer.domElement.style.cursor !== c) renderer.domElement.style.cursor = c;
  });
  let painting = null;
  renderer.domElement.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.ctrlKey || !ctx.fogTool?.() || !ground.visible) return;
    const at = surfaceAt(e); if (!at) return;
    controls.enabled = false; renderer.domElement.setPointerCapture(e.pointerId);
    painting = true; ctx.fogStart(at); e.stopPropagation(); e.preventDefault();
  }, { capture: true });
  renderer.domElement.addEventListener('pointermove', e => {
    if (ctx.fogTool?.() === 'brush') { const at = surfaceAt(e); brushRing(at); }
    if (!painting) return; const at = surfaceAt(e); if (at) ctx.fogMove(at);
  });
  const paintEnd = () => { if (!painting) return; painting = null; controls.enabled = true; ctx.fogEnd(); };
  renderer.domElement.addEventListener('pointerup', paintEnd); renderer.domElement.addEventListener('pointercancel', paintEnd);
  renderer.domElement.addEventListener('pointerleave', () => brushRing(null));
  // The brush's outline on the board, sized like the 2D one.
  const ringPts = []; for (let i = 0; i < 64; i++) { const a = i / 64 * Math.PI * 2, b = (i + 1) / 64 * Math.PI * 2; ringPts.push(Math.cos(a), 0, Math.sin(a), Math.cos(b), 0, Math.sin(b)); }
  const ringGeo = new T.BufferGeometry(); ringGeo.setAttribute('position', new T.Float32BufferAttribute(ringPts, 3));
  const ring = new T.LineSegments(ringGeo, new T.LineBasicMaterial({ color: 0xffe7a6, transparent: true, opacity: 0.95, depthTest: false }));
  ring.renderOrder = 5; ring.visible = false; scene.add(ring);
  function brushRing(at) {
    const r = at && ctx.fogTool?.() === 'brush' ? ctx.brushRadius() : 0;
    if (!r) { if (ring.visible) { ring.visible = false; look(); } return; }
    const [x, z] = toWorld(at.x, at.y), k = r * Math.sqrt(W * D / (crop.w * crop.h));
    ring.position.set(x, hit.y + 0.08, z); ring.scale.setScalar(Math.max(0.05, k)); ring.visible = true; look();
  }
  renderer.domElement.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.ctrlKey) return;
    if (painting) return;
    pointer(e);
    const hits = handles();
    let h = hits[0]; if (!h) { if (ctx.canEditProps()) ctx.selectProp(null); return; }
    h = past(hits);
    const o = owner(h.object), k = o.userData.kind, item = itemOf(h);
    if (!item) return;
    if (k === 'token' && !ctx.canMoveToken(item)) return;
    if (k === 'prop' && (!ctx.canEditProps() || item.locked)) return;
    if (k === 'prop') ctx.selectProp(item.id, 'held'); // (its list opens on letting go: opening now would shift the view under the pointer)
    controls.enabled = false; renderer.domElement.setPointerCapture(e.pointerId);
    // grip: from where the piece stands to the spot that was taken hold of. That spot stays under the pointer.
    const base = o.getWorldPosition(new T.Vector3()); if (k === 'prop') base.y = sea ? 0 : base.y - item.lift * cellW;
    drag = { k, id: item.id, item, moved: false, x0: e.clientX, y0: e.clientY, grip: h.point.clone().sub(base), next: null, at: null };
    e.stopPropagation();
  }, { capture: true });
  // The list can be fetched afresh during a drag, so the piece is looked up by its id.
  const heldItem = () => (drag.k === 'token' ? ctx.tokens() : ctx.props()).find(x => x.id === drag.id);
  // Some mice and trackpads report more often than the screen is drawn: only the last spot before each
  // picture counts.
  renderer.domElement.addEventListener('pointermove', e => {
    if (!drag || (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 4)) return;
    drag.next = { clientX: e.clientX, clientY: e.clientY };
  });
  function dragOn() {
    const e = drag.next; drag.next = null; if (!e) return; const item = heldItem(); if (!item) return;
    if (!drag.moved) { drag.moved = true; const o = (drag.k === 'token' ? tokObjs : propObjs).get(drag.id); if (o) raise(o); }
    drag.item = item; pointer(e); ray.ray.origin.sub(drag.grip);
    // Tokens go on top of solid scenery: the first surface that can be stood on,
    // past a mast or rail, or else the wall that was pointed at.
    const onGround = floor(hit), far = onGround ? hit.distanceTo(ray.ray.origin) : Infinity;
    const met = drag.k === 'token' ? ray.intersectObjects(solidBodies(), true).filter(h => h.distance < far && h.face) : [], onTop = met.find(h => nrm.copy(h.face.normal).transformDirection(h.object.matrixWorld).y > 0.5) || met[0];
    if (onTop) hit.copy(onTop.point); else if (!onGround) return;
    const deck = onTop && gridU.uGridOn.value > 0.5 && onDeck(owner(onTop.object), hit, item.size);
    const [x, y] = toMap(hit.x, hit.z);
    if (drag.k === 'token') ctx.dragToken(item, x, y, !!deck); else Object.assign(item, ctx.snapProp ? ctx.snapProp(item, x, y) : { x, y });
    drag.at = { x: item.x, y: item.y }; if (!sea || drag.k === 'prop') moved(drag.k, item);
  }
  // A token over a piece's top snaps to that piece's own squares (moves `at` in place).
  function onDeck(o, at, size) {
    const g = o?.userData.deck, pu = o?.userData.pu; if (!g || !pu || o.userData.grid === false) return false;
    const th = o.rotation.y, cs = Math.cos(th), sn = Math.sin(th), dx = at.x - o.position.x, dz = at.z - o.position.z;
    let lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
    const odd = Math.round(size || 1) % 2 === 1, f = (l, o0, s) => odd ? o0 + (Math.floor((l - o0) / s) + 0.5) * s : o0 + Math.round((l - o0) / s) * s;
    lx = f(lx, g.ox, g.sx); lz = f(lz, g.oz, g.sz);
    at.x = o.position.x + lx * cs + lz * sn; at.z = o.position.z - lx * sn + lz * cs;
    return true;
  }
  const up = () => {
    if (!drag) return; dragOn(); const d = drag; drag = null; controls.enabled = true;
    if (d.k === 'token') { if (d.moved) ctx.dropToken(d.item); else ctx.clickToken(d.item); }
    else { if (d.moved) ctx.dropProp(d.item); ctx.selectProp(d.id, d.moved ? 'dropped' : ''); }
    const o = d.moved && (d.k === 'token' ? tokObjs : propObjs).get(d.id); if (o && !sliding.has(o)) settle(o);
  };
  renderer.domElement.addEventListener('pointerup', up);
  renderer.domElement.addEventListener('pointercancel', up);

  // ---------------------------------------------------------------- right-click
  // What is under a spot of the screen: a token or scenery piece, or else the spot on the map.
  function pick(cx, cy) {
    pointer({ clientX: cx, clientY: cy });
    const dial = dialAt({ clientX: cx, clientY: cy }), hits = handles();
    const o = hits.length && owner(past(hits).object);
    let at = null;
    if (sea && ray.ray.intersectPlane(plane, hit)) { const [x, y] = toMap(Math.max(-W / 2, Math.min(W / 2, hit.x)), Math.max(-D / 2, Math.min(D / 2, hit.z))); at = { x, y }; } // (far out counts as the edge)
    else if (ground.visible && floor(hit) && Math.abs(hit.x) <= W / 2 && Math.abs(hit.z) <= D / 2) { const [x, y] = toMap(hit.x, hit.z); at = { x, y }; }
    if (o) return { kind: o.userData.kind, id: o.userData.id, at, dial, door: !!o.userData.doors };
    return at || dial ? { kind: 'map', at, dial } : null;
  }
  // Where this person's pointer is, for the key that turns the piece under it.
  let over = null;
  renderer.domElement.addEventListener('pointermove', e => { over = { x: e.clientX, y: e.clientY }; });
  renderer.domElement.addEventListener('pointerleave', () => { over = null; });
  // A right-click that doesn't move opens the menu; a right-drag still pans the camera.
  let rdown = null;
  renderer.domElement.addEventListener('pointerdown', e => { rdown = e.button === 2 || (e.button === 0 && e.ctrlKey) ? { x: e.clientX, y: e.clientY } : null; });
  renderer.domElement.addEventListener('pointerup', e => {
    const d = rdown; rdown = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return;
    ctx.contextMenu?.(e.clientX, e.clientY, pick(e.clientX, e.clientY));
  });

  // A double-click on linked scenery follows the link (the tabletop decides who may).
  let followed = 0;
  const follow = (cx, cy) => { const t = pick(cx, cy); if (t?.kind !== 'prop' || Date.now() - followed < 800) return; followed = Date.now(); ctx.followLink?.(t.id); };
  renderer.domElement.addEventListener('dblclick', e => follow(e.clientX, e.clientY));

  // Touch screens: press and hold opens the menu, a double tap follows a link. (One finger turns the
  // camera and two fingers zoom and pan, from the camera controls.)
  let hold = null, fingers = 0, tap = null;
  renderer.domElement.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    fingers++; clearTimeout(hold?.t); hold = null;
    if (fingers > 1) return;
    hold = { x: e.clientX, y: e.clientY, moved: false, t: setTimeout(() => {
      const h = hold; if (!h || h.moved) return; h.fired = true;
      if (drag) { drag = null; controls.enabled = true; syncPieces(); } // the menu, not a tap on the piece
      navigator.vibrate?.(12);
      ctx.contextMenu?.(h.x + 6, h.y + 6, pick(h.x, h.y));
    }, 550) };
  }, { capture: true });
  renderer.domElement.addEventListener('pointermove', e => { if (e.pointerType === 'touch' && hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) { hold.moved = true; clearTimeout(hold.t); } });
  const lift = e => {
    if (e.pointerType !== 'touch') return;
    fingers = Math.max(0, fingers - 1); const h = hold; hold = null; if (!h) return; clearTimeout(h.t);
    if (e.type !== 'pointerup' || h.moved || h.fired) { tap = null; return; }
    if (tap && Date.now() - tap.at < 350 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 30) { tap = null; follow(e.clientX, e.clientY); }
    else tap = { x: e.clientX, y: e.clientY, at: Date.now() };
  };
  renderer.domElement.addEventListener('pointerup', lift); renderer.domElement.addEventListener('pointercancel', lift);

  // ---------------------------------------------------------------- pings
  const pings = [];
  function ping(x, y, color = '#b7791f', name = '') {
    if (!ctx.board()) return;
    const [wx, wz] = toWorld(x, y), g = new T.Group();
    const ring = new T.Mesh(new T.CylinderGeometry(1, 1, 0.25, 48, 1, true), new T.MeshBasicMaterial({ color, transparent: true, side: T.DoubleSide, depthTest: false }));
    ring.renderOrder = 6; g.add(ring);
    if (name) { const tg = label(name, '#ffffff'); tg.position.y = cellW * 1.4; tg.scale.set(cellW * 2.4, cellW * 0.6, 1); g.add(tg); }
    g.position.set(wx, (land ? land.at(wx, wz) : 0) + 0.2, wz); scene.add(g); pings.push({ g, ring, t0: performance.now() }); look();
  }
  function stepPings(now) {
    for (let i = pings.length - 1; i >= 0; i--) {
      const p = pings[i], age = now - p.t0;
      if (age > 2600) { scene.remove(p.g); p.g.traverse(o => { o.geometry?.dispose?.(); o.material?.map?.dispose?.(); o.material?.dispose?.(); }); pings.splice(i, 1); continue; }
      const k = (age % 1200) / 1200; p.ring.scale.set(cellW * (0.4 + k * 1.4), 1, cellW * (0.4 + k * 1.4)); p.ring.material.opacity = 1 - k;
    }
    if (pings.length) dirty = true;
  }

  // ---------------------------------------------------------------- drawings, and lit characters
  // Lines people draw: flat ribbons lying on the ground or on top of solid scenery, seen through the pieces.
  const inkObjs = new Map(), inkSpots = new WeakMap(); let lit = new Map(), inkList = [], inkT = 0;
  function drawing(list) {
    inkList = list; if (!list.length && !inkObjs.size) return;
    inkT ||= setTimeout(() => { inkT = 0; if (!dead) placeInk(); }, lean ? 60 : 25);
  }
  const scrap = g => { scene.remove(g); g.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); };
  function ribbon(at, half, color, order, more) {
    const pos = [], idx = [];
    at.forEach(([x, y, z], i) => {
      const a = at[Math.max(0, i - 1)], b = at[Math.min(at.length - 1, i + 1)], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = -dz / l * half, nz = dx / l * half;
      pos.push(x + nx, y, z + nz, x - nx, y, z - nz); if (i) idx.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
    });
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color, side: T.DoubleSide, depthTest: false, transparent: true, ...more })); m.renderOrder = order; m.frustumCulled = false; return m;
  }
  function placeInk() {
    const seen = new Set(), last = new Map(inkList.map(l => [l.u, l.id])); let news = false;
    for (const l of inkList) {
      seen.add(l.id); const tag = l.id && last.get(l.u) === l.id && l.u !== ctx.me, sig = [mapKey, crop.x, crop.y, crop.w, crop.h, l.p.length, !!l.bye, tag].join();
      let g = inkObjs.get(l.id); if (g?.userData.sig === sig) continue; if (g) scrap(g);
      const at = l.p.map(p => { let y = inkSpots.get(p); const [x, z] = toWorld(p[0], p[1]); if (y === undefined) inkSpots.set(p, y = standY(x, z, cellW * 0.1)); return [x, y + 0.12, z]; });
      g = new T.Group(); g.userData.sig = sig; const wide = Math.max(cellW * 0.05, W * 0.0016), opacity = l.bye ? 0.4 : 1;
      g.add(ribbon(at, wide * 1.7, '#ffffff', 7, { opacity: opacity * 0.85 }), ribbon(at, wide, l.color, 8, { opacity }));
      if (tag) { const t = label(l.name, '#ffffff'), e = at.at(-1); t.renderOrder = 9; t.position.set(e[0], e[1] + cellW * 0.6, e[2]); t.scale.set(cellW * 2.4, cellW * 0.6, 1); g.add(t); }
      inkObjs.set(l.id, g); scene.add(g); news = true;
    }
    for (const [id, g] of inkObjs) if (!seen.has(id)) { scrap(g); inkObjs.delete(id); news = true; }
    if (news) look();
  }
  function applyLit() {
    let news = false;
    for (const [id, o] of tokObjs) {
      const want = lit.get(id); let ring = o.children.find(c => c.userData.glow);
      if (ring && (!want || ring.userData.color !== want)) { o.remove(ring); ring = null; news = true; }
      if (want && !ring) {
        const t = ctx.tokens().find(x => x.id === id), across = Math.max(0.6, (t?.size || 1) * cellW);
        ring = new T.Mesh(new T.CylinderGeometry(across * 0.62, across * 0.62, Math.max(0.3, across * 0.12), 40, 1, true), new T.MeshBasicMaterial({ color: want, transparent: true, opacity: 0.85, side: T.DoubleSide, depthTest: false }));
        ring.userData = { glow: true, color: want }; ring.renderOrder = 6; ring.position.y = 0.15; o.add(ring); news = true;
      }
    }
    if (news) look();
  }
  // The spot of the map under a point of the screen (on a deck, the spot of the deck), or null off the map.
  function mapAt(cx, cy) {
    pointer({ clientX: cx, clientY: cy });
    if (!ground.visible && !sea) return null;
    const top = ray.intersectObjects(solidBodies(), true)[0]; if (top) hit.copy(top.point); else if (!floor(hit)) return null;
    if (Math.abs(hit.x) > W / 2 || Math.abs(hit.z) > D / 2) return null;
    const [x, y] = toMap(hit.x, hit.z); return { x, y };
  }

  // ---------------------------------------------------------------- loop
  let raf = 0, shades = 0, odd = false;
  // Water is drawn all the time, so a slow device gets a coarser picture rather than a jerky one.
  let sharp = dense, even = null;
  const newEven = () => {
    const most = sharp, draw = v => { sharp = v; renderer.setPixelRatio(v); resize(); };
    if (gfx.q === 'auto' && seaSharp && seaSharp < most) draw(seaSharp);
    return even = steady({ most, start: sharp, least: gfx.q === 'full' ? most : undefined, sharpen: v => { if (gfx.q === 'auto') seaSharp = v; draw(v); }, tired: () => { if (gfx.q === 'auto' && !lean) gfx.tooSlow(); } });
  };
  // On a flat board the same happens only while things move, and more so on a slow device: once they
  // rest it is drawn sharp again. A very fine screen has four times the pixels of an ordinary one, more
  // than anyone sees in a moving picture.
  const MOVING = Math.min(dense, lean ? 1 : 1.5); let soft = false, coarse = MOVING, slowM = 0, lastMove = 0, drew = false, eased = 0;
  function pace() {
    const n = performance.now(), d = n - lastMove; lastMove = n;
    // A computer that was busy for a moment gets its sharpness back, step by step.
    if (d > 1000 && coarse < MOVING && gfx.q === 'auto' && n - eased > 20000) { eased = n; coarse = Math.min(MOVING, coarse / 0.72); }
    if (d > 1000 || !drew) return; // (a rest between two moves says nothing about speed)
    slowM = d > 26 ? slowM + 1 : Math.max(0, slowM - 0.5);
    if (gfx.q !== 'full' && slowM > 6 && coarse > (d > 40 ? 0.6 : 1)) { slowM = 0; eased = n; coarse = Math.max(0.6, coarse * 0.72); soft = false; if (coarse < 1 && !lean) gfx.tooSlow(); }
    if ((coarse < sharp || lean) && !soft) { soft = true; if (gfx.q === 'auto') edges(true); if (coarse < sharp) { renderer.setPixelRatio(coarse); size(); } }
  }
  // Moving and turning with the keys: the view picks up speed and comes to rest softly, and goes as far
  // in a second on a slow computer as on a fast one. Uneven waits between pictures are evened out.
  const want = { x: 0, y: 0, r: 0, h: 0 }, speed = { x: 0, y: 0, r: 0, h: 0 }; let glideT = 0, beat = 1 / 60;
  function glide(now) {
    const d = glideT ? Math.min(0.25, Math.max(0, (now - glideT) / 1000)) : beat; glideT = now; beat += (d - beat) * 0.3;
    const k = 1 - Math.exp(-beat / 0.08); let going = false;
    for (const a in want) { speed[a] += (want[a] - speed[a]) * k; if (!want[a] && Math.abs(speed[a]) < 0.01) speed[a] = 0; going ||= !!speed[a] || !!want[a]; }
    if (!going) { glideT = 0; return; }
    if (speed.h) rise(speed.h * beat); if (speed.r) spin(speed.r * 100 * beat); if (speed.x || speed.y) pan(speed.x, speed.y, beat);
  }
  // Raises or lowers the camera, still looking at the same spot, down to just above the table.
  function rise(k) {
    const c = controls.target, p = camera.position, flat = Math.hypot(p.x - c.x, p.z - c.z);
    p.y = Math.max(c.y + flat * 0.06 + 1, p.y + p.distanceTo(c) * 0.8 * k); controls.update(); look();
  }
  // Slides this person's view across the table. x = right, y = forward, in screen terms; the step
  // grows with how far the camera is from what it looks at.
  function pan(x, y, dt) {
    const fwd = new T.Vector3().subVectors(controls.target, camera.position).setY(0);
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1); else fwd.normalize(); // looking straight down: forward is up the screen
    const right = new T.Vector3(-fwd.z, 0, fwd.x), k = camera.position.distanceTo(controls.target) * 0.9 * dt;
    const move = right.multiplyScalar(x * k).add(fwd.multiplyScalar(y * k)), lim = Math.max(W, D) * 0.75;
    move.x = Math.max(-lim, Math.min(lim, controls.target.x + move.x)) - controls.target.x;
    move.z = Math.max(-lim, Math.min(lim, controls.target.z + move.z)) - controls.target.z;
    camera.position.add(move); controls.target.add(move); controls.update(); look();
  }
  const loop = (now = performance.now()) => { raf = requestAnimationFrame(loop); if (glideT || want.x || want.y || want.r || want.h) glide(now); if (drag?.next) dragOn(); if (sliding.size) slideOn(performance.now()); if (spinning.size) spinOn(performance.now()); if (pings.length) stepPings(performance.now()); if (sea && !document.hidden && wrap.isConnected) { if (!(even || newEven()).turn(now)) return; sea.step(performance.now()); dirty = true; }
    if (soft && !dirty && !sea && !drag && performance.now() - lastMove > (lean ? 450 : 220)) { soft = false; edges(false); if (renderer.getPixelRatio() !== sharp) { renderer.setPixelRatio(sharp); size(); } look(); }
    if (!dirty) { drew = false; return; }
    if (!sea) pace(); const going = drew; renderer.shadowMap.autoUpdate = sea ? !lean || !(odd = !odd) : shade; // (at sea everything sways all the time; every other picture is enough on modest graphics)
    if (renderer.shadowMap.autoUpdate) shades++; drew = true; dirty = shade = false; renderer.render(scene, camera); gfx.drawn(performance.now(), going, renderer.info); };
  // The ⚙️ Graphics box: what this person chose for this device.
  // On modest graphics the edge of a shadow is read once for each dot while the picture moves, instead of five times.
  const edges = moving => { sun.shadow.radius = lean && moving ? 0 : 1; };
  function draws(q, moving) { edges(moving && q === 'auto'); sun.castShadow = q !== 'light'; renderer.setPixelRatio(q === 'light' ? Math.min(1, dense) : moving && q === 'auto' ? MOVING : dense); }
  function useGfx() {
    draws(gfx.q); sharp = renderer.getPixelRatio(); coarse = gfx.q === 'auto' ? MOVING : sharp; soft = false; slowM = 0; even = null;
    resize(); redraw();
  }
  // Draws this board a while in one way, turning the view, and says how long one picture takes.
  // Reading a dot back makes the browser wait until the graphics card is really done.
  async function tryOut(way) {
    await new Promise(r => setTimeout(r, 60)); if (dead) throw new Error('the table was closed');
    const p = camera.position.clone(), q = camera.quaternion.clone(), gl = renderer.getContext(), dot = new Uint8Array(4), took = [], c = controls.target;
    const once = () => { const t = performance.now(); renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot); return performance.now() - t; };
    try {
      draws(way, true); size(); renderer.shadowMap.autoUpdate = true; once(); renderer.shadowMap.autoUpdate = !!sea; once();
      const t0 = performance.now(), dx = p.x - c.x, dz = p.z - c.z;
      for (let i = 1; i <= 36 && (i < 6 || performance.now() - t0 < 1500); i++) { const a = i / 36 * Math.PI * 2; camera.position.set(c.x + dx * Math.cos(a) - dz * Math.sin(a), p.y, c.z + dx * Math.sin(a) + dz * Math.cos(a)); camera.lookAt(c); took.push(once()); }
    } finally { camera.position.copy(p); camera.quaternion.copy(q); useGfx(); }
    return took.reduce((a, b) => a + b, 0) / took.length;
  }
  if (gfx.q !== 'auto') useGfx();
  resize(); home(); loop();
  // The board comes first; the table under it follows as soon as the browser has a moment.
  import('./gametable.js').then(m => { if (dead) return; table = m.openTable({ T, scene, redraw, anisotropy: renderer.capabilities.getMaxAnisotropy() }); tableFits(); redraw(); }).catch(e => console.warn('The gaming table could not be drawn:', e.message));

  return {
    // What the last picture took (used by the browser tests).
    stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries, models: models.size, shades }),
    async update(what = 'all') { if (dead) return; castKey = what === 'pieces' ? castKey : ''; if (what === 'fog') { drawFog(); syncPieces(); return; } if (what === 'pieces') { syncPieces(); return; } if (!ctx.board()) { leaveSea(); ground.visible = fog.visible = false; setLand(null); mapKey = ''; tableFits(); syncPieces(); return; } ground.visible = !ctx.sea?.(); await buildGround(); drawFog(); syncPieces(); },
    // Someone moved one piece.
    move(kind, item) { if (!dead) moved(kind, item); },
    ping, pick, under: () => over && pick(over.x, over.y), drawing, mapAt, sea: () => sea,
    inkCount: () => inkObjs.size, // (used by the browser tests)
    highlight(m) { lit = m; applyLit(); },
    // The keys held down: x = right, y = forward, r = turn (1 as the ↷ button), h = up, each -1 to 1.
    steer(x, y, r, h) { Object.assign(want, { x, y, r, h }); },
    // How high a token stands (used by the browser tests).
    tokenY: id => { const o = tokObjs.get(id); return (o && sliding.has(o) ? o.userData.goal.y : o?.position.y) ?? null; },
    // How far open each leaf of a door is, 0 to 1 (used by the browser tests).
    doorsOf: id => (propObjs.get(id)?.userData.doors || []).map(d => Math.round(d.at * 100) / 100),
    // How far each part of a piece has turned, in degrees, and a spot of it on screen (used by the browser tests).
    dialsOf: id => (propObjs.get(id)?.userData.dials || []).filter(Boolean).map(d => Math.round(-d.node.rotation.z * 180 / Math.PI)),
    dialSpot(id, n) {
      const o = propObjs.get(id)?.userData.dials?.[n], c = renderer.domElement, r = c.getBoundingClientRect(); if (!o) return null;
      for (let y = r.top + 50; y < r.bottom - 60; y += 8) for (let x = r.left + 20; x < r.right - 20; x += 8) if (document.elementFromPoint(x, y) === c && dialAt({ clientX: x, clientY: y })?.n === n) return { x, y };
      return null;
    },
    // This person's camera (used by the browser tests).
    camPos: () => camera.position.toArray().map(v => Math.round(v * 100) / 100),
    // Which way a token faces, in degrees (used by the browser tests).
    tokenTurn: id => { const o = tokObjs.get(id); return o ? Math.round(-o.rotation.y * 180 / Math.PI) : null; },
    // Where a piece is on screen (used by the browser tests).
    screenOf(kind, id) {
      const o = (kind === 'token' ? tokObjs : propObjs).get(id); if (!o) return null;
      const v = o.position.clone(); if (sliding.has(o)) v.copy(o.userData.goal); v.y += 0.1; v.project(camera); const r = renderer.domElement.getBoundingClientRect();
      return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
    },
    // The middle of a floating label on screen, and what else its token draws (used by the browser tests).
    labelOf(id) {
      const o = tokObjs.get(id), s = o?.userData.only && o.children.find(c => c.isSprite); if (!s) return null;
      const v = s.getWorldPosition(new T.Vector3()).project(camera), r = renderer.domElement.getBoundingClientRect();
      return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, parts: o.children.length };
    },
    // The colour drawn at a spot of the map (x, y = 0..1), for the browser tests.
    sample(x, y) {
      const [wx, wz] = toWorld(x, y), v = new T.Vector3(wx, (land ? land.at(wx, wz) : 0) + 0.06, wz).project(camera), c = renderer.domElement, gl = renderer.getContext();
      renderer.render(scene, camera);
      const px = new Uint8Array(4); gl.readPixels(Math.round((v.x + 1) / 2 * gl.drawingBufferWidth), Math.round((v.y + 1) / 2 * gl.drawingBufferHeight), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return [...px];
    },
    close() {
      dead = true; sea?.close(); sea = null; cancelAnimationFrame(raf); ro.disconnect(); controls.dispose();
      scene.traverse(o => { o.geometry?.dispose?.(); (Array.isArray(o.material) ? o.material : [o.material]).forEach(mt => { mt?.map?.dispose?.(); mt?.dispose?.(); }); });
      renderer.dispose(); renderer.forceContextLoss?.(); wrap.innerHTML = '';
    },
  };
}

const freeMaterial = mt => { if (!mt) return; for (const v of Object.values(mt)) if (v?.isTexture) v.dispose(); mt.dispose(); };

// A piece is a small part of the picture, and a 2048 pixel texture takes 21 MB of a graphics card's
// memory, so larger ones are brought down to 1024 before they get there.
const TEX = 1024;
async function smallerPictures(scene) {
  const seen = new Set(), jobs = [];
  scene.traverse(o => { for (const mt of [o.material].flat()) if (mt) for (const tx of Object.values(mt)) if (tx?.isTexture && tx.image && !seen.has(tx.source)) { seen.add(tx.source); jobs.push(tx.source); } });
  await Promise.all(jobs.map(async s => {
    const im = s.data, k = TEX / Math.max(im.width, im.height); if (!(k < 1)) return;
    try { s.data = await createImageBitmap(im, { resizeWidth: Math.round(im.width * k), resizeHeight: Math.round(im.height * k), resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); s.needsUpdate = true; im.close?.(); }
    catch { /* an older browser: the picture stays as it is */ }
  }));
}

function loadImage(url) {
  return new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error('Map image failed to load')); i.src = url; });
}
