// Stage 1 content: objectives, bonus tasks, inventory items and catalog entries. Pure data.
import type { BonusId, ItemId, ObjectiveId } from '../state/simulation-state-types.ts';

export interface ObjectiveDef { id: ObjectiveId; text: string; room: string; target: string }
/** The checklist you start with. They are hints, and can be done in any order that works. */
export const OBJECTIVES: ObjectiveDef[] = [
  { id: 'checkin', text: 'Check in at the front desk for your 10:00 with Dr. Rostova', room: 'Atrium', target: 'frontdesk' },
  { id: 'keycard', text: 'Nadia is dead. Find a staff keycard in the Security Office', room: 'Security Office', target: 'keycard' },
  { id: 'office', text: "Look for Dr. Rostova in her office at the east end", room: "Director's Office", target: 'polaroid' },
  { id: 'clipboard', text: 'Find the breaker restart order (maintenance takes breaks)', room: 'Break Room', target: 'clipboard' },
  { id: 'power', text: 'Restore power at the breakers in Electrical', room: 'Electrical', target: 'breaker1' },
  { id: 'frequency', text: 'Tune the containment lock in the Server Room', room: 'Server Room', target: 'tuner' },
  { id: 'exit', text: 'Open the blast door and take the goods lift', room: 'Goods Lift', target: 'blastPanel' },
];

export interface BonusDef { id: BonusId; text: string; hint: string }
/** Bonus tasks show as blanks until you stumble on them. */
export const BONUSES: BonusDef[] = [
  { id: 'dictaphone', text: "Find Tomas's recorder", hint: 'Somewhere cold.' },
  { id: 'tag', text: "Take K-6's specimen tag from its pen", hint: 'Where it was kept.' },
  { id: 'vial', text: 'Find the potentiator vial', hint: 'A bench in the wet lab.' },
  { id: 'hidden', text: 'Stay hidden while K-6 passes close by', hint: 'Lockers, desks, tables.' },
];

export type Shape = 'phone' | 'key' | 'lanyard' | 'rifle' | 'card' | 'photo' | 'clipboard' | 'recorder' | 'tag' | 'vial' | 'smg' | 'flamer';
export interface ItemDef {
  id: ItemId; name: string; shape: Shape; desc: string;
  /** Text printed on the item itself. `{freq}` and `{breakers}` are filled from the run's seed. */
  front: string[]; back: string[];
  clue?: string;
}
export const ITEMS: Record<ItemId, ItemDef> = {
  phone: {
    id: 'phone', name: 'Your phone', shape: 'phone',
    desc: 'Torch on [F]. One voicemail, 09:48, from Dr. Rostova: "Julian, it\'s Elena. Something has happened downstairs. Stay in the atrium, whatever you hear. I\'ll come up to you." No signal since.',
    front: ['09:58', 'SAT 13 JUNE', 'No service', '1 voicemail'], back: ['J. VANCE'],
  },
  carkey: {
    id: 'carkey', name: 'Car key', shape: 'key',
    desc: 'Your rental car is in visitor bay 4 upstairs. The fob still has the rental company tag.',
    front: ['BAY 4'], back: [''],
  },
  badge: {
    id: 'badge', name: 'Visitor pass', shape: 'card',
    desc: 'Nadia handed it over at the front desk before she went to fetch Dr. Rostova. It opens nothing past the atrium.',
    front: ['VISITOR', 'DR. J. VANCE', '10:00 E. ROSTOVA', 'SAT 13 JUN'], back: ['Escort required', 'beyond this point'],
  },
  lanyard: {
    id: 'lanyard', name: "Nadia's lanyard", shape: 'lanyard',
    desc: 'Torn at the clip. The card reads NADIA OKAFOR, EXECUTIVE ASSISTANT. There is a smear of something on the strap.',
    front: ['N. OKAFOR', 'EXEC. ASSISTANT'], back: ['Kessler Annex'],
  },
  tranq: {
    id: 'tranq', name: 'Dart rifle', shape: 'rifle',
    desc: 'Single-shot tranquilizer rifle from the guard armory. Each dart puts K-6 down for about 20 seconds. Very little ammo.',
    front: ['SEDATIVE DARTS', 'CAL. 11MM'], back: [''],
  },
  keycard: {
    id: 'keycard', name: 'Security keycard', shape: 'card',
    desc: 'Level B access card. Opens locked offices on this floor.',
    front: ['KESSLER ANNEX', 'LEVEL B ACCESS', 'T. REYES', 'SECURITY'], back: ['If found, return to', 'Security, Sub-level B', 'MAG STRIPE ▮▮▮▮▮▮▮▮▮'],
  },
  polaroid: {
    id: 'polaroid', name: 'Photo of pen 2', shape: 'photo',
    desc: 'An instant photo of K-6 in its pen. There is handwriting on the back.',
    front: ['K-6, day 41'], back: ['lock tuner', '{freq} MHz', "don't let Okafor", 'reset it AGAIN'],
    clue: 'The containment lock frequency is written on the back.',
  },
  clipboard: {
    id: 'clipboard', name: 'Maintenance clipboard', shape: 'clipboard',
    desc: 'Work orders from the night shift. One page is a power restart procedure.',
    front: ['WORK ORDER 4471', 'MAIN BREAKERS', 'Restart order:', '  {breakers}', 'Wrong order trips', 'the whole panel. — T.O.'], back: ['Also who took my mug.'],
    clue: 'The breaker restart order is on the top sheet.',
  },
  dictaphone: {
    id: 'dictaphone', name: "Tomas's recorder", shape: 'recorder',
    desc: 'Tomas Reyes, whispering: "09:40. It took Priya in the wet lab. The phones are dead and I cannot raise the front desk. Nadia is out there with a visitor due at ten. It hunts the light. Whoever hears this, keep your torch OFF..." The tape runs on in silence.',
    front: ['T. REYES', 'SECURITY'], back: ['DO NOT ERASE'],
  },
  tag: {
    id: 'tag', name: 'Specimen tag K-6', shape: 'tag',
    desc: 'Ear tag cut from the pen. Mass 410 kg. Hearing range noted at 30 m+. "Avoids open flame. Do NOT use lights in pen 2."',
    front: ['K-6', 'WADER', '410 kg'], back: ['PEN 2', 'HEARING ++', 'LIGHT ATTRACTS'],
  },
  vial: {
    id: 'vial', name: 'Potentiator vial', shape: 'vial',
    desc: 'Serum that makes sedatives last longer. Loaded into your dart rifle: darts now keep K-6 down 10 seconds longer.',
    front: ['B-7', 'POTENTIATOR'], back: ['for tranq use only'],
  },
  smg: {
    id: 'smg', name: 'Stun SMG', shape: 'smg',
    desc: 'Fires rubber rounds. Lots of ammo, short effect: enough hits stagger K-6 and make it run. It is never lethal.',
    front: ['RUBBER ROUNDS ONLY'], back: [''],
  },
  flame: {
    id: 'flame', name: 'Thermal deterrent', shape: 'flamer',
    desc: 'A short-range flame projector used to clear specimen pens. K-6 bolts from open flame. It scares, it does not kill.',
    front: ['THERMAL', 'DETERRENT'], back: [''],
  },
};

