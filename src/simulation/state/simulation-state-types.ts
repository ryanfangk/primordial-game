// Headless simulation types. Nothing in src/sim may import three.js, the DOM or Web Audio,
// so the same state machine can later run on a server or be replayed for co-op.

export type Stage = 0 | 1 | 2; // 0 Normal, 1 Slightly Off, 2 Uncanny
export const STAGE_NAMES = ['Normal', 'Slightly Off', 'Uncanny'] as const;

export type Stance = 'walk' | 'sprint' | 'crouch';
export type WeaponId = 'tranq' | 'smg' | 'flame';
export type ToolId = 'flashlight' | 'lure';
export type Difficulty = 'story' | 'normal' | 'hard' | 'realism';
export type ItemId = 'phone' | 'carkey' | 'badge' | 'tranq' | 'lanyard' | 'keycard' | 'polaroid' | 'clipboard' | 'dictaphone' | 'tag' | 'vial' | 'smg' | 'flame';
export type ObjectiveId = 'checkin' | 'keycard' | 'office' | 'clipboard' | 'power' | 'frequency' | 'exit';
export type BonusId = 'dictaphone' | 'tag' | 'vial' | 'hidden';
export type PuzzleId = 'breakers' | 'frequency';
export type CutsceneId = 'intro' | 'power' | 'office' | 'ending';

export interface Vec2 { x: number; z: number; }
export interface Box { minX: number; maxX: number; minZ: number; maxZ: number; height: number; id?: string; }

// ---- Commands (the only way anything changes the world) ----
export type Command =
  | { type: 'MOVE'; playerId: string; forward: number; strafe: number; sprint: boolean; crouch: boolean }
  | { type: 'LOOK'; playerId: string; yaw: number; pitch: number }
  | { type: 'JUMP'; playerId: string }
  | { type: 'INTERACT'; playerId: string }
  | { type: 'TRIGGER'; playerId: string; down: boolean }
  | { type: 'SWITCH_WEAPON'; playerId: string; weapon: WeaponId | 'next' | 'prev' }
  | { type: 'RELOAD'; playerId: string }
  | { type: 'USE_TOOL'; playerId: string; tool: ToolId; active?: boolean }
  | { type: 'SOLVE_PUZZLE'; playerId: string; puzzleId: PuzzleId; input: number }
  | { type: 'SET_STAGE'; stage: Stage }
  | { type: 'RESET' };

// ---- Events (output of a tick; render/audio/HUD react to these) ----
export type SimEvent =
  | { type: 'footstep'; playerId: string; stance: Stance; x: number; z: number }
  | { type: 'jump'; playerId: string }
  | { type: 'interact'; id: string; ok: boolean }
  | { type: 'pickup'; item: ItemId }
  | { type: 'objective'; id: ObjectiveId }
  | { type: 'bonus'; id: BonusId }
  | { type: 'catalog'; id: string }
  | { type: 'cutscene'; id: CutsceneId }
  | { type: 'puzzle_progress'; puzzleId: PuzzleId; value: number }
  | { type: 'puzzle_solved'; puzzleId: PuzzleId }
  | { type: 'puzzle_fail'; puzzleId: PuzzleId }
  | { type: 'door_open'; id: string }
  | { type: 'shot'; weapon: WeaponId; x: number; z: number; hx: number; hz: number; hit: boolean }
  | { type: 'flame'; on: boolean }
  | { type: 'reload'; weapon: WeaponId }
  | { type: 'dry_fire'; weapon: WeaponId }
  | { type: 'weapon'; weapon: WeaponId }
  | { type: 'lure_throw'; x: number; z: number }
  | { type: 'lure_land'; x: number; z: number }
  | { type: 'lure_end'; x: number; z: number }
  | { type: 'creature_vocal'; kind: 'chuff' | 'click' | 'hiss' | 'sigh' | 'shriek'; x: number; z: number }
  | { type: 'creature_spotted'; x: number; z: number }
  | { type: 'mimic'; x: number; z: number }
  | { type: 'hide'; playerId: string; on: boolean; spot: string }
  | { type: 'found'; playerId: string; x: number; z: number }
  | { type: 'startle'; playerId: string; x: number; z: number }
  | { type: 'blackout'; playerId: string }
  | { type: 'exhausted'; playerId: string }
  | { type: 'stage_change'; stage: Stage }
  | { type: 'phantom_whistle'; x: number; z: number }
  | { type: 'phantom_vanish'; x: number; z: number }
  | { type: 'refill' }
  | { type: 'tool_toggle'; tool: ToolId; on: boolean }
  | { type: 'npc_scream'; x: number; z: number }
  | { type: 'message'; text: string; tone: 'info' | 'good' | 'warn' }
  | { type: 'reset' };

