// 3D models that come with the site (campaigns/models), offered in every GM's Models list.
// Doors have leaves the GM opens and closes: see findDoors in table3d.js for how their nodes are named.
export const SITE_MODELS = [
  ['Door - Ancient sealed doors', 'door-sealed', 370136],
  ['Door - Cell door with bars', 'door-cell', 294000],
  ['Door - Double doors', 'door-double', 337636],
  ['Door - Portcullis', 'door-portcullis', 349148],
  ['Door - Stone slab, sinks into the floor', 'door-stone-slab', 294872],
  ['Door - Wooden door', 'door-wooden', 273408],
  ['Ruins - Stone rings', 'stone-rings', 630832]
].map(([name, file, bytes]) => ({ id: 'site:' + file, name, path: `site:models/${file}.slim.glb`, bytes, site: true }));
