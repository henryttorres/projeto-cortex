import { useCallback, useEffect, useRef, useState } from 'react';
import type { OfficeAgentId } from './office-assets';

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

type Props = {
  rooms: readonly OfficePixelRoom[];
  agentLabels: Record<OfficeAgentId, string>;
  events: readonly OfficePixelEvent[];
  selectedAgentId: OfficeAgentId;
  busyMode?: 'idle' | 'chat' | 'seed';
  activeRoute?: { fromRoomId: string; toRoomId: string; key: string; startedAt: number } | null;
  agentLatencies?: Partial<Record<OfficeAgentId, number>>;
  lastLatencyMs?: number | null;
  focusMode?: boolean;
  showRoster?: boolean;
  showActivity?: boolean;
  showHud?: boolean;
  onToggleRoster?: () => void;
  onToggleActivity?: () => void;
  onToggleHud?: () => void;
  onAgentSelect: (agentId: OfficeAgentId, roomId: string) => void;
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
type Walk = { key: string; agentId: OfficeAgentId; startedAt: number };
type HoverCard = {
  agentId: OfficeAgentId;
  roomId: string;
  state: AgentVisualState;
  detail: string;
  screenX: number;
  screenY: number;
};

const WORLD_W = 1480;
const WORLD_H = 920;
const VIEW_W = 1040;
const VIEW_H = 640;
const ATRIUM_Y = 411;
const NAVY = '#0A192F';
const NAVY_MID = '#102647';
const CYAN = '#00F0FF';
const WHITE = '#FFFFFF';
const ZOOM_MIN = 0.55;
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

const ROOM_GEOMS: readonly RoomGeom[] = [
  { id: 'reception', label: '01 RECEPÇÃO & TRIAGEM', x: 220, y: 130, w: 340, h: 238, doorX: 390, doorY: 368, floorType: 'wood', accent: '#38bdf8' },
  { id: 'security', label: '02 SEGURANÇA & SUPERVISÃO', x: 572, y: 130, w: 340, h: 238, doorX: 742, doorY: 368, floorType: 'slate', accent: '#2dd4bf' },
  { id: 'customer', label: '03 INTELIGÊNCIA & ACERVO', x: 924, y: 130, w: 336, h: 238, doorX: 1092, doorY: 368, floorType: 'parquet', accent: '#60a5fa' },
  { id: 'classroom', label: '04 SALA DE AULA SOCRÁTICA', x: 220, y: 454, w: 290, h: 286, doorX: 365, doorY: 454, floorType: 'wood', accent: '#34d399' },
  { id: 'personas', label: '05 LAB DE PERSONAS', x: 834, y: 454, w: 210, h: 286, doorX: 939, doorY: 454, floorType: 'tech', accent: '#f59e0b' },
  { id: 'bugger', label: '06 OFICINA BUGGER', x: 1050, y: 454, w: 210, h: 286, doorX: 1155, doorY: 454, floorType: 'tech', accent: '#fb7185' },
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
  coordinator: { x: 334, y: 302 },
  ingest: { x: 488, y: 296 },
  security: { x: 668, y: 300 },
  supervisor: { x: 822, y: 300 },
  customer: { x: 1124, y: 302 },
  professor: { x: 365, y: 592 },
  personas: { x: 938, y: 634 },
  bugger: { x: 1156, y: 634 },
};

const SOCIAL_SPOTS: Record<OfficeAgentId, Point> = {
  coordinator: { x: 334, y: 302 },
  ingest: { x: 748, y: 540 },
  security: { x: 668, y: 300 },
  supervisor: { x: 584, y: 540 },
  customer: { x: 1124, y: 302 },
  professor: { x: 365, y: 592 },
  personas: { x: 588, y: 686 },
  bugger: { x: 756, y: 686 },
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
  personas: '#fbbf24',
  bugger: '#fb7185',
};

const CHAT_PIPELINE: readonly OfficeAgentId[] = ['coordinator', 'security', 'customer', 'professor', 'supervisor'];
const PINGPONG_AGENTS: readonly OfficeAgentId[] = ['personas', 'bugger'];

function isAlertStatus(status: string): boolean {
  return /BLOCKED|FAIL|FAILED|REVISION_REQUIRED|ERROR|NO_AI|ALERT/.test(status);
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
    for (const wx of winPositions) {
      if (!drawTileSprite(ctx, tiles, 'window', wx, y - 6, 1.5)) {
        r(ctx, '#07111f', wx - 2, y + 9, 54, 18);
        r(ctx, '#72c5e8', wx, y + 11, 50, 14, 0.35);
        r(ctx, WHITE, wx + 6, y + 13, 14, 2, 0.45);
        r(ctx, '#0e223d', wx + 24, y + 11, 2, 14);
      }
    }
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

  // Circuit traces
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

  // Left & Right brain hemispheres
  r(ctx, '#0d3154', cx - 20, cy - 13, 18, 26);
  sr(ctx, CYAN, cx - 20, cy - 13, 18, 26, 1.5, 0.95);
  r(ctx, '#0d3154', cx + 2, cy - 13, 18, 26);
  sr(ctx, CYAN, cx + 2, cy - 13, 18, 26, 1.5, 0.95);

  // Synaptic nodes
  r(ctx, WHITE, cx - 15, cy - 7, 7, 2, 0.9);
  r(ctx, WHITE, cx - 10, cy - 1, 6, 2, 0.9);
  r(ctx, WHITE, cx - 15, cy + 5, 8, 2, 0.9);
  r(ctx, WHITE, cx + 8, cy - 7, 7, 2, 0.9);
  r(ctx, WHITE, cx + 6, cy + 2, 7, 2, 0.9);
  r(ctx, CYAN, cx - 2, cy - 2, 4, 4, 0.95);
}

function drawBookcaseFallback(ctx: CanvasRenderingContext2D, x: number, y: number, w = 58): void {
  r(ctx, '#5c3d28', x, y, w, 46);
  r(ctx, '#3c2618', x + 3, y + 4, w - 6, 12);
  r(ctx, '#3c2618', x + 3, y + 20, w - 6, 12);
  const colors = [CYAN, '#f59e0b', '#34d399', '#fb7185', WHITE];
  for (let i = 0; i < 6; i++) {
    r(ctx, colors[i % colors.length], x + 5 + i * 8, y + 6, 6, 9, 0.85);
    r(ctx, colors[(i + 2) % colors.length], x + 5 + i * 8, y + 22, 6, 9, 0.85);
  }
}

function drawHourglassIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, time: number): void {
  const phase = Math.floor(time / 340) % 2;
  const x = Math.round(cx - 5);
  const y = Math.round(cy - 6);
  r(ctx, '#071324', x - 1, y - 1, 12, 14, 0.88);
  r(ctx, WHITE, x, y, 10, 2);
  r(ctx, WHITE, x, y + 10, 10, 2);
  r(ctx, CYAN, x + 1, y + 2, 8, 2);
  r(ctx, CYAN, x + 3, y + 4, 4, 2);
  r(ctx, phase === 0 ? WHITE : CYAN, x + 4, y + 6, 2, 2);
  r(ctx, phase === 1 ? WHITE : CYAN, x + 2, y + 8, 6, 2);
}

function buildStaticWorldCanvas(tiles: TileCache): HTMLCanvasElement {
  const off = document.createElement('canvas');
  off.width = WORLD_W;
  off.height = WORLD_H;
  const ctx = off.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // Exterior campus ground (rich dark emerald contrast)
  r(ctx, '#122b25', 0, 0, WORLD_W, WORLD_H);
  for (let y = 0; y < WORLD_H; y += 24) {
    for (let x = 0; x < WORLD_W; x += 24) {
      if ((x + y) % 48 === 0) r(ctx, '#16352d', x + 4, y + 4, 6, 3);
      if ((x * 3 + y) % 72 === 0) r(ctx, '#1c4439', x + 12, y + 14, 4, 4);
    }
  }

  // Bottom street road & sidewalk
  r(ctx, '#303b4a', 0, 788, WORLD_W, 18);
  r(ctx, '#141b26', 0, 806, WORLD_W, 114);
  for (let x = 20; x < WORLD_W; x += 68) {
    r(ctx, '#e2c15a', x, 856, 36, 4);
  }

  // Sidewalk path from left entrance
  r(ctx, '#36495c', 96, 384, 124, 54);
  r(ctx, '#465e75', 96, 384, 34, 404);
  r(ctx, '#1f2d3d', 84, 382, 12, 58);
  txt(ctx, 'CX', 90, 411, CYAN, 8, 'center');

  // Campus trees
  for (const [tx, ty, sc] of [
    [62, 140, 1.1], [150, 92, 0.9], [74, 290, 1.0], [160, 560, 1.15], [64, 675, 0.95],
    [1345, 130, 1.1], [1420, 250, 0.95], [1330, 420, 1.05], [1410, 590, 1.1], [1350, 710, 0.9],
    [350, 68, 0.95], [1130, 68, 0.95],
  ] as const) {
    drawTree(ctx, tx, ty, sc);
  }

  // Institutional Facade Sign at top of building (clearly readable with room labels clear below)
  r(ctx, '#061121', 494, 52, 492, 42);
  r(ctx, NAVY, 496, 54, 488, 38);
  sr(ctx, CYAN, 496, 54, 488, 38, 2, 0.95);
  r(ctx, CYAN, 520, 92, 6, 32, 0.65);
  r(ctx, CYAN, 954, 92, 6, 32, 0.65);
  txt(ctx, 'INSTITUTO CÓRTEX DE APRENDIZAGEM', 740, 73, WHITE, 16, 'center');

  // Building outer shadow & frame
  r(ctx, '#040b16', 210, 122, 1060, 630, 0.88);
  sr(ctx, '#2b5970', 214, 124, 1052, 622, 4);

  // Central Atrium floor (y: 368..454)
  drawFloorPattern(ctx, 220, 368, 1040, 86, 'checkered');
  r(ctx, '#2b5970', 218, 368, 6, 86);
  drawAtriumBrainEmblem(ctx, 740, 404);
  // Atrium benches & plants positioned away from Brain Emblem
  r(ctx, '#8f6342', 432, 376, 46, 14);
  r(ctx, '#8f6342', 994, 376, 46, 14);
  if (!drawTileSprite(ctx, tiles, 'plant_small', 238, 376, 2)) {
    r(ctx, '#2aa876', 240, 378, 16, 16);
  }
  if (!drawTileSprite(ctx, tiles, 'plant_small', 1216, 376, 2)) {
    r(ctx, '#2aa876', 1218, 378, 16, 16);
  }

  // Draw the 6 main rooms
  for (const room of ROOM_GEOMS) {
    drawFloorPattern(ctx, room.x, room.y, room.w, room.h, room.floorType);
    drawWall25D(ctx, tiles, room.x, room.y, room.w, room.id !== 'personas' && room.id !== 'bugger');
    sr(ctx, '#2b5970', room.x, room.y, room.w, room.h, 2);

    // Translucent glass partitions flanking the doorway toward the Central Atrium
    if (room.y < ATRIUM_Y) {
      drawGlassPartition(ctx, room.x + 8, room.y + room.h - 6, room.doorX - room.x - 36, 6);
      drawGlassPartition(ctx, room.doorX + 28, room.y + room.h - 6, room.x + room.w - (room.doorX + 36), 6);
    } else {
      drawGlassPartition(ctx, room.x + 8, room.y, room.doorX - room.x - 36, 6);
      drawGlassPartition(ctx, room.doorX + 28, room.y, room.x + room.w - (room.doorX + 36), 6);
    }

    // Illuminated cyan doorway threshold
    r(ctx, '#1c3a57', room.doorX - 24, room.doorY - 3, 48, 8);
    r(ctx, CYAN, room.doorX - 24, room.doorY - 2, 4, 4, 0.85);
    r(ctx, CYAN, room.doorX + 20, room.doorY - 2, 4, 4, 0.85);
  }

  // Copa & Lounge (Social Wing at x=522..822, y=454..740)
  drawFloorPattern(ctx, 522, 454, 300, 128, 'checkered');
  drawFloorPattern(ctx, 522, 582, 300, 158, 'parquet');
  drawWall25D(ctx, tiles, 522, 454, 300, true);
  sr(ctx, '#2b5970', 522, 454, 300, 286, 2);
  drawGlassPartition(ctx, 530, 454, 114, 6);
  drawGlassPartition(ctx, 700, 454, 114, 6);
  r(ctx, '#1c3a57', 648, 451, 48, 8);
  r(ctx, CYAN, 648, 452, 4, 4, 0.85);
  r(ctx, CYAN, 692, 452, 4, 4, 0.85);

  // =========================================================================
  // 01 RECEPTION & TRIAGE (Coordinator + Receptor Data Scanner)
  // =========================================================================
  r(ctx, '#163859', 268, 198, 260, 134, 0.55);
  sr(ctx, CYAN, 268, 198, 260, 134, 1, 0.35);
  drawTileSprite(ctx, tiles, 'clock', 374, 134, 2);
  if (!drawTileSprite(ctx, tiles, 'desk_monitor', 302, 224, 2)) {
    drawFallbackDesk(ctx, 294, 240, 84);
  }
  drawTileSprite(ctx, tiles, 'mug', 344, 224, 1.5);
  drawTileSprite(ctx, tiles, 'printer', 406, 226, 2);
  drawTileSprite(ctx, tiles, 'trash_bin', 274, 296, 1.75);
  drawTileSprite(ctx, tiles, 'sofa', 234, 174, 1.5);
  drawTileSprite(ctx, tiles, 'plant_big', 506, 156, 1.6);
  // Receptor Data optical scanner station
  r(ctx, '#0a192f', 454, 218, 66, 44);
  sr(ctx, CYAN, 454, 218, 66, 44, 1.5, 0.85);
  r(ctx, '#102640', 460, 224, 54, 24);
  r(ctx, CYAN, 466, 232, 42, 4, 0.55);
  txt(ctx, 'SCAN', 487, 255, CYAN, 8, 'center');
  r(ctx, '#071324', 340, 140, 100, 16);
  txt(ctx, 'CORTÉX TRIAGEM', 390, 148, CYAN, 8, 'center');

  // =========================================================================
  // 02 SECURITY & SUPERVISION
  // =========================================================================
  r(ctx, '#132e4a', 606, 196, 272, 134, 0.65);
  // Server racks with cyan LEDs
  r(ctx, '#0a192f', 580, 166, 28, 54);
  sr(ctx, CYAN, 580, 166, 28, 54, 1, 0.45);
  r(ctx, '#0a192f', 612, 166, 28, 54);
  sr(ctx, CYAN, 612, 166, 28, 54, 1, 0.45);
  drawTileSprite(ctx, tiles, 'whiteboard', 710, 156, 1.75);
  drawTileSprite(ctx, tiles, 'filing_cabinet', 862, 160, 1.75);
  if (!drawTileSprite(ctx, tiles, 'desk_monitor', 636, 224, 2)) {
    drawFallbackDesk(ctx, 634, 240, 80);
  }
  if (!drawTileSprite(ctx, tiles, 'desk_monitor', 790, 224, 2)) {
    drawFallbackDesk(ctx, 768, 240, 80);
  }
  drawTileSprite(ctx, tiles, 'laptop_open', 762, 234, 1.75);
  r(ctx, '#0e223d', 710, 136, 64, 17);
  txt(ctx, 'AUDIT', 742, 145, WHITE, 9, 'center');

  // =========================================================================
  // 03 CUSTOMER INTELLIGENCE & RAG
  // =========================================================================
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
  if (!drawTileSprite(ctx, tiles, 'desk_monitor', 1092, 224, 2)) {
    drawFallbackDesk(ctx, 1076, 240, 84);
  }
  drawTileSprite(ctx, tiles, 'mug', 1152, 234, 1.5);

  // =========================================================================
  // 04 SOCRATIC CLASSROOM (Professor + f(x) = ax + b)
  // =========================================================================
  r(ctx, '#183e35', 274, 464, 186, 26);
  sr(ctx, '#8f6342', 274, 464, 186, 26, 2);
  txt(ctx, 'f(x) = ax + b', 367, 477, WHITE, 10, 'center');
  r(ctx, '#18374d', 252, 526, 226, 188, 0.55);
  drawTileSprite(ctx, tiles, 'bookshelf', 224, 492, 1.5);
  drawTileSprite(ctx, tiles, 'plant_small', 468, 496, 2);
  if (!drawTileSprite(ctx, tiles, 'desk_monitor', 333, 520, 2)) {
    drawFallbackDesk(ctx, 323, 536, 84);
  }
  for (const [dx, dy] of [[266, 614], [398, 614], [266, 672], [398, 672]] as const) {
    if (!drawTileSprite(ctx, tiles, 'desk', dx, dy, 1.75)) {
      r(ctx, '#8f6342', dx, dy, 48, 22);
    }
    drawTileSprite(ctx, tiles, 'laptop_open', dx + 14, dy + 2, 1.5);
    drawTileSprite(ctx, tiles, 'chair_office_up', dx + 16, dy + 32, 1.35);
  }

  // =========================================================================
  // COPA & LOUNGE (Ping-Pong, Sofas & Coffee)
  // =========================================================================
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

  // Lounge carpet + sofas + coffee table + ping-pong
  r(ctx, '#18394f', 544, 594, 256, 132, 0.7);
  if (!drawTileSprite(ctx, tiles, 'sofa', 538, 578, 1.75)) {
    r(ctx, '#224c6b', 544, 596, 72, 24);
  }
  if (!drawTileSprite(ctx, tiles, 'sofa', 722, 578, 1.75)) {
    r(ctx, '#224c6b', 728, 596, 72, 24);
  }
  drawTileSprite(ctx, tiles, 'coffee_table', 644, 598, 1.75);
  // Ping-pong table static base
  r(ctx, '#0e4c6b', 606, 660, 132, 44);
  sr(ctx, WHITE, 606, 660, 132, 44, 2);
  r(ctx, WHITE, 671, 658, 2, 48);
  drawTileSprite(ctx, tiles, 'plant_small', 526, 698, 1.75);
  drawTileSprite(ctx, tiles, 'plant_small', 786, 698, 1.75);

  // =========================================================================
  // 05 PERSONAS LAB & 06 BUGGER WORKSHOP
  // =========================================================================
  r(ctx, CYAN, 1044, 490, 3, 246, 0.45);
  // 05 Personas
  drawTileSprite(ctx, tiles, 'whiteboard', 892, 464, 1.75);
  drawTileSprite(ctx, tiles, 'box_stack', 996, 486, 1.65);
  r(ctx, '#9f7045', 854, 566, 168, 24);
  for (let i = 0; i < 5; i++) {
    const tx = 864 + i * 32;
    r(ctx, '#071324', tx, 548, 22, 16);
    r(ctx, CYAN, tx + 3, 551, 16, 10, 0.72);
    txt(ctx, `#${i + 1}`, tx + 11, 578, WHITE, 7, 'center');
  }
  drawTileSprite(ctx, tiles, 'chair_office_up', 924, 628, 1.5);

  // 06 Bugger
  r(ctx, '#0e223d', 1068, 462, 86, 22);
  txt(ctx, 'UI MAP', 1111, 473, CYAN, 8, 'center');
  drawTileSprite(ctx, tiles, 'clock', 1168, 462, 1.6);
  drawTileSprite(ctx, tiles, 'filing_cabinet', 1216, 486, 1.75);
  if (!drawTileSprite(ctx, tiles, 'desk_monitor', 1124, 542, 2)) {
    drawFallbackDesk(ctx, 1114, 558, 84);
  }
  drawTileSprite(ctx, tiles, 'printer', 1072, 562, 2);
  drawTileSprite(ctx, tiles, 'plant_big', 1198, 666, 1.5);

  return off;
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

function drawBubble(ctx: CanvasRenderingContext2D, x: number, y: number, rawText: string, alert: boolean): void {
  ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  const maxWidth = 236;
  let text = rawText;
  while (text.length > 8 && ctx.measureText(text).width > maxWidth - 18) {
    text = `${text.slice(0, -2)}…`;
  }
  const w = Math.min(maxWidth, Math.max(88, Math.ceil(ctx.measureText(text).width) + 20));
  const h = 23;
  const bx = Math.max(12, Math.min(VIEW_W - w - 12, Math.round(x - w / 2)));
  const by = Math.max(46, Math.round(y - h - 10));

  ctx.save();
  steppedRectPath(ctx, bx, by, w, h, 3);
  ctx.fillStyle = alert ? WHITE : '#0b182c';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = alert ? WHITE : CYAN;
  ctx.stroke();

  const tx = Math.max(bx + 10, Math.min(bx + w - 10, Math.round(x)));
  r(ctx, alert ? WHITE : CYAN, tx - 2, by + h, 4, 4);
  txt(ctx, text, bx + w / 2, by + h / 2, alert ? NAVY : WHITE, 10, 'center');
  ctx.restore();
}

function traceKey(event?: OfficePixelEvent): string {
  return event ? `${event.runId}:${event.timestamp}:${event.type}:${event.room}:${event.status}` : '';
}

function interpolatePath(start: Point, midA: Point, midB: Point, end: Point, progress: number): Point {
  if (progress < 0.25) {
    const t = progress / 0.25;
    return { x: start.x + (midA.x - start.x) * t, y: start.y + (midA.y - start.y) * t };
  }
  if (progress < 0.55) {
    const t = (progress - 0.25) / 0.3;
    return { x: midA.x + (740 - midA.x) * t, y: midA.y + (ATRIUM_Y - midA.y) * t };
  }
  if (progress < 0.8) {
    const t = (progress - 0.55) / 0.25;
    return { x: 740 + (midB.x - 740) * t, y: ATRIUM_Y + (midB.y - ATRIUM_Y) * t };
  }
  const t = (progress - 0.8) / 0.2;
  return { x: midB.x + (end.x - midB.x) * t, y: midB.y + (end.y - midB.y) * t };
}

export default function OfficePixelCanvas({
  rooms,
  agentLabels,
  events,
  selectedAgentId,
  busyMode = 'idle',
  activeRoute = null,
  agentLatencies = {},
  lastLatencyMs = null,
  showRoster = true,
  showActivity = true,
  showHud = true,
  onToggleRoster,
  onToggleActivity,
  onToggleHud,
  onAgentSelect,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const tileCacheRef = useRef<TileCache>({});
  const spriteCacheRef = useRef<Partial<Record<OfficeAgentId, HTMLImageElement>>>({});
  const hitBoxesRef = useRef<HitBox[]>([]);
  const lastWalkKeyRef = useRef('');
  const ingestPulseUntilRef = useRef(0);
  const drawNowRef = useRef<((now?: number) => void) | null>(null);
  const latestEvent = events[events.length - 1];

  const fitZoom = Math.max(ZOOM_MIN, Math.min(VIEW_W / WORLD_W, VIEW_H / WORLD_H));
  const cameraRef = useRef({
    x: WORLD_W / 2,
    y: WORLD_H / 2 - 12,
    zoom: fitZoom,
    follow: false,
  });
  const dragRef = useRef<{ active: boolean; moved: boolean; lastX: number; lastY: number }>({
    active: false,
    moved: false,
    lastX: 0,
    lastY: 0,
  });
  const agentScreenPosRef = useRef<Partial<Record<OfficeAgentId, { sx: number; sy: number; worldX: number; worldY: number; state: AgentVisualState; detail: string }>>>({});

  const [walk, setWalk] = useState<Walk | null>(null);
  const [followSelected, setFollowSelected] = useState(false);
  const [zoomLabel, setZoomLabel] = useState(`${Math.round(fitZoom * 100)}%`);
  const [hoveredAgent, setHoveredAgent] = useState<HoverCard | null>(null);

  const clampCamera = useCallback(() => {
    const cam = cameraRef.current;
    cam.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, cam.zoom));
    cam.x = Math.max(120, Math.min(WORLD_W - 120, cam.x));
    cam.y = Math.max(90, Math.min(WORLD_H - 90, cam.y));
    setZoomLabel(`${Math.round(cam.zoom * 100)}%`);
    drawNowRef.current?.(performance.now());
  }, []);

  const resetCamera = useCallback(() => {
    cameraRef.current.x = WORLD_W / 2;
    cameraRef.current.y = WORLD_H / 2 - 12;
    cameraRef.current.zoom = fitZoom;
    cameraRef.current.follow = false;
    setFollowSelected(false);
    clampCamera();
  }, [clampCamera, fitZoom]);

  const stepZoom = useCallback((factor: number) => {
    setFollowSelected(false);
    cameraRef.current.zoom *= factor;
    clampCamera();
  }, [clampCamera]);

  useEffect(() => {
    baseCanvasRef.current = buildStaticWorldCanvas(tileCacheRef.current);

    let pendingTiles = TILE_FILES.length;
    const rebuildIfNeeded = () => {
      pendingTiles -= 1;
      if (pendingTiles === 0) {
        baseCanvasRef.current = buildStaticWorldCanvas(tileCacheRef.current);
        drawNowRef.current?.(performance.now());
      }
    };

    for (const key of TILE_FILES) {
      const img = new Image();
      img.src = `/office/tiles/${key}.png`;
      img.onload = () => {
        tileCacheRef.current[key] = img;
        rebuildIfNeeded();
      };
      img.onerror = rebuildIfNeeded;
    }

    for (const agentId of Object.keys(HOME_ROOM) as OfficeAgentId[]) {
      const img = new Image();
      img.src = `/office/agents/${agentId}-sprite.png`;
      img.onload = () => {
        spriteCacheRef.current[agentId] = img;
        drawNowRef.current?.(performance.now());
      };
    }
  }, []);

  useEffect(() => {
    if (latestEvent?.type === 'ingest.completed' && !isAlertStatus(latestEvent.status)) {
      ingestPulseUntilRef.current = performance.now() + 2000;
    }
  }, [latestEvent?.runId, latestEvent?.timestamp, latestEvent?.type, latestEvent?.status]);

  useEffect(() => {
    if (!latestEvent || !['room.transition', 'chat.started', 'seed.started', 'ingest.started'].includes(latestEvent.type)) {
      setWalk(null);
      return;
    }
    const key = traceKey(latestEvent);
    if (lastWalkKeyRef.current === key) return;
    lastWalkKeyRef.current = key;
    const agentId = activeAgentFor(latestEvent);
    if (!agentId) return;
    setWalk({ key, agentId, startedAt: performance.now() });
    const timeout = window.setTimeout(() => {
      setWalk(current => (current?.key === key ? null : current));
    }, 780);
    return () => window.clearTimeout(timeout);
  }, [latestEvent?.runId, latestEvent?.timestamp, latestEvent?.type, latestEvent?.room]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let frameId = 0;
    let lastDrawTime = 0;
    const reducedMotion = typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const draw = (time: number) => {
      lastDrawTime = time;
      const cam = cameraRef.current;
      if (followSelected) {
        const target = agentScreenPosRef.current[selectedAgentId];
        if (target) {
          cam.x += (target.worldX - cam.x) * 0.12;
          cam.y += (target.worldY - cam.y) * 0.12;
        }
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.imageSmoothingEnabled = false;
      r(ctx, '#091523', 0, 0, VIEW_W, VIEW_H);

      const offsetX = Math.round(VIEW_W / 2 - cam.x * cam.zoom);
      const offsetY = Math.round(VIEW_H / 2 - cam.y * cam.zoom);
      ctx.setTransform(cam.zoom, 0, 0, cam.zoom, offsetX, offsetY);
      ctx.imageSmoothingEnabled = false;

      if (baseCanvasRef.current) {
        ctx.drawImage(baseCanvasRef.current, 0, 0);
      }

      // Live Server LEDs in 02 Security
      const ledTick = Math.floor(time / 420) % 2;
      for (let i = 0; i < 4; i++) {
        r(ctx, (i + ledTick) % 2 === 0 ? CYAN : '#38d99f', 586, 174 + i * 10, 14, 3);
        r(ctx, (i + ledTick) % 2 === 1 ? CYAN : '#38d99f', 618, 174 + i * 10, 14, 3);
      }

      // Active route highlight passing through Central Atrium
      if (activeRoute && time - activeRoute.startedAt < 4000) {
        const fromRoom = ROOM_GEOMS.find(rm => rm.id === activeRoute.fromRoomId);
        const toRoom = ROOM_GEOMS.find(rm => rm.id === activeRoute.toRoomId);
        if (fromRoom && toRoom) {
          const waypoints: Point[] = [
            { x: fromRoom.doorX, y: fromRoom.doorY },
            { x: fromRoom.doorX, y: ATRIUM_Y },
            { x: 740, y: ATRIUM_Y },
            { x: toRoom.doorX, y: ATRIUM_Y },
            { x: toRoom.doorX, y: toRoom.doorY },
          ];
          const phaseOffset = (time / 40) % 12;
          for (let s = 0; s < waypoints.length - 1; s++) {
            const p0 = waypoints[s];
            const p1 = waypoints[s + 1];
            const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
            if (dist < 1) continue;
            for (let d = phaseOffset; d <= dist; d += 12) {
              const t = d / dist;
              const px = p0.x + (p1.x - p0.x) * t;
              const py = p0.y + (p1.y - p0.y) * t;
              r(ctx, CYAN, px - 2.5, py - 2.5, 5, 5, 0.9);
            }
          }
          sr(ctx, CYAN, toRoom.x - 3, toRoom.y - 3, toRoom.w + 6, toRoom.h + 6, 3, 0.5 + 0.4 * Math.sin(time / 120));
        }
      }

      // Dynamic street shuttle on bottom road
      const carX = ((time * 0.09) % (WORLD_W + 180)) - 90;
      r(ctx, '#071324', carX - 2, 828, 48, 20);
      r(ctx, CYAN, carX, 830, 44, 14, 0.85);
      r(ctx, WHITE, carX + 8, 832, 22, 6, 0.8);
      r(ctx, WHITE, carX + 40, 834, 4, 4);

      // Animated espresso steam in Copa
      for (let s = 0; s < 3; s++) {
        const phase = (time / 340 + s * 0.9) % 3;
        const sy = 472 - phase * 7;
        const sx = 602 + s * 10 + Math.round(Math.sin(time / 240 + s) * 2);
        r(ctx, WHITE, sx, sy, 3, 3, Math.max(0.15, 0.85 - phase * 0.25));
      }

      // Animated ping-pong paddles & ball in Lounge
      const pt = time / 170;
      const pLeftY = 678 + Math.round(Math.sin(pt) * 10);
      const pRightY = 678 - Math.round(Math.sin(pt) * 10);
      r(ctx, CYAN, 598, pLeftY, 5, 14);
      r(ctx, CYAN, 741, pRightY, 5, 14);
      const bx = 672 + Math.sin(pt) * 54;
      const by = 682 - Math.abs(Math.cos(pt * 2)) * 12;
      r(ctx, CYAN, bx - Math.cos(pt) * 5, by + 1, 3, 3, 0.45);
      r(ctx, WHITE, bx, by, 4, 4);

      const currentAgent = activeAgentFor(latestEvent);
      const isStreamRunning = busyMode !== 'idle' || Boolean(
        latestEvent && ['chat.started', 'seed.started', 'ingest.started', 'room.transition'].includes(latestEvent.type),
      );
      const isAlert = Boolean(latestEvent && isAlertStatus(latestEvent.status));
      const pipelineIndex = currentAgent ? CHAT_PIPELINE.indexOf(currentAgent) : -1;
      const isIngestScanning = (isStreamRunning && currentAgent === 'ingest' && !isAlert)
        || time < ingestPulseUntilRef.current;
      if (isIngestScanning) {
        const beamY = 225 + Math.round(((Math.sin(time / 120) + 1) / 2) * 20);
        r(ctx, CYAN, 461, beamY, 52, 3, 0.94);
        r(ctx, WHITE, 465, beamY + 1, 44, 1, 0.88);
      }

      const renderQueue: Array<{
        agentId: OfficeAgentId;
        roomId: string;
        x: number;
        feetY: number;
        mode: AgentVisualState;
        isPingPong: boolean;
        detail: string;
        bubbleText: string;
      }> = [];

      for (const agentId of Object.keys(HOME_ROOM) as OfficeAgentId[]) {
        const roomId = HOME_ROOM[agentId];
        const roomGeom = ROOM_GEOMS.find(rm => rm.id === roomId) || ROOM_GEOMS[0];
        const isCurrent = (isStreamRunning || isAlert) && currentAgent === agentId;
        const isWaitingInChat =
          (busyMode === 'chat' || (isStreamRunning && latestEvent?.type !== 'seed.started' && latestEvent?.type !== 'ingest.started' && currentAgent !== 'personas' && currentAgent !== 'ingest'))
          && CHAT_PIPELINE.includes(agentId)
          && !isCurrent
          && (pipelineIndex < 0 ? agentId === 'professor' : CHAT_PIPELINE.indexOf(agentId) > pipelineIndex);

        let mode: AgentVisualState = 'IDLE';
        let pos = SOCIAL_SPOTS[agentId];
        let isPingPong = PINGPONG_AGENTS.includes(agentId);

        if (isCurrent) {
          mode = isAlert ? 'ALERT' : 'WORKING';
          pos = WORK_SPOTS[agentId];
          isPingPong = false;
        } else if (isWaitingInChat) {
          mode = 'WAITING';
          pos = WORK_SPOTS[agentId];
          isPingPong = false;
        }

        if (walk?.agentId === agentId && walkProgressFactor(walk, time) < 1) {
          const start = SOCIAL_SPOTS[agentId];
          const midA = { x: 672, y: ATRIUM_Y };
          const midB = { x: roomGeom.doorX, y: roomGeom.doorY };
          pos = interpolatePath(start, midA, midB, WORK_SPOTS[agentId], walkProgressFactor(walk, time));
          mode = 'WALKING';
          isPingPong = false;
        }

        const detail = isCurrent && latestEvent?.details
          ? latestEvent.details
          : mode === 'IDLE'
            ? (isPingPong ? 'Partida de ping-pong no Lounge' : agentId === 'supervisor' || agentId === 'ingest' ? 'Pausa na Copa' : 'Posto ativo')
            : mode === 'WAITING'
              ? 'Aguardando etapa anterior'
              : 'Em atendimento';

        if (mode === 'WORKING') {
          const pulse = 0.55 + 0.45 * Math.sin(time / 130);
          const ws = WORK_SPOTS[agentId];
          r(ctx, CYAN, ws.x - 36, ws.y - 68, 72, 42, 0.16 * pulse);
          sr(ctx, CYAN, ws.x - 36, ws.y - 68, 72, 42, 2, 0.75 * pulse);
        }

        renderQueue.push({
          agentId,
          roomId,
          x: pos.x,
          feetY: pos.y,
          mode,
          isPingPong,
          detail,
          bubbleText: shortStatusLabel(agentId, mode, isCurrent ? latestEvent : undefined),
        });
      }

      renderQueue.sort((a, b) => a.feetY - b.feetY);

      const worldBoxes: HitBox[] = [];
      for (const item of renderQueue) {
        const stepFrame = Math.floor(time / (item.mode === 'WALKING' ? 130 : item.isPingPong ? 190 : 380)) % 2;
        const bob = item.mode === 'IDLE' ? Math.round(Math.sin(time / 420)) : 0;
        const drawW = 40;
        const drawH = 50;
        const dx = Math.round(item.x - drawW / 2);
        const dy = Math.round(item.feetY - drawH + 4 + bob);

        // Oval blob shadow
        ctx.save();
        ctx.globalAlpha = 0.58;
        ctx.fillStyle = '#040b16';
        ctx.beginPath();
        ctx.ellipse(Math.round(item.x), Math.round(item.feetY), 14, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (selectedAgentId === item.agentId) {
          sr(ctx, WHITE, dx - 3, dy - 3, drawW + 6, drawH + 6, 2, 0.92);
        }
        if (item.mode === 'ALERT' && Math.sin(time / 100) > 0) {
          sr(ctx, '#fb7185', dx - 4, dy - 4, drawW + 8, drawH + 8, 2, 1);
        }

        const sprite = spriteCacheRef.current[item.agentId];
        if (sprite) {
          const frameIdx =
            item.mode === 'ALERT'
              ? 4
              : item.mode === 'WORKING'
                ? 3
                : item.mode === 'WALKING' || item.isPingPong
                  ? (stepFrame ? 1 : 2)
                  : 0;
          ctx.drawImage(sprite, frameIdx * 32, 0, 32, 40, dx, dy, drawW, drawH);
        } else {
          r(ctx, AGENT_BADGE_COLORS[item.agentId], dx + 8, dy + 8, 24, 34);
        }

        if (item.mode === 'WAITING') {
          drawHourglassIcon(ctx, item.x, dy - 8, time);
        } else if (item.mode === 'ALERT') {
          r(ctx, WHITE, item.x + 15, dy - 10, 14, 15);
          txt(ctx, '!', item.x + 22, dy - 2, NAVY, 12, 'center');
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
          x: dx * cam.zoom + offsetX,
          y: dy * cam.zoom + offsetY,
          w: drawW * cam.zoom,
          h: (drawH + 18) * cam.zoom,
          agentId: item.agentId,
          roomId: item.roomId,
        });
      }

      // Pass 2: crisp screen-space titles, nameplates, and Habbo bubbles
      ctx.setTransform(1, 0, 0, 1, 0, 0);

      for (const room of ROOM_GEOMS) {
        const sx = room.x * cam.zoom + offsetX + (room.w * cam.zoom) / 2;
        const labelWorldY = room.y < ATRIUM_Y ? room.y - 12 : room.y - 2;
        const sy = labelWorldY * cam.zoom + offsetY;
        if (sy < 12 || sy > VIEW_H - 10) continue;
        const tw = Math.min(220, room.label.length * 6.8 + 20);
        r(ctx, '#091525', sx - tw / 2, sy - 10, tw, 18, 0.9);
        sr(ctx, room.accent, sx - tw / 2, sy - 10, tw, 18, 1, 0.78);
        txt(ctx, room.label, sx, sy, WHITE, 8.5, 'center');
      }

      const loungeSx = 672 * cam.zoom + offsetX;
      const loungeSy = (454 - 2) * cam.zoom + offsetY;
      if (loungeSy >= 12 && loungeSy <= VIEW_H - 10) {
        r(ctx, '#091525', loungeSx - 92, loungeSy - 10, 184, 18, 0.9);
        sr(ctx, CYAN, loungeSx - 92, loungeSy - 10, 184, 18, 1, 0.78);
        txt(ctx, 'COPA & LOUNGE · PING-PONG', loungeSx, loungeSy, WHITE, 8.5, 'center');
      }

      for (const item of renderQueue) {
        const sx = item.x * cam.zoom + offsetX;
        const sy = (item.feetY + 12) * cam.zoom + offsetY;
        const label = agentLabels[item.agentId];
        const pillW = Math.max(66, label.length * 6.8 + 22);
        r(ctx, '#081322', sx - pillW / 2, sy - 8, pillW, 16, 0.88);
        sr(ctx, selectedAgentId === item.agentId ? WHITE : AGENT_BADGE_COLORS[item.agentId], sx - pillW / 2, sy - 8, pillW, 16, 1, 0.85);
        r(ctx, AGENT_BADGE_COLORS[item.agentId], sx - pillW / 2 + 5, sy - 3, 6, 6);
        txt(ctx, label, sx + 4, sy, WHITE, 9, 'center');
      }

      // Speech / activity bubbles for active, waiting, or alerted agents
      const shownX: number[] = [];
      const sortedForBubbles = [...renderQueue].sort((a, b) => {
        const prio = (m: AgentVisualState) => (m === 'ALERT' ? 3 : m === 'WORKING' ? 2 : m === 'WAITING' ? 1 : 0);
        return prio(b.mode) - prio(a.mode);
      });
      for (const item of sortedForBubbles) {
        if (item.mode !== 'WORKING' && item.mode !== 'ALERT' && item.mode !== 'WAITING') continue;
        const sx = item.x * cam.zoom + offsetX;
        const sy = (item.feetY - 50) * cam.zoom + offsetY;
        if (shownX.some(px => Math.abs(px - sx) < 135)) continue;
        shownX.push(sx);
        drawBubble(ctx, sx, sy, `${agentLabels[item.agentId]} · ${item.bubbleText}`, item.mode === 'ALERT');
      }

      hitBoxesRef.current = worldBoxes;
    };

    const tick = (time: number) => {
      if (time - lastDrawTime >= 16) {
        draw(time);
      }
      if (!reducedMotion) {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    drawNowRef.current = (now = performance.now()) => draw(now);
    draw(performance.now());
    if (!reducedMotion) {
      frameId = window.requestAnimationFrame(tick);
    }
    return () => {
      drawNowRef.current = null;
      if (frameId) window.cancelAnimationFrame(frameId);
    };
  }, [rooms, agentLabels, events, latestEvent, selectedAgentId, busyMode, activeRoute, walk, followSelected]);

  function walkProgressFactor(activeWalk: Walk, now: number): number {
    return Math.min(1, Math.max(0, (now - activeWalk.startedAt) / 720));
  }

  function pointerToCanvas(clientX: number, clientY: number): Point | null {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    return {
      x: ((clientX - bounds.left) * VIEW_W) / bounds.width,
      y: ((clientY - bounds.top) * VIEW_H) / bounds.height,
    };
  }

  function findHit(pt: Point): HitBox | undefined {
    return [...hitBoxesRef.current].reverse().find(
      box => pt.x >= box.x && pt.x <= box.x + box.w && pt.y >= box.y && pt.y <= box.y + box.h,
    );
  }

  function canvasToWorld(pt: Point): Point {
    const cam = cameraRef.current;
    return {
      x: (pt.x - VIEW_W / 2) / cam.zoom + cam.x,
      y: (pt.y - VIEW_H / 2) / cam.zoom + cam.y,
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
    if (dragRef.current.active && canvas) {
      const bounds = canvas.getBoundingClientRect();
      const dx = clientX - dragRef.current.lastX;
      const dy = clientY - dragRef.current.lastY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragRef.current.moved = true;
      dragRef.current.lastX = clientX;
      dragRef.current.lastY = clientY;
      const scaleX = VIEW_W / Math.max(1, bounds.width);
      const scaleY = VIEW_H / Math.max(1, bounds.height);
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
      screenX: Math.min(82, Math.max(14, (pt.x / VIEW_W) * 100)),
      screenY: Math.min(72, Math.max(12, (pt.y / VIEW_H) * 100)),
    });
  }

  function handlePointerUp(clientX: number, clientY: number): void {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (wasMoved) return;
    const pt = pointerToCanvas(clientX, clientY);
    if (!pt) return;
    const hit = findHit(pt);
    if (hit) {
      onAgentSelect(hit.agentId, hit.roomId);
      const meta = agentScreenPosRef.current[hit.agentId];
      setHoveredAgent({
        agentId: hit.agentId,
        roomId: hit.roomId,
        state: meta?.state || 'IDLE',
        detail: meta?.detail || 'Selecionado',
        screenX: Math.min(72, Math.max(8, (pt.x / VIEW_W) * 100)),
        screenY: Math.min(70, Math.max(12, (pt.y / VIEW_H) * 100)),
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
    const factor = deltaY < 0 ? 1.12 : 0.89;
    const nextZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, cam.zoom * factor));
    if (pt) {
      const worldX = cam.x + (pt.x - VIEW_W / 2) / cam.zoom;
      const worldY = cam.y + (pt.y - VIEW_H / 2) / cam.zoom;
      cam.zoom = nextZoom;
      cam.x = worldX - (pt.x - VIEW_W / 2) / nextZoom;
      cam.y = worldY - (pt.y - VIEW_H / 2) / nextZoom;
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

  return <div className="office-pixel-scene">
    <div className="office-camera-bar" role="toolbar" aria-label="Controles de visualização do escritório">
      <button type="button" onClick={resetCamera} title="Enquadrar escritório completo">⛶ Enquadrar</button>
      <button type="button" onClick={() => stepZoom(0.85)} title="Reduzir zoom">−</button>
      <span className="office-camera-bar__zoom">{zoomLabel}</span>
      <button type="button" onClick={() => stepZoom(1.18)} title="Aproximar zoom">+</button>
      <button
        type="button"
        aria-pressed={followSelected}
        className={followSelected ? 'office-camera-bar__btn--active' : undefined}
        onClick={() => setFollowSelected(prev => !prev)}
      >
        {followSelected ? 'Seguindo' : 'Seguir'}
      </button>
      {onToggleRoster && (
        <button type="button" aria-pressed={showRoster} onClick={onToggleRoster}>
          {showRoster ? 'Ocultar Roster' : 'Roster'}
        </button>
      )}
      {onToggleActivity && (
        <button type="button" aria-pressed={showActivity} onClick={onToggleActivity}>
          {showActivity ? 'Ocultar Atividade' : 'Atividade'}
        </button>
      )}
      {onToggleHud && (
        <button type="button" aria-pressed={showHud} onClick={onToggleHud}>
          {showHud ? 'Ocultar Inspetor' : 'Inspetor & Chat'}
        </button>
      )}
    </div>

    <canvas
      ref={canvasRef}
      className="office-pixel-scene__canvas"
      width={VIEW_W}
      height={VIEW_H}
      aria-label="Maquete 2.5D do Instituto Córtex de Aprendizagem com 8 agentes e tileset pixel-art"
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
          src={`/office/agents/${activeFloating.agentId}-pixel.png`}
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
