/**
 * Color themes (spec: docs/SPEC_THEMES.md). A theme is a replacement set
 * of the eight clock-anchor keyframes — same anchor times, different
 * colours/numbers — so the interpolation machinery, the skyline rebuild
 * throttle and the fog ladder all work unchanged.
 *
 * `chillwave` is the original palette moved verbatim: the default theme
 * and the identity-gate reference (default pixels must stay byte-identical).
 * `accent` tints live HUD text (course band, toast, dial labels); the
 * baked dial faces carry no accent, so switching themes never re-bakes.
 */

import type { Palette } from './palette';

export interface ThemeDef {
  id: string;
  /** Panel label. */
  name: string;
  /** One-line flavour (panel title tooltip). */
  tagline: string;
  /** Eight Palette anchors at the base clock times (270…1440). */
  keyframes: readonly Palette[];
  /** Live HUD text tint. */
  accent: string;
}

/** The original palette (pre-themes), moved verbatim: the default theme
 *  and the identity-gate reference. */
export const CHILLWAVE: readonly Palette[] = [
  {
    t: 270, // 04:30 pre-dawn
    skyTop: '#0e1830', skyBottom: '#2a3f66',
    groundA: '#2c4436', groundB: '#283e31', road: '#33384a', shoulder: '#4a4a44',
    rumbleA: '#6e4a48', rumbleB: '#8f8d86', laneLine: '#b9b7ac', centerLine: '#8f7a35',
    hill: '#3c5a50', farCity: '#33465c', facades: ['#3e4c60', '#46536a', '#37445a', '#4e5a70'],
    midWindow: '#232c3c', midRoof: '#2b3546',
    sun: '#ffcf6e', moon: '#e8ecf2',
    starAlpha: 0.45, cloud: '#3a4a66', cloudAlpha: 0.5,
    windowGlow: 0.8, lampGlow: 0.9, hazeAlpha: 0.15,
  },
  {
    t: 360, // 06:00 sunrise
    skyTop: '#4a3f6b', skyBottom: '#e8896a',
    groundA: '#4a7a48', groundB: '#447243', road: '#43465a', shoulder: '#7c7264',
    rumbleA: '#96504c', rumbleB: '#c4bfb2', laneLine: '#d8d5c8', centerLine: '#b9973a',
    hill: '#5c8468', farCity: '#4c6478', facades: ['#5c6c84', '#68768c', '#526078', '#748094'],
    midWindow: '#33404f', midRoof: '#3d4a5c',
    sun: '#ffcf6e', moon: '#e8ecf2',
    starAlpha: 0.08, cloud: '#d8a08c', cloudAlpha: 0.7,
    windowGlow: 0.35, lampGlow: 0.4, hazeAlpha: 0.5,
  },
  {
    t: 540, // 09:00 morning
    skyTop: '#66a8d2', skyBottom: '#a6d2e6',
    groundA: '#58944f', groundB: '#528c4a', road: '#4a4c58', shoulder: '#8b8272',
    rumbleA: '#a8524e', rumbleB: '#d2cdc2', laneLine: '#e6e4d8', centerLine: '#d4ad38',
    hill: '#6a987e', farCity: '#56788e', facades: ['#667a92', '#74849a', '#5c6e84', '#8290a4'],
    midWindow: '#3a4858', midRoof: '#46546a',
    sun: '#fff0b8', moon: '#e8ecf2',
    starAlpha: 0, cloud: '#eef4f8', cloudAlpha: 0.8,
    windowGlow: 0, lampGlow: 0, hazeAlpha: 0.1,
  },
  {
    t: 720, // 12:00 midday
    skyTop: '#6aaed4', skyBottom: '#9ccfe4',
    groundA: '#5e9c59', groundB: '#579352', road: '#4c4c58', shoulder: '#8f8676',
    rumbleA: '#b0524e', rumbleB: '#d8d3c8', laneLine: '#e9e7da', centerLine: '#d9b23a',
    hill: '#6f9c85', farCity: '#5b7d94', facades: ['#6b7f96', '#7d8ea3', '#5d7186', '#8a99ac'],
    midWindow: '#3c4a5c', midRoof: '#4a5a6e',
    sun: '#fff0b8', moon: '#e8ecf2',
    starAlpha: 0, cloud: '#ffffff', cloudAlpha: 0.85,
    windowGlow: 0, lampGlow: 0, hazeAlpha: 0,
  },
  {
    t: 1020, // 17:00 golden hour
    skyTop: '#6f93bc', skyBottom: '#f0ae5e',
    groundA: '#5c9450', groundB: '#558b4a', road: '#4e4c56', shoulder: '#94887a',
    rumbleA: '#b25650', rumbleB: '#dcd6c8', laneLine: '#ece8d8', centerLine: '#e0b83e',
    hill: '#74997c', farCity: '#647c8c', facades: ['#75809a', '#848da2', '#68748c', '#9298ac'],
    midWindow: '#404a5a', midRoof: '#4e586c',
    sun: '#ffdf8c', moon: '#e8ecf2',
    starAlpha: 0, cloud: '#f8d8a8', cloudAlpha: 0.8,
    windowGlow: 0, lampGlow: 0, hazeAlpha: 0.35,
  },
  {
    t: 1140, // 19:00 sunset
    skyTop: '#383d6c', skyBottom: '#ef7850',
    groundA: '#46744a', groundB: '#406c44', road: '#42445a', shoulder: '#7c7268',
    rumbleA: '#9c5250', rumbleB: '#c8c2b6', laneLine: '#dcd8ca', centerLine: '#c09a38',
    hill: '#587c68', farCity: '#4a5c74', facades: ['#5a6880', '#66748a', '#505e76', '#727e92'],
    midWindow: '#303c4c', midRoof: '#3a4658',
    sun: '#ff9a5c', moon: '#e8ecf2',
    starAlpha: 0.12, cloud: '#e08878', cloudAlpha: 0.75,
    windowGlow: 0.5, lampGlow: 0.55, hazeAlpha: 0.5,
  },
  {
    t: 1260, // 21:00 night
    skyTop: '#0a1226', skyBottom: '#1a2a48',
    groundA: '#2e4a38', groundB: '#2a4433', road: '#313648', shoulder: '#484842',
    rumbleA: '#6a4846', rumbleB: '#8a8880', laneLine: '#b4b2a8', centerLine: '#8a7634',
    hill: '#38544c', farCity: '#2e4056', facades: ['#3a485c', '#424e64', '#344056', '#4a566a'],
    midWindow: '#202836', midRoof: '#283242',
    sun: '#ffcf6e', moon: '#e8ecf2',
    starAlpha: 0.8, cloud: '#2c3a54', cloudAlpha: 0.5,
    windowGlow: 0.9, lampGlow: 1, hazeAlpha: 0.12,
  },
  {
    t: 1440, // 00:00 deep night
    skyTop: '#060b18', skyBottom: '#12203a',
    groundA: '#26402f', groundB: '#223a2b', road: '#2b3040', shoulder: '#40403a',
    rumbleA: '#5e4240', rumbleB: '#7e7c76', laneLine: '#a8a69c', centerLine: '#7e6c30',
    hill: '#304a44', farCity: '#283850', facades: ['#344054', '#3c485e', '#2e3a50', '#445064'],
    midWindow: '#1c2430', midRoof: '#242e3c',
    sun: '#ffcf6e', moon: '#e8ecf2',
    starAlpha: 1, cloud: '#26334c', cloudAlpha: 0.45,
    windowGlow: 1, lampGlow: 1, hazeAlpha: 0.08,
  },
];

