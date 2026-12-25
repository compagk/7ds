// Builds vendor/three-3d.js: the parts of three.js the 3D tabletop uses, with a cheaper shadow lookup,
// and vendor/three-dice.js: the few parts the 3D dice use, from three.js as it is.
//   cd tools/three && npm i --no-save three@0.188.0 esbuild && node build.mjs
// A part that is missing in the page ("does not provide an export") is added to exports.js (or exports-dice.js).
import { build } from 'esbuild';
import fs from 'node:fs';
const swap = (s, a, b) => { if (s.split(a).length !== 2) throw new Error('three.js has changed: ' + a.slice(0, 60)); return s.replace(a, () => b); };
const taps = [0, 1, 2, 3, 4].map(i => `texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( ${i}, 5, phi ) * radius, shadowCoord.z ) )`);
const chunks = {
  // Same five spots, turned with one sine and cosine instead of five; and one spot is enough while the
  // view moves (shadowRadius 0, set by table3d.js).
  'shadowmap_pars_fragment.glsl.js': s => {
    const r = i => Math.sqrt((i + 0.5) / 5), t = i => i * 2.399963229728653, spot = i => `texture( shadowMap, vec3( shadowCoord.xy + turn * vec2( ${(r(i) * Math.cos(t(i))).toFixed(7)}, ${(r(i) * Math.sin(t(i))).toFixed(7)} ), shadowCoord.z ) )`;
    const a = s.indexOf('shadow = (\n', s.indexOf('Use IGN to rotate')), b = s.indexOf(') * 0.2;', a); if (a < 0 || b < 0 || !taps.every(x => s.slice(a, b).includes(x))) throw new Error('three.js has changed: getShadow');
    return s.slice(0, a) + `if ( shadowRadius == 0.0 ) shadow = texture( shadowMap, shadowCoord.xyz ); else {
				float c = cos( phi ) * radius.x, n = sin( phi ) * radius.x; mat2 turn = mat2( c, n, - n, c );
				shadow = ( ${[0, 1, 2, 3, 4].map(spot).join(' + ')} ) * 0.2; }` + s.slice(b + 8);
  },
  // A surface turned away from the sun gets none of its light, so it needn't ask for the shadow.
  'lights_fragment_begin.glsl.js': s => swap(s, 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap', 'directLight.color *= ( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0.0 ) ? getShadow( directionalShadowMap'),
};
const bundle = (entry, out, about, chunks) => build({
  entryPoints: [entry], bundle: true, minify: true, format: 'esm', target: 'es2022', legalComments: 'none', outfile: `../../vendor/${out}`,
  banner: { js: `/* three.js r188 (${about}) · MIT License · Copyright © 2010-2026 three.js authors · https://github.com/mrdoob/three.js */` },
  plugins: [{ name: 'chunks', setup(b) {
    b.onResolve({ filter: /^three$/ }, () => ({ path: new URL('node_modules/three/src/Three.js', import.meta.url).pathname }));
    b.onLoad({ filter: /\.glsl\.js$/ }, a => { // (comments and empty lines in the shaders are left out, as three.js does)
      const s = fs.readFileSync(a.path, 'utf8'), f = chunks[a.path.split('/').pop()], g = f ? f(s) : s;
      return { contents: g.replace(/\/\* glsl \*\//g, '').replace(/[ \t]*\/\/.*\n/g, '\n').replace(/[ \t]*\/\*[\s\S]*?\*\//g, '').replace(/\n\s*/g, '\n'), loader: 'js' };
    });
  } }],
});
await bundle('exports.js', 'three-3d.js', 'subset for the 3D tabletop: core, GLTFLoader, OrbitControls; shadow lookup changed, see tools/three', chunks);
await bundle('exports-dice.js', 'three-dice.js', 'subset for 3D dice', {});
