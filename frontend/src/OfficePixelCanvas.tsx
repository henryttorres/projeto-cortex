import { useCallback, useEffect, useRef, useState } from 'react';
import { discoverOfficeAssets, type OfficeAgentId } from './office-assets';

export type AgentVisualState = 'IDLE' | 'WALKING' | 'WORKING' | 'WAITING' | 'ALERT';

type OfficePixelRoom = {
  id: string;
  title: string;
  agents: readonly OfficeAgentId[];
};

type OfficePixelEvent = {
  type: string;
  runId: string;
  room: string;
  status: string;
  details?: string;
  timestamp: string;
};

type AdminProps = {
  mode?: 'admin';
  rooms: readonly OfficePixelRoom[];
  agentLabels: Record<OfficeAgentId, string>;
  events: readonly OfficePixelEvent[];
  selectedAgentId: OfficeAgentId;
  busyMode?: 'idle' | 'chat' | 'seed';
  activeRoute?: { fromRoomId: string; toRoomId: string; key: string; startedAt: number } | null;
  agentLatencies?: Partial<Record<OfficeAgentId, number>>;
  lastLatencyMs?: number | null;
  focusMode?: boolean;
  chatExpanded?: boolean;
  showRoster?: boolean;
  showActivity?: boolean;
  showHud?: boolean;
  onToggleRoster?: () => void;
  onToggleActivity?: () => void;
  onToggleHud?: () => void;
  onAgentSelect: (agentId: OfficeAgentId, roomId: string) => void;
};
type StudentProps = {
  mode: 'student';
  studentStatus: string;
  subjectName: string;
};
type Props = AdminProps | StudentProps;

const STUDENT_ROOMS: readonly OfficePixelRoom[] = [
  { id: 'reception', title: 'Recepção', agents: ['coordinator'] },
  { id: 'classroom', title: 'Sala de Aula Socrática', agents: ['professor'] },
];
const STUDENT_AGENT_LABELS: Record<OfficeAgentId, string> = {
  coordinator: 'Recepção',
  ingest: 'Recepção',
  security: 'Segurança',
  supervisor: 'Supervisor',
  customer: 'Acervo',
  professor: 'Professor',
  personas: 'Personas',
  bugger: 'Bugger',
};

type Point = { x: number; y: number };
type RoomGeom = {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  doorX: number;
  doorY: number;
  floorType: 'wood' | 'slate' | 'checkered' | 'parquet' | 'tech';
  accent: string;
};
type HitBox = { x: number; y: number; w: number; h: number; agentId: OfficeAgentId; roomId: string };
type HoverCard = {
  agentId: OfficeAgentId;
  roomId: string;
  state: AgentVisualState;
  detail: string;
  screenX: number;
  screenY: number;
};

type SpritePose = 'IDLE_A' | 'IDLE_B' | 'WALK_A' | 'WALK_B' | 'WORK_A' | 'WORK_B' | 'ALERT';
const SPRITE_POSES: readonly SpritePose[] = ['IDLE_A', 'IDLE_B', 'WALK_A', 'WALK_B', 'WORK_A', 'WORK_B', 'ALERT'];
const SPRITE_W = 28;
const SPRITE_H = 42;
const DRAW_W = 42;
const DRAW_H = 63;
const CHAR_DRAW_W = 34;
const CHAR_DRAW_H = 46;
const CHAR_POSE_IDLE = 0;
const CHAR_POSE_WALK_A = 1;
const CHAR_POSE_WALK_B = 2;
const CHAR_POSE_WORK_A = 3;
const CHAR_POSE_WORK_B = 4;
const CHAR_POSE_COUNT = 5;
type CharAtlasCache = Partial<Record<OfficeAgentId, HTMLCanvasElement>>;
// Verified natural facing direction of each 96x128 *-char.png artwork:
const CHAR_NATURAL_FACING: Record<OfficeAgentId, 1 | -1> = {
  coordinator: -1,
  ingest: -1,
  security: 1,
  supervisor: 1,
  customer: -1,
  professor: 1,
  personas: -1,
  bugger: 1,
};

const WORLD_W = 1480;
const WORLD_H = 920;
const BUILDING_BOUNDS = { x: 212, y: 98, w: 1056, h: 652 };
const ATRIUM_Y = 411;
const NAVY = '#0A192F';
const NAVY_MID = '#102647';
const CYAN = '#00F0FF';
const WHITE = '#FFFFFF';
const OUTLINE = '#050C18';
const ZOOM_MIN = 0.32;
const FIT_ZOOM_MIN = 0.48;
const ZOOM_MAX = 2.6;

const TILE_FILES = [
  'desk_monitor',
  'desk',
  'chair_office_up',
  'chair_office_down',
  'bookshelf',
  'filing_cabinet',
  'plant_big',
  'plant_small',
  'water_dispenser',
  'printer',
  'whiteboard',
  'window',
  'door_wood',
  'clock',
  'trash_bin',
  'mug',
  'laptop_open',
  'sofa',
  'coffee_table',
  'box_stack',
] as const;

type TileKey = typeof TILE_FILES[number];
type TileCache = Partial<Record<TileKey, HTMLImageElement>>;
type SpriteAtlas = Partial<Record<OfficeAgentId, HTMLCanvasElement>>;

const ROOM_GEOMS: readonly RoomGeom[] = [
  { id: 'reception', label: '01 RECEPÇÃO & TRIAGEM', x: 220, y: 130, w: 340, h: 238, doorX: 390, doorY: 368, floorType: 'wood', accent: '#38bdf8' },
  { id: 'security', label: '02 SEGURANÇA & SUPERVISÃO', x: 572, y: 130, w: 340, h: 238, doorX: 742, doorY: 368, floorType: 'slate', accent: '#2dd4bf' },
  { id: 'customer', label: '03 INTELIGÊNCIA & ACERVO', x: 924, y: 130, w: 336, h: 238, doorX: 1092, doorY: 368, floorType: 'parquet', accent: '#60a5fa' },
  { id: 'classroom', label: '04 SALA DE AULA SOCRÁTICA', x: 220, y: 454, w: 290, h: 286, doorX: 365, doorY: 454, floorType: 'wood', accent: '#34d399' },
  { id: 'personas', label: '05 LAB DE PERSONAS', x: 834, y: 454, w: 210, h: 286, doorX: 939, doorY: 454, floorType: 'tech', accent: '#58CDD2' },
  { id: 'bugger', label: '06 OFICINA BUGGER', x: 1050, y: 454, w: 210, h: 286, doorX: 1155, doorY: 454, floorType: 'tech', accent: '#8FE3E8' },
];

const HOME_ROOM: Record<OfficeAgentId, string> = {
  coordinator: 'reception',
  ingest: 'reception',
  security: 'security',
  supervisor: 'security',
  customer: 'customer',
  professor: 'classroom',
  personas: 'personas',
  bugger: 'bugger',
};

const WORK_SPOTS: Record<OfficeAgentId, Point> = {
  coordinator: { x: 334, y: 254 },
  ingest: { x: 487, y: 252 },
  security: { x: 668, y: 254 },
  supervisor: { x: 822, y: 254 },
  customer: { x: 1124, y: 254 },
  professor: { x: 365, y: 556 },
  personas: { x: 938, y: 570 },
  bugger: { x: 1156, y: 572 },
};

const SOCIAL_SPOTS: Record<OfficeAgentId, Point> = {
  coordinator: { x: 334, y: 254 },
  ingest: { x: 722, y: 556 },
  security: { x: 668, y: 254 },
  supervisor: { x: 610, y: 556 },
  customer: { x: 1124, y: 254 },
  professor: { x: 365, y: 556 },
  personas: { x: 578, y: 694 },
  bugger: { x: 766, y: 694 },
};

const DESK_SIDE_WAYPOINTS: Partial<Record<OfficeAgentId, Point>> = {
  coordinator: { x: 378, y: 278 },
  ingest: { x: 440, y: 278 },
  security: { x: 716, y: 278 },
  supervisor: { x: 774, y: 278 },
  customer: { x: 1076, y: 278 },
};

const TRACE_AGENT: Record<string, OfficeAgentId> = {
  reception: 'coordinator',
  ingest: 'ingest',
  security: 'security',
  supervisor: 'supervisor',
  customer: 'customer',
  professor: 'professor',
  classroom: 'professor',
  personas: 'personas',
  bugger: 'bugger',
  lacuna: 'professor',
};

const AGENT_BADGE_COLORS: Record<OfficeAgentId, string> = {
  coordinator: '#00F0FF',
  ingest: '#38bdf8',
  security: '#2dd4bf',
  supervisor: '#ffffff',
  customer: '#60a5fa',
  professor: '#34d399',
  personas: '#58CDD2',
  bugger: '#8FE3E8',
};

const CHAT_PIPELINE: readonly OfficeAgentId[] = ['coordinator', 'security', 'customer', 'professor', 'supervisor'];
const PINGPONG_AGENTS: readonly OfficeAgentId[] = ['personas', 'bugger'];
const ON_DUTY_IN_BREAK: readonly OfficeAgentId[] = ['coordinator', 'security', 'customer', 'professor'];
const LOUNGE_DOOR: Point = { x: 672, y: 454 };
const AGENT_SPEEDS: Record<OfficeAgentId, number> = {
  coordinator: 148,
  ingest: 152,
  security: 144,
  supervisor: 146,
  customer: 150,
  professor: 142,
  personas: 158,
  bugger: 162,
};

function zoneDoor(zoneId: string): Point {
  if (zoneId === 'lounge') return LOUNGE_DOOR;
  const room = ROOM_GEOMS.find(rm => rm.id === zoneId);
  return room ? { x: room.doorX, y: room.doorY } : LOUNGE_DOOR;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function buildCorridorPath(agentId: OfficeAgentId, fromZone: string, toPoint: Point, toZone: string): Point[] {
  if (fromZone === toZone) return [toPoint];
  const fromDoor = zoneDoor(fromZone);
  const toDoor = zoneDoor(toZone);
  const deskSide = DESK_SIDE_WAYPOINTS[agentId];
  const raw: Point[] = [];
  if (deskSide && fromZone === HOME_ROOM[agentId]) {
    raw.push(deskSide);
  }
  raw.push(
    fromDoor,
    { x: fromDoor.x, y: ATRIUM_Y },
    { x: toDoor.x, y: ATRIUM_Y },
    toDoor,
  );
  if (deskSide && toZone === HOME_ROOM[agentId]) {
    raw.push(deskSide);
  }
  raw.push(toPoint);
  const deduped: Point[] = [];
  for (const pt of raw) {
    const prev = deduped[deduped.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 4) {
      deduped.push(pt);
    }
  }
  return deduped.length ? deduped : [toPoint];
}

type AgentAppearance = {
  skin: string;
  skinShade: string;
  hair: string;
  hairStyle: 'parted' | 'spiky' | 'bun' | 'short' | 'bob' | 'neat' | 'cap' | 'messy';
  coat: string;
  coatShade: string;
  accent: string;
  pants: string;
};

const AGENT_APPEARANCES: Record<OfficeAgentId, AgentAppearance> = {
  coordinator: { skin: '#f1c29b', skinShade: '#d29a72', hair: '#1d2d44', hairStyle: 'parted', coat: '#122c54', coatShade: '#0b1c38', accent: CYAN, pants: '#0a162b' },
  ingest: { skin: '#e8b691', skinShade: '#c58f6a', hair: '#2b3e58', hairStyle: 'spiky', coat: '#10315c', coatShade: '#0a203e', accent: '#38bdf8', pants: '#09162a' },
  security: { skin: '#c68a63', skinShade: '#a46945', hair: '#121c2c', hairStyle: 'short', coat: '#0f274a', coatShade: '#081831', accent: '#2dd4bf', pants: '#071224' },
  supervisor: { skin: '#f5ccb0', skinShade: '#d5a383', hair: '#4a5568', hairStyle: 'bun', coat: '#15345e', coatShade: '#0d2240', accent: WHITE, pants: '#0b1830' },
  customer: { skin: '#dfa782', skinShade: '#bc815c', hair: '#28384e', hairStyle: 'bob', coat: '#133059', coatShade: '#0c203d', accent: '#60a5fa', pants: '#0a162b' },
  professor: { skin: '#ecc09d', skinShade: '#c99672', hair: '#384659', hairStyle: 'neat', coat: '#d9ecff', coatShade: '#adc8e6', accent: CYAN, pants: '#132a4a' },
  personas: { skin: '#e4b38d', skinShade: '#bf8c66', hair: '#1c2b42', hairStyle: 'cap', coat: '#112d54', coatShade: '#0b1d38', accent: '#00F0FF', pants: '#0a162b' },
  bugger: { skin: '#f0c5a3', skinShade: '#cf9b75', hair: '#314257', hairStyle: 'messy', coat: '#142f57', coatShade: '#0d203d', accent: '#7dd3fc', pants: '#0a1528' },
};

function isAlertStatus(status: string): boolean {
  return /BLOCKED|FAIL|FAILED|REVISION_REQUIRED|PENDING_REVIEW|AWAITING_REVIEW|LESSON_DRAFT|ERROR|NO_AI|ALERT/.test(status);
}

function activeAgentFor(event?: OfficePixelEvent): OfficeAgentId | null {
  if (!event) return null;
  if (event.type === 'chat.started' || event.type === 'chat.failed' || event.type === 'chat.deterministic') return 'coordinator';
  if (event.type === 'ingest.started' || event.type === 'ingest.failed' || event.type === 'ingest.fallback') return 'ingest';
  if (event.type === 'ingest.completed' && isAlertStatus(event.status)) return 'ingest';
  if (event.type === 'seed.started' || event.type === 'seed.failed') return 'personas';
  if (event.type === 'seed.completed' && isAlertStatus(event.status)) return 'personas';
  if (event.type === 'room.transition') return TRACE_AGENT[event.room] || null;
  return null;
}

function shortStatusLabel(agentId: OfficeAgentId, mode: AgentVisualState, event?: OfficePixelEvent): string {
  const details = (event?.details || '').toLowerCase();
  if (mode === 'ALERT') {
    if (agentId === 'security') return 'Bloqueio anti-cola!';
    if (agentId === 'ingest') return 'Erro na ingestão!';
    if (agentId === 'supervisor') return 'Revisão pendente!';
    return 'Alerta detectado!';
  }
  if (mode === 'WAITING') {
    return 'Aguardando etapa...';
  }
  switch (agentId) {
    case 'ingest':
      if (event?.type === 'ingest.completed') return 'Acervo indexado!';
      if (/png|jpg|jpeg|webp|imagem|ocr|diagram/.test(details)) return 'Transcrevendo imagem...';
      return 'Triando PDF...';
    case 'coordinator':
      return 'Triando intenção...';
    case 'security':
      return 'Validando guardrails...';
    case 'customer':
      return 'Consultando acervo...';
    case 'professor':
      return 'Tutoria socrática...';
    case 'supervisor':
      return 'Auditando resposta...';
    case 'personas':
      return 'Simulando persona...';
    case 'bugger':
      return 'Inspecionando UI...';
  }
}

function r(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number, alpha = 1): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  ctx.globalAlpha = 1;
}