/**
 * Cyberpunk: perpetual late-night mood. Overcast charcoal sky even at
 * noon, smog haze kept up all day, magenta/cyan signage, wet-asphalt road,
 * light-polluted stars. Night is indigo-black with dense neon windows.
 */
const CYBERPUNK: readonly Palette[] = [
  {
    t: 270,
    skyTop: '#12081c', skyBottom: '#3a1030',
    groundA: '#20262c', groundB: '#1c2228', road: '#2a2430', shoulder: '#3a3440',
    rumbleA: '#a02868', rumbleB: '#5c2444', laneLine: '#b8ccd4', centerLine: '#c03880',
    hill: '#1e1230', farCity: '#281a3e', facades: ['#241a38', '#2c2044', '#1e1630', '#32264c'],
    midWindow: '#401848', midRoof: '#2a1838',
    sun: '#ff90b0', moon: '#e0d0f0',
    starAlpha: 0.3, cloud: '#3a1c38', cloudAlpha: 0.55,
    windowGlow: 0.9, lampGlow: 1, hazeAlpha: 0.4,
  },
  {
    t: 360,
    skyTop: '#2a1430', skyBottom: '#a04060',
    groundA: '#283034', groundB: '#242c30', road: '#2e2834', shoulder: '#403a46',
    rumbleA: '#b03070', rumbleB: '#68284c', laneLine: '#c4d4dc', centerLine: '#cc4088',
    hill: '#241636', farCity: '#2e1c44', facades: ['#2a1e40', '#32264c', '#241a36', '#382a54'],
    midWindow: '#481c50', midRoof: '#2e1a3e',
    sun: '#ff80a8', moon: '#e0d0f0',
    starAlpha: 0.15, cloud: '#4a2444', cloudAlpha: 0.6,
    windowGlow: 0.6, lampGlow: 0.7, hazeAlpha: 0.5,
  },
  {
    t: 540,
    skyTop: '#3a3242', skyBottom: '#6a4858',
    groundA: '#2c3438', groundB: '#283034', road: '#322c38', shoulder: '#46404c',
    rumbleA: '#b83478', rumbleB: '#6e2c50', laneLine: '#ccd8e0', centerLine: '#d04890',
    hill: '#281a3c', farCity: '#322048', facades: ['#2e2244', '#362a52', '#281e3a', '#3c2e58'],
    midWindow: '#4c2054', midRoof: '#301c40',
    sun: '#ff90b0', moon: '#e0d0f0',
    starAlpha: 0.05, cloud: '#543050', cloudAlpha: 0.65,
    windowGlow: 0.45, lampGlow: 0.5, hazeAlpha: 0.5,
  },
  {
    t: 720,
    skyTop: '#463a4c', skyBottom: '#7a5064',
    groundA: '#303840', groundB: '#2c343a', road: '#363040', shoulder: '#4a4452',
    rumbleA: '#c03880', rumbleB: '#743054', laneLine: '#d2dce4', centerLine: '#d85098',
    hill: '#2c1e40', farCity: '#36244c', facades: ['#322648', '#3a2e56', '#2c223e', '#403260'],
    midWindow: '#502458', midRoof: '#342044',
    sun: '#ffa0c0', moon: '#e0d0f0',
    starAlpha: 0, cloud: '#5c3858', cloudAlpha: 0.7,
    windowGlow: 0.35, lampGlow: 0.4, hazeAlpha: 0.55,
  },
  {
    t: 1020,
    skyTop: '#3c2c44', skyBottom: '#c05868',
    groundA: '#2c3238', groundB: '#282e34', road: '#342e3c', shoulder: '#48424e',
    rumbleA: '#bc3478', rumbleB: '#702c50', laneLine: '#ccd6de', centerLine: '#d44890',
    hill: '#281a38', farCity: '#302044', facades: ['#2e2242', '#362a4e', '#281e38', '#3c2e56'],
    midWindow: '#4c2052', midRoof: '#301c40',
    sun: '#ff7898', moon: '#e0d0f0',
    starAlpha: 0.05, cloud: '#583050', cloudAlpha: 0.65,
    windowGlow: 0.5, lampGlow: 0.6, hazeAlpha: 0.55,
  },
  {
    t: 1140,
    skyTop: '#241038', skyBottom: '#d04878',
    groundA: '#262c32', groundB: '#22282e', road: '#302a38', shoulder: '#443e4a',
    rumbleA: '#b83074', rumbleB: '#6c284c', laneLine: '#c8d2da', centerLine: '#d04488',
    hill: '#241634', farCity: '#2c1c40', facades: ['#2a1e3e', '#322648', '#241a34', '#382a52'],
    midWindow: '#481c4e', midRoof: '#2c183c',
    sun: '#ff6090', moon: '#e0d0f0',
    starAlpha: 0.15, cloud: '#502848', cloudAlpha: 0.6,
    windowGlow: 0.75, lampGlow: 0.85, hazeAlpha: 0.5,
  },
  {
    t: 1260,
    skyTop: '#0a0618', skyBottom: '#241038',
    groundA: '#1e242a', groundB: '#1a2026', road: '#282230', shoulder: '#38323e',
    rumbleA: '#a82868', rumbleB: '#602444', laneLine: '#bcd0d8', centerLine: '#c83c84',
    hill: '#1c102c', farCity: '#241636', facades: ['#221834', '#2a1e40', '#1c142c', '#302448'],
    midWindow: '#441848', midRoof: '#281436',
    sun: '#ff90b0', moon: '#e0d0f0',
    starAlpha: 0.3, cloud: '#341834', cloudAlpha: 0.5,
    windowGlow: 1, lampGlow: 1, hazeAlpha: 0.35,
  },
  {
    t: 1440,
    skyTop: '#060410', skyBottom: '#180a28',
    groundA: '#181e24', groundB: '#161c22', road: '#221c2a', shoulder: '#322c38',
    rumbleA: '#982060', rumbleB: '#542040', laneLine: '#b0c4cc', centerLine: '#b83478',
    hill: '#160c24', farCity: '#1e122e', facades: ['#1e142e', '#261a38', '#181026', '#2a1e40'],
    midWindow: '#3c1440', midRoof: '#221030',
    sun: '#ff90b0', moon: '#e0d0f0',
    starAlpha: 0.2, cloud: '#2a122c', cloudAlpha: 0.45,
    windowGlow: 1, lampGlow: 1, hazeAlpha: 0.3,
  },
];

