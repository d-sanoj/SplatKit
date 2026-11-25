// "The Spark": a 10-second sample film. Three characters, a reactive beach, three shots.
// Every value here is plain data, so the pipeline can hash each shot and only re-render what you change.
// Full reference: docs/scene-format.md
export default {
  meta: { title: 'The Spark', fps: 30, duration: 10, seed: 7 },

  world: {
    sky: 'sunset',
    ground: { type: 'sand', size: [36, 26], center: [0, 1] },
    water: { shore: -3, level: -0.32, color: '#1e5a7a' },
    platforms: [{ box: [-0.2, -2.6, 2.6, -1.0], h: 0.55, color: '#7a7068' }],
    rocks: [{ at: [-6, -1.6], r: 0.7 }, { at: [6.2, -1.8], r: 0.9 }, { at: [-8.5, 3], r: 0.6 }],
    grass: [{ area: [-12, 2.4, 12, 11], density: 10 }],
    silhouettes: [{ type: 'hills', at: [10, -120], width: 140, color: '#c98a5a' }]
  },

  cast: {
    pip: {
      build: { style: 'robot', detail: 'hero', height: 0.78, body: { color: '#9aa7b8' }, head: { eyes: 'glow', eyeColor: '#9ff0ff' },
               accessories: [{ type: 'antenna', color: '#ffb347' }] },
      start: { at: [-6.5, 2.6] },
      move: [[0.4, [-6.5, 2.6]], [3.0, [0.6, 1.7]]],
      face: [[3.0, 'juno', 0.5], [6.2, 0, 0.4]],
      pose: [[0, 'stand'], [3.2, 'wave', 0.4], [3.9, 'stand', 0.4], [4.4, 'power', 0.8], [6.6, 'crouch', 0.45], [7.25, 'jump', 0.12], [8.55, 'crouch', 0.15], [8.9, 'cheer', 0.5]],
      lift: [[7.25, 0], [7.95, 2.3], [8.6, 0]],
      squash: [[6.7, 0], [7.2, 0.12], [7.3, -0.1], [7.6, 0], [8.6, 0.12], [8.9, 0]],
      glow: [[4.3, 0], [5.6, 0.35], [6.6, 0.1], [7.3, 0.3], [9, 0]],
      look: [[2.8, 'juno'], [6.4, null]]
    },
    fern: {
      build: { detail: 'hero', height: 0.62, body: { color: '#d9742e', belly: '#f3e2c8', fur: true },
               head: { muzzle: '#f6ead8', snout: 0.8, ears: 'pointy', earColor: '#3a2418' },
               tail: { segments: 7, bushy: true, thickness: 0.06, tip: '#f8f0e4' }, feet: '#3a2418', hands: '#3a2418' },
      start: { at: [-1.6, 2.4], face: 'pip' },
      pose: [[0, 'sit'], [5.75, 'fallBack', 0.3], [6.9, 'stand', 0.5], [7.3, 'jump', 0.15], [8.3, 'cheer', 0.3]],
      lift: [[7.3, 0], [7.75, 0.9], [8.2, 0]],
      look: [[0, 'pip']]
    },
    juno: {
      build: { detail: 'hero', height: 0.72, body: { color: '#c98f6a' }, head: { hair: '#2b1d16', ears: 'round', blush: '#e88a7c' },
               outfit: { top: '#3f7cc9', bottom: '#2f3a4f', sleeves: true, trousers: true }, feet: '#f2f2f2',
               accessories: [{ type: 'scarf', color: '#e8523a' }] },
      start: { at: [-2.9, 1.4], face: 'pip' },
      pose: [[0, 'sit'], [2.0, 'stand', 0.6], [2.9, 'wave', 0.3], [3.8, 'stand', 0.4], [5.7, 'gasp', 0.25], [6.6, 'cheer', 0.4], [8.6, 'point', 0.4]],
      say: [[1.0, 2.6]],
      look: [[0, 'pip']]
    }
  },

  events: [
    { type: 'sparkle', from: 4.4, to: 6.6, at: 'pip.torso', color: '#ffd27a', count: 200, spread: 1.4 },
    { type: 'shockwave', t: 5.6, at: [0.6, 1.7], strength: 0.8 },
    { type: 'burst', t: 7.25, at: [0.6, 1.7], count: 160, color: '#e6cfa6' },
    { type: 'trail', from: 7.3, to: 8.5, at: 'pip.torso', color: '#ffd27a', density: 3, width: 0.5 },
    { type: 'dust', t: 8.6, at: [0.6, 1.7], count: 60 }
  ],

  shots: [
    { id: 'arrive', from: 0, to: 3.5, note: 'Pip walks in; Juno stands up to greet them.',
      camera: { pos: [[-4.8, 1.3, 6.6], [-3.9, 1.2, 5.6]], look: [[-1.8, 0.6, 1.8], [-1.2, 0.6, 1.8]], fov: 40 },
      stills: [0.8, 2.2, 3.3] },
    { id: 'glow', from: 3.5, to: 6.5, note: 'Pip lights up; the shockwave bends the grass and knocks Fern back.',
      camera: { pos: [[3.4, 0.55, 5.2], [4.0, 0.9, 6.2]], look: 'pip.torso', lookOffset: [-0.6, 0.15, 0], fov: 38 },
      stills: [4.0, 5.2, 6.0] },
    { id: 'leap', from: 6.5, to: 10, note: 'Everyone jumps; Pip lands in a puff of sand.',
      camera: { pos: [[-1.6, 1.4, 8.6], [-2.0, 1.9, 9.6]], look: [[-0.2, 1.3, 1.6], [-0.2, 1.9, 1.6]], fov: 46 },
      stills: [7.1, 7.9, 9.3] }
  ],

  captions: [
    { from: 1.0, to: 3.3, who: 'Juno', text: 'Pip! You made it.' },
    { from: 4.4, to: 6.4, text: 'Pip had saved up the whole sunset.' },
    { from: 7.0, to: 9.4, text: 'And for one second, everyone could fly.' }
  ],
  grade: { warm: 0.2, bloom: 0.85 },
  fade: { in: 0.6, out: 0.6 },
  audio: { file: 'audio/score.wav', start: 0, volume: 1, fadeIn: 0.5, fadeOut: 0.8 },
  music: { key: 'D', bpm: 84, swell: [4.2, 5.6], hits: [5.6, 7.25], lift: [7.25, 10] }
};