function sr(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number, lineWidth = 2, alpha = 1): void {
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.strokeRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  ctx.globalAlpha = 1;
}

function txt(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color = WHITE, size = 11, align: CanvasTextAlign = 'left'): void {
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, Math.round(x), Math.round(y));
  ctx.textAlign = 'left';
}

function px(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w = 1, h = 1): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function applyDarkOutline(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const src = new Uint8ClampedArray(img.data);
  const dst = img.data;
  const w = canvas.width;
  const h = canvas.height;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (src[idx + 3] > 0) continue;
      let touch = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < w && ny >= 0 && ny < h && src[(ny * w + nx) * 4 + 3] > 180) {
          touch = true;
          break;
        }
      }
      if (touch) {
        dst[idx] = 5;
        dst[idx + 1] = 12;
        dst[idx + 2] = 24;
        dst[idx + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

function drawCrispAgentPose(agentId: OfficeAgentId, pose: SpritePose): HTMLCanvasElement {
  const frame = document.createElement('canvas');
  frame.width = SPRITE_W;
  frame.height = SPRITE_H;
  const c = frame.getContext('2d')!;
  c.imageSmoothingEnabled = false;

  const app = AGENT_APPEARANCES[agentId];
  const breath = pose === 'IDLE_B' ? 1 : 0;
  const workStep = pose === 'WORK_B' ? 1 : 0;
  const hy = 3 + breath + (pose === 'WORK_A' || pose === 'WORK_B' ? 1 : 0);

  // Head base (12x12 chibi Habbo proportions at x=8..20)
  px(c, app.skin, 8, hy + 2, 12, 11);
  px(c, app.skinShade, 8, hy + 11, 12, 2);
  px(c, app.skinShade, 7, hy + 6, 1, 3); // ear L
  px(c, app.skinShade, 20, hy + 6, 1, 3); // ear R

  // Crisp pixel eyes with white glint
  px(c, '#061121', 10, hy + 7, 2, 3);
  px(c, WHITE, 10, hy + 7, 1, 1);
  px(c, '#061121', 16, hy + 7, 2, 3);
  px(c, WHITE, 16, hy + 7, 1, 1);

  // Distinct hairstyles
  if (app.hairStyle === 'parted') {
    px(c, app.hair, 8, hy, 12, 4);
    px(c, app.hair, 7, hy + 2, 2, 4);
    px(c, app.hair, 19, hy + 2, 2, 3);
  } else if (app.hairStyle === 'spiky') {
    px(c, app.hair, 8, hy + 1, 12, 3);
    px(c, app.hair, 9, hy - 1, 2, 2);
    px(c, app.hair, 13, hy - 2, 3, 3);
    px(c, app.hair, 17, hy - 1, 2, 2);
  } else if (app.hairStyle === 'bun') {
    px(c, app.hair, 11, hy - 2, 6, 3);
    px(c, app.hair, 8, hy + 1, 12, 3);
    px(c, app.hair, 7, hy + 3, 2, 5);
    px(c, app.hair, 19, hy + 3, 2, 5);
  } else if (app.hairStyle === 'bob') {
    px(c, app.hair, 7, hy + 1, 14, 4);
    px(c, app.hair, 7, hy + 4, 2, 7);
    px(c, app.hair, 19, hy + 4, 2, 7);
  } else if (app.hairStyle === 'cap') {
    px(c, '#0e3059', 8, hy, 12, 4);
    px(c, CYAN, 8, hy + 3, 14, 2);
  } else if (app.hairStyle === 'messy') {
    px(c, app.hair, 7, hy, 14, 4);
    px(c, app.hair, 8, hy - 1, 3, 2);
    px(c, app.hair, 15, hy - 1, 4, 2);
  } else {
    px(c, app.hair, 8, hy + 1, 12, 3);
    px(c, app.hair, 8, hy + 3, 1, 3);
    px(c, app.hair, 19, hy + 3, 1, 3);
  }

  // Head / Face signature accessories
  if (agentId === 'coordinator') {
    px(c, WHITE, 6, hy + 6, 2, 4);
    px(c, CYAN, 7, hy + 9, 5, 1);
  } else if (agentId === 'ingest') {
    px(c, CYAN, 15, hy + 6, 5, 4);
    px(c, WHITE, 16, hy + 7, 2, 2);
  } else if (agentId === 'supervisor') {
    px(c, CYAN, 9, hy + 7, 10, 3);
    px(c, WHITE, 11, hy + 8, 6, 1);
  } else if (agentId === 'bugger') {
    px(c, '#071324', 9, hy + 6, 4, 4);
    px(c, '#071324', 15, hy + 6, 4, 4);
    px(c, CYAN, 10, hy + 7, 2, 1);
    px(c, CYAN, 16, hy + 7, 2, 1);
    px(c, WHITE, 13, hy + 7, 2, 1);
  }

  // Torso (y = hy + 13 .. hy + 25)
  const ty = hy + 13;
  px(c, app.coat, 7, ty, 14, 12);
  px(c, app.coatShade, 8, ty + 1, 12, 10);
  // Collar & center cyan stripe/tie
  px(c, WHITE, 11, ty, 6, 2);
  px(c, app.accent, 13, ty + 2, 2, 7);

  // Body signature accessories
  if (agentId === 'coordinator') {
    px(c, CYAN, 17, ty + 3, 2, 2); // chest pin
  } else if (agentId === 'security') {
    px(c, CYAN, 6, ty, 3, 4); // geometric shoulder shield
    px(c, CYAN, 19, ty, 3, 4);
    px(c, WHITE, 12, ty + 3, 4, 4);
  } else if (agentId === 'professor') {
    px(c, '#132a4a', 13, ty + 2, 2, 7);
    px(c, CYAN, 13, ty + 2, 2, 4);
  }

  // Arms by pose
  if (pose === 'WALK_A') {
    px(c, app.coat, 4, ty, 3, 8);
    px(c, app.skin, 4, ty + 8, 3, 2);
    px(c, app.coat, 21, ty + 2, 3, 8);
    px(c, app.skin, 21, ty + 10, 3, 2);
  } else if (pose === 'WALK_B') {
    px(c, app.coat, 4, ty + 2, 3, 8);
    px(c, app.skin, 4, ty + 10, 3, 2);
    px(c, app.coat, 21, ty, 3, 8);
    px(c, app.skin, 21, ty + 8, 3, 2);
  } else if (pose === 'WORK_A' || pose === 'WORK_B') {
    px(c, app.coat, 4, ty + 2 - workStep, 3, 6);
    px(c, app.skin, 5, ty + 7 - workStep, 4, 2);
    px(c, app.coat, 21, ty + 1 + workStep, 3, 6);
    px(c, app.skin, 19, ty + 6 + workStep, 4, 2);
  } else if (pose === 'ALERT') {
    px(c, app.coat, 4, ty + 1, 3, 8);
    px(c, app.skin, 4, ty + 9, 3, 2);
    px(c, app.coat, 21, ty - 7, 3, 9);
    px(c, app.skin, 21, ty - 9, 3, 2);
  } else {
    px(c, app.coat, 4, ty + 1, 3, 8);
    px(c, app.skin, 4, ty + 9, 3, 2);
    px(c, app.coat, 21, ty + 1, 3, 8);
    px(c, app.skin, 21, ty + 9, 3, 2);
  }

  // Hand-held role accessories (always crisp & unmistakable)
  if (agentId === 'ingest') {
    // Holographic clipboard
    px(c, '#0b223e', 20, ty + 5, 6, 7);
    px(c, CYAN, 21, ty + 6, 4, 5);
    px(c, WHITE, 22, ty + 7, 2, 1);
  } else if (agentId === 'customer') {
    // Neural tablet
    px(c, '#0a1d36', 1, ty + 5, 6, 6);
    px(c, CYAN, 2, ty + 6, 4, 4);
    px(c, WHITE, 3, ty + 7, 2, 2);
  } else if (agentId === 'professor') {
    // Pointer stick
    px(c, WHITE, 22, ty + 4, 2, 10);
    px(c, CYAN, 22, ty + 2, 2, 2);
  } else if (agentId === 'personas') {
    // Floating holographic cube
    px(c, CYAN, 21, ty + 2, 5, 5);
    px(c, WHITE, 22, ty + 3, 3, 2);
  } else if (agentId === 'bugger') {
    // Technical wrench/tool
    px(c, '#cbd5e1', 2, ty + 5, 2, 7);
    px(c, CYAN, 1, ty + 4, 4, 2);
  }

  // Legs & crisp shoes (y = ty + 12 .. ty + 22)
  const ly = ty + 12;
  if (pose === 'WALK_A') {
    px(c, app.pants, 8, ly, 5, 7);
    px(c, '#e6f4ff', 7, ly + 7, 6, 3);
    px(c, app.pants, 15, ly + 1, 5, 5);
    px(c, '#e6f4ff', 15, ly + 6, 6, 3);
  } else if (pose === 'WALK_B') {
    px(c, app.pants, 8, ly + 1, 5, 5);
    px(c, '#e6f4ff', 7, ly + 6, 6, 3);
    px(c, app.pants, 15, ly, 5, 7);
    px(c, '#e6f4ff', 15, ly + 7, 6, 3);
  } else {
    px(c, app.pants, 8, ly, 5, 7);
    px(c, '#e6f4ff', 8, ly + 7, 5, 3);
    px(c, app.pants, 15, ly, 5, 7);
    px(c, '#e6f4ff', 15, ly + 7, 5, 3);
  }

  applyDarkOutline(frame);
  return frame;
}

function buildAgentSpriteAtlas(): SpriteAtlas {
  const atlas: SpriteAtlas = {};
  for (const agentId of Object.keys(HOME_ROOM) as OfficeAgentId[]) {
    const sheet = document.createElement('canvas');
    sheet.width = SPRITE_W * SPRITE_POSES.length;
    sheet.height = SPRITE_H;
    const ctx = sheet.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    SPRITE_POSES.forEach((pose, idx) => {
      const frame = drawCrispAgentPose(agentId, pose);
      ctx.drawImage(frame, idx * SPRITE_W, 0);
    });
    atlas[agentId] = sheet;
  }
  return atlas;
}

function buildArticulatedCharAtlas(img: HTMLImageElement): HTMLCanvasElement {
  const baseW = 30;
  const baseH = 42;
  const base = document.createElement('canvas');
  base.width = baseW;
  base.height = baseH;
  const bctx = base.getContext('2d')!;
  bctx.imageSmoothingEnabled = true;
  bctx.imageSmoothingQuality = 'medium';
  bctx.drawImage(img, 0, 0, baseW, baseH);

  // Pixel-snap: hard alpha threshold + subtle 12-step quantization to match 16x16 tileset
  const imgData = bctx.getImageData(0, 0, baseW, baseH);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 105) {
      data[i + 3] = 0;
    } else {
      data[i] = Math.min(255, Math.round(data[i] / 12) * 12);
      data[i + 1] = Math.min(255, Math.round(data[i + 1] / 12) * 12);
      data[i + 2] = Math.min(255, Math.round(data[i + 2] / 12) * 12);
      data[i + 3] = 255;
    }
  }
  bctx.putImageData(imgData, 0, 0);

  const sheet = document.createElement('canvas');
  sheet.width = CHAR_DRAW_W * CHAR_POSE_COUNT;
  sheet.height = CHAR_DRAW_H;
  const sctx = sheet.getContext('2d')!;
  sctx.imageSmoothingEnabled = false;

  for (let poseIdx = 0; poseIdx < CHAR_POSE_COUNT; poseIdx++) {
    const frame = document.createElement('canvas');
    frame.width = CHAR_DRAW_W;
    frame.height = CHAR_DRAW_H;
    const fctx = frame.getContext('2d')!;
    fctx.imageSmoothingEnabled = false;

    if (poseIdx === CHAR_POSE_IDLE) {
      fctx.drawImage(base, 0, 0, baseW, baseH, 2, 2, baseW, baseH);
    } else if (poseIdx === CHAR_POSE_WALK_A) {
      // Left stride forward
      fctx.drawImage(base, 0, 28, 15, 14, 0, 29, 15, 14);
      fctx.drawImage(base, 15, 28, 15, 14, 19, 30, 15, 14);
      fctx.drawImage(base, 9, 16, 12, 12, 11, 17, 12, 12);
      fctx.drawImage(base, 0, 16, 9, 12, 3, 18, 9, 12);
      fctx.drawImage(base, 21, 16, 9, 12, 22, 17, 9, 12);
      fctx.drawImage(base, 0, 0, 30, 16, 2, 1, 30, 16);
    } else if (poseIdx === CHAR_POSE_WALK_B) {
      // Right stride forward
      fctx.drawImage(base, 0, 28, 15, 14, 4, 30, 15, 14);
      fctx.drawImage(base, 15, 28, 15, 14, 15, 29, 15, 14);
      fctx.drawImage(base, 9, 16, 12, 12, 11, 17, 12, 12);
      fctx.drawImage(base, 0, 16, 9, 12, 1, 17, 9, 12);
      fctx.drawImage(base, 21, 16, 9, 12, 24, 18, 9, 12);
      fctx.drawImage(base, 0, 0, 30, 16, 2, 1, 30, 16);
    } else {
      // Seated WORK_A / WORK_B with alternating typing arms & cyan uniform reflection
      fctx.drawImage(base, 0, 28, 30, 10, 2, 33, 30, 9);
      fctx.drawImage(base, 9, 16, 12, 12, 11, 21, 12, 12);
      if (poseIdx === CHAR_POSE_WORK_A) {
        fctx.drawImage(base, 0, 16, 9, 12, 3, 20, 9, 12);
        fctx.drawImage(base, 21, 16, 9, 12, 23, 22, 9, 12);
      } else {
        fctx.drawImage(base, 0, 16, 9, 12, 2, 22, 9, 12);
        fctx.drawImage(base, 21, 16, 9, 12, 22, 20, 9, 12);
      }
      fctx.drawImage(base, 0, 0, 30, 16, 2, 5, 30, 16);

      // Subtle cyan monitor/scanner reflection on seated upper torso (y=21..31)
      const fImg = fctx.getImageData(0, 21, CHAR_DRAW_W, 11);
      const fd = fImg.data;
      for (let i = 0; i < fd.length; i += 4) {
        if (fd[i + 3] > 0) {
          fd[i] = Math.round(fd[i] * 0.82);
          fd[i + 1] = Math.round(fd[i + 1] * 0.82 + 240 * 0.18);
          fd[i + 2] = Math.round(fd[i + 2] * 0.82 + 255 * 0.18);
        }
      }
      fctx.putImageData(fImg, 0, 21);
    }

    applyDarkOutline(frame);
    sctx.drawImage(frame, poseIdx * CHAR_DRAW_W, 0);
  }

  return sheet;
}

function drawTileSprite(
  ctx: CanvasRenderingContext2D,
  tiles: TileCache,
  key: TileKey,
  x: number,
  y: number,
  scale = 2,
): boolean {
  const img = tiles[key];
  if (!img || !img.complete || img.naturalWidth === 0) return false;
  ctx.drawImage(
    img,
    Math.round(x),
    Math.round(y),
    Math.round(img.naturalWidth * scale),
    Math.round(img.naturalHeight * scale),
  );
  return true;
}

function drawTree(ctx: CanvasRenderingContext2D, x: number, y: number, scale = 1): void {
  const s = scale;
  r(ctx, '#061512', x - 14 * s, y + 8 * s, 28 * s, 8 * s, 0.55);
  r(ctx, '#4f3524', x - 4 * s, y - 6 * s, 8 * s, 16 * s);
  r(ctx, '#1b4d3e', x - 16 * s, y - 28 * s, 32 * s, 24 * s);
  r(ctx, '#276b53', x - 12 * s, y - 34 * s, 24 * s, 22 * s);
  r(ctx, '#358a69', x - 8 * s, y - 32 * s, 14 * s, 10 * s);
}

function drawFloorPattern(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, type: RoomGeom['floorType']): void {
  if (type === 'wood') {
    r(ctx, '#262332', x, y, w, h);
    for (let py = y; py < y + h; py += 12) {
      r(ctx, '#1e1b28', x, py + 11, w, 1);
      const offset = (Math.floor(py / 12) % 2) * 20;
      for (let px = x + offset; px < x + w; px += 40) {
        r(ctx, '#312c3f', px + 2, py + 2, 16, 4);
        r(ctx, '#1b1824', px, py, 1, 11);
      }
    }
  } else if (type === 'checkered') {
    r(ctx, '#13273d', x, y, w, h);
    for (let py = y; py < y + h; py += 16) {
      for (let px = x; px < x + w; px += 16) {
        if (((px >> 4) + (py >> 4)) % 2 === 0) {
          r(ctx, '#1a3450', px, py, Math.min(16, x + w - px), Math.min(16, y + h - py));
        }
      }
    }
  } else if (type === 'parquet') {
    r(ctx, '#1a293d', x, y, w, h);
    for (let py = y; py < y + h; py += 16) {
      for (let px = x; px < x + w; px += 16) {
        r(ctx, ((px + py) >> 4) % 2 ? '#1f324a' : '#162436', px + 1, py + 1, 14, 14);
      }
    }
  } else if (type === 'tech') {
    r(ctx, '#0c1d34', x, y, w, h);
    for (let gx = x + 16; gx < x + w; gx += 16) r(ctx, '#14314f', gx, y, 1, h);
    for (let gy = y + 16; gy < y + h; gy += 16) r(ctx, '#14314f', x, gy, w, 1);
  } else {
    r(ctx, '#13263d', x, y, w, h);
    for (let py = y; py < y + h; py += 20) {
      for (let px = x; px < x + w; px += 20) {
        r(ctx, '#19314e', px + 2, py + 2, 16, 16);
      }
    }
  }
}

function drawWall25D(ctx: CanvasRenderingContext2D, tiles: TileCache, x: number, y: number, w: number, hasWindows = true): void {
  r(ctx, '#07111f', x, y, w, 6);
  r(ctx, NAVY_MID, x, y + 6, w, 26);
  r(ctx, '#2e5982', x, y + 6, w, 2);
  r(ctx, '#0c1c33', x, y + 32, w, 4);
  if (hasWindows && w >= 180) {
    const winPositions = w >= 280 ? [x + 36, x + w - 92] : [x + w / 2 - 26];
    ctx.save();
    ctx.beginPath();
    ctx.rect(Math.round(x + 2), Math.round(y + 6), Math.round(w - 4), 26);
    ctx.clip();
    for (const wx of winPositions) {
      if (!drawTileSprite(ctx, tiles, 'window', wx, y + 1, 1.15)) {
        r(ctx, '#07111f', wx - 2, y + 9, 54, 18);
        r(ctx, '#72c5e8', wx, y + 11, 50, 14, 0.35);
        r(ctx, WHITE, wx + 6, y + 13, 14, 2, 0.45);
        r(ctx, '#0e223d', wx + 24, y + 11, 2, 14);
      }
    }
    ctx.restore();
  }
}

function drawGlassPartition(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  r(ctx, 'rgba(0, 240, 255, 0.14)', x, y, w, h);
  sr(ctx, CYAN, x, y, w, h, 1, 0.55);
  r(ctx, WHITE, x + 2, y + 2, Math.max(2, w - 4), 1, 0.28);
}

function drawFallbackDesk(ctx: CanvasRenderingContext2D, x: number, y: number, w = 80): void {
  r(ctx, '#071324', x + 4, y + 32, w - 8, 6, 0.45);
  r(ctx, '#9f7045', x, y, w, 28);
  r(ctx, '#c79260', x + 2, y + 2, w - 4, 8);
  const mx = x + w / 2 - 14;
  r(ctx, '#071324', mx, y - 16, 28, 20);
  r(ctx, '#102640', mx + 2, y - 14, 24, 14);
  r(ctx, CYAN, mx + 4, y - 11, 14, 2, 0.8);
}

function drawAtriumBrainEmblem(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  r(ctx, '#07172b', cx - 48, cy - 28, 96, 56, 0.92);
  sr(ctx, CYAN, cx - 48, cy - 28, 96, 56, 1.5, 0.8);
  sr(ctx, CYAN, cx - 42, cy - 23, 84, 46, 1, 0.35);

  for (const [lx, ly, lw, lh] of [
    [cx - 38, cy - 1, 16, 2],
    [cx + 22, cy - 1, 16, 2],
    [cx - 1, cy - 20, 2, 8],
    [cx - 1, cy + 12, 2, 8],
    [cx - 32, cy - 14, 10, 2],
    [cx + 22, cy - 14, 10, 2],
    [cx - 32, cy + 12, 10, 2],
    [cx + 22, cy + 12, 10, 2],
  ] as const) {
    r(ctx, CYAN, lx, ly, lw, lh, 0.72);
  }

  r(ctx, '#0d3154', cx - 20, cy - 13, 18, 26);
  sr(ctx, CYAN, cx - 20, cy - 13, 18, 26, 1.5, 0.95);
  r(ctx, '#0d3154', cx + 2, cy - 13, 18, 26);
  sr(ctx, CYAN, cx + 2, cy - 13, 18, 26, 1.5, 0.95);

  r(ctx, WHITE, cx - 15, cy - 7, 7, 2, 0.9);
  r(ctx, WHITE, cx - 10, cy - 1, 6, 2, 0.9);
  r(ctx, WHITE, cx - 15, cy + 5, 8, 2, 0.9);
  r(ctx, WHITE, cx + 8, cy - 7, 7, 2, 0.9);
  r(ctx, WHITE, cx + 6, cy + 2, 7, 2, 0.9);
  r(ctx, CYAN, cx - 2, cy - 2, 4, 4, 0.95);
}

function drawBookcaseFallback(ctx: CanvasRenderingContext2D, x: number, y: number, w = 58): void {
  r(ctx, '#163554', x, y, w, 46);
  r(ctx, '#0c2038', x + 3, y + 4, w - 6, 12);
  r(ctx, '#0c2038', x + 3, y + 20, w - 6, 12);
  const colors = [CYAN, '#58CDD2', '#16666B', '#8FE3E8', WHITE];
  for (let i = 0; i < 6; i++) {
    r(ctx, colors[i % colors.length], x + 5 + i * 8, y + 6, 6, 9, 0.85);
    r(ctx, colors[(i + 2) % colors.length], x + 5 + i * 8, y + 22, 6, 9, 0.85);
  }
}

function drawMicroStatusBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  symbol: '...' | '⚡' | '✓' | '!',
  alert: boolean,
  simTime: number,
): void {
  const bw = 18;
  const bh = 13;
  const bx = Math.round(cx - bw / 2);
  const by = Math.round(topY - bh);
  const label = symbol === '...'
    ? '.'.repeat((Math.floor(simTime * 3) % 3) + 1)
    : symbol;
  r(ctx, alert ? WHITE : '#071324', bx, by, bw, bh, 0.94);
  sr(ctx, alert ? WHITE : (symbol === '✓' ? '#58CDD2' : CYAN), bx, by, bw, bh, 1.4, 0.92);
  txt(ctx, label, bx + bw / 2, by + bh / 2, alert ? NAVY : (symbol === '✓' ? '#8FE3E8' : WHITE), 9, 'center');
}

function buildStaticWorldCanvas(tiles: TileCache): HTMLCanvasElement {
  const off = document.createElement('canvas');
  off.width = WORLD_W;
  off.height = WORLD_H;
  const ctx = off.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  r(ctx, '#122b25', 0, 0, WORLD_W, WORLD_H);
  for (let y = 0; y < WORLD_H; y += 24) {
    for (let x = 0; x < WORLD_W; x += 24) {
      if ((x + y) % 48 === 0) r(ctx, '#16352d', x + 4, y + 4, 6, 3);
      if ((x * 3 + y) % 72 === 0) r(ctx, '#1c4439', x + 12, y + 14, 4, 4);
    }
  }

  r(ctx, '#303b4a', 0, 788, WORLD_W, 18);
  r(ctx, '#141b26', 0, 806, WORLD_W, 114);
  for (let x = 20; x < WORLD_W; x += 68) {
    r(ctx, '#e2c15a', x, 856, 36, 4);
  }

  r(ctx, '#36495c', 96, 384, 124, 54);
  r(ctx, '#465e75', 96, 384, 34, 404);
  r(ctx, '#1f2d3d', 84, 382, 12, 58);
  txt(ctx, 'CX', 90, 411, CYAN, 8, 'center');

  for (const [tx, ty, sc] of [
    [62, 140, 1.1], [150, 92, 0.9], [74, 290, 1.0], [160, 560, 1.15], [64, 675, 0.95],
    [1345, 130, 1.1], [1420, 250, 0.95], [1330, 420, 1.05], [1410, 590, 1.1], [1350, 710, 0.9],
    [350, 68, 0.95], [1130, 68, 0.95],
  ] as const) {
    drawTree(ctx, tx, ty, sc);
  }

  r(ctx, '#061121', 494, 52, 492, 42);
  r(ctx, NAVY, 496, 54, 488, 38);
  sr(ctx, CYAN, 496, 54, 488, 38, 2, 0.95);
  r(ctx, CYAN, 520, 92, 6, 32, 0.65);
  r(ctx, CYAN, 954, 92, 6, 32, 0.65);
  txt(ctx, 'INSTITUTO CÓRTEX DE APRENDIZAGEM', 740, 73, WHITE, 16, 'center');

  r(ctx, '#040b16', 210, 122, 1060, 630, 0.88);
  sr(ctx, '#2b5970', 214, 124, 1052, 622, 4);

  drawFloorPattern(ctx, 220, 368, 1040, 86, 'checkered');
  r(ctx, '#2b5970', 218, 368, 6, 86);
  drawAtriumBrainEmblem(ctx, 740, 404);
  r(ctx, '#8f6342', 432, 376, 46, 14);
  r(ctx, '#8f6342', 994, 376, 46, 14);
  if (!drawTileSprite(ctx, tiles, 'plant_small', 238, 376, 2)) {
    r(ctx, '#2aa876', 240, 378, 16, 16);
  }
  if (!drawTileSprite(ctx, tiles, 'plant_small', 1216, 376, 2)) {
    r(ctx, '#2aa876', 1218, 378, 16, 16);
  }

  for (const room of ROOM_GEOMS) {
    drawFloorPattern(ctx, room.x, room.y, room.w, room.h, room.floorType);
    drawWall25D(ctx, tiles, room.x, room.y, room.w, room.y < ATRIUM_Y);
    sr(ctx, '#2b5970', room.x, room.y, room.w, room.h, 2);

    if (room.y < ATRIUM_Y) {
      drawGlassPartition(ctx, room.x + 8, room.y + room.h - 6, room.doorX - room.x - 36, 6);
      drawGlassPartition(ctx, room.doorX + 28, room.y + room.h - 6, room.x + room.w - (room.doorX + 36), 6);
    } else {
      drawGlassPartition(ctx, room.x + 8, room.y, room.doorX - room.x - 36, 6);
      drawGlassPartition(ctx, room.doorX + 28, room.y, room.x + room.w - (room.doorX + 36), 6);
    }

    r(ctx, '#1c3a57', room.doorX - 24, room.doorY - 3, 48, 8);
    r(ctx, CYAN, room.doorX - 24, room.doorY - 2, 4, 4, 0.85);
    r(ctx, CYAN, room.doorX + 20, room.doorY - 2, 4, 4, 0.85);
  }

  drawFloorPattern(ctx, 522, 454, 300, 128, 'checkered');
  drawFloorPattern(ctx, 522, 582, 300, 158, 'parquet');
  drawWall25D(ctx, tiles, 522, 454, 300, false);
  sr(ctx, '#2b5970', 522, 454, 300, 286, 2);
  drawGlassPartition(ctx, 530, 454, 114, 6);
  drawGlassPartition(ctx, 700, 454, 114, 6);
  r(ctx, '#1c3a57', 648, 451, 48, 8);
  r(ctx, CYAN, 648, 452, 4, 4, 0.85);
  r(ctx, CYAN, 692, 452, 4, 4, 0.85);

  // 01 Reception (chairs behind desks; foreground desk & SCAN unit drawn dynamically in Y-sorted pass)
  r(ctx, '#163859', 268, 198, 260, 134, 0.55);
  sr(ctx, CYAN, 268, 198, 260, 134, 1, 0.35);
  drawTileSprite(ctx, tiles, 'clock', 466, 136, 1.5);
  drawTileSprite(ctx, tiles, 'chair_office_down', 322, 198, 1.5);
  drawTileSprite(ctx, tiles, 'chair_office_down', 475, 198, 1.5);
  drawTileSprite(ctx, tiles, 'printer', 406, 226, 2);
  drawTileSprite(ctx, tiles, 'trash_bin', 274, 296, 1.75);
  drawTileSprite(ctx, tiles, 'sofa', 234, 174, 1.5);
  drawTileSprite(ctx, tiles, 'plant_big', 506, 156, 1.6);
  r(ctx, '#071324', 340, 140, 100, 16);
  txt(ctx, 'CORTÉX TRIAGEM', 390, 148, CYAN, 8, 'center');

  // 02 Security & Supervision
  r(ctx, '#132e4a', 606, 196, 272, 134, 0.65);
  r(ctx, '#0a192f', 580, 166, 28, 54);
  sr(ctx, CYAN, 580, 166, 28, 54, 1, 0.45);
  r(ctx, '#0a192f', 612, 166, 28, 54);
  sr(ctx, CYAN, 612, 166, 28, 54, 1, 0.45);
  drawTileSprite(ctx, tiles, 'whiteboard', 710, 156, 1.75);
  drawTileSprite(ctx, tiles, 'filing_cabinet', 862, 160, 1.75);
  drawTileSprite(ctx, tiles, 'chair_office_down', 656, 198, 1.5);
  drawTileSprite(ctx, tiles, 'chair_office_down', 810, 198, 1.5);
  r(ctx, '#0e223d', 710, 136, 64, 17);
  txt(ctx, 'AUDIT', 742, 145, WHITE, 9, 'center');

  // 03 Customer Intelligence & RAG
  r(ctx, '#1a3654', 964, 198, 258, 132, 0.6);
  if (!drawTileSprite(ctx, tiles, 'bookshelf', 936, 154, 1.85)) {
    drawBookcaseFallback(ctx, 942, 166, 62);
  }
  if (!drawTileSprite(ctx, tiles, 'bookshelf', 998, 154, 1.85)) {
    drawBookcaseFallback(ctx, 1004, 166, 56);
  }
  r(ctx, '#0a192f', 1064, 164, 42, 52);
  sr(ctx, CYAN, 1064, 164, 42, 52, 1, 0.6);
  for (let i = 0; i < 4; i++) r(ctx, '#60a5fa', 1070, 172 + i * 9, 30, 4);
  txt(ctx, 'RAG 20M', 1085, 224, CYAN, 7, 'center');
  drawTileSprite(ctx, tiles, 'filing_cabinet', 1114, 160, 1.75);
  drawTileSprite(ctx, tiles, 'plant_big', 1196, 156, 1.65);
  drawTileSprite(ctx, tiles, 'chair_office_down', 1112, 198, 1.5);

  // 04 Socratic Classroom
  r(ctx, '#183e35', 274, 464, 186, 26);
  sr(ctx, '#8f6342', 274, 464, 186, 26, 2);
  txt(ctx, 'f(x) = ax + b', 367, 477, WHITE, 10, 'center');
  r(ctx, '#18374d', 252, 526, 226, 188, 0.55);
  drawTileSprite(ctx, tiles, 'bookshelf', 224, 492, 1.5);
  drawTileSprite(ctx, tiles, 'plant_small', 468, 496, 2);
  drawTileSprite(ctx, tiles, 'chair_office_down', 353, 502, 1.5);
  for (const [dx, dy] of [[266, 614], [398, 614], [266, 672], [398, 672]] as const) {
    if (!drawTileSprite(ctx, tiles, 'desk', dx, dy, 1.75)) {
      r(ctx, '#8f6342', dx, dy, 48, 22);
    }
    drawTileSprite(ctx, tiles, 'laptop_open', dx + 14, dy + 2, 1.5);
    drawTileSprite(ctx, tiles, 'chair_office_up', dx + 16, dy + 32, 1.35);
  }

  // Copa & Lounge
  r(ctx, '#c79260', 540, 492, 144, 24);
  r(ctx, '#071324', 554, 476, 28, 18);
  r(ctx, CYAN, 560, 480, 16, 6);
  drawTileSprite(ctx, tiles, 'mug', 598, 472, 1.5);
  drawTileSprite(ctx, tiles, 'mug', 624, 472, 1.5);
  if (!drawTileSprite(ctx, tiles, 'water_dispenser', 768, 468, 1.8)) {
    r(ctx, '#60a5fa', 762, 482, 42, 24);
  }
  drawTileSprite(ctx, tiles, 'trash_bin', 730, 496, 1.65);
  drawTileSprite(ctx, tiles, 'plant_small', 528, 536, 1.75);

  r(ctx, '#18394f', 544, 594, 256, 132, 0.7);
  if (!drawTileSprite(ctx, tiles, 'sofa', 538, 578, 1.75)) {
    r(ctx, '#224c6b', 544, 596, 72, 24);
  }
  if (!drawTileSprite(ctx, tiles, 'sofa', 722, 578, 1.75)) {
    r(ctx, '#224c6b', 728, 596, 72, 24);
  }
  drawTileSprite(ctx, tiles, 'coffee_table', 644, 598, 1.75);
  r(ctx, '#0e4c6b', 606, 660, 132, 44);
  sr(ctx, WHITE, 606, 660, 132, 44, 2);
  r(ctx, WHITE, 671, 658, 2, 48);
  drawTileSprite(ctx, tiles, 'plant_small', 526, 698, 1.75);
  drawTileSprite(ctx, tiles, 'plant_small', 786, 698, 1.75);

  // 05 Personas Lab & 06 Bugger Workshop
  r(ctx, CYAN, 1044, 490, 3, 246, 0.45);
  drawTileSprite(ctx, tiles, 'whiteboard', 892, 464, 1.75);
  drawTileSprite(ctx, tiles, 'box_stack', 996, 486, 1.65);
  drawTileSprite(ctx, tiles, 'chair_office_down', 926, 514, 1.5);

  r(ctx, '#0e223d', 1068, 462, 86, 22);
  txt(ctx, 'UI MAP', 1111, 473, CYAN, 8, 'center');
  drawTileSprite(ctx, tiles, 'clock', 1168, 462, 1.6);
  drawTileSprite(ctx, tiles, 'filing_cabinet', 1216, 486, 1.75);
  drawTileSprite(ctx, tiles, 'chair_office_down', 1144, 516, 1.5);
  drawTileSprite(ctx, tiles, 'printer', 1072, 562, 2);
  drawTileSprite(ctx, tiles, 'plant_big', 1198, 666, 1.5);

  return off;
}

const FOREGROUND_STATIONS: readonly { id: OfficeAgentId; sortY: number }[] = [
  { id: 'ingest', sortY: 268 },
  { id: 'coordinator', sortY: 272 },
  { id: 'security', sortY: 272 },
  { id: 'supervisor', sortY: 272 },
  { id: 'customer', sortY: 272 },
  { id: 'professor', sortY: 574 },
  { id: 'personas', sortY: 582 },
  { id: 'bugger', sortY: 590 },
];

function drawForegroundStation(
  ctx: CanvasRenderingContext2D,
  tiles: TileCache,
  stationId: OfficeAgentId,
  isCurrentWorking: boolean,
  isIngestScanning: boolean,
  simTime: number,
): void {
  const pulse = 0.55 + 0.45 * Math.sin(simTime * 7.5);
  switch (stationId) {
    case 'coordinator':
      if (!drawTileSprite(ctx, tiles, 'desk_monitor', 302, 234, 2)) {
        drawFallbackDesk(ctx, 294, 250, 84);
      }
      drawTileSprite(ctx, tiles, 'mug', 346, 238, 1.4);
      if (isCurrentWorking) {
        r(ctx, CYAN, 318, 236, 30, 18, 0.25 * pulse);
        sr(ctx, CYAN, 300, 234, 68, 44, 1.5, 0.7 * pulse);
      }
      break;
    case 'ingest': {
      r(ctx, '#0a192f', 454, 234, 66, 44);
      sr(ctx, CYAN, 454, 234, 66, 44, 1.5, isCurrentWorking || isIngestScanning ? 0.95 : 0.8);
      r(ctx, '#102640', 460, 240, 54, 24);
      r(ctx, CYAN, 466, 248, 42, 4, 0.55);
      txt(ctx, 'SCAN', 487, 271, CYAN, 8, 'center');
      if (isIngestScanning) {
        const beamSpeed = isCurrentWorking ? 8.2 : 3.4;
        const beamAlpha = isCurrentWorking ? 0.94 : 0.52;
        const beamY = 241 + Math.round(((Math.sin(simTime * beamSpeed) + 1) / 2) * 20);
        r(ctx, CYAN, 461, beamY, 52, 3, beamAlpha);
        r(ctx, WHITE, 465, beamY + 1, 44, 1, beamAlpha * 0.9);
      }
      break;
    }
    case 'security':
      if (!drawTileSprite(ctx, tiles, 'desk_monitor', 636, 234, 2)) {
        drawFallbackDesk(ctx, 634, 250, 80);
      }
      if (isCurrentWorking) {
        r(ctx, CYAN, 652, 236, 30, 18, 0.25 * pulse);
        sr(ctx, CYAN, 634, 234, 68, 44, 1.5, 0.7 * pulse);
      }
      break;
    case 'supervisor':
      if (!drawTileSprite(ctx, tiles, 'desk_monitor', 790, 234, 2)) {
        drawFallbackDesk(ctx, 768, 250, 80);
      }
      drawTileSprite(ctx, tiles, 'laptop_open', 776, 246, 1.5);
      if (isCurrentWorking) {
        r(ctx, CYAN, 806, 236, 30, 18, 0.25 * pulse);
        sr(ctx, CYAN, 788, 234, 68, 44, 1.5, 0.7 * pulse);
      }
      break;
    case 'customer':
      if (!drawTileSprite(ctx, tiles, 'desk_monitor', 1092, 234, 2)) {
        drawFallbackDesk(ctx, 1076, 250, 84);
      }
      drawTileSprite(ctx, tiles, 'mug', 1144, 244, 1.4);
      if (isCurrentWorking) {
        r(ctx, CYAN, 1108, 236, 30, 18, 0.25 * pulse);
        sr(ctx, CYAN, 1090, 234, 68, 44, 1.5, 0.7 * pulse);
      }
      break;
    case 'professor':
      if (!drawTileSprite(ctx, tiles, 'desk_monitor', 333, 536, 2)) {
        drawFallbackDesk(ctx, 323, 552, 84);
      }
      if (isCurrentWorking) {
        r(ctx, CYAN, 349, 538, 30, 18, 0.25 * pulse);
        sr(ctx, CYAN, 331, 536, 68, 44, 1.5, 0.7 * pulse);
        sr(ctx, CYAN, 274, 464, 186, 26, 2, 0.65 * pulse);
      }
      break;
    case 'personas':
      r(ctx, '#9f7045', 854, 566, 168, 24);
      for (let i = 0; i < 5; i++) {
        const tx = 864 + i * 32;
        r(ctx, '#071324', tx, 548, 22, 16);
        r(ctx, CYAN, tx + 3, 551, 16, 10, isCurrentWorking ? 0.65 + 0.35 * pulse : 0.72);
        txt(ctx, `#${i + 1}`, tx + 11, 578, WHITE, 7, 'center');
      }
      if (isCurrentWorking) {
        sr(ctx, CYAN, 854, 546, 168, 46, 1.5, 0.7 * pulse);
      }
      break;
    case 'bugger':
      if (!drawTileSprite(ctx, tiles, 'desk_monitor', 1124, 552, 2)) {
        drawFallbackDesk(ctx, 1114, 568, 84);
      }
      if (isCurrentWorking) {
        r(ctx, CYAN, 1140, 554, 30, 18, 0.25 * pulse);
        sr(ctx, CYAN, 1122, 552, 68, 44, 1.5, 0.7 * pulse);
      }
      break;
  }
}

function steppedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, s = 3): void {
  const rx = Math.round(x);
  const ry = Math.round(y);
  const rw = Math.round(w);
  const rh = Math.round(h);
  ctx.beginPath();
  ctx.moveTo(rx + s, ry);
  ctx.lineTo(rx + rw - s, ry);
  ctx.lineTo(rx + rw, ry + s);
  ctx.lineTo(rx + rw, ry + rh - s);
  ctx.lineTo(rx + rw - s, ry + rh);
  ctx.lineTo(rx + s, ry + rh);
  ctx.lineTo(rx, ry + rh - s);
  ctx.lineTo(rx, ry + s);
  ctx.closePath();
}

function drawBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  viewW: number,
  viewH: number,
  rawText: string,
  alert: boolean,
  obstacles: readonly RectBox[] = [],
): void {
  ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  const maxWidth = 196;
  let text = rawText;
  while (text.length > 8 && ctx.measureText(text).width > maxWidth - 18) {
    text = `${text.slice(0, -2)}…`;
  }
  const w = Math.min(maxWidth, Math.max(84, Math.ceil(ctx.measureText(text).width) + 18));
  const h = 22;
  const bx = Math.max(10, Math.min(viewW - w - 10, Math.round(x - w / 2)));
  let by = Math.max(52, Math.min(viewH - h - 10, Math.round(y - h - 8)));

  for (let pass = 0; pass < 2; pass++) {
    const bubbleRect: RectBox = { x: bx, y: by, w, h };
    const hit = obstacles.find(obs => rectsOverlap(bubbleRect, obs, 4, 3));
    if (!hit) break;
    const aboveY = hit.y - h - 5;
    const belowY = hit.y + hit.h + 5;
    if (aboveY >= 52) {
      by = aboveY;
    } else if (belowY + h <= viewH - 10) {
      by = belowY;
    } else {
      break;
    }
  }

  ctx.save();
  steppedRectPath(ctx, bx, by, w, h, 3);
  ctx.fillStyle = alert ? WHITE : '#0b182c';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = alert ? WHITE : CYAN;
  ctx.stroke();

  const tx = Math.max(bx + 10, Math.min(bx + w - 10, Math.round(x)));
  r(ctx, alert ? WHITE : CYAN, tx - 2, by + h, 4, 4);
  txt(ctx, text, bx + w / 2, by + h / 2, alert ? NAVY : WHITE, 10, 'center');
  ctx.restore();
}

type RectBox = {
  x: number;
  y: number;
  w: number;
  h: number;
};

type LabelBox = {
  agentId: OfficeAgentId;
  x: number;
  y: number;
  w: number;
  h: number;
  anchorX: number;
  anchorY: number;
  label: string;
};

function rectsOverlap(a: RectBox, b: RectBox, padX = 6, padY = 4): boolean {
  return a.x < b.x + b.w + padX && a.x + a.w + padX > b.x && a.y < b.y + b.h + padY && a.y + a.h + padY > b.y;
}

function nudgeBounded(box: LabelBox, nx: number, ny: number): void {
  const maxNudge = 26;
  box.x = Math.max(box.anchorX - maxNudge, Math.min(box.anchorX + maxNudge, nx));
  box.y = Math.max(box.anchorY - maxNudge, Math.min(box.anchorY + maxNudge, ny));
}

function pushClearOfObstacles(box: LabelBox, obstacles: readonly RectBox[]): void {
  for (const obs of obstacles) {
    if (!rectsOverlap(box, obs, 4, 3)) continue;
    const belowY = obs.y + obs.h + 4;
    const aboveY = obs.y - box.h - 4;
    const nextY = Math.abs(belowY - box.y) <= Math.abs(aboveY - box.y) ? belowY : aboveY;
    nudgeBounded(box, box.x, nextY);
  }
}

function resolveLabelCollisions(
  boxes: LabelBox[],
  viewW: number,
  viewH: number,
  obstacles: readonly RectBox[] = [],
): LabelBox[] {
  boxes.sort((a, b) => a.y - b.y || a.x - b.x);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < boxes.length; i++) {
      const cur = boxes[i];
      pushClearOfObstacles(cur, obstacles);
      for (let j = 0; j < i; j++) {
        const prev = boxes[j];
        if (!rectsOverlap(cur, prev, 6, 4)) continue;
        const pushRight = cur.x >= prev.x;
        const shiftedX = pushRight ? prev.x + prev.w + 8 : prev.x - cur.w - 8;
        if (Math.abs(shiftedX - cur.anchorX) <= 26) {
          nudgeBounded(cur, shiftedX, cur.y);
        } else {
          nudgeBounded(cur, cur.x, prev.y + prev.h + 5);
        }
        pushClearOfObstacles(cur, obstacles);
      }
    }
  }
  return boxes.filter(
    box => box.x >= 4 && box.x + box.w <= viewW - 4 && box.y >= 46 && box.y + box.h <= viewH - 4,
  );
}