/**
 * Retro: warm faded 8-bit memory. Cream skies, desaturated sage ground,
 * amber lamps, mustard centre line, generous haze — a SNES cartridge-box
 * wash that never gets as black as the default night.
 */
const RETRO: readonly Palette[] = [
  {
    t: 270,
    skyTop: '#2a2440', skyBottom: '#6a5068',
    groundA: '#4a5a40', groundB: '#44543c', road: '#4a4440', shoulder: '#6a6258',
    rumbleA: '#a06048', rumbleB: '#8a7a6a', laneLine: '#e8dcc0', centerLine: '#c89838',
    hill: '#5a6a50', farCity: '#6a6478', facades: ['#7a6a68', '#847472', '#6e605e', '#8c7c78'],
    midWindow: '#584a4a', midRoof: '#625452',
    sun: '#ffd890', moon: '#f0e8d8',
    starAlpha: 0.5, cloud: '#7a6478', cloudAlpha: 0.55,
    windowGlow: 0.6, lampGlow: 0.7, hazeAlpha: 0.25,
  },
  {
    t: 360,
    skyTop: '#7a5878', skyBottom: '#e8a070',
    groundA: '#5a7048', groundB: '#546a44', road: '#524c46', shoulder: '#786e60',
    rumbleA: '#a86448', rumbleB: '#94826e', laneLine: '#ece0c4', centerLine: '#cc9c3c',
    hill: '#66765a', farCity: '#767082', facades: ['#82726e', '#8c7c78', '#766864', '#948480'],
    midWindow: '#605250', midRoof: '#6a5c58',
    sun: '#ffd890', moon: '#f0e8d8',
    starAlpha: 0.1, cloud: '#e0b090', cloudAlpha: 0.7,
    windowGlow: 0.3, lampGlow: 0.35, hazeAlpha: 0.45,
  },
  {
    t: 540,
    skyTop: '#88a8b8', skyBottom: '#d8c8a0',
    groundA: '#6a8458', groundB: '#647e54', road: '#58524c', shoulder: '#7c7264',
    rumbleA: '#ac684c', rumbleB: '#988672', laneLine: '#f0e4c8', centerLine: '#d0a040',
    hill: '#728264', farCity: '#7e788a', facades: ['#887874', '#92827e', '#7c6e6a', '#9a8a86'],
    midWindow: '#665856', midRoof: '#70625e',
    sun: '#fff0c0', moon: '#f0e8d8',
    starAlpha: 0, cloud: '#e8d8bc', cloudAlpha: 0.8,
    windowGlow: 0, lampGlow: 0, hazeAlpha: 0.2,
  },
  {
    t: 720,
    skyTop: '#78a0ac', skyBottom: '#b8c0a8',
    groundA: '#6e885c', groundB: '#688258', road: '#5c5650', shoulder: '#807668',
    rumbleA: '#b06c50', rumbleB: '#9c8a76', laneLine: '#f2e6ca', centerLine: '#d4a444',
    hill: '#768668', farCity: '#827c8e', facades: ['#8c7c78', '#968682', '#80726e', '#9e8e8a'],
    midWindow: '#6a5c5a', midRoof: '#746662',
    sun: '#fff0c0', moon: '#f0e8d8',
    starAlpha: 0, cloud: '#ece0c4', cloudAlpha: 0.82,
    windowGlow: 0, lampGlow: 0, hazeAlpha: 0.15,
  },
  {
    t: 1020,
    skyTop: '#7c98a4', skyBottom: '#f0a858',
    groundA: '#6c8458', groundB: '#667e54', road: '#5a544e', shoulder: '#7e7466',
    rumbleA: '#b47054', rumbleB: '#a08e7a', laneLine: '#f0e2c6', centerLine: '#d8a848',
    hill: '#748466', farCity: '#807a8c', facades: ['#8a7a76', '#948480', '#7e706c', '#9c8c88'],
    midWindow: '#685a58', midRoof: '#726460',
    sun: '#ffe0a0', moon: '#f0e8d8',
    starAlpha: 0, cloud: '#f0d8b0', cloudAlpha: 0.8,
    windowGlow: 0, lampGlow: 0, hazeAlpha: 0.4,
  },
  {
    t: 1140,
    skyTop: '#584868', skyBottom: '#e07858',
    groundA: '#607850', groundB: '#5a724c', road: '#544e48', shoulder: '#786e60',
    rumbleA: '#aa664a', rumbleB: '#96846e', laneLine: '#e8dabc', centerLine: '#cc9c3c',
    hill: '#6a7a5e', farCity: '#7a7486', facades: ['#847470', '#8e7e7a', '#786a66', '#968682'],
    midWindow: '#625452', midRoof: '#6c5e5a',
    sun: '#ffb870', moon: '#f0e8d8',
    starAlpha: 0.1, cloud: '#e0a888', cloudAlpha: 0.72,
    windowGlow: 0.4, lampGlow: 0.45, hazeAlpha: 0.45,
  },
  {
    t: 1260,
    skyTop: '#1a1420', skyBottom: '#382c30',
    groundA: '#485840', groundB: '#42523c', road: '#48423e', shoulder: '#665e54',
    rumbleA: '#985840', rumbleB: '#847464', laneLine: '#d8ccae', centerLine: '#b88830',
    hill: '#546448', farCity: '#625c6e', facades: ['#72625e', '#7c6c68', '#665854', '#847470'],
    midWindow: '#544644', midRoof: '#5e504c',
    sun: '#ffd890', moon: '#f0e8d8',
    starAlpha: 0.7, cloud: '#54424a', cloudAlpha: 0.5,
    windowGlow: 0.85, lampGlow: 0.9, hazeAlpha: 0.2,
  },
  {
    t: 1440,
    skyTop: '#120e18', skyBottom: '#2a2026',
    groundA: '#3e4e38', groundB: '#3a4834', road: '#403a36', shoulder: '#5c544a',
    rumbleA: '#8c5038', rumbleB: '#786858', laneLine: '#ccc0a4', centerLine: '#ac7c28',
    hill: '#4a5a40', farCity: '#565062', facades: ['#685854', '#72625e', '#5c4e4a', '#7a6a66'],
    midWindow: '#4c3e3c', midRoof: '#564844',
    sun: '#ffd890', moon: '#f0e8d8',
    starAlpha: 0.85, cloud: '#46363e', cloudAlpha: 0.45,
    windowGlow: 0.95, lampGlow: 1, hazeAlpha: 0.15,
  },
];