// ---- State ----
export interface Ammo { mag: number; reserve: number; }

export interface PlayerState {
  id: string;
  pos: Vec2;
  yaw: number;   // 0 = facing -z (north)
  pitch: number;
  height: number; // feet above the floor (jumping); collision stays planar
  vy: number;
  intent: { forward: number; strafe: number; sprint: boolean; crouch: boolean };
  stance: Stance;
  speed: number;
  noise: number;       // 0..1 current noise radius factor
  strideAcc: number;
  composure: number;   // 0..100, non-lethal "health"
  stamina: number;     // 0..100
  exhausted: boolean;  // ran dry; no sprinting until it recovers
  staminaDelay: number;
  weapon: WeaponId;
  weapons: WeaponId[];
  ammo: Record<WeaponId, Ammo>;
  trigger: boolean;
  fireCooldown: number;
  reloadTime: number;
  firing: boolean;     // flamethrower stream active this tick
  lures: number;
  flashlight: boolean;
  items: ItemId[];
  hidden: string | null; // hide spot id
  hideTime: number;
  checkpoint: Vec2;
  room: string;
}

export type CreatureMode =
  | 'wander' | 'investigate' | 'stalk' | 'hesitate' | 'listen' | 'sedated' | 'lured' | 'recover'
  | 'stunned' | 'flee' | 'search'
  /** Moved by a story scene, not by its own senses. */
  | 'scripted';

export interface CreatureState {
  id: string;
  pos: Vec2;
  heading: number;
  speed: number;
  mode: CreatureMode;
  modeTime: number;
  target: Vec2;
  path: Vec2[];
  repath: number;
  lostSight: number;
  pain: number;          // stun rounds absorbed (decays)
  mimicTimer: number;
  vocalTimer: number;
  observed: boolean;
  huntSpot: string | null; // hide spot it believes the player is in
  nearHidden: number;      // seconds spent near a hidden player it never found
}

export interface PhantomState { active: boolean; pos: Vec2; visible: boolean; relocateTimer: number; whistleTimer: number; moving: number; }
export interface LureState { active: boolean; pos: Vec2; time: number; }
export interface Contact { x: number; z: number; kind: 'real' | 'echo' | 'phantom'; life: number; }
export interface Interactable { id: string; pos: Vec2; label: string; room: string; }
export interface HideSpot { id: string; kind: 'locker' | 'desk'; pos: Vec2; exit: Vec2; yaw: number; room: string; }

export interface AssistantNpcState {
  pos: Vec2; yaw: number;
  phase: 'desk' | 'talking' | 'walking' | 'waiting' | 'ambush' | 'attacked' | 'dragged' | 'done';
  timer: number; lineIndex: number; waypoint: number; walking: boolean;
  /** Her phone light. */
  lightOn: boolean;
  /** Where K-6 caught her (blood pool), and how far the drag trail runs east. */
  killPos: Vec2 | null; dragX: number;
}

export interface SimState {
  seed: number;
  difficulty: Difficulty;
  rng: number;
  tick: number;
  time: number;
  stage: Stage;
  manualStage: boolean;
  players: Record<string, PlayerState>;
  creatures: CreatureState[];
  phantom: PhantomState;
  lure: LureState;
  assistant: AssistantNpcState;
  echoes: Contact[];
  objectives: Record<ObjectiveId, boolean>;
  bonus: Record<BonusId, boolean>;
  catalog: string[];        // catalog entries seen so far (creatures and objects)
  taken: string[];          // interactables already picked up
  breakerOrder: number[];
  breakerInput: number[];
  freqIndex: number;
  freqTarget: number;
  power: boolean;
  doorsOpen: string[];      // lockable doors that are open
  complete: boolean;
  flicker: number;
  cutscenes: string[];      // played (each plays once)
}
