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
const WORLD_H = 900;
const VIEW_W = 1040;
const VIEW_H = 640;
const CORRIDOR_Y = 407;
const NAVY = '#0A192F';
const NAVY_MID = '#102640';
const CYAN = '#00F0FF';
const WHITE = '#FFFFFF';
const ZOOM_MIN = 0.55;
const ZOOM_MAX = 2.6;

const ROOM_GEOMS: readonly RoomGeom[] = [
  { id: 'reception', label: '01 RECEPÇÃO', x: 220, y: 130, w: 340, h: 240, doorX: 390, doorY: 370, floorType: 'wood', accent: '#38bdf8' },
  { id: 'security', label: '02 SEGURANÇA & SUPERVISÃO', x: 572, y: 130, w: 340, h: 240, doorX: 742, doorY: 370, floorType: 'slate', accent: '#2dd4bf' },
  { id: 'customer', label: '03 INTELIGÊNCIA DO ALUNO', x: 924, y: 130, w: 336, h: 240, doorX: 1092, doorY: 370, floorType: 'parquet', accent: '#60a5fa' },
  { id: 'classroom', label: '04 SALA DE AULA', x: 220, y: 444, w: 290, h: 282, doorX: 365, doorY: 444, floorType: 'wood', accent: '#34d399' },
  { id: 'personas', label: '05 LAB DE PERSONAS', x: 834, y: 444, w: 210, h: 282, doorX: 939, doorY: 444, floorType: 'tech', accent: '#f59e0b' },
  { id: 'bugger', label: '06 OFICINA BUGGER', x: 1050, y: 444, w: 210, h: 282, doorX: 1155, doorY: 444, floorType: 'tech', accent: '#fb7185' },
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
  coordinator: { x: 336, y: 296 },
  ingest: { x: 484, y: 288 },
  security: { x: 676, y: 294 },
  supervisor: { x: 810, y: 294 },
  customer: { x: 1122, y: 296 },
  professor: { x: 365, y: 584 },
  personas: { x: 938, y: 616 },
  bugger: { x: 1156, y: 616 },
};