/**
 * Neon (T3): synthwave grid-era art direction. Deep indigo skies with a
 * hot-pink horizon band, near-black ground, violet road, cyan lane lines,
 * magenta centre line, near-black facades with dense neon window rows
 * (windowGlow stays lit all day — the city never goes dark).
 */
const NEON: readonly Palette[] = [
  {
    t: 270,
    skyTop: '#0a0620', skyBottom: '#3a1050',
    groundA: '#0e0a18', groundB: '#0c0814', road: '#1a1030', shoulder: '#241a3c',
    rumbleA: '#ff2fd6', rumbleB: '#20c8e0', laneLine: '#35f0ff', centerLine: '#ff2fd6',
    hill: '#140a28', farCity: '#1c1038', facades: ['#0e081c', '#120a22', '#0c0618', '#160c28'],
    midWindow: '#e02fd0', midRoof: '#180e2e',
    sun: '#ff6ec8', moon: '#7ef0ff',
    starAlpha: 0.5, cloud: '#241040', cloudAlpha: 0.5,
    windowGlow: 1, lampGlow: 1, hazeAlpha: 0.3,
  },
  {
    t: 360,
    skyTop: '#2a1050', skyBottom: '#ff5fa8',
    groundA: '#12101c', groundB: '#100e18', road: '#201438', shoulder: '#2a1c44',
    rumbleA: '#ff3fd6', rumbleB: '#28d8f0', laneLine: '#40f2ff', centerLine: '#ff35d0',
    hill: '#180c30', farCity: '#221244', facades: ['#140c24', '#180e2a', '#120a20', '#1c1230'],
    midWindow: '#f03fd0', midRoof: '#1e1034',
    sun: '#ff7ad0', moon: '#8ef4ff',
    starAlpha: 0.15, cloud: '#3a1858', cloudAlpha: 0.6,
    windowGlow: 0.7, lampGlow: 0.8, hazeAlpha: 0.45,
  },
  {
    t: 540,
    skyTop: '#180a38', skyBottom: '#e0569a',
    groundA: '#141220', groundB: '#12101c', road: '#241640', shoulder: '#2e1e4c',
    rumbleA: '#ff45da', rumbleB: '#30e0f4', laneLine: '#48f4ff', centerLine: '#ff3ad2',
    hill: '#1c1038', farCity: '#26144c', facades: ['#160e26', '#1a102c', '#140c22', '#1e1432'],
    midWindow: '#e44ad4', midRoof: '#221238',
    sun: '#ff8ad8', moon: '#8ef4ff',
    starAlpha: 0.05, cloud: '#422064', cloudAlpha: 0.65,
    windowGlow: 0.5, lampGlow: 0.5, hazeAlpha: 0.4,
  },
  {
    t: 720,
    skyTop: '#140834', skyBottom: '#ff6ab8',
    groundA: '#161426', groundB: '#141222', road: '#261844', shoulder: '#302050',
    rumbleA: '#ff49dc', rumbleB: '#34e4f8', laneLine: '#4cf6ff', centerLine: '#ff3ed4',
    hill: '#1e123c', farCity: '#281650', facades: ['#181028', '#1c122e', '#160e24', '#201634'],
    midWindow: '#e850d8', midRoof: '#24143c',
    sun: '#ff92dc', moon: '#90f6ff',
    starAlpha: 0, cloud: '#48246c', cloudAlpha: 0.7,
    windowGlow: 0.4, lampGlow: 0.45, hazeAlpha: 0.45,
  },
  {
    t: 1020,
    skyTop: '#1c0a40', skyBottom: '#ff7088',
    groundA: '#151224', groundB: '#131020', road: '#281a48', shoulder: '#322254',
    rumbleA: '#ff4ede', rumbleB: '#38e8fc', laneLine: '#50f8ff', centerLine: '#ff42d8',
    hill: '#201440', farCity: '#2a1854', facades: ['#1a122a', '#1e1430', '#181026', '#221836'],
    midWindow: '#ec54dc', midRoof: '#281640',
    sun: '#ff9ae0', moon: '#90f6ff',
    starAlpha: 0.02, cloud: '#4c2870', cloudAlpha: 0.65,
    windowGlow: 0.5, lampGlow: 0.5, hazeAlpha: 0.45,
  },
  {
    t: 1140,
    skyTop: '#12063a', skyBottom: '#ff4fa0',
    groundA: '#131022', groundB: '#110e1e', road: '#2a1c4a', shoulder: '#342456',
    rumbleA: '#ff52e0', rumbleB: '#3cecf8', laneLine: '#54faff', centerLine: '#ff46da',
    hill: '#221644', farCity: '#2c1a58', facades: ['#1c142c', '#201632', '#1a1228', '#241a38'],
    midWindow: '#f058e0', midRoof: '#2a1844',
    sun: '#ff64c0', moon: '#8ef4ff',
    starAlpha: 0.2, cloud: '#482468', cloudAlpha: 0.6,
    windowGlow: 0.75, lampGlow: 0.85, hazeAlpha: 0.5,
  },
  {
    t: 1260,
    skyTop: '#08041c', skyBottom: '#2a0f4a',
    groundA: '#0e0c18', groundB: '#0c0a14', road: '#1c1236', shoulder: '#261a42',
    rumbleA: '#f03ad0', rumbleB: '#28c8e0', laneLine: '#46f0ff', centerLine: '#f838d4',
    hill: '#120828', farCity: '#1a0e38', facades: ['#100a1e', '#140c24', '#0e081a', '#180e2a'],
    midWindow: '#d838c8', midRoof: '#1c1030',
    sun: '#ff6ec8', moon: '#7ef0ff',
    starAlpha: 0.6, cloud: '#301450', cloudAlpha: 0.5,
    windowGlow: 1, lampGlow: 1, hazeAlpha: 0.35,
  },
  {
    t: 1440,
    skyTop: '#050214', skyBottom: '#1e0a3c',
    groundA: '#0a0812', groundB: '#080610', road: '#160e2c', shoulder: '#20163a',
    rumbleA: '#e030c4', rumbleB: '#24bcd6', laneLine: '#40e8ff', centerLine: '#ee30cc',
    hill: '#0e0620', farCity: '#160c30', facades: ['#0c0818', '#100a1e', '#0a0614', '#140c24'],
    midWindow: '#c830b8', midRoof: '#180e2a',
    sun: '#ff6ec8', moon: '#7ef0ff',
    starAlpha: 0.85, cloud: '#281048', cloudAlpha: 0.45,
    windowGlow: 1, lampGlow: 1, hazeAlpha: 0.3,
  },
];

export const THEMES: readonly ThemeDef[] = [
  {
    id: 'chillwave',
    name: 'Chillwave',
    tagline: 'The original — pastel sunsets, teal nights, warm lamps',
    keyframes: CHILLWAVE,
    accent: '#ffd27a',
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk',
    tagline: 'Perpetual late-night — smog, neon signage, wet asphalt',
    keyframes: CYBERPUNK,
    accent: '#ff3fa8',
  },
  {
    id: 'neon',
    name: 'Neon',
    tagline: 'Synthwave grid era — indigo skies, hot-pink horizon, cyan lanes',
    keyframes: NEON,
    accent: '#40f4ff',
  },
  {
    id: 'retro',
    name: 'Retro',
    tagline: 'Warm 8-bit memory — cream skies, amber lamps, cartridge wash',
    keyframes: RETRO,
    accent: '#ffb03c',
  },
];

export const THEME_IDS = THEMES.map((t) => t.id) as string[];

export function themeById(id: string): ThemeDef {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

export type ThemeId = (typeof THEMES)[number]['id'];