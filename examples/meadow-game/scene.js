// A small playable scene: walk Fern around a meadow, leave footprints in the sand, push through the grass,
// and watch the others turn to look at you. Run: splatkit play examples/meadow-game
export default {
  meta: { title: 'Meadow', fps: 30, duration: 10, seed: 3 },
  world: {
    sky: 'day',
    ground: { type: 'sand', size: [40, 30], center: [0, 2] },
    water: { shore: -6, level: -0.32, color: '#2a7a9a' },
    hills: [{ at: [9, 10], r: 6, h: 1.4 }, { at: [-11, 12], r: 7, h: 1.8 }],
    grass: [{ area: [-16, 0, 16, 16], density: 9, height: 0.12 }],
    trees: [{ at: [-6, 6], h: 3.4 }, { at: [7, 4], h: 2.8 }, { at: [3, 11], h: 3.8 }, { at: [-12, 3], h: 3 }],
    rocks: [{ at: [-3, -3], r: 0.7 }, { at: [5, -2.5], r: 0.9 }],
    platforms: [{ box: [-1.5, 2.5, 1.5, 4.5], h: 0.35, color: '#8a8070' }]
  },
  cast: {
    fern: {
      build: { height: 0.62, body: { color: '#d9742e', belly: '#f3e2c8', fur: true },
               head: { muzzle: '#f6ead8', snout: 0.8, ears: 'pointy', earColor: '#3a2418' },
               tail: { segments: 7, bushy: true, thickness: 0.06, tip: '#f8f0e4' }, feet: '#3a2418', hands: '#3a2418' },
      start: { at: [0, 0], face: 0 }
    },
    pip: {
      build: { style: 'robot', height: 0.78, body: { color: '#9aa7b8' }, head: { eyes: 'glow' }, accessories: [{ type: 'antenna', color: '#ffb347' }] },
      start: { at: [3, 5], face: 'fern' }, pose: [[0, 'relaxed']]
    },
    juno: {
      build: { height: 0.72, body: { color: '#c98f6a' }, head: { hair: '#2b1d16', ears: 'round' },
               outfit: { top: '#3f7cc9', bottom: '#2f3a4f', sleeves: true, trousers: true }, feet: '#f2f2f2' },
      start: { at: [-3.5, 4], face: 'fern' }, pose: [[0, 'sit']]
    }
  },
  game: { player: 'fern', speed: 2.2, jump: 4.2, cameraDistance: 4.2, bounds: [-16, -5.5, 16, 15] }
};
