/**
 * Billboard content: generic puns plus a few portfolio-referencing easter
 * eggs (decision 5 in PLAN_V3). Two lines max, ≤14 chars per line.
 */

export interface BillboardContent {
  lines: [string, string];
  /** Easter eggs are rarer; kept separate so placement can weight them. */
  egg: boolean;
}

export const GENERIC_BILLBOARDS: readonly [string, string][] = [
  ['GONZ COLA', 'MORE PIXEL!'],
  ['PNP MOTORS', 'PROTOTYPE LATER'],
  ['KERNING & SONS', 'TRACKING 1991'],
  ['LOREM IPSUM', 'NO CONTENT'],
  ['16-BIT ENERGY', 'NOW WITH BITS'],
  ['DIAL-UP & TOWNS', '56K TOWING'],
  ['CHEAP GREY', 'LESS BLUE NOW'],
  ['TOFU OIL', 'BEAN EFFICIENT'],
  ['HYPERLOOP BUS', 'ARRIVES: SOON'],
  ['PIXEL CAT', 'CUTEST ON ROUTE'],
  ['MOSS & FOG', 'SPORING GOOD'],
  ['RETRO SHADE', 'SPF 1991'],
];

export const EGG_BILLBOARDS: readonly [string, string][] = [
  ['GONZHOME', 'ALL ROADS HERE'],
  ['LAUNCHPAD', 'FUNDING FUTURES'],
  ['PNPDAILY', 'DAILY DOSE'],
  ['HELLO FROM', 'PHASE 7'],
  ['DEAL WITH IT', 'RESPONSIBLY'],
];

export const EGG_CHANCE = 0.2;