export type TeamId = 'home' | 'away';
export type Pattern = 'solid' | 'stripes' | 'hoops' | 'half';

export interface RosterEntry { num: number; name: string; }

export interface Team {
  name: string;
  primary: string;
  secondary: string;
  numberColor: string;
  gkColor: string;
  pattern: Pattern;
  crest?: string; // data URL
  roster: RosterEntry[];
}

export type LineStyle = 'run' | 'pass' | 'dribble' | 'block' | 'double' | 'plain' | 'dashed';
export type PathMode = 'straight' | 'curve' | 'free';

export type ItemType =
  | 'ball' | 'cone' | 'disc' | 'pole' | 'flag' | 'goal' | 'minigoal'
  | 'ladder' | 'hurdle' | 'mannequin' | 'ring' | 'coach' | 'neutral' | 'ballbag';

export interface Pt { x: number; y: number; }

export interface PlayerObj {
  id: string; kind: 'player'; team: TeamId; num: number; name?: string; gk?: boolean;
  x: number; y: number;
}
export interface ItemObj {
  id: string; kind: 'item'; type: ItemType; x: number; y: number;
  rot: number; color: string; scale: number;
}
export type MovableObj = PlayerObj | ItemObj;

export interface LineObj {
  id: string; kind: 'line'; style: LineStyle; path: PathMode; pts: Pt[];
  color: string; width: number; step: number;
}
export interface ShapeObj {
  id: string; kind: 'shape'; shape: 'rect' | 'ellipse'; x1: number; y1: number; x2: number; y2: number;
  color: string; fill: boolean; dashed: boolean; step: number;
}
export interface TextObj {
  id: string; kind: 'text'; x: number; y: number; text: string; color: string; size: number; bg: boolean; step: number;
}
export type DrawObj = LineObj | ShapeObj | TextObj;
export type AnyObj = MovableObj | DrawObj;

export interface FramePos { x: number; y: number; via?: string; }

export type FieldLines =
  | 'full' | 'outline' | 'none' | 'thirds' | 'channels' | 'zones18' | 'grid' | 'positional' | 'training';
export type FieldSize = '11' | '9' | '7' | '5';
export type FieldView = 'full' | 'half' | 'third' | 'box';

export interface FieldCfg {
  lines: FieldLines;
  size: FieldSize;
  view: FieldView;
  vertical: boolean;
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

export interface Board {
  id: string;
  name: string;
  type: 'static' | 'animated';
  field: FieldCfg;
  objects: MovableObj[];
  drawings: DrawObj[];
  frames: Record<string, FramePos>[]; // index 0 is unused (base positions live on objects)
  notes: Notes;
  category?: string;
}

export interface Project {
  version: 1;
  name: string;
  teams: Record<TeamId, Team>;
  boards: Board[];
  current: string;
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
}

export type Tool =
  | 'select' | 'line' | 'shape' | 'text' | 'eraser' | 'place';