export default function OfficePixelCanvas(props: Props) {
  const isStudentMode = props.mode === 'student';
  const adminProps = isStudentMode ? null : props;
  const rooms = adminProps?.rooms || STUDENT_ROOMS;
  const agentLabels = adminProps?.agentLabels || STUDENT_AGENT_LABELS;
  const events = adminProps?.events || [];
  const selectedAgentId = adminProps?.selectedAgentId || 'professor';
  const busyMode = adminProps?.busyMode || 'idle';
  const activeRoute = adminProps?.activeRoute ?? null;
  const agentLatencies = adminProps?.agentLatencies || {};
  const lastLatencyMs = adminProps?.lastLatencyMs ?? null;
  const chatExpanded = adminProps?.chatExpanded ?? false;
  const showRoster = adminProps?.showRoster ?? true;
  const showActivity = adminProps?.showActivity ?? true;
  const showHud = adminProps?.showHud ?? true;
  const onToggleRoster = adminProps?.onToggleRoster;
  const onToggleActivity = adminProps?.onToggleActivity;
  const onToggleHud = adminProps?.onToggleHud;
  const onAgentSelect = adminProps?.onAgentSelect || (() => {});
  const studentStatus = isStudentMode ? props.studentStatus : '';
  const subjectName = isStudentMode ? props.subjectName : '';
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const spriteAtlasRef = useRef<SpriteAtlas>({});
  const charAtlasRef = useRef<CharAtlasCache>({});
  const tileCacheRef = useRef<TileCache>({});
  const hitBoxesRef = useRef<HitBox[]>([]);
  const ingestPulseUntilRef = useRef(0);
  const latestEvent = events[events.length - 1];

  const viewRef = useRef({ w: 1040, h: 640, dpr: 1 });
  const userLockedCameraRef = useRef(false);
  const cameraRef = useRef({
    x: BUILDING_BOUNDS.x + BUILDING_BOUNDS.w / 2,
    y: BUILDING_BOUNDS.y + BUILDING_BOUNDS.h / 2,
    zoom: 0.72,
    follow: false,
  });

  const [shiftMode, setShiftMode] = useState<'break' | 'work'>('break');
  const [studentRoom, setStudentRoom] = useState<'reception' | 'classroom'>('classroom');

  const stateRef = useRef({
    rooms,
    agentLabels,
    events,
    latestEvent,
    selectedAgentId,
    busyMode,
    activeRoute,
    followSelected: false,
    shiftMode: 'break' as 'break' | 'work',
  });

  type SimAgent = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    facing: 1 | -1;
    mode: AgentVisualState;
    currentZone: string;
    goalKey: string;
    waypoints: Point[];
    wpIndex: number;
    pathTotalDist: number;
    pathTraveled: number;
    walkPhase: number;
    idlePhase: number;
    workPhase: number;
    speedRatio: number;
  };

  const simRef = useRef<Record<OfficeAgentId, SimAgent>>({
    coordinator: { ...SOCIAL_SPOTS.coordinator, vx: 0, vy: 0, facing: 1, mode: 'IDLE', currentZone: 'reception', goalKey: '', waypoints: [], wpIndex: 0, pathTotalDist: 0, pathTraveled: 0, walkPhase: 0, idlePhase: 0.0, workPhase: 0.0, speedRatio: 0 },
    ingest: { ...SOCIAL_SPOTS.ingest, vx: 0, vy: 0, facing: -1, mode: 'IDLE', currentZone: 'lounge', goalKey: '', waypoints: [], wpIndex: 0, pathTotalDist: 0, pathTraveled: 0, walkPhase: 0, idlePhase: 0.85, workPhase: 0.7, speedRatio: 0 },
    security: { ...SOCIAL_SPOTS.security, vx: 0, vy: 0, facing: 1, mode: 'IDLE', currentZone: 'security', goalKey: '', waypoints: [], wpIndex: 0, pathTotalDist: 0, pathTraveled: 0, walkPhase: 0, idlePhase: 1.7, workPhase: 1.4, speedRatio: 0 },
    supervisor: { ...SOCIAL_SPOTS.supervisor, vx: 0, vy: 0, facing: 1, mode: 'IDLE', currentZone: 'lounge', goalKey: '', waypoints: [], wpIndex: 0, pathTotalDist: 0, pathTraveled: 0, walkPhase: 0, idlePhase: 2.55, workPhase: 2.1, speedRatio: 0 },
    customer: { ...SOCIAL_SPOTS.customer, vx: 0, vy: 0, facing: 1, mode: 'IDLE', currentZone: 'customer', goalKey: '', waypoints: [], wpIndex: 0, pathTotalDist: 0, pathTraveled: 0, walkPhase: 0, idlePhase: 3.4, workPhase: 2.8, speedRatio: 0 },
    professor: { ...SOCIAL_SPOTS.professor, vx: 0, vy: 0, facing: 1, mode: 'IDLE', currentZone: 'classroom', goalKey: '', waypoints: [], wpIndex: 0, pathTotalDist: 0, pathTraveled: 0, walkPhase: 0, idlePhase: 4.25, workPhase: 3.5, speedRatio: 0 },
    personas: { ...SOCIAL_SPOTS.personas, vx: 0, vy: 0, facing: 1, mode: 'IDLE', currentZone: 'lounge', goalKey: '', waypoints: [], wpIndex: 0, pathTotalDist: 0, pathTraveled: 0, walkPhase: 0, idlePhase: 5.1, workPhase: 4.2, speedRatio: 0 },
    bugger: { ...SOCIAL_SPOTS.bugger, vx: 0, vy: 0, facing: -1, mode: 'IDLE', currentZone: 'lounge', goalKey: '', waypoints: [], wpIndex: 0, pathTotalDist: 0, pathTraveled: 0, walkPhase: 0, idlePhase: 5.95, workPhase: 4.9, speedRatio: 0 },
  });

  const dragRef = useRef<{ active: boolean; moved: boolean; lastX: number; lastY: number }>({
    active: false,
    moved: false,
    lastX: 0,
    lastY: 0,
  });
  const agentScreenPosRef = useRef<Partial<Record<OfficeAgentId, { sx: number; sy: number; worldX: number; worldY: number; state: AgentVisualState; detail: string }>>>({});

  const [followSelected, setFollowSelected] = useState(false);
  const [zoomLabel, setZoomLabel] = useState('72%');
  const [hoveredAgent, setHoveredAgent] = useState<HoverCard | null>(null);

  stateRef.current = {
    rooms,
    agentLabels,
    events,
    latestEvent,
    selectedAgentId,
    busyMode,
    activeRoute,
    followSelected,
    shiftMode,
  };

  // Auto-start work shift when a live request begins
  useEffect(() => {
    const isActiveRequest = busyMode !== 'idle' || Boolean(
      latestEvent && ['chat.started', 'ingest.started', 'seed.started', 'room.transition'].includes(latestEvent.type),
    );
    if (isActiveRequest) {
      setShiftMode('work');
    }
  }, [busyMode, latestEvent?.runId, latestEvent?.type, latestEvent?.timestamp]);

  useEffect(() => {
    if (latestEvent?.type === 'ingest.completed' && !isAlertStatus(latestEvent.status)) {
      ingestPulseUntilRef.current = performance.now() + 2000;
    }
  }, [latestEvent?.runId, latestEvent?.timestamp, latestEvent?.type, latestEvent?.status]);

  const computeFitZoom = useCallback((w: number, h: number) => {
    const topReserve = 46;
    const padX = 12;
    const padBottom = 8;
    const availW = Math.max(200, w - padX);
    const availH = Math.max(160, h - topReserve - padBottom);
    const rawFit = Math.min(availW / BUILDING_BOUNDS.w, availH / BUILDING_BOUNDS.h);
    const minFit = w < 420 || availW < BUILDING_BOUNDS.w * FIT_ZOOM_MIN ? ZOOM_MIN : FIT_ZOOM_MIN;
    return Math.max(minFit, Math.min(ZOOM_MAX, rawFit));
  }, []);

  const fitToViewport = useCallback((w = viewRef.current.w, h = viewRef.current.h) => {
    const topReserve = 46;
    const padBottom = 8;
    const fitZoom = computeFitZoom(w, h);
    const cam = cameraRef.current;
    cam.zoom = fitZoom;
    cam.x = BUILDING_BOUNDS.x + BUILDING_BOUNDS.w / 2;
    cam.y = BUILDING_BOUNDS.y + BUILDING_BOUNDS.h / 2 - (topReserve - padBottom) / (2 * fitZoom);
    setZoomLabel(`${Math.round(fitZoom * 100)}%`);
  }, [computeFitZoom]);

  const clampCamera = useCallback(() => {
    const cam = cameraRef.current;
    cam.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, cam.zoom));
    cam.x = Math.max(100, Math.min(WORLD_W - 100, cam.x));
    cam.y = Math.max(70, Math.min(WORLD_H - 70, cam.y));
    setZoomLabel(`${Math.round(cam.zoom * 100)}%`);
  }, []);

  const resetCamera = useCallback(() => {
    userLockedCameraRef.current = false;
    setFollowSelected(false);
    fitToViewport();
  }, [fitToViewport]);

  const stepZoom = useCallback((factor: number) => {
    userLockedCameraRef.current = true;
    setFollowSelected(false);
    cameraRef.current.zoom *= factor;
    clampCamera();
  }, [clampCamera]);

  // Re-frame building (keeping Room 06 Oficina Bugger visible) whenever chat expansion or panel layout toggles
  useEffect(() => {
    if (isStudentMode) return;
    userLockedCameraRef.current = false;
    setFollowSelected(false);
    const raf = window.requestAnimationFrame(() => {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width >= 10 && rect.height >= 10) {
        const w = Math.max(320, Math.round(rect.width));
        const h = Math.max(260, Math.round(rect.height));
        viewRef.current = { ...viewRef.current, w, h };
        fitToViewport(w, h);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [chatExpanded, showRoster, showHud, showActivity, fitToViewport, isStudentMode]);

  // One-time setup: offscreen sprites, 2.5D/3D char sprites, tileset, ResizeObserver & decoupled 60 FPS animation loop
  useEffect(() => {
    if (isStudentMode) return;
    let cancelled = false;
    spriteAtlasRef.current = buildAgentSpriteAtlas();
    baseCanvasRef.current = buildStaticWorldCanvas(tileCacheRef.current);

    let drawLatest: ((now: number) => void) | null = null;

    discoverOfficeAssets()
      .then(discovered => {
        if (cancelled) return;
        for (const agentId of Object.keys(HOME_ROOM) as OfficeAgentId[]) {
          const charPath = discovered.agents[agentId]?.char;
          if (!charPath) continue;
          const img = new Image();
          img.decoding = 'async';
          img.src = charPath;
          img.onload = () => {
            if (cancelled) return;
            charAtlasRef.current[agentId] = buildArticulatedCharAtlas(img);
            drawLatest?.(performance.now());
          };
        }
      })
      .catch(() => {
        // Fallback automático para o atlas procedural 28x42
      });

    let pendingTiles = TILE_FILES.length;
    const onTileLoaded = () => {
      pendingTiles -= 1;
      if (pendingTiles === 0) {
        baseCanvasRef.current = buildStaticWorldCanvas(tileCacheRef.current);
        drawLatest?.(performance.now());
      }
    };

    for (const key of TILE_FILES) {
      const img = new Image();
      img.src = `/office/tiles/${key}.png`;
      img.onload = () => {
        tileCacheRef.current[key] = img;
        onTileLoaded();
      };
      img.onerror = onTileLoaded;
    }

    const canvas = canvasRef.current;
    const container = containerRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !container || !ctx) return;

    const syncCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const w = Math.max(320, Math.round(rect.width));
      const h = Math.max(260, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const targetW = Math.round(w * dpr);
      const targetH = Math.round(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH || viewRef.current.w !== w || viewRef.current.h !== h) {
        canvas.width = targetW;
        canvas.height = targetH;
        ctx.imageSmoothingEnabled = false;
        viewRef.current = { w, h, dpr };
        if (!userLockedCameraRef.current) {
          fitToViewport(w, h);
        }
        drawLatest?.(performance.now());
      }
    };

    syncCanvasSize();
    const rafInit = window.requestAnimationFrame(() => syncCanvasSize());
    const ro = new ResizeObserver(() => syncCanvasSize());
    ro.observe(container);

    let frameId = 0;
    let lastTime = performance.now();
    let simTime = 0;
    let fpsFrames = 0;
    let fpsWindowStart = performance.now();

    const drawFrame = (now: number) => {
      const dt = Math.max(0, Math.min((now - lastTime) / 1000, 0.05));
      lastTime = now;
      simTime += dt;

      const st = stateRef.current;
      const { w: viewW, h: viewH, dpr } = viewRef.current;
      const cam = cameraRef.current;
      if (!Number.isFinite(cam.zoom) || cam.zoom <= 0) cam.zoom = 0.72;
      if (!Number.isFinite(cam.x)) cam.x = BUILDING_BOUNDS.x + BUILDING_BOUNDS.w / 2;
      if (!Number.isFinite(cam.y)) cam.y = BUILDING_BOUNDS.y + BUILDING_BOUNDS.h / 2;

      if (st.followSelected) {
        const target = agentScreenPosRef.current[st.selectedAgentId];
        if (target) {
          const lerpRate = 1 - Math.exp(-8 * dt);
          cam.x += (target.worldX - cam.x) * lerpRate;
          cam.y += (target.worldY - cam.y) * lerpRate;
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
      r(ctx, '#091523', 0, 0, viewW, viewH);

      const offsetX = Math.round(viewW / 2 - cam.x * cam.zoom);
      const offsetY = Math.round(viewH / 2 - cam.y * cam.zoom);
      ctx.setTransform(cam.zoom * dpr, 0, 0, cam.zoom * dpr, offsetX * dpr, offsetY * dpr);
      ctx.imageSmoothingEnabled = false;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, WORLD_W, WORLD_H);
      ctx.clip();

      if (baseCanvasRef.current) {
        ctx.drawImage(baseCanvasRef.current, 0, 0);
      }

      // Live Server LEDs in 02 Security
      const ledTick = Math.floor(simTime * 2.4) % 2;
      for (let i = 0; i < 4; i++) {
        r(ctx, (i + ledTick) % 2 === 0 ? CYAN : '#38d99f', 586, 174 + i * 10, 14, 3);
        r(ctx, (i + ledTick) % 2 === 1 ? CYAN : '#38d99f', 618, 174 + i * 10, 14, 3);
      }

      // Active route highlight passing through Central Atrium
      if (st.activeRoute && now - st.activeRoute.startedAt < 4000) {
        const fromRoom = ROOM_GEOMS.find(rm => rm.id === st.activeRoute!.fromRoomId);
        const toRoom = ROOM_GEOMS.find(rm => rm.id === st.activeRoute!.toRoomId);
        if (fromRoom && toRoom) {
          const waypoints: Point[] = [
            { x: fromRoom.doorX, y: fromRoom.doorY },
            { x: fromRoom.doorX, y: ATRIUM_Y },
            { x: 740, y: ATRIUM_Y },
            { x: toRoom.doorX, y: ATRIUM_Y },
            { x: toRoom.doorX, y: toRoom.doorY },
          ];
          const phaseOffset = (simTime * 25) % 12;
          for (let s = 0; s < waypoints.length - 1; s++) {
            const p0 = waypoints[s];
            const p1 = waypoints[s + 1];
            const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
            if (dist < 1) continue;
            for (let d = phaseOffset; d <= dist; d += 12) {
              const t = d / dist;
              const pxPos = p0.x + (p1.x - p0.x) * t;
              const pyPos = p0.y + (p1.y - p0.y) * t;
              r(ctx, CYAN, pxPos - 2.5, pyPos - 2.5, 5, 5, 0.9);
            }
          }
          sr(ctx, CYAN, toRoom.x - 3, toRoom.y - 3, toRoom.w + 6, toRoom.h + 6, 3, 0.5 + 0.4 * Math.sin(simTime * 8));
        }
      }

      // Dynamic street shuttle on bottom road (strictly clipped within 0..WORLD_W upper asphalt lane)
      const carX = ((simTime * 90) % (WORLD_W + 140)) - 70;
      r(ctx, '#071324', carX - 2, 824, 48, 20);
      r(ctx, CYAN, carX, 826, 44, 14, 0.85);
      r(ctx, WHITE, carX + 8, 828, 22, 6, 0.8);
      r(ctx, WHITE, carX + 40, 830, 4, 4);

      // Animated espresso steam in Copa
      for (let s = 0; s < 3; s++) {
        const phase = (simTime * 2.9 + s * 0.9) % 3;
        const sy = 478 - phase * 5;
        const sx = 602 + s * 10 + Math.round(Math.sin(simTime * 4.2 + s) * 2);
        r(ctx, WHITE, sx, sy, 3, 3, Math.max(0.15, 0.85 - phase * 0.25));
      }

      // Animated ping-pong paddles & parabolic ball in Lounge (active when personas/bugger are at the table)
      const ppActive =
        (simRef.current.personas.currentZone === 'lounge' && simRef.current.personas.mode === 'IDLE')
        || (simRef.current.bugger.currentZone === 'lounge' && simRef.current.bugger.mode === 'IDLE');
      if (ppActive) {
        const pt = simTime * 5.8;
        const pLeftY = 678 + Math.round(Math.sin(pt) * 10);
        const pRightY = 678 - Math.round(Math.sin(pt) * 10);
        r(ctx, CYAN, 598, pLeftY, 5, 14);
        r(ctx, CYAN, 741, pRightY, 5, 14);
        const bx = 672 + Math.sin(pt) * 54;
        const by = 682 - Math.abs(Math.cos(pt * 2)) * 12;
        r(ctx, CYAN, bx - Math.cos(pt) * 5, by + 1, 3, 3, 0.45);
        r(ctx, WHITE, bx, by, 4, 4);
      } else {
        r(ctx, WHITE, 670, 680, 4, 4, 0.85);
      }

      const ev = st.latestEvent;
      const currentAgent = activeAgentFor(ev);
      const isStreamRunning = st.busyMode !== 'idle' || Boolean(
        ev && ['chat.started', 'seed.started', 'ingest.started', 'room.transition'].includes(ev.type),
      );
      const isAlert = Boolean(ev && isAlertStatus(ev.status));
      const pipelineIndex = currentAgent ? CHAT_PIPELINE.indexOf(currentAgent) : -1;
      const isIngestWorkingInRoom =
        simRef.current.ingest.mode === 'WORKING' && simRef.current.ingest.currentZone === 'reception';
      const isIngestScanning = (isStreamRunning && currentAgent === 'ingest' && !isAlert)
        || now < ingestPulseUntilRef.current
        || isIngestWorkingInRoom;

      type RenderAgentItem = {
        agentId: OfficeAgentId;
        roomId: string;
        x: number;
        feetY: number;
        facing: 1 | -1;
        mode: AgentVisualState;
        isCurrent: boolean;
        isPingPong: boolean;
        hasSseBubble: boolean;
        detail: string;
        bubbleText: string;
        walkPhase: number;
        idlePhase: number;
        workPhase: number;
        speedRatio: number;
        currentZone: string;
        drawH: number;
      };
      const renderQueue: RenderAgentItem[] = [];

      for (const agentId of Object.keys(HOME_ROOM) as OfficeAgentId[]) {
        const roomId = HOME_ROOM[agentId];
        const isCurrent = (isStreamRunning || isAlert) && currentAgent === agentId;
        const isWaitingInChat =
          (st.busyMode === 'chat' || (isStreamRunning && ev?.type !== 'seed.started' && ev?.type !== 'ingest.started' && currentAgent !== 'personas' && currentAgent !== 'ingest'))
          && CHAT_PIPELINE.includes(agentId)
          && !isCurrent
          && (pipelineIndex < 0 ? agentId === 'professor' : CHAT_PIPELINE.indexOf(agentId) > pipelineIndex);

        const inWorkShift = st.shiftMode === 'work' || ON_DUTY_IN_BREAK.includes(agentId);
        let targetMode: AgentVisualState = inWorkShift ? 'WORKING' : 'IDLE';
        let targetZone = inWorkShift ? roomId : 'lounge';
        let targetPos = inWorkShift ? WORK_SPOTS[agentId] : SOCIAL_SPOTS[agentId];
        let isPingPong = !inWorkShift && PINGPONG_AGENTS.includes(agentId);
        let hasSseBubble = false;

        if (isCurrent) {
          targetMode = isAlert ? 'ALERT' : 'WORKING';
          targetZone = roomId;
          targetPos = WORK_SPOTS[agentId];
          isPingPong = false;
          hasSseBubble = true;
        } else if (isWaitingInChat) {
          targetMode = 'WAITING';
          targetZone = roomId;
          targetPos = WORK_SPOTS[agentId];
          isPingPong = false;
          hasSseBubble = false;
        }

        const sim = simRef.current[agentId];
        sim.idlePhase += dt * 2.35;

        const goalKey = `${targetZone}:${targetPos.x}:${targetPos.y}`;
        if (sim.goalKey !== goalKey) {
          sim.goalKey = goalKey;
          sim.waypoints = buildCorridorPath(agentId, sim.currentZone, targetPos, targetZone);
          sim.wpIndex = 0;
          let totalDist = 0;
          let px0 = sim.x;
          let py0 = sim.y;
          for (const wp of sim.waypoints) {
            totalDist += Math.hypot(wp.x - px0, wp.y - py0);
            px0 = wp.x;
            py0 = wp.y;
          }
          sim.pathTotalDist = totalDist;
          sim.pathTraveled = 0;
        }

        let renderMode: AgentVisualState = targetMode;
        if (sim.wpIndex < sim.waypoints.length) {
          const remDist = Math.max(0, sim.pathTotalDist - sim.pathTraveled);
          const accel = 0.35 + 0.65 * smoothstep(0, 36, sim.pathTraveled);
          const decel = 0.30 + 0.70 * smoothstep(0, 48, remDist);
          const speedFactor = Math.min(accel, decel);
          const effectiveSpeed = AGENT_SPEEDS[agentId] * speedFactor;
          let remaining = effectiveSpeed * dt;
          while (remaining > 0 && sim.wpIndex < sim.waypoints.length) {
            const wp = sim.waypoints[sim.wpIndex];
            const dx = wp.x - sim.x;
            const dy = wp.y - sim.y;
            const dist = Math.hypot(dx, dy);
            if (dist <= remaining) {
              sim.x = wp.x;
              sim.y = wp.y;
              sim.pathTraveled += dist;
              remaining -= dist;
              sim.wpIndex += 1;
            } else {
              const ux = dx / dist;
              const uy = dy / dist;
              sim.x += ux * remaining;
              sim.y += uy * remaining;
              sim.pathTraveled += remaining;
              sim.vx = ux * effectiveSpeed;
              sim.vy = uy * effectiveSpeed;
              if (Math.abs(sim.vx) > 1.5) sim.facing = sim.vx >= 0 ? 1 : -1;
              remaining = 0;
            }
          }
          if (sim.wpIndex < sim.waypoints.length) {
            renderMode = 'WALKING';
            isPingPong = false;
            sim.speedRatio = speedFactor;
            sim.walkPhase += dt * (9.5 * (0.45 + 0.55 * speedFactor));
          } else {
            sim.vx = 0;
            sim.vy = 0;
            sim.speedRatio = 0;
            sim.walkPhase = 0;
            sim.currentZone = targetZone;
            sim.facing = agentId === 'bugger' || agentId === 'ingest' ? -1 : 1;
          }
        } else {
          sim.x = targetPos.x;
          sim.y = targetPos.y;
          sim.vx = 0;
          sim.vy = 0;
          sim.speedRatio = 0;
          sim.walkPhase = 0;
          sim.currentZone = targetZone;
          sim.facing = agentId === 'bugger' || agentId === 'ingest' ? -1 : 1;
        }
        if (renderMode === 'WORKING') {
          sim.workPhase += dt * 11.5;
        }
        sim.mode = renderMode;

        const detail = isCurrent && ev?.details
          ? ev.details
          : renderMode === 'WALKING'
            ? 'Em deslocamento pelo Átrio'
            : renderMode === 'WAITING'
              ? 'Aguardando etapa anterior'
              : renderMode === 'IDLE'
                ? (isPingPong ? 'Partida de ping-pong no Lounge' : agentId === 'supervisor' || agentId === 'ingest' ? 'Pausa no café da Copa' : 'Posto de prontidão')
                : st.shiftMode === 'work' && !isCurrent
                  ? 'Em expediente na estação'
                  : 'Em atendimento';

        const hasCharLoaded = Boolean(charAtlasRef.current[agentId]);
        renderQueue.push({
          agentId,
          roomId,
          x: sim.x,
          feetY: sim.y,
          facing: sim.facing,
          mode: renderMode,
          isCurrent,
          isPingPong,
          hasSseBubble,
          detail,
          bubbleText: shortStatusLabel(agentId, renderMode, isCurrent ? ev : undefined),
          walkPhase: sim.walkPhase,
          idlePhase: sim.idlePhase,
          workPhase: sim.workPhase,
          speedRatio: sim.speedRatio,
          currentZone: sim.currentZone,
          drawH: hasCharLoaded ? CHAR_DRAW_H : DRAW_H,
        });
      }

      const workingByAgent: Partial<Record<OfficeAgentId, boolean>> = {};
      for (const item of renderQueue) {
        workingByAgent[item.agentId] = item.mode === 'WORKING' && item.isCurrent;
      }

      type SceneLayerItem =
        | { kind: 'agent'; sortY: number; item: RenderAgentItem }
        | { kind: 'station'; sortY: number; id: OfficeAgentId };
      const sceneLayers: SceneLayerItem[] = [
        ...renderQueue.map(item => ({ kind: 'agent' as const, sortY: item.feetY, item })),
        ...FOREGROUND_STATIONS.map(stItem => ({ kind: 'station' as const, sortY: stItem.sortY, id: stItem.id })),
      ];
      sceneLayers.sort((a, b) => a.sortY - b.sortY || (a.kind === 'agent' ? -1 : 1));

      const worldBoxes: HitBox[] = [];
      for (const layer of sceneLayers) {
        if (layer.kind === 'station') {
          drawForegroundStation(
            ctx,
            tileCacheRef.current,
            layer.id,
            Boolean(workingByAgent[layer.id]),
            isIngestScanning,
            simTime,
          );
          continue;
        }

        const item = layer.item;
        const charAtlas = charAtlasRef.current[item.agentId];
        const hasChar = Boolean(charAtlas);
        const drawW = hasChar ? CHAR_DRAW_W : DRAW_W;
        const drawH = hasChar ? CHAR_DRAW_H : DRAW_H;
        const anchorOffset = hasChar ? 3 : 5;

        let stepBounce = 0;
        let tilt = 0;
        let scaleX = 1;
        let scaleY = 1;
        let swayX = 0;
        let swayY = 0;

        if (item.mode === 'WALKING') {
          const srRatio = Math.max(0.35, item.speedRatio);
          stepBounce = Math.abs(Math.sin(item.walkPhase)) * 2.4 * srRatio;
          tilt = Math.max(-0.045, Math.min(0.045, Math.sin(item.walkPhase) * 0.032 * srRatio + item.facing * 0.014 * srRatio));
          scaleY = 1 + Math.sin(item.walkPhase * 2) * 0.012 * srRatio;
          scaleX = 1 - Math.sin(item.walkPhase * 2) * 0.008 * srRatio;
        } else if (item.mode === 'IDLE') {
          scaleY = 1 + Math.sin(item.idlePhase) * 0.018;
          scaleX = 1 - Math.sin(item.idlePhase) * 0.008;
          if (item.isPingPong) {
            tilt = Math.sin(simTime * 5.8 + (item.agentId === 'personas' ? 0 : Math.PI)) * 0.045;
            swayX = Math.sin(simTime * 5.8) * 1.4;
          } else if (item.currentZone === 'lounge') {
            tilt = Math.sin(item.idlePhase * 0.65) * 0.022;
          } else {
            tilt = Math.sin(item.idlePhase * 0.5) * 0.01;
          }
        } else if (item.mode === 'WORKING') {
          swayY = Math.sin(item.workPhase) * 0.8;
          swayX = Math.cos(item.workPhase * 0.5) * 0.4;
          scaleY = 1 + Math.sin(item.idlePhase * 1.1) * 0.01;
          tilt = Math.sin(item.workPhase * 0.5) * 0.012;
        } else if (item.mode === 'WAITING') {
          scaleY = 1 + Math.sin(item.idlePhase) * 0.016;
          tilt = Math.sin(item.idlePhase * 0.7) * 0.014;
        } else if (item.mode === 'ALERT') {
          swayX = Math.sin(simTime * 22) * 0.8;
          scaleY = 1 + Math.sin(simTime * 8) * 0.02;
        }

        const dx = Math.round(item.x + swayX - drawW / 2);
        const dy = Math.round(item.feetY - stepBounce + swayY - drawH + anchorOffset);

        // Dynamic oval blob shadow anchored to floor (hidden behind desk when seated WORKING)
        if (item.mode !== 'WORKING') {
          const bounceNorm = Math.min(1, stepBounce / 2.4);
          const shadowScale = 1 - bounceNorm * 0.25;
          const shadowAlpha = 0.58 - bounceNorm * 0.22;
          ctx.save();
          ctx.globalAlpha = shadowAlpha;
          ctx.fillStyle = '#040b16';
          ctx.beginPath();
          ctx.ellipse(Math.round(item.x), Math.round(item.feetY), 13 * shadowScale, 4.8 * shadowScale, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Pulsing cyan ground halo & outline for ALERT
        if (item.mode === 'ALERT') {
          const alertPulse = 0.5 + 0.5 * Math.sin(simTime * 9);
          ctx.save();
          ctx.globalAlpha = 0.48 + 0.45 * alertPulse;
          ctx.strokeStyle = CYAN;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(Math.round(item.x), Math.round(item.feetY), 16 + alertPulse * 4, 6 + alertPulse * 2, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          sr(ctx, CYAN, dx - 4, dy - 4, drawW + 8, drawH + 8, 2, 0.45 + 0.55 * alertPulse);
        }

        if (st.selectedAgentId === item.agentId) {
          sr(ctx, WHITE, dx - 3, dy - 3, drawW + 6, drawH + 6, 2, 0.92);
        }

        const atlas = spriteAtlasRef.current[item.agentId];
        let charPose = CHAR_POSE_IDLE;
        let fallbackPose = 0;
        if (item.mode === 'ALERT') {
          charPose = CHAR_POSE_IDLE;
          fallbackPose = 6;
        } else if (item.mode === 'WORKING') {
          const workSub = Math.floor(item.workPhase / 1.8) % 2;
          charPose = workSub === 0 ? CHAR_POSE_WORK_A : CHAR_POSE_WORK_B;
          fallbackPose = 4 + workSub;
        } else if (item.mode === 'WALKING') {
          const walkSub = Math.floor(item.walkPhase / Math.PI) % 2;
          charPose = walkSub === 0 ? CHAR_POSE_WALK_A : CHAR_POSE_WALK_B;
          fallbackPose = 2 + walkSub;
        } else if (item.isPingPong) {
          const ppSub = Math.floor(simTime * 5) % 2;
          charPose = ppSub === 0 ? CHAR_POSE_WALK_A : CHAR_POSE_WALK_B;
          fallbackPose = 2 + ppSub;
        } else {
          charPose = CHAR_POSE_IDLE;
          fallbackPose = Math.floor(simTime * 2.1) % 2;
        }

        const flipX = hasChar
          ? (item.facing === CHAR_NATURAL_FACING[item.agentId] ? 1 : -1)
          : (item.facing < 0 && item.mode === 'WALKING' ? -1 : 1);

        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.translate(Math.round(item.x + swayX), Math.round(item.feetY - stepBounce + swayY));
        ctx.rotate(tilt);
        ctx.scale(flipX * scaleX, scaleY);
        if (hasChar && charAtlas) {
          ctx.drawImage(
            charAtlas,
            charPose * CHAR_DRAW_W,
            0,
            CHAR_DRAW_W,
            CHAR_DRAW_H,
            -Math.round(CHAR_DRAW_W / 2),
            -CHAR_DRAW_H + 3,
            CHAR_DRAW_W,
            CHAR_DRAW_H,
          );
          if (item.mode === 'WORKING' && item.isCurrent) {
            const glowPulse = 0.14 + 0.14 * Math.sin(simTime * 7.5);
            ctx.fillStyle = CYAN;
            ctx.globalAlpha = glowPulse;
            ctx.fillRect(-7, -23, 14, 11);
            ctx.globalAlpha = 1;
          }
        } else if (atlas) {
          ctx.drawImage(atlas, fallbackPose * SPRITE_W, 0, SPRITE_W, SPRITE_H, -DRAW_W / 2, -DRAW_H + 5, DRAW_W, DRAW_H);
        } else {
          r(ctx, AGENT_BADGE_COLORS[item.agentId], -12, -DRAW_H + 13, 24, 42);
        }
        ctx.restore();
        ctx.imageSmoothingEnabled = false;

        // Animated ping-pong paddle or coffee cup for IDLE agents in social wing
        if (item.mode === 'IDLE' && item.isPingPong) {
          const paddleOffset = Math.round(Math.sin(simTime * 6) * 3);
          const pxPos = item.agentId === 'personas' ? item.x + 15 : item.x - 18;
          r(ctx, CYAN, pxPos, item.feetY - 22 + paddleOffset, 4, 7);
          r(ctx, WHITE, pxPos + 1, item.feetY - 15 + paddleOffset, 2, 3);
        } else if (item.mode === 'IDLE' && (item.agentId === 'supervisor' || item.agentId === 'ingest')) {
          const sip = Math.floor(simTime * 1.6) % 2;
          r(ctx, WHITE, item.x + 12, item.feetY - 21 - sip * 3, 5, 5);
        }

        const pipelineStage = CHAT_PIPELINE.indexOf(item.agentId);
        if (item.mode === 'WAITING') {
          drawMicroStatusBadge(ctx, item.x, dy - 4 + Math.sin(simTime * 4) * 1.5, '...', false, simTime);
        } else if (item.mode === 'ALERT') {
          drawMicroStatusBadge(ctx, item.x, dy - 4, '!', true, simTime);
        } else if (isStreamRunning && !item.isCurrent) {
          if (pipelineStage >= 0 && pipelineIndex > pipelineStage) {
            drawMicroStatusBadge(ctx, item.x, dy - 4, '✓', false, simTime);
          } else if (item.mode === 'WORKING') {
            drawMicroStatusBadge(ctx, item.x, dy - 4, '⚡', false, simTime);
          }
        }

        const screenX = item.x * cam.zoom + offsetX;
        const screenY = item.feetY * cam.zoom + offsetY;
        agentScreenPosRef.current[item.agentId] = {
          sx: screenX,
          sy: screenY,
          worldX: item.x,
          worldY: item.feetY,
          state: item.mode,
          detail: item.detail,
        };

        worldBoxes.push({
          x: (dx - 3) * cam.zoom + offsetX,
          y: (dy - 3) * cam.zoom + offsetY,
          w: (drawW + 6) * cam.zoom,
          h: (drawH + 18) * cam.zoom,
          agentId: item.agentId,
          roomId: item.roomId,
        });
      }

      ctx.restore();

      // Pass 2: crisp screen-space titles, anchored collision-free nameplates (viewport-culled), and Habbo bubbles
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;

      const roomHeaderRects: RectBox[] = [];
      const fitRoomBadge = (rawLabel: string, cx: number, sy: number, maxPxW: number, accent: string) => {
        const fontSize = cam.zoom < 0.56 ? 7 : cam.zoom < 0.68 ? 7.8 : 8.5;
        ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        let label = rawLabel;
        const capW = Math.max(54, maxPxW - 4);
        while (label.length > 6 && ctx.measureText(label).width + 10 > capW) {
          label = `${label.slice(0, -2)}…`;
        }
        const tw = Math.min(capW, Math.ceil(ctx.measureText(label).width) + 10);
        const rx = cx - tw / 2;
        const ry = sy - 9;
        r(ctx, '#091525', rx, ry, tw, 17, 0.92);
        sr(ctx, accent, rx, ry, tw, 17, 1, 0.8);
        txt(ctx, label, cx, sy, WHITE, fontSize, 'center');
        roomHeaderRects.push({ x: rx, y: ry, w: tw, h: 17 });
      };

      for (const room of ROOM_GEOMS) {
        const sx = room.x * cam.zoom + offsetX + (room.w * cam.zoom) / 2;
        const labelWorldY = room.y < ATRIUM_Y ? room.y - 12 : room.y - 2;
        const sy = labelWorldY * cam.zoom + offsetY;
        if (sy < 38 || sy > viewH - 10) continue;
        fitRoomBadge(room.label, sx, sy, room.w * cam.zoom, room.accent);
      }

      const loungeSx = 672 * cam.zoom + offsetX;
      const loungeSy = (454 - 2) * cam.zoom + offsetY;
      if (loungeSy >= 38 && loungeSy <= viewH - 10) {
        fitRoomBadge('COPA & LOUNGE · PING-PONG', loungeSx, loungeSy, 300 * cam.zoom, CYAN);
      }

      const rawLabelBoxes: LabelBox[] = [];
      for (const item of renderQueue) {
        const label = st.agentLabels[item.agentId];
        const pillW = Math.round(Math.max(66, label.length * 6.5 + 20));
        const sx = item.x * cam.zoom + offsetX;
        const labelOffsetWorldY = item.mode === 'WORKING' ? 34 : item.isPingPong ? 16 : 12;
        const sy = (item.feetY + labelOffsetWorldY) * cam.zoom + offsetY;
        if (sx + pillW / 2 < 4 || sx - pillW / 2 > viewW - 4 || sy - 8 < 46 || sy + 7 > viewH - 4) {
          continue;
        }
        const pairShift =
          item.agentId === 'supervisor' ? -8
            : item.agentId === 'ingest' ? 8
              : item.agentId === 'personas' ? -12
                : item.agentId === 'bugger' ? 12
                  : 0;
        const bx = Math.round(sx - pillW / 2 + pairShift);
        const by = Math.round(sy - 8);
        rawLabelBoxes.push({
          agentId: item.agentId,
          x: bx,
          y: by,
          w: pillW,
          h: 15,
          anchorX: bx,
          anchorY: by,
          label,
        });
      }

      const visibleLabelBoxes = resolveLabelCollisions(rawLabelBoxes, viewW, viewH, roomHeaderRects);

      for (const lb of visibleLabelBoxes) {
        r(ctx, '#081322', lb.x, lb.y, lb.w, lb.h, 0.92);
        sr(ctx, st.selectedAgentId === lb.agentId ? WHITE : AGENT_BADGE_COLORS[lb.agentId], lb.x, lb.y, lb.w, lb.h, 1, 0.88);
        r(ctx, AGENT_BADGE_COLORS[lb.agentId], lb.x + 5, lb.y + 5, 5, 5);
        txt(ctx, lb.label, lb.x + lb.w / 2 + 4, lb.y + lb.h / 2, WHITE, 8.5, 'center');
      }

      let activeBubbleCount = 0;
      const bubbleItem = renderQueue.find(
        item => item.isCurrent && item.hasSseBubble && (item.mode === 'WORKING' || item.mode === 'ALERT'),
      );
      if (bubbleItem) {
        const sx = bubbleItem.x * cam.zoom + offsetX;
        const sy = (bubbleItem.feetY - bubbleItem.drawH + 2) * cam.zoom + offsetY;
        if (sx >= 0 && sx <= viewW && sy >= 46 && sy <= viewH) {
          const obstacles: RectBox[] = [
            ...roomHeaderRects,
            ...visibleLabelBoxes.map(lb => ({ x: lb.x, y: lb.y, w: lb.w, h: lb.h })),
          ];
          drawBubble(
            ctx,
            sx,
            sy,
            viewW,
            viewH,
            `${st.agentLabels[bubbleItem.agentId]} · ${bubbleItem.bubbleText}`,
            bubbleItem.mode === 'ALERT',
            obstacles,
          );
          activeBubbleCount = 1;
        }
      }
      canvas.dataset.activeBubbles = String(activeBubbleCount);

      hitBoxesRef.current = worldBoxes;

      fpsFrames += 1;
      if (now - fpsWindowStart >= 1000) {
        const measuredFps = Math.round((fpsFrames / ((now - fpsWindowStart) / 1000)) * 10) / 10;
        canvas.dataset.fps = String(measuredFps);
        canvas.dataset.visibleBadges = String(visibleLabelBoxes.length);
        canvas.dataset.edgeBadges = String(visibleLabelBoxes.filter(lb => lb.y + lb.h >= viewH - 18).length);
        fpsFrames = 0;
        fpsWindowStart = now;
      }
    };

    drawLatest = drawFrame;
    const tick = (now: number) => {
      drawFrame(now);
      frameId = window.requestAnimationFrame(tick);
    };

    drawFrame(performance.now());
    frameId = window.requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      drawLatest = null;
      window.cancelAnimationFrame(rafInit);
      ro.disconnect();
      if (frameId) window.cancelAnimationFrame(frameId);
    };
  }, [fitToViewport, isStudentMode]);

  function pointerToCanvas(clientX: number, clientY: number): Point | null {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    return {
      x: ((clientX - bounds.left) * viewRef.current.w) / bounds.width,
      y: ((clientY - bounds.top) * viewRef.current.h) / bounds.height,
    };
  }

  function findHit(pt: Point): HitBox | undefined {
    return [...hitBoxesRef.current].reverse().find(
      box => pt.x >= box.x && pt.x <= box.x + box.w && pt.y >= box.y && pt.y <= box.y + box.h,
    );
  }

  function canvasToWorld(pt: Point): Point {
    const cam = cameraRef.current;
    const { w, h } = viewRef.current;
    return {
      x: (pt.x - w / 2) / cam.zoom + cam.x,
      y: (pt.y - h / 2) / cam.zoom + cam.y,
    };
  }

  function findRoomAtWorld(world: Point): RoomGeom | undefined {
    return ROOM_GEOMS.find(
      room => world.x >= room.x && world.x <= room.x + room.w && world.y >= room.y && world.y <= room.y + room.h,
    );
  }

  function pickRoomAgent(roomGeom: RoomGeom, world: Point): OfficeAgentId | null {
    if (roomGeom.id === 'reception' && world.x >= 440) return 'ingest';
    if (roomGeom.id === 'security' && world.x >= 750) return 'supervisor';
    const matched = rooms.find(rm => rm.id === roomGeom.id);
    return matched?.agents[0] || null;
  }

  function handlePointerDown(clientX: number, clientY: number): void {
    dragRef.current = { active: true, moved: false, lastX: clientX, lastY: clientY };
  }

  function handlePointerMove(clientX: number, clientY: number): void {
    const canvas = canvasRef.current;
    const { w, h } = viewRef.current;
    if (dragRef.current.active && canvas) {
      const bounds = canvas.getBoundingClientRect();
      const dx = clientX - dragRef.current.lastX;
      const dy = clientY - dragRef.current.lastY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragRef.current.moved = true;
      dragRef.current.lastX = clientX;
      dragRef.current.lastY = clientY;
      const scaleX = w / Math.max(1, bounds.width);
      const scaleY = h / Math.max(1, bounds.height);
      userLockedCameraRef.current = true;
      cameraRef.current.x -= (dx * scaleX) / cameraRef.current.zoom;
      cameraRef.current.y -= (dy * scaleY) / cameraRef.current.zoom;
      setFollowSelected(false);
      clampCamera();
      return;
    }

    const pt = pointerToCanvas(clientX, clientY);
    if (!pt) {
      setHoveredAgent(null);
      return;
    }
    const hit = findHit(pt);
    if (!hit) {
      setHoveredAgent(null);
      return;
    }
    const meta = agentScreenPosRef.current[hit.agentId];
    setHoveredAgent({
      agentId: hit.agentId,
      roomId: hit.roomId,
      state: meta?.state || 'IDLE',
      detail: meta?.detail || 'Disponível',
      screenX: Math.min(82, Math.max(14, (pt.x / w) * 100)),
      screenY: Math.min(72, Math.max(14, (pt.y / h) * 100)),
    });
  }

  function handlePointerUp(clientX: number, clientY: number): void {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (wasMoved) return;
    const pt = pointerToCanvas(clientX, clientY);
    if (!pt) return;
    const { w, h } = viewRef.current;
    const hit = findHit(pt);
    if (hit) {
      onAgentSelect(hit.agentId, hit.roomId);
      const meta = agentScreenPosRef.current[hit.agentId];
      setHoveredAgent({
        agentId: hit.agentId,
        roomId: hit.roomId,
        state: meta?.state || 'IDLE',
        detail: meta?.detail || 'Selecionado',
        screenX: Math.min(72, Math.max(8, (pt.x / w) * 100)),
        screenY: Math.min(70, Math.max(14, (pt.y / h) * 100)),
      });
      return;
    }
    const world = canvasToWorld(pt);
    const roomGeom = findRoomAtWorld(world);
    if (roomGeom) {
      const picked = pickRoomAgent(roomGeom, world);
      if (picked) {
        onAgentSelect(picked, roomGeom.id);
      }
    }
  }

  function handleDoubleClick(clientX: number, clientY: number): void {
    const pt = pointerToCanvas(clientX, clientY);
    if (!pt) return;
    const world = canvasToWorld(pt);
    const roomGeom = findRoomAtWorld(world);
    if (roomGeom) {
      userLockedCameraRef.current = true;
      setFollowSelected(false);
      cameraRef.current.x = roomGeom.x + roomGeom.w / 2;
      cameraRef.current.y = roomGeom.y + roomGeom.h / 2;
      cameraRef.current.zoom = 1.25;
      clampCamera();
      const picked = pickRoomAgent(roomGeom, world);
      if (picked) {
        onAgentSelect(picked, roomGeom.id);
      }
    }
  }

  const handleWheel = useCallback((deltaY: number, clientX: number, clientY: number) => {
    const pt = pointerToCanvas(clientX, clientY);
    const cam = cameraRef.current;
    const { w, h } = viewRef.current;
    const factor = deltaY < 0 ? 1.12 : 0.89;
    const nextZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, cam.zoom * factor));
    userLockedCameraRef.current = true;
    if (pt) {
      const worldX = cam.x + (pt.x - w / 2) / cam.zoom;
      const worldY = cam.y + (pt.y - h / 2) / cam.zoom;
      cam.zoom = nextZoom;
      cam.x = worldX - (pt.x - w / 2) / nextZoom;
      cam.y = worldY - (pt.y - h / 2) / nextZoom;
    } else {
      cam.zoom = nextZoom;
    }
    setFollowSelected(false);
    clampCamera();
  }, [clampCamera]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      handleWheel(event.deltaY, event.clientX, event.clientY);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [handleWheel]);

  const activeFloating = hoveredAgent;

  const activeLatency = activeFloating
    ? agentLatencies[activeFloating.agentId] ?? lastLatencyMs
    : null;
  const activeRoomTitle = rooms.find(rm => rm.id === activeFloating?.roomId)?.title || activeFloating?.roomId || '';

  if (isStudentMode) {
    return <section className="student-office-stage" aria-label="Ambiente de estudo">
      <header className="student-office-stage__heading">
        <div><p className="eyebrow">Seu espaço de aprendizagem</p><h3>Recepção e Sala de Aula Socrática</h3></div>
        <span className="student-office-stage__subject">{subjectName || 'Sua disciplina'}</span>
      </header>
      <div className="student-office-stage__rooms">
        {STUDENT_ROOMS.map(room => {
          const isSelected = studentRoom === room.id;
          const isClassroom = room.id === 'classroom';
          const professorIsWorking = isClassroom && /Consultando|Preparando/.test(studentStatus);
          return <button
            key={room.id}
            type="button"
            className={`student-office-stage__room${isSelected ? ' student-office-stage__room--selected' : ''}${professorIsWorking ? ' student-office-stage__room--working' : ''}`}
            aria-pressed={isSelected}
            onClick={() => setStudentRoom(room.id as 'reception' | 'classroom')}
          >
            <img src={`/office/agents/${isClassroom ? 'professor' : 'coordinator'}-idle.webp`} alt="" aria-hidden="true" />
            <span className="student-office-stage__room-copy">
              <strong>{room.title}</strong>
              {isClassroom
                ? <span role="status" aria-live="polite">{studentStatus}</span>
                : <span>Um lugar acolhedor para começar e organizar sua dúvida.</span>}
            </span>
          </button>;
        })}
      </div>
    </section>;
  }

  return <div className="office-pixel-scene">
    <div ref={containerRef} className="office-pixel-scene__viewport">
      <div className="office-camera-bar" role="toolbar" aria-label="Controles de visualização do escritório">
        <button type="button" onClick={resetCamera} title="Enquadrar escritório completo">⛶ Enquadrar</button>
        <button type="button" onClick={() => stepZoom(0.85)} title="Reduzir zoom">−</button>
        <span className="office-camera-bar__zoom">{zoomLabel}</span>
        <button type="button" onClick={() => stepZoom(1.18)} title="Aproximar zoom">+</button>
        <button
          type="button"
          aria-pressed={followSelected}
          className={followSelected ? 'office-camera-bar__btn--active' : undefined}
          onClick={() => {
            userLockedCameraRef.current = true;
            setFollowSelected(prev => !prev);
          }}
        >
          {followSelected ? 'Seguindo' : 'Seguir'}
        </button>
        <button
          type="button"
          aria-pressed={shiftMode === 'work'}
          className={shiftMode === 'work' ? 'office-camera-bar__btn--active' : undefined}
          onClick={() => setShiftMode(prev => (prev === 'work' ? 'break' : 'work'))}
          title={shiftMode === 'work'
            ? 'Iniciar intervalo: parte da equipe vai para Copa e Ping-Pong enquanto outros mantêm plantão'
            : 'Iniciar turno: todos os 8 agentes caminham para suas salas'}
        >
          {shiftMode === 'work' ? '☕ Intervalo' : '▶ Hora do Trabalho'}
        </button>
        {onToggleRoster && (
          <button type="button" aria-pressed={showRoster} onClick={onToggleRoster} title="Alternar lista da equipe">
            Equipe
          </button>
        )}
        {onToggleActivity && (
          <button type="button" aria-pressed={showActivity} onClick={onToggleActivity} title="Alternar atividades ao vivo">
            Logs
          </button>
        )}
        {onToggleHud && (
          <button type="button" aria-pressed={showHud} onClick={onToggleHud} title="Alternar painel lateral de chat e inspetor">
            Painel
          </button>
        )}
      </div>

      <canvas
        ref={canvasRef}
        className="office-pixel-scene__canvas"
        aria-label="Maquete 2.5D do Instituto Córtex de Aprendizagem com 8 agentes em 60 FPS"
        onPointerDown={event => handlePointerDown(event.clientX, event.clientY)}
        onPointerMove={event => handlePointerMove(event.clientX, event.clientY)}
        onPointerUp={event => handlePointerUp(event.clientX, event.clientY)}
        onDoubleClick={event => handleDoubleClick(event.clientX, event.clientY)}
        onPointerLeave={() => { dragRef.current.active = false; setHoveredAgent(null); }}
      />

      {activeFloating && (
        <div
          className="office-floating-card"
          style={{ left: `${activeFloating.screenX}%`, top: `${activeFloating.screenY}%` }}
          aria-live="polite"
        >
          <img
            src={`/office/agents/${activeFloating.agentId}-idle.webp`}
            alt={agentLabels[activeFloating.agentId]}
            className="office-floating-card__avatar"
          />
          <div className="office-floating-card__body">
            <div className="office-floating-card__head">
              <strong>{agentLabels[activeFloating.agentId]}</strong>
              <span className={`office-floating-card__state office-floating-card__state--${activeFloating.state.toLowerCase()}`}>
                {activeFloating.state}
              </span>
            </div>
            <span className="office-floating-card__room">{activeRoomTitle}</span>
            <span className="office-floating-card__detail">{activeFloating.detail}</span>
            <span className="office-floating-card__latency">
              Latência: {activeLatency != null ? `${Math.round(activeLatency)} ms` : 'aguardando turno'}
            </span>
          </div>
        </div>
      )}
    </div>

    {!showRoster && (
      <div className="office-pixel-scene__agent-list" role="group" aria-label="Selecionar agente no escritório">
        {rooms.flatMap(room => room.agents.map(agentId => <button
          key={agentId}
          type="button"
          aria-pressed={selectedAgentId === agentId}
          onClick={() => onAgentSelect(agentId, room.id)}
        >
          {agentLabels[agentId]} · {room.title}
        </button>))}
      </div>
    )}
  </div>;
}