export interface CatalogDef { id: string; kind: 'creature' | 'object'; name: string; desc: string; traits?: string[] }
export const CATALOG: CatalogDef[] = [
  {
    id: 'k6', kind: 'creature', name: "Specimen K-6 ('Wader')",
    desc: 'A slender, long-tailed predator about 3.6 m from snout to tail. Pale, clouded eyes; it relies on hearing more than sight.',
    traits: [
      'Hears footsteps and gunfire from far away. Crouch to stay quiet.',
      'Drawn to light. A lit flashlight shows it where you are, even when you hide.',
      'Raises its head and clicks before it charges.',
      'Tranquilizer dart: down for about 20 seconds.',
      'Stun rounds: enough hits make it stagger and run off.',
      'Flame: it bolts at once.',
      'It cannot be killed.',
    ],
  },
  {
    id: 'phantom', kind: 'creature', name: 'The figure (unconfirmed)',
    desc: 'Only seen when things feel wrong. It is never where you look twice, and it never shows on any sensor that matters.',
    traits: ['Vanishes when approached.', 'Whistles.', 'May not be real.'],
  },
  { id: 'phone', kind: 'object', name: 'Your phone', desc: 'Torch, clock, one voicemail. No signal underground.' },
  { id: 'badge', kind: 'object', name: 'Visitor pass', desc: 'Your name, a 10:00 meeting with Dr. Rostova, and "escort required".' },
  { id: 'lanyard', kind: 'object', name: "Nadia's lanyard", desc: ITEMS.lanyard.desc },
  { id: 'remains', kind: 'object', name: 'Remains', desc: 'Someone who worked here. K-6 got to them before you did.' },
  { id: 'tranq', kind: 'object', name: 'Dart rifle', desc: 'Single-shot tranquilizer rifle. Little ammo, long sedation.' },
  { id: 'smg', kind: 'object', name: 'Stun SMG', desc: 'Rubber rounds, lots of them. Short effect and loud.' },
  { id: 'flame', kind: 'object', name: 'Thermal deterrent', desc: 'Short reach, burns fuel fast. Makes K-6 flee at once.' },
  { id: 'lure', kind: 'object', name: 'Acoustic lure', desc: 'Throw it and it chirps for a few seconds. K-6 goes to check.' },
  { id: 'locker', kind: 'object', name: 'Locker', desc: 'Press E to hide. Safe unless K-6 saw you get in, or your light is on.' },
  { id: 'deskhide', kind: 'object', name: 'Desk or table', desc: 'Press E to crawl under. Same rules as a locker: dark and quiet.' },
  { id: 'supply', kind: 'object', name: 'Supply cabinet', desc: 'Refills darts, stun rounds, fuel and lures.' },
  { id: 'breakers', kind: 'object', name: 'Main breakers', desc: 'Must be restarted in the right order or the panel trips.' },
  { id: 'tuner', kind: 'object', name: 'Containment lock tuner', desc: 'Steps through lock frequencies. Needs power.' },
  { id: 'blastdoor', kind: 'object', name: 'Blast door', desc: 'Needs a keycard, power and the right lock frequency.' },
  { id: 'pens', kind: 'object', name: 'Specimen pens', desc: 'Three holding pens. Pen 2 has been bent open from the inside.' },
  { id: 'keycard', kind: 'object', name: 'Security keycard', desc: ITEMS.keycard.desc },
  { id: 'polaroid', kind: 'object', name: 'Photo of pen 2', desc: ITEMS.polaroid.desc },
  { id: 'clipboard', kind: 'object', name: 'Maintenance clipboard', desc: ITEMS.clipboard.desc },
  { id: 'dictaphone', kind: 'object', name: 'Recorder', desc: 'Tomas the guard kept a voice log after K-6 got out.' },
  { id: 'tag', kind: 'object', name: 'Specimen tag', desc: 'Data on K-6, cut from the pen.' },
  { id: 'vial', kind: 'object', name: 'Potentiator vial', desc: ITEMS.vial.desc },
];
