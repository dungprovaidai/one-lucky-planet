// The six atmospheres. Colours are authored directly in display (sRGB) space.

export interface Theme {
  id: string;
  name: string;
  blurb: string;
  sky: { top: string; mid: string; horizon: string; below: string; glow: string; disc: string };
  moon: boolean;
  sunElevation: number; // degrees above the local horizontal
  light: string; // multiplier for lit faces
  shadow: string; // multiplier for shaded faces (coloured, never black)
  shadowLift: string; // additive tint in shadow
  ambSky: string;
  ambGround: string;
  rim: string;
  fog: { color: string; near: number; far: number; amount: number };
  cloud: { lit: string; mid: string; shade: string; count: number; scale: number; sea: number };
  clover: { deep: string; mid: string; fresh: string; tip: string; chevron: string; stem: string };
  ground: { a: string; b: string; c: string };
  foliage: { a: string; b: string; deep: string };
  blossom: string;
  trunk: { a: string; b: string };
  rock: { a: string; b: string; moss: string; mossLight: string };
  stars: number;
  fireflies: number;
  droplets: number;
  pollen: number;
  rainbow: number;
  bloom: number;
  exposure: number;
  saturation: number;
  music: { root: number; scale: number[] };
}

const PENTA = [0, 2, 4, 7, 9];
const SOFT_MINOR = [0, 3, 5, 7, 10];

