export type TeamId = 'home' | 'away';
export type Pattern = 'solid' | 'stripes' | 'hoops' | 'half';

export type Position = '' | 'GK' | 'DEF' | 'MID' | 'FWD';
export type PlayerStatus = 'active' | 'injured' | 'suspended' | 'away';

export interface RosterEntry {
  num: number;
  name: string;
  pos?: Position;
  role?: string;      // e.g. "Mbrojtës qendror"
  foot?: 'R' | 'L' | 'B' | '';
  born?: string;      // year or date
  status?: PlayerStatus;
  notes?: string;
  shirt?: string;     // per-player kit override
  shorts?: string;
  socks?: string;
}

export interface Team {
  name: string;
  primary: string;     // shirt
  secondary: string;   // pattern / trim
  shorts: string;
  socks: string;
  numberColor: string;
  gkColor: string;
  gkShorts: string;
  pattern: Pattern;
  crest?: string; // data URL
  roster: RosterEntry[];
}

export type LineStyle = 'run' | 'pass' | 'dribble' | 'block' | 'double' | 'plain' | 'dashed';
export type PathMode = 'straight' | 'curve' | 'free';

export type ItemType =
  | 'ball' | 'cone' | 'marker' | 'pole' | 'hurdle' | 'goal' | 'ladder' | 'ring'
  | 'mannequin' | 'rebounder' | 'ballbag' | 'stick' | 'coach' | 'neutral' | 'referee'
  | 'gate' | 'fitness' | 'org';

export interface Pt { x: number; y: number; }

export interface PlayerObj {
  id: string; kind: 'player'; team: TeamId; num: number; name?: string; gk?: boolean;
  color?: string; // shirt override on the board
  scale?: number; // per-player size on the 2D board
  locked?: boolean;
  x: number; y: number;
}
export interface ItemObj {
  id: string; kind: 'item'; type: ItemType; variant: string; x: number; y: number;
  rot: number; color: string; scale: number; flipX?: boolean; flipY?: boolean; locked?: boolean;
}
export type MovableObj = PlayerObj | ItemObj;

export interface LineObj {
  id: string; kind: 'line'; style: LineStyle; path: PathMode; pts: Pt[];
  color: string; width: number; step: number; locked?: boolean;
}
export interface ShapeObj {
  id: string; kind: 'shape'; shape: 'rect' | 'ellipse'; x1: number; y1: number; x2: number; y2: number;
  color: string; fill: boolean; dashed: boolean; step: number; locked?: boolean;
}
export interface TextObj {
  id: string; kind: 'text'; x: number; y: number; text: string; color: string; size: number; bg: boolean; step: number; rot?: number; locked?: boolean;
}
export type DrawObj = LineObj | ShapeObj | TextObj;
export type AnyObj = MovableObj | DrawObj;

export interface FramePos { x: number; y: number; via?: string; }

export type FieldLines =
  | 'full' | 'outline' | 'none' | 'thirds' | 'channels' | 'zones18' | 'grid' | 'positional' | 'training';
export type FieldSize = '11' | '9' | '7' | '5' | '4' | '3';
export type FieldView = 'full' | 'half' | 'third' | 'box';

export interface FieldCfg {
  lines: FieldLines;
  size: FieldSize;
  view: FieldView;
  vertical: boolean;
  autoOrient?: boolean; // follow screen orientation
  goals: boolean;
  grass: 'stripes' | 'plain' | 'checks';
  color1: string;
  color2: string;
  lineColor: string;
}

export interface Notes {
  title: string;
  description: string;
  objectives: string;
  duration: string;
  players: string;
  equipment: string;
  coaching: string;
}

export interface Effects {
  connectors: 'none' | 'home' | 'away' | 'both';
  voronoi: boolean;
  highlights: string[]; // player / item ids with a spotlight
}

export interface Board {
  effects?: Effects;
  id: string;
  name: string;
  type: 'static' | 'animated';
  field: FieldCfg;
  objects: MovableObj[];
  drawings: DrawObj[];
  frames: Record<string, FramePos>[]; // index 0 is unused (base positions live on objects)
  notes: Notes;
  category?: string;
  age?: string;
}

// ---------- planning ----------
export type MDDay = 'MD-4' | 'MD-3' | 'MD-2' | 'MD-1' | 'MD' | 'MD+1' | 'MD+2' | '';

export interface SessionBlock {
  id: string;
  title: string;
  minutes: number;
  boardId?: string;     // linked board in the project
  notes?: string;
  intensity?: number;   // 1..5
}

export interface Session {
  id: string;
  title: string;
  date: string;         // yyyy-mm-dd
  start: string;        // hh:mm
  md: MDDay;
  focus: string;
  objective: string;
  intensity: number;    // 1..5
  blocks: SessionBlock[];
  extraEquipment: string;
}

export interface DayPlan { md: MDDay; focus: string; intensity: number; minutes: number; sessionId?: string; notes?: string; }
export interface Microcycle { weekStart: string; opponent: string; days: DayPlan[]; }

export type Presence = '' | 'P' | 'A' | 'I' | 'L'; // present, absent, injured, late
export interface AttendanceCell { s: Presence; r?: number; } // r = readiness 1..5

export interface Matchday {
  opponent: string;
  date: string;
  time: string;
  venue: string;
  competition: string;
  kit: string;
  meeting: string;
  formation: string;
  lineup: (number | null)[];   // shirt numbers in formation slot order
  bench: number[];
  captain: number | null;
  setPieces: { corners: string; freeKicks: string; penalties: string; throwIns: string };
  oppFormation: string;
  oppStrengths: string;
  oppWeaknesses: string;
  oppKeyPlayers: string;
  gamePlan: string;
  boardId?: string;
  notes: string;
}

export interface ClubData {
  sessions: Session[];
  week: Microcycle;
  attendance: Record<string, Record<number, AttendanceCell>>; // sessionId -> shirt number -> cell
  matchday: Matchday;
}

export interface Project {
  version: 2;
  name: string;
  teams: Record<TeamId, Team>;
  boards: Board[];
  current: string;
  club: ClubData;
}

export interface Settings {
  lang: 'sq' | 'en';
  theme: 'dark' | 'light';
  easing: 'smooth' | 'linear';
  stepDuration: number; // seconds
  showHomePath: boolean;
  showAwayPath: boolean;
  showBallPath: boolean;
  ballPathDashed: boolean;
  showMoveLines: boolean;
  settingsRev?: number;
  possession: boolean;
  nameOnTop: boolean;
  showNames: boolean;
  watermark: boolean;
  tokenScale: number;
  clubName: string;
  clubCrest?: string;
  imageHeight: number;
  videoHeight: number;
  videoFps: number;
  imageFormat: 'png' | 'jpeg' | 'webp';
  videoFormat: 'mp4' | 'webm' | 'gif';
  docFormat: 'pdf' | 'docx';
  penOnly: boolean; // ignore finger touches while drawing with a stylus
  show3dNumbers: boolean;
  show3dNames: boolean;
  scale3d: number;
  body3d: 'man' | 'woman' | 'kid';
  animateGK: boolean;
  skinMix: boolean;
  quality3d: 'low' | 'high';
}

export type Tool =
  | 'select' | 'line' | 'shape' | 'text' | 'eraser' | 'place';
