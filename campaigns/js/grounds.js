// The painted landscapes in campaigns/grounds: file, what it shows, and how many squares across it was painted for.
// NN.jpg is the ground, NNh.png its heights (see land3d.js) and NNt.jpg a small picture for choosing one.
// They are listed by what kind of place they are, in the order the picker shows them.
// This list is public: describe the land only, never what happens there in an adventure.
const KINDS = {
  "Harbors and shores": [
    ["01", "Harbor quay with a pier", 11],
    ["43", "Harbor quay with a pier and open water", 30],
    ["12", "Wooden dock and shore", 12],
    ["21", "Waterfront with three piers", 19],
    ["25", "Shipyard slipway", 15]],
  "Open water and reefs": [
    ["02", "Open water off a small dock", 33],
    ["07", "Open sea", 18],
    ["16", "Shallows with reefs", 20],
    ["17", "Sandbar among reefs", 12]],
  "Streets and roads": [
    ["03", "City street with a well", 20],
    ["13", "Crossroads by the sea", 18],
    ["19", "City plaza with a canal", 15],
    ["22", "Dueling ring at a crossroads", 17]],
  "Rooms and halls": [
    ["04", "Flooded stone hall", 8],
    ["05", "Round pool in a stone hall", 10],
    ["06", "Round pool in a stone hall, second", 10],
    ["08", "Stone floor by a path", 10],
    ["09", "Wooden hall with stone walls", 12],
    ["10", "Walled stone house", 10],
    ["11", "Stone floor by the beach", 10],
    ["15", "Throne room with a red carpet", 12],
    ["42", "Stone chamber with a round floor inlay", 10]],
  "Caves": [
    ["14", "Cavern with three pools", 16],
    ["20", "Cavern with a sunken room", 15],
    ["24", "Cavern passage with a pool", 16]],
  "Wilds and ruins": [
    ["18", "Forest clearing", 8],
    ["23", "Overgrown ruins", 18]],
  "Whole towns and islands": [
    ["26", "Island city", 37],
    ["27", "Grey stone island city", 37],
    ["28", "Long narrow island", 37],
    ["29", "Town around a deep bay", 37],
    ["30", "Island town with a wide bay", 37],
    ["31", "Floating dock town", 37],
    ["32", "Green island town by a bay", 37],
    ["33", "Golden farm island", 37],
    ["34", "Farm island with fields", 37],
    ["35", "Deep green island", 37],
    ["36", "Small round island", 37],
    ["37", "Hilly island town", 37],
    ["38", "Island town with a lagoon", 37],
    ["39", "Coast with a walled camp", 37],
    ["40", "City with canals", 37],
    ["41", "Highland fort by the coast", 37]]};
export const GROUND_KINDS = Object.keys(KINDS);
export const GROUNDS = Object.entries(KINDS).flatMap(([kind, list]) => list.map(([id, name, grid]) => ({ id, name, grid, kind, path: `site:grounds/${id}.jpg`, thumb: `site:grounds/${id}t.jpg` })));