const SOCIAL_SPOTS: Record<OfficeAgentId, Point> = {
  coordinator: { x: 336, y: 296 },
  ingest: { x: 742, y: 540 },
  security: { x: 676, y: 294 },
  supervisor: { x: 610, y: 540 },
  customer: { x: 1122, y: 296 },
  professor: { x: 365, y: 584 },
  personas: { x: 606, y: 676 },
  bugger: { x: 738, y: 676 },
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
    r(ctx, '#1a2f47', x, y, w, h);
    for (let py = y; py < y + h; py += 16) {
      for (let px = x; px < x + w; px += 16) {
        if (((px >> 4) + (py >> 4)) % 2 === 0) {
          r(ctx, '#233f5d', px, py, Math.min(16, x + w - px), Math.min(16, y + h - py));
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

function drawWall25D(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, hasWindows = true): void {
  r(ctx, '#07111f', x, y, w, 6);
  r(ctx, '#1d3c5e', x, y + 6, w, 24);
  r(ctx, '#2e5982', x, y + 6, w, 2);
  r(ctx, '#10243a', x, y + 30, w, 4);
  if (hasWindows && w >= 180) {
    const winPositions = w >= 280 ? [x + 42, x + w - 94] : [x + w / 2 - 26];
    for (const wx of winPositions) {
      r(ctx, '#07111f', wx - 2, y + 9, 54, 18);
      r(ctx, '#72c5e8', wx, y + 11, 50, 14, 0.35);
      r(ctx, '#ffffff', wx + 6, y + 13, 14, 2, 0.45);
      r(ctx, '#0e223d', wx + 24, y + 11, 2, 14);
    }
  }
}

function drawDeskUnit(ctx: CanvasRenderingContext2D, x: number, y: number, w = 84, hasChair = true): void {
  r(ctx, '#071324', x + 4, y + 32, w - 8, 6, 0.45);
  r(ctx, '#9f7045', x, y, w, 28);
  r(ctx, '#c79260', x + 2, y + 2, w - 4, 8);
  r(ctx, '#765132', x, y + 26, w, 6);
  // Monitor
  const mx = x + w / 2 - 14;
  r(ctx, '#071324', mx, y - 16, 28, 20);
  r(ctx, '#102640', mx + 2, y - 14, 24, 14);
  r(ctx, '#00F0FF', mx + 4, y - 11, 14, 2, 0.8);
  r(ctx, '#ffffff', mx + 4, y - 7, 18, 2, 0.7);
  r(ctx, '#00F0FF', mx + 11, y + 4, 6, 4);
  if (hasChair) {
    r(ctx, '#173857', x + w / 2 - 11, y + 34, 22, 14);
    sr(ctx, '#00F0FF', x + w / 2 - 11, y + 34, 22, 14, 1, 0.5);
  }
}

function drawBookcase(ctx: CanvasRenderingContext2D, x: number, y: number, w = 58): void {
  r(ctx, '#5c3d28', x, y, w, 46);
  r(ctx, '#3c2618', x + 3, y + 4, w - 6, 12);
  r(ctx, '#3c2618', x + 3, y + 20, w - 6, 12);
  r(ctx, '#3c2618', x + 3, y + 36, w - 6, 7);
  const colors = ['#00F0FF', '#f59e0b', '#34d399', '#fb7185', '#ffffff'];
  for (let i = 0; i < 6; i++) {
    r(ctx, colors[i % colors.length], x + 5 + i * 8, y + 6, 6, 9, 0.85);
    r(ctx, colors[(i + 2) % colors.length], x + 5 + i * 8, y + 22, 6, 9, 0.85);
  }
}

function drawPixelPlant(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  r(ctx, '#071324', x + 2, y + 18, 16, 5, 0.5);
  r(ctx, '#8c5534', x + 4, y + 10, 12, 10);
  r(ctx, '#2aa876', x + 2, y, 16, 11);
  r(ctx, '#4fd69c', x + 5, y - 3, 10, 8);
}

function buildStaticWorldCanvas(): HTMLCanvasElement {
  const off = document.createElement('canvas');
  off.width = WORLD_W;
  off.height = WORLD_H;
  const ctx = off.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // Exterior campus ground
  r(ctx, '#122b25', 0, 0, WORLD_W, WORLD_H);
  for (let y = 0; y < WORLD_H; y += 24) {
    for (let x = 0; x < WORLD_W; x += 24) {
      if ((x + y) % 48 === 0) r(ctx, '#16352d', x + 4, y + 4, 6, 3);
      if ((x * 3 + y) % 72 === 0) r(ctx, '#1c4439', x + 12, y + 14, 4, 4);
    }
  }

  // Bottom street road & sidewalk
  r(ctx, '#303b4a', 0, 772, WORLD_W, 18);
  r(ctx, '#141b26', 0, 790, WORLD_W, 110);
  for (let x = 20; x < WORLD_W; x += 68) {
    r(ctx, '#e2c15a', x, 842, 36, 4);
  }

  // Sidewalk path from left entrance
  r(ctx, '#36495c', 96, 384, 124, 52);
  r(ctx, '#465e75', 96, 384, 34, 396);
  r(ctx, '#1f2d3d', 84, 382, 12, 56);
  txt(ctx, 'CX', 90, 408, CYAN, 8, 'center');

  // Campus trees
  for (const [tx, ty, sc] of [
    [62, 140, 1.1], [150, 92, 0.9], [74, 290, 1.0], [160, 560, 1.15], [64, 675, 0.95],
    [1345, 130, 1.1], [1420, 250, 0.95], [1330, 420, 1.05], [1410, 590, 1.1], [1350, 710, 0.9],
    [420, 70, 0.95], [760, 62, 1.0], [1120, 68, 0.95],
  ] as const) {
    drawTree(ctx, tx, ty, sc);
  }

  // Building outer shadow & frame
  r(ctx, '#040b16', 210, 120, 1060, 618, 0.85);
  sr(ctx, '#2b5970', 214, 124, 1052, 608, 4);

  // Corridor floor
  drawFloorPattern(ctx, 220, 374, 1040, 66, 'checkered');
  r(ctx, '#2b5970', 218, 374, 6, 66);
  // Corridor benches & cooler
  r(ctx, '#8f6342', 456, 382, 46, 14);
  r(ctx, '#8f6342', 874, 382, 46, 14);
  drawPixelPlant(ctx, 240, 380);
  drawPixelPlant(ctx, 1220, 380);

  // Draw the 6 main rooms
  for (const room of ROOM_GEOMS) {
    drawFloorPattern(ctx, room.x, room.y, room.w, room.h, room.floorType);
    drawWall25D(ctx, room.x, room.y, room.w, room.id !== 'personas' && room.id !== 'bugger');
    sr(ctx, '#2b5970', room.x, room.y, room.w, room.h, 2);

    // Door threshold
    r(ctx, '#233f5d', room.doorX - 24, room.doorY - 3, 48, 8);
    r(ctx, CYAN, room.doorX - 24, room.doorY - 2, 4, 4, 0.8);
    r(ctx, CYAN, room.doorX + 20, room.doorY - 2, 4, 4, 0.8);
  }

  // Copa & Lounge (Social Wing at x=522..822, y=444..726)
  drawFloorPattern(ctx, 522, 444, 300, 134, 'checkered');
  drawFloorPattern(ctx, 522, 578, 300, 148, 'parquet');
  drawWall25D(ctx, 522, 444, 300, true);
  sr(ctx, '#2b5970', 522, 444, 300, 282, 2);
  r(ctx, '#233f5d', 648, 441, 48, 8);

  // Room-specific rich furniture
  // 01 Reception & Multimodal Scanner Bench
  r(ctx, '#163859', 268, 198, 260, 132, 0.55);
  sr(ctx, CYAN, 268, 198, 260, 132, 1, 0.35);
  drawDeskUnit(ctx, 294, 250, 96, true);
  // Receptor Data optical scanner station
  r(ctx, '#0a192f', 452, 224, 62, 42);
  sr(ctx, CYAN, 452, 224, 62, 42, 1, 0.75);
  r(ctx, '#102640', 458, 230, 50, 22);
  r(ctx, CYAN, 464, 238, 38, 4, 0.55);
  txt(ctx, 'SCAN', 483, 259, CYAN, 7, 'center');
  r(ctx, '#8f6342', 238, 246, 42, 22);
  drawPixelPlant(ctx, 236, 174);
  drawPixelPlant(ctx, 526, 174);
  r(ctx, '#071324', 342, 142, 96, 16);
  txt(ctx, 'CORTÉX TRIAGEM', 390, 150, CYAN, 8, 'center');

  // 02 Security & Supervision
  r(ctx, '#132e4a', 606, 196, 272, 132, 0.65);
  drawDeskUnit(ctx, 634, 248, 84, true);
  drawDeskUnit(ctx, 768, 248, 84, true);
  r(ctx, '#0a192f', 584, 166, 26, 52);
  for (let i = 0; i < 4; i++) r(ctx, i % 2 ? CYAN : '#38d99f', 590, 174 + i * 10, 14, 3);
  drawBookcase(ctx, 846, 166, 54);
  r(ctx, '#0e223d', 710, 138, 64, 18);
  txt(ctx, 'AUDIT', 742, 147, WHITE, 9, 'center');

  // 03 Customer Intelligence
  r(ctx, '#1a3654', 964, 198, 258, 130, 0.6);
  drawBookcase(ctx, 942, 166, 62);
  r(ctx, '#0a192f', 1016, 166, 36, 48);
  for (let i = 0; i < 4; i++) r(ctx, '#60a5fa', 1022, 174 + i * 9, 24, 4);
  drawDeskUnit(ctx, 1076, 250, 94, true);
  drawPixelPlant(ctx, 1218, 174);

  // 04 Classroom
  r(ctx, '#183e35', 268, 456, 194, 24);
  sr(ctx, '#8f6342', 268, 456, 194, 24, 2);
  txt(ctx, 'f(x) = ax + b', 365, 468, WHITE, 9, 'center');
  r(ctx, '#18374d', 252, 524, 226, 168, 0.55);
  drawDeskUnit(ctx, 323, 538, 84, true);
  for (const [dx, dy] of [[256, 630], [410, 630], [256, 676], [410, 676]] as const) {
    r(ctx, '#8f6342', dx, dy, 44, 18);
    r(ctx, '#173857', dx + 12, dy + 20, 20, 10);
  }
  drawBookcase(ctx, 228, 484, 48);

  // Copa & Lounge furniture
  r(ctx, '#c79260', 540, 482, 140, 26);
  r(ctx, '#071324', 554, 466, 28, 18);
  r(ctx, CYAN, 560, 470, 16, 6);
  r(ctx, WHITE, 600, 474, 8, 8);
  r(ctx, WHITE, 616, 474, 8, 8);
  r(ctx, '#60a5fa', 762, 482, 42, 24);
  // Lounge carpet + sofas
  r(ctx, '#18394f', 546, 594, 252, 118, 0.7);
  r(ctx, '#224c6b', 544, 596, 68, 22);
  r(ctx, '#224c6b', 730, 596, 68, 22);
  // Ping-pong table static base
  r(ctx, '#0e4c6b', 606, 650, 132, 44);
  sr(ctx, WHITE, 606, 650, 132, 44, 2);
  r(ctx, WHITE, 671, 648, 2, 48);
  drawPixelPlant(ctx, 528, 686);
  drawPixelPlant(ctx, 796, 686);

  // 05 Personas Lab & 06 Bugger Office (glass divider between them)
  r(ctx, '#00F0FF', 1044, 478, 3, 244, 0.35);
  // 05 Personas 5 seed terminals
  r(ctx, '#9f7045', 854, 558, 168, 24);
  for (let i = 0; i < 5; i++) {
    const tx = 864 + i * 32;
    r(ctx, '#071324', tx, 540, 22, 16);
    r(ctx, '#00F0FF', tx + 3, 543, 16, 10, 0.65);
    txt(ctx, `#${i + 1}`, tx + 11, 570, WHITE, 7, 'center');
  }
  drawBookcase(ctx, 846, 482, 54);
  // 06 Bugger workbench
  drawDeskUnit(ctx, 1114, 558, 88, true);
  r(ctx, '#0e223d', 1068, 456, 86, 22);
  txt(ctx, 'UI MAP', 1111, 467, CYAN, 8, 'center');
  drawPixelPlant(ctx, 1222, 484);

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
  if (progress < 0.3) {
    const t = progress / 0.3;
    return { x: start.x + (midA.x - start.x) * t, y: start.y + (midA.y - start.y) * t };
  }
  if (progress < 0.7) {
    const t = (progress - 0.3) / 0.4;
    return { x: midA.x + (midB.x - midA.x) * t, y: midA.y + (midB.y - midA.y) * t };
  }
  const t = (progress - 0.7) / 0.3;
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
  const spriteCacheRef = useRef<Partial<Record<OfficeAgentId, HTMLImageElement>>>({});
  const hitBoxesRef = useRef<HitBox[]>([]);
  const lastWalkKeyRef = useRef('');
  const drawNowRef = useRef<((now?: number) => void) | null>(null);
  const latestEvent = events[events.length - 1];

  const fitZoom = Math.max(ZOOM_MIN, Math.min(VIEW_W / WORLD_W, VIEW_H / WORLD_H));
  const cameraRef = useRef({
    x: WORLD_W / 2,
    y: WORLD_H / 2,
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
    cameraRef.current.y = WORLD_H / 2;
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
    baseCanvasRef.current = buildStaticWorldCanvas();
    for (const agentId of Object.keys(HOME_ROOM) as OfficeAgentId[]) {
      const img = new Image();
      img.src = `/office/agents/${agentId}-sprite.png`;
      img.onload = () => {
        spriteCacheRef.current[agentId] = img;
      };
    }
  }, []);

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

      if (activeRoute && time - activeRoute.startedAt < 4000) {
        const fromRoom = ROOM_GEOMS.find(rm => rm.id === activeRoute.fromRoomId);
        const toRoom = ROOM_GEOMS.find(rm => rm.id === activeRoute.toRoomId);
        if (fromRoom && toRoom) {
          const waypoints: Point[] = [
            { x: fromRoom.doorX, y: fromRoom.doorY },
            { x: fromRoom.doorX, y: CORRIDOR_Y },
            { x: toRoom.doorX, y: CORRIDOR_Y },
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
      r(ctx, '#071324', carX - 2, 814, 48, 20);
      r(ctx, '#00F0FF', carX, 816, 44, 14, 0.85);
      r(ctx, '#ffffff', carX + 8, 818, 22, 6, 0.8);
      r(ctx, '#ffffff', carX + 40, 820, 4, 4);

      // Animated espresso steam in Copa
      for (let s = 0; s < 3; s++) {
        const phase = (time / 340 + s * 0.9) % 3;
        const sy = 468 - phase * 7;
        const sx = 604 + s * 8 + Math.round(Math.sin(time / 240 + s) * 2);
        r(ctx, WHITE, sx, sy, 3, 3, Math.max(0.15, 0.85 - phase * 0.25));
      }

      // Animated ping-pong paddles & ball in Lounge
      const pt = time / 170;
      const pLeftY = 668 + Math.round(Math.sin(pt) * 10);
      const pRightY = 668 - Math.round(Math.sin(pt) * 10);
      r(ctx, CYAN, 598, pLeftY, 5, 14);
      r(ctx, CYAN, 741, pRightY, 5, 14);
      const bx = 672 + Math.sin(pt) * 54;
      const by = 672 - Math.abs(Math.cos(pt * 2)) * 12;
      r(ctx, CYAN, bx - Math.cos(pt) * 5, by + 1, 3, 3, 0.45);
      r(ctx, WHITE, bx, by, 4, 4);

      const currentAgent = activeAgentFor(latestEvent);
      const isStreamRunning = busyMode !== 'idle' || Boolean(
        latestEvent && ['chat.started', 'seed.started', 'ingest.started', 'room.transition'].includes(latestEvent.type),
      );
      const isAlert = Boolean(latestEvent && isAlertStatus(latestEvent.status));
      const pipelineIndex = currentAgent ? CHAT_PIPELINE.indexOf(currentAgent) : -1;
      const isIngestScanning = isStreamRunning && currentAgent === 'ingest' && !isAlert;
      if (isIngestScanning) {
        const beamY = 231 + Math.round(((Math.sin(time / 120) + 1) / 2) * 18);
        r(ctx, '#00F0FF', 459, beamY, 48, 3, 0.92);
        r(ctx, WHITE, 463, beamY + 1, 40, 1, 0.85);
      }

      const renderQueue: Array<{
        agentId: OfficeAgentId;
        roomId: string;
        x: number;
        feetY: number;
        mode: AgentVisualState;
        isPingPong: boolean;
        detail: string;
      }> = [];

      for (const agentId of Object.keys(HOME_ROOM) as OfficeAgentId[]) {
        const roomId = HOME_ROOM[agentId];
        const roomGeom = ROOM_GEOMS.find(rm => rm.id === roomId) || ROOM_GEOMS[0];
        const isCurrent = (isStreamRunning || isAlert) && currentAgent === agentId;
        const isWaitingInChat =
          (busyMode === 'chat' || (isStreamRunning && latestEvent?.type !== 'seed.started' && currentAgent !== 'personas'))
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
          const midA = { x: roomGeom.doorX, y: CORRIDOR_Y };
          const midB = { x: roomGeom.doorX, y: roomGeom.doorY };
          pos = interpolatePath(start, midA, midB, WORK_SPOTS[agentId], walkProgressFactor(walk, time));
          mode = 'WALKING';
          isPingPong = false;
        }

        const detail = isCurrent && latestEvent?.details
          ? latestEvent.details
          : mode === 'IDLE'
            ? (isPingPong ? 'Partida de ping-pong' : agentId === 'supervisor' ? 'Pausa no café' : 'Posto ativo')
            : mode === 'WAITING'
              ? 'Aguardando etapa anterior'
              : 'Em atendimento';

        // Active cyan station pulse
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

        // Contact shadow
        r(ctx, '#040b16', item.x - 13, item.feetY - 3, 26, 6, 0.55);

        if (selectedAgentId === item.agentId) {
          sr(ctx, WHITE, dx - 3, dy - 3, drawW + 6, drawH + 6, 2, 0.9);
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
          const dotPhase = Math.floor(time / 280) % 3;
          for (let d = 0; d < 3; d++) {
            r(ctx, d === dotPhase ? WHITE : CYAN, item.x - 7 + d * 6, dy - 10, 4, 4, d === dotPhase ? 1 : 0.45);
          }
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

      // Pass 2: crisp screen-space titles, nameplates, and bubbles
      ctx.setTransform(1, 0, 0, 1, 0, 0);

      for (const room of ROOM_GEOMS) {
        const sx = room.x * cam.zoom + offsetX + (room.w * cam.zoom) / 2;
        const sy = (room.y - 12) * cam.zoom + offsetY;
        if (sy < 12 || sy > VIEW_H - 10) continue;
        const tw = Math.min(220, room.label.length * 7 + 22);
        r(ctx, '#091525', sx - tw / 2, sy - 10, tw, 19, 0.9);
        sr(ctx, room.accent, sx - tw / 2, sy - 10, tw, 19, 1, 0.75);
        txt(ctx, room.label, sx, sy, WHITE, 9, 'center');
      }

      const loungeSx = 672 * cam.zoom + offsetX;
      const loungeSy = (444 - 12) * cam.zoom + offsetY;
      if (loungeSy >= 12 && loungeSy <= VIEW_H - 10) {
        r(ctx, '#091525', loungeSx - 92, loungeSy - 10, 184, 19, 0.9);
        sr(ctx, CYAN, loungeSx - 92, loungeSy - 10, 184, 19, 1, 0.75);
        txt(ctx, 'COPA & LOUNGE · PING-PONG', loungeSx, loungeSy, WHITE, 9, 'center');
      }

      for (const item of renderQueue) {
        const sx = item.x * cam.zoom + offsetX;
        const sy = (item.feetY + 12) * cam.zoom + offsetY;
        const label = agentLabels[item.agentId];
        const pillW = Math.max(66, label.length * 7 + 22);
        r(ctx, '#081322', sx - pillW / 2, sy - 8, pillW, 16, 0.88);
        sr(ctx, selectedAgentId === item.agentId ? WHITE : AGENT_BADGE_COLORS[item.agentId], sx - pillW / 2, sy - 8, pillW, 16, 1, 0.85);
        r(ctx, AGENT_BADGE_COLORS[item.agentId], sx - pillW / 2 + 5, sy - 3, 6, 6);
        txt(ctx, label, sx + 4, sy, WHITE, 9, 'center');
      }

      // Speech / activity bubbles only for active or alerted agents
      const shownX: number[] = [];
      const sortedForBubbles = [...renderQueue].sort((a, b) => {
        const pa = a.mode === 'ALERT' ? 2 : a.mode === 'WORKING' ? 1 : 0;
        const pb = b.mode === 'ALERT' ? 2 : b.mode === 'WORKING' ? 1 : 0;
        return pb - pa;
      });
      for (const item of sortedForBubbles) {
        if (item.mode !== 'WORKING' && item.mode !== 'ALERT') continue;
        const sx = item.x * cam.zoom + offsetX;
        const sy = (item.feetY - 50) * cam.zoom + offsetY;
        if (shownX.some(px => Math.abs(px - sx) < 135)) continue;
        shownX.push(sx);
        drawBubble(ctx, sx, sy, `${agentLabels[item.agentId]} · ${item.mode}: ${item.detail}`, item.mode === 'ALERT');
      }

      hitBoxesRef.current = worldBoxes;
    };

    const tick = (time: number) => {
      if (time - lastDrawTime >= 32) {
        draw(time);
      }
      frameId = window.requestAnimationFrame(tick);
    };

    drawNowRef.current = (now = performance.now()) => draw(now);
    draw(performance.now());
    frameId = window.requestAnimationFrame(tick);
    return () => {
      drawNowRef.current = null;
      window.cancelAnimationFrame(frameId);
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
    const roomGeom = findRoomAtWorld(canvasToWorld(pt));
    if (roomGeom) {
      const matched = rooms.find(rm => rm.id === roomGeom.id);
      if (matched && matched.agents.length) {
        onAgentSelect(matched.agents[0], matched.id);
      }
    }
  }

  function handleDoubleClick(clientX: number, clientY: number): void {
    const pt = pointerToCanvas(clientX, clientY);
    if (!pt) return;
    const roomGeom = findRoomAtWorld(canvasToWorld(pt));
    if (roomGeom) {
      setFollowSelected(false);
      cameraRef.current.x = roomGeom.x + roomGeom.w / 2;
      cameraRef.current.y = roomGeom.y + roomGeom.h / 2;
      cameraRef.current.zoom = 1.25;
      clampCamera();
      const matched = rooms.find(rm => rm.id === roomGeom.id);
      if (matched && matched.agents.length) {
        onAgentSelect(matched.agents[0], matched.id);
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
      aria-label="Mapa 2D pixelado interativo do Escritório Virtual Cortéx"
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
