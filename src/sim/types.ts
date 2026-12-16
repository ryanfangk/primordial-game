// Headless simulation types. Nothing in src/sim may import three.js, the DOM or Web Audio,
// so the same state machine can later run on a server or be replayed for co-op.

export type Stage = 0 | 1 | 2; // 0 Normal, 1 Slightly Off, 2 Uncanny
export const STAGE_NAMES = ['Normal', 'Slightly Off', 'Uncanny'] as const;

export type Stance = 'walk' | 'sprint' | 'crouch';
export type ToolId = 'dart' | 'lure' | 'flashlight' | 'tracker';
export type TaskId = 'keycard' | 'power' | 'frequency' | 'door' | 'exit';
export type PuzzleId = 'breakers' | 'frequency';

export interface Vec2 { x: number; z: number; }
export interface Box { minX: number; maxX: number; minZ: number; maxZ: number; height: number; id?: string; }

// ---- Commands (the only way anything changes the world) ----
export type Command =
  | { type: 'MOVE'; playerId: string; forward: number; strafe: number; sprint: boolean; crouch: boolean }
  | { type: 'LOOK'; playerId: string; yaw: number; pitch: number }
  | { type: 'JUMP'; playerId: string }
  | { type: 'INTERACT'; playerId: string }
  | { type: 'USE_TOOL'; playerId: string; tool: ToolId; active?: boolean }
  | { type: 'COMPLETE_TASK'; playerId: string; taskId: TaskId }
  | { type: 'SOLVE_PUZZLE'; playerId: string; puzzleId: PuzzleId; input: number }
  | { type: 'SET_STAGE'; stage: Stage }
  | { type: 'RESET' };

// ---- Events (output of a tick; render/audio react to these) ----
export type SimEvent =
  | { type: 'footstep'; playerId: string; stance: Stance; x: number; z: number }
  | { type: 'jump'; playerId: string }
  | { type: 'interact'; id: string; ok: boolean }
  | { type: 'task_complete'; taskId: TaskId }
  | { type: 'puzzle_progress'; puzzleId: PuzzleId; value: number }
  | { type: 'puzzle_solved'; puzzleId: PuzzleId }
  | { type: 'puzzle_fail'; puzzleId: PuzzleId }
  | { type: 'door_open'; id: string }
  | { type: 'dart_fire'; x: number; z: number }
  | { type: 'dart_hit'; x: number; z: number }
  | { type: 'dart_miss'; x: number; z: number }
  | { type: 'lure_throw'; x: number; z: number }
  | { type: 'lure_land'; x: number; z: number }
  | { type: 'lure_end'; x: number; z: number }
  | { type: 'creature_vocal'; kind: 'chuff' | 'click' | 'hiss' | 'sigh'; x: number; z: number }
  | { type: 'mimic'; x: number; z: number }
  | { type: 'startle'; playerId: string; x: number; z: number }
  | { type: 'blackout'; playerId: string }
  | { type: 'stage_change'; stage: Stage }
  | { type: 'tracker_ping'; dist: number }
  | { type: 'phantom_whistle'; x: number; z: number }
  | { type: 'phantom_vanish'; x: number; z: number }
  | { type: 'refill' }
  | { type: 'tool_toggle'; tool: ToolId; on: boolean }
  | { type: 'message'; text: string; tone: 'info' | 'good' | 'warn' }
  | { type: 'reset' };

// ---- State ----
export interface PlayerState {
  id: string;
  pos: Vec2;
  yaw: number;   // 0 = facing -z (north)
  pitch: number; // carried for render/network; sim logic is planar
  height: number; // feet above the floor (jumping); collision stays planar
  vy: number;     // vertical speed, m/s
  intent: { forward: number; strafe: number; sprint: boolean; crouch: boolean };
  stance: Stance;
  speed: number;
  noise: number;       // 0..1 current noise radius factor
  strideAcc: number;
  composure: number;   // 0..100, non-lethal "health"
  darts: number;
  lures: number;
  dartCooldown: number;
  flashlight: boolean;
  trackerUp: boolean;
  pingTimer: number;
  hasKeycard: boolean;
  checkpoint: Vec2;
}

export type CreatureMode = 'wander' | 'investigate' | 'stalk' | 'hesitate' | 'listen' | 'sedated' | 'lured' | 'recover' | 'frozen';

export interface CreatureState {
  id: string;
  kind: 'wader';
  pos: Vec2;
  heading: number;
  speed: number;
  mode: CreatureMode;
  modeTime: number;      // time remaining in timed modes
  target: Vec2;
  lostSight: number;
  mimicTimer: number;
  vocalTimer: number;
  observed: boolean;     // true while a player is looking at it (stage 2 logic)
}

export interface PhantomState {
  active: boolean;
  pos: Vec2;
  visible: boolean;
  relocateTimer: number;
  whistleTimer: number;
  moving: number; // >0 while "moving" (shows on tracker)
}

export interface LureState { active: boolean; pos: Vec2; time: number; }

export interface TrackerContact { x: number; z: number; kind: 'real' | 'echo' | 'phantom'; life: number; }

export interface Interactable { id: string; pos: Vec2; label: string; }

export interface SimState {
  seed: number;
  rng: number;          // mulberry32 state
  tick: number;
  time: number;
  stage: Stage;
  manualStage: boolean; // user overrode progression with SET_STAGE
  players: Record<string, PlayerState>;
  creatures: CreatureState[];
  phantom: PhantomState;
  lure: LureState;
  echoes: TrackerContact[];
  tasks: Record<TaskId, boolean>;
  breakerOrder: number[];   // order of breaker indices to flip
  breakerInput: number[];   // flipped so far
  freqIndex: number;
  freqTarget: number;
  doorOpen: boolean;
  complete: boolean;
  flicker: number;          // 0..1 light flicker amount this tick (deterministic)
}