export const THEMES: Theme[] = [
  {
    id: 'morning-dew',
    name: 'Morning Dew',
    blurb: 'Fresh green vegetation and gentle morning sunlight.',
    sky: { top: '#5f8fe0', mid: '#93c3f4', horizon: '#f6ead9', below: '#b9cdf2', glow: '#fff0c2', disc: '#fffbe8' },
    moon: false,
    sunElevation: 34,
    light: '#fff4dc',
    shadow: '#7f93c4',
    shadowLift: '#0c1030',
    ambSky: '#25344f',
    ambGround: '#1c2208',
    rim: '#fff0bd',
    fog: { color: '#c9def2', near: 6, far: 46, amount: 0.62 },
    cloud: { lit: '#fffdf6', mid: '#e4e9fb', shade: '#a9b5e6', count: 24, scale: 1, sea: 0 },
    clover: { deep: '#4f8f4a', mid: '#78b048', fresh: '#a6cc4c', tip: '#d3e668', chevron: '#e6f3ac', stem: '#9cbc52' },
    ground: { a: '#3c7444', b: '#568c42', c: '#7aa646' },
    foliage: { a: '#c3d94e', b: '#78a845', deep: '#35684a' },
    blossom: '#ffd3df',
    trunk: { a: '#a06f55', b: '#5e4152' },
    rock: { a: '#aaa3b4', b: '#7d7596', moss: '#7e9c3e', mossLight: '#bdcf58' },
    stars: 0,
    fireflies: 0,
    droplets: 0.7,
    pollen: 0.5,
    rainbow: 0,
    bloom: 0.32,
    exposure: 1.0,
    saturation: 1.04,
    music: { root: 62, scale: PENTA },
  },
  {
    id: 'golden-dream',
    name: 'Golden Dream',
    blurb: 'Peach clouds, lavender shadows and a long golden hour.',
    sky: { top: '#6663b8', mid: '#978ad8', horizon: '#fcc6bc', below: '#b494d4', glow: '#ffd08a', disc: '#fff2c8' },
    moon: false,
    sunElevation: 21,
    light: '#ffeab2',
    shadow: '#878499',
    shadowLift: '#0e0922',
    ambSky: '#27263e',
    ambGround: '#2a1c06',
    rim: '#ffbd72',
    fog: { color: '#d9aecb', near: 6, far: 50, amount: 0.52 },
    cloud: { lit: '#fff1dc', mid: '#f9b4c2', shade: '#9d82cc', count: 28, scale: 1.1, sea: 0 },
    clover: { deep: '#4f8140', mid: '#86ad35', fresh: '#bfcc36', tip: '#f0e757', chevron: '#fbf3a8', stem: '#aab842' },
    ground: { a: '#4c7340', b: '#6f8c3a', c: '#9ea23c' },
    foliage: { a: '#ecdc48', b: '#8fa637', deep: '#3f6a46' },
    blossom: '#ffc1cb',
    trunk: { a: '#b0704e', b: '#5c3a52' },
    rock: { a: '#c3ab9f', b: '#91808f', moss: '#849c30', mossLight: '#d6d146' },
    stars: 0,
    fireflies: 0,
    droplets: 0,
    pollen: 1,
    rainbow: 0,
    bloom: 0.42,
    exposure: 0.99,
    saturation: 1.1,
    music: { root: 60, scale: PENTA },
  },
  {
    id: 'cloud-garden',
    name: 'Cloud Garden',
    blurb: 'A peaceful planet adrift among enormous soft clouds.',
    sky: { top: '#7a9fe8', mid: '#abc7f8', horizon: '#fbe6ee', below: '#cfd4f7', glow: '#fff3d4', disc: '#fffdf2' },
    moon: false,
    sunElevation: 44,
    light: '#fff6e4',
    shadow: '#8b8cc0',
    shadowLift: '#120e2e',
    ambSky: '#2e3652',
    ambGround: '#1e2008',
    rim: '#fff4d8',
    fog: { color: '#e2e0f6', near: 5, far: 40, amount: 0.7 },
    cloud: { lit: '#ffffff', mid: '#f0e8fb', shade: '#b6b0e4', count: 34, scale: 1.5, sea: 22 },
    clover: { deep: '#55905a', mid: '#80b454', fresh: '#aed058', tip: '#dcea7c', chevron: '#eef6bc', stem: '#a2c05c' },
    ground: { a: '#43764e', b: '#5f904c', c: '#85aa52' },
    foliage: { a: '#cbe064', b: '#7fae56', deep: '#3d6c5a' },
    blossom: '#ffd9ea',
    trunk: { a: '#a87a66', b: '#64485e' },
    rock: { a: '#bcb6c8', b: '#8a84a8', moss: '#83a24c', mossLight: '#c4d66c' },
    stars: 0,
    fireflies: 0,
    droplets: 0,
    pollen: 0.7,
    rainbow: 0,
    bloom: 0.36,
    exposure: 0.99,
    saturation: 1.0,
    music: { root: 65, scale: PENTA },
  },
  {
    id: 'after-the-rain',
    name: 'After the Rain',
    blurb: 'Rinsed leaves, bright droplets and cool clean light.',
    sky: { top: '#55759f', mid: '#86a8c4', horizon: '#dfe9e4', below: '#9fb3cc', glow: '#eef6e6', disc: '#fbfff4' },
    moon: false,
    sunElevation: 27,
    light: '#eef6ec',
    shadow: '#657f9f',
    shadowLift: '#06122a',
    ambSky: '#1f3248',
    ambGround: '#10200c',
    rim: '#d8f6ec',
    fog: { color: '#b4cbd2', near: 4, far: 38, amount: 0.72 },
    cloud: { lit: '#f2f6f4', mid: '#c4d2de', shade: '#7e92b4', count: 30, scale: 1.2, sea: 6 },
    clover: { deep: '#3f7e52', mid: '#5c9e50', fresh: '#86bc52', tip: '#bbda72', chevron: '#d6ecb8', stem: '#82ac56' },
    ground: { a: '#2f6248', b: '#427848', c: '#5c8e48' },
    foliage: { a: '#a4c858', b: '#5c944c', deep: '#2a584c' },
    blossom: '#e9d6f2',
    trunk: { a: '#846256', b: '#46354c' },
    rock: { a: '#98a0ae', b: '#646c8a', moss: '#5c8a40', mossLight: '#98ba54' },
    stars: 0,
    fireflies: 0,
    droplets: 1,
    pollen: 0.25,
    rainbow: 1,
    bloom: 0.34,
    exposure: 1.03,
    saturation: 1.0,
    music: { root: 57, scale: PENTA },
  },
  {
    id: 'twilight-meadow',
    name: 'Twilight Meadow',
    blurb: 'Violet skies, warm highlights and the first fireflies.',
    sky: { top: '#352a6e', mid: '#7a4ea0', horizon: '#f59aa6', below: '#6a4a94', glow: '#ffac72', disc: '#ffe0b0' },
    moon: false,
    sunElevation: 13,
    light: '#ffc9a0',
    shadow: '#66599c',
    shadowLift: '#150a34',
    ambSky: '#2e2258',
    ambGround: '#241230',
    rim: '#ff9e80',
    fog: { color: '#9c68a4', near: 4, far: 40, amount: 0.68 },
    cloud: { lit: '#ffc2b0', mid: '#cf80b8', shade: '#5c488e', count: 24, scale: 1.05, sea: 0 },
    clover: { deep: '#486c58', mid: '#6c8e52', fresh: '#98a852', tip: '#cdc866', chevron: '#e6dca0', stem: '#8a9856' },
    ground: { a: '#33505a', b: '#486250', c: '#6a744c' },
    foliage: { a: '#c8b45a', b: '#6e804c', deep: '#35475a' },
    blossom: '#ffa8c8',
    trunk: { a: '#94566a', b: '#40285c' },
    rock: { a: '#9a84b0', b: '#5e4c88', moss: '#667a44', mossLight: '#b0a458' },
    stars: 0.35,
    fireflies: 0.45,
    droplets: 0,
    pollen: 0.5,
    rainbow: 0,
    bloom: 0.5,
    exposure: 1.04,
    saturation: 1.03,
    music: { root: 55, scale: SOFT_MINOR },
  },
  {
    id: 'moonlight',
    name: 'Moonlight',
    blurb: 'Deep blue hush, a soft moon and glowing insects.',
    sky: { top: '#0e1440', mid: '#253270', horizon: '#6674b4', below: '#1d255c', glow: '#aac4ff', disc: '#f4f6ff' },
    moon: true,
    sunElevation: 20,
    light: '#bcd2ff',
    shadow: '#47549a',
    shadowLift: '#0a0e30',
    ambSky: '#1e2c60',
    ambGround: '#0e1634',
    rim: '#a8c8ff',
    fog: { color: '#3e4c8e', near: 4, far: 40, amount: 0.64 },
    cloud: { lit: '#aab6ec', mid: '#626eac', shade: '#2c3468', count: 18, scale: 1, sea: 0 },
    clover: { deep: '#3c7468', mid: '#58946c', fresh: '#7cb272', tip: '#aad48a', chevron: '#cce8c0', stem: '#6c9c70' },
    ground: { a: '#254c58', b: '#346058', c: '#467258' },
    foliage: { a: '#8ac478', b: '#47786a', deep: '#223c5c' },
    blossom: '#d8c6ff',
    trunk: { a: '#6c5c7c', b: '#2a2450' },
    rock: { a: '#8a8eac', b: '#50567c', moss: '#46706a', mossLight: '#78aa80' },
    stars: 1,
    fireflies: 1,
    droplets: 0.15,
    pollen: 0.2,
    rainbow: 0,
    bloom: 0.62,
    exposure: 1.1,
    saturation: 1.0,
    music: { root: 53, scale: SOFT_MINOR },
  },
];
