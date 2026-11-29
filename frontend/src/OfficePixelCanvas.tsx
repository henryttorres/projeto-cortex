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
type IsoPoint = { u: number; v: number };
type ZoneId = 'reception' | 'security' | 'customer' | 'classroom' | 'personas' | 'bugger' | 'lounge' | 'atrium';

type IsoZoneGeom = {
  id: ZoneId;
  label: string;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  door: IsoPoint;
  floorMode: 'grid' | 'checker' | 'circuit' | 'tech';
  wallHeight: number;
  hasBackLeftWall: boolean;
  hasBackRightWall: boolean;
  hasFrontGlass?: boolean;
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

// Isometric 2:1 projection constants
const WORLD_W = 1480;
const WORLD_H = 840;
const VIEW_W = 1040;
const VIEW_H = 640;
const ORIGIN_X = 740;
const ORIGIN_Y = 132;
const HALF_W = 26;
const HALF_H = 13;
const ZOOM_MIN = 0.55;
const ZOOM_MAX = 2.6;
const MODEL_CENTER_X = 740;
const MODEL_CENTER_Y = 412;

// Strictly Cortéx Dark Mode cold palette (zero warm colors)
const BG_EXTERIOR = '#0A192F';
const BG_VOID = '#061020';
const WALL_MAIN = '#102647';
const WALL_DARK = '#0B1C36';
const WALL_TOP = '#183864';
const WALL_TRIM = '#1E467A';
const FLOOR_A = '#0D213D';
const FLOOR_B = '#112A4C';
const FLOOR_ATRIUM = '#0C1E38';
const GLASS_FILL = 'rgba(0, 240, 255, 0.14)';
const GLASS_REFLECT = 'rgba(255, 255, 255, 0.24)';
const CYAN = '#00F0FF';
const CYAN_SOFT = '#5CEEFF';
const CYAN_DIM = '#1B5A7A';
const SLATE_BLUE = '#1C3E66';
const WHITE = '#FFFFFF';
const SHADOW_COLOR = '#040B16';

const ATRIUM_CENTER: IsoPoint = { u: 12, v: 12 };

const ISO_ZONES: readonly IsoZoneGeom[] = [
  {
    id: 'customer',
    label: '03 INTELIGÊNCIA & ACERVO',
    u0: 0.5,
    v0: 0,
    u1: 6.5,
    v1: 5,
    door: { u: 6.5, v: 4.2 },
    floorMode: 'grid',
    wallHeight: 46,
    hasBackLeftWall: true,
    hasBackRightWall: true,
    hasFrontGlass: true,
  },
  {
    id: 'security',
    label: '02 SEGURANÇA & SUPERVISÃO',
    u0: 0,
    v0: 8,
    u1: 5.5,
    v1: 15,
    door: { u: 5.5, v: 11.5 },
    floorMode: 'tech',
    wallHeight: 46,
    hasBackLeftWall: true,
    hasBackRightWall: true,
    hasFrontGlass: true,
  },
  {
    id: 'personas',
    label: '05 LAB DE PERSONAS',
    u0: 9,
    v0: 0,
    u1: 16,
    v1: 5,
    door: { u: 12.5, v: 5 },
    floorMode: 'tech',
    wallHeight: 46,
    hasBackLeftWall: true,
    hasBackRightWall: true,
    hasFrontGlass: true,
  },
  {
    id: 'atrium',
    label: 'ÁTRIO CENTRAL',
    u0: 8,
    v0: 8,
    u1: 16,
    v1: 16,
    door: { u: 12, v: 12 },
    floorMode: 'circuit',
    wallHeight: 54,
    hasBackLeftWall: true,
    hasBackRightWall: true,
    hasFrontGlass: true,
  },
  {
    id: 'bugger',
    label: '06 OFICINA BUGGER',
    u0: 18.5,
    v0: 4,
    u1: 24.5,
    v1: 10,
    door: { u: 18.5, v: 8 },
    floorMode: 'tech',
    wallHeight: 46,
    hasBackLeftWall: true,
    hasBackRightWall: true,
    hasFrontGlass: true,
  },
  {
    id: 'reception',
    label: '01 RECEPÇÃO & TRIAGEM',
    u0: 4,
    v0: 17,
    u1: 11,
    v1: 24,
    door: { u: 9.5, v: 17 },
    floorMode: 'checker',
    wallHeight: 44,
    hasBackLeftWall: true,
    hasBackRightWall: false,
    hasFrontGlass: true,
  },
  {
    id: 'classroom',
    label: '04 SALA DE AULA SOCRÁTICA',
    u0: 18.5,
    v0: 11.5,
    u1: 25,
    v1: 17.5,
    door: { u: 18.5, v: 14.2 },
    floorMode: 'grid',
    wallHeight: 48,
    hasBackLeftWall: false,
    hasBackRightWall: true,
    hasFrontGlass: true,
  },
  {
    id: 'lounge',
    label: 'CONVIVÊNCIA & LOUNGE',
    u0: 13,
    v0: 18,
    u1: 20,
    v1: 24,
    door: { u: 15, v: 18 },
    floorMode: 'checker',
    wallHeight: 44,
    hasBackLeftWall: false,
    hasBackRightWall: false,
    hasFrontGlass: true,
  },
];

const HOME_ROOM: Record<OfficeAgentId, Exclude<ZoneId, 'atrium' | 'lounge'>> = {
  coordinator: 'reception',
  ingest: 'reception',
  security: 'security',
  supervisor: 'security',
  customer: 'customer',
  professor: 'classroom',
  personas: 'personas',
  bugger: 'bugger',
};

const WORK_SPOTS_ISO: Record<OfficeAgentId, IsoPoint> = {
  coordinator: { u: 6.4, v: 20.4 },
  ingest: { u: 9.4, v: 20.6 },
  security: { u: 2.6, v: 10.6 },
  supervisor: { u: 4.3, v: 13.4 },
  customer: { u: 4.1, v: 3.4 },
  professor: { u: 21.0, v: 13.0 },
  personas: { u: 12.5, v: 3.3 },
  bugger: { u: 21.4, v: 7.2 },
};

const IDLE_SPOTS_ISO: Record<OfficeAgentId, IsoPoint> = {
  coordinator: { u: 6.8, v: 19.8 },
  ingest: { u: 14.0, v: 19.9 },
  security: { u: 2.8, v: 11.2 },
  supervisor: { u: 18.0, v: 19.2 },
  customer: { u: 10.8, v: 11.2 },
  professor: { u: 21.0, v: 13.7 },
  personas: { u: 15.0, v: 21.7 },
  bugger: { u: 18.9, v: 21.7 },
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
  coordinator: CYAN,
  ingest: '#67E8F9',
  security: '#38BDF8',
  supervisor: WHITE,
  customer: '#7DD3FC',
  professor: '#A5F3FC',
  personas: '#22D3EE',
  bugger: '#BAE6FD',
};

const CHAT_PIPELINE: readonly OfficeAgentId[] = ['coordinator', 'security', 'customer', 'professor', 'supervisor'];
const PINGPONG_AGENTS: readonly OfficeAgentId[] = ['personas', 'bugger'];

function isoToScreen(u: number, v: number, z = 0): Point {
  return {
    x: Math.round(ORIGIN_X + (u - v) * HALF_W),
    y: Math.round(ORIGIN_Y + (u + v) * HALF_H - z),
  };
}

function screenToIso(wx: number, wy: number): IsoPoint {
  const dx = (wx - ORIGIN_X) / HALF_W;
  const dy = (wy - ORIGIN_Y) / HALF_H;
  return {
    u: (dx + dy) / 2,
    v: (dy - dx) / 2,
  };
}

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

function drawIsoPoly(
  ctx: CanvasRenderingContext2D,
  pts: readonly Point[],
  fill?: string,
  stroke?: string,
  lineWidth = 1,
  alpha = 1,
): void {
  if (!pts.length) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(Math.round(pts[0].x), Math.round(pts[0].y));
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(Math.round(pts[i].x), Math.round(pts[i].y));
  }
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  ctx.restore();
}

function drawIsoTile(
  ctx: CanvasRenderingContext2D,
  u: number,
  v: number,
  w: number,
  h: number,
  z: number,
  fill: string,
  stroke?: string,
  lineWidth = 1,
  alpha = 1,
): void {
  const p0 = isoToScreen(u, v, z);
  const p1 = isoToScreen(u + w, v, z);
  const p2 = isoToScreen(u + w, v + h, z);
  const p3 = isoToScreen(u, v + h, z);
  drawIsoPoly(ctx, [p0, p1, p2, p3], fill, stroke, lineWidth, alpha);
}

function drawIsoBox(
  ctx: CanvasRenderingContext2D,
  u: number,
  v: number,
  du: number,
  dv: number,
  zBase: number,
  height: number,
  topColor: string,
  leftColor: string,
  rightColor: string,
  edgeColor = CYAN,
  edgeAlpha = 0.45,
): void {
  const t0 = isoToScreen(u, v, zBase + height);
  const t1 = isoToScreen(u + du, v, zBase + height);
  const t2 = isoToScreen(u + du, v + dv, zBase + height);
  const t3 = isoToScreen(u, v + dv, zBase + height);

  const b1 = isoToScreen(u + du, v, zBase);
  const b2 = isoToScreen(u + du, v + dv, zBase);
  const b3 = isoToScreen(u, v + dv, zBase);

  drawIsoPoly(ctx, [t3, t2, b2, b3], leftColor, edgeColor, 1, edgeAlpha * 0.6);
  drawIsoPoly(ctx, [t2, t1, b1, b2], rightColor, edgeColor, 1, edgeAlpha * 0.6);
  drawIsoPoly(ctx, [t0, t1, t2, t3], topColor, edgeColor, 1, edgeAlpha);
}

function drawIsoGlassDivider(
  ctx: CanvasRenderingContext2D,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  height = 24,
  zBase = 0,
): void {
  const b0 = isoToScreen(u0, v0, zBase);
  const b1 = isoToScreen(u1, v1, zBase);
  const t0 = isoToScreen(u0, v0, zBase + height);
  const t1 = isoToScreen(u1, v1, zBase + height);
  drawIsoPoly(ctx, [t0, t1, b1, b0], GLASS_FILL, CYAN, 1.2, 0.9);
  ctx.save();
  ctx.strokeStyle = GLASS_REFLECT;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(Math.round(t0.x + (t1.x - t0.x) * 0.25), Math.round(t0.y + (t1.y - t0.y) * 0.25 + 3));
  ctx.lineTo(Math.round(b0.x + (b1.x - b0.x) * 0.45), Math.round(b0.y + (b1.y - b0.y) * 0.45 - 3));
  ctx.stroke();
  ctx.restore();
}

function drawIsoWallSegment(
  ctx: CanvasRenderingContext2D,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  height: number,
  fill: string,
  trimTop: string,
  neonEdge = true,
): void {
  const b0 = isoToScreen(u0, v0, 0);
  const b1 = isoToScreen(u1, v1, 0);
  const t0 = isoToScreen(u0, v0, height);
  const t1 = isoToScreen(u1, v1, height);
  drawIsoPoly(ctx, [t0, t1, b1, b0], fill, WALL_TRIM, 1, 1);

  // Top neon / coping edge
  ctx.save();
  ctx.strokeStyle = trimTop;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(t0.x, t0.y);
  ctx.lineTo(t1.x, t1.y);
  ctx.stroke();

  if (neonEdge) {
    ctx.strokeStyle = CYAN;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.moveTo(t0.x, t0.y);
    ctx.lineTo(t1.x, t1.y);
    ctx.stroke();
    // Base neon baseboard
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(b0.x, b0.y);
    ctx.lineTo(b1.x, b1.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawZoneShell(ctx: CanvasRenderingContext2D, zone: IsoZoneGeom): void {
  const { u0, v0, u1, v1 } = zone;
  const du = u1 - u0;
  const dv = v1 - v0;

  // Slab foundation (2.5D thickness)
  const f1 = isoToScreen(u1, v0, 0);
  const f2 = isoToScreen(u1, v1, 0);
  const f3 = isoToScreen(u0, v1, 0);
  const d1 = isoToScreen(u1, v0, -16);
  const d2 = isoToScreen(u1, v1, -16);
  const d3 = isoToScreen(u0, v1, -16);
  drawIsoPoly(ctx, [f3, f2, d2, d3], WALL_DARK, CYAN_DIM, 1, 1);
  drawIsoPoly(ctx, [f2, f1, d1, d2], '#071428', CYAN_DIM, 1, 1);

  // Tile floor grid
  for (let u = Math.floor(u0); u < u1; u += 1) {
    for (let v = Math.floor(v0); v < v1; v += 1) {
      const tw = Math.min(1, u1 - u);
      const th = Math.min(1, v1 - v);
      const even = (u + v) % 2 === 0;
      const color = zone.id === 'atrium'
        ? (even ? '#0B1D36' : FLOOR_ATRIUM)
        : zone.floorMode === 'checker'
          ? (even ? FLOOR_A : FLOOR_B)
          : zone.floorMode === 'tech'
            ? (even ? '#09182F' : '#0E2442')
            : (even ? '#0B1E39' : '#0E2546');
      drawIsoTile(ctx, u, v, tw, th, 0, color, '#173A63', 0.8, 0.96);
    }
  }

  // Glowing floor perimeter
  drawIsoTile(ctx, u0, v0, du, dv, 0, 'transparent', CYAN, 1.6, zone.id === 'atrium' ? 0.85 : 0.52);

  // Back-left wall (u = u0, v = v0..v1)
  if (zone.hasBackLeftWall) {
    drawIsoWallSegment(ctx, u0, v0, u0, v1, zone.wallHeight, WALL_DARK, WALL_TOP, true);
  }
  // Back-right wall (v = v0, u = u0..u1)
  if (zone.hasBackRightWall) {
    drawIsoWallSegment(ctx, u0, v0, u1, v0, zone.wallHeight, WALL_MAIN, WALL_TOP, true);
  }

  // Front translucent glass partitions leaving clear door gap
  if (zone.hasFrontGlass) {
    if (zone.id === 'atrium') {
      drawIsoGlassDivider(ctx, 8, 16, 8.9, 16, 18);
      drawIsoGlassDivider(ctx, 10.6, 16, 14.2, 16, 18);
      drawIsoGlassDivider(ctx, 16, 8, 16, 13.2, 18);
      drawIsoGlassDivider(ctx, 16, 15.2, 16, 16, 18);
    } else if (zone.id === 'reception') {
      drawIsoGlassDivider(ctx, 4, 24, 11, 24, 14);
      drawIsoGlassDivider(ctx, 11, 17, 11, 24, 14);
      drawIsoGlassDivider(ctx, 4, 17, 8.4, 17, 18);
      drawIsoGlassDivider(ctx, 10.4, 17, 11, 17, 18);
    } else if (zone.id === 'lounge') {
      drawIsoGlassDivider(ctx, 13, 18, 14.2, 18, 16);
      drawIsoGlassDivider(ctx, 15.8, 18, 20, 18, 16);
      drawIsoGlassDivider(ctx, 13, 18, 13, 24, 14);
    } else if (zone.id === 'classroom') {
      drawIsoGlassDivider(ctx, 18.5, 11.5, 18.5, 13.4, 18);
      drawIsoGlassDivider(ctx, 18.5, 15.1, 18.5, 17.5, 18);
    } else if (zone.id === 'security') {
      drawIsoGlassDivider(ctx, 5.5, 8, 5.5, 10.6, 18);
      drawIsoGlassDivider(ctx, 5.5, 12.4, 5.5, 15, 18);
    } else if (zone.id === 'personas') {
      drawIsoGlassDivider(ctx, 9, 5, 11.6, 5, 18);
      drawIsoGlassDivider(ctx, 13.4, 5, 16, 5, 18);
    } else if (zone.id === 'bugger') {
      drawIsoGlassDivider(ctx, 18.5, 4, 18.5, 7.1, 18);
      drawIsoGlassDivider(ctx, 18.5, 8.9, 18.5, 10, 18);
    }
  }
}

function drawConnectorWalkways(ctx: CanvasRenderingContext2D): void {
  const walkways: Array<[number, number, number, number]> = [
    [6.5, 3.6, 8.2, 8.2],
    [5.5, 11.0, 8.0, 12.2],
    [12.0, 5.0, 13.2, 8.0],
    [16.0, 7.4, 18.5, 8.6],
    [9.0, 16.0, 10.2, 17.0],
    [14.4, 16.0, 15.6, 18.0],
    [16.0, 13.6, 18.5, 14.8],
  ];
  for (const [u0, v0, u1, v1] of walkways) {
    drawIsoTile(ctx, u0, v0, u1 - u0, v1 - v0, -0.5, '#091B33', CYAN, 1.2, 0.72);
  }
}

function drawAtriumBrainEmblem(ctx: CanvasRenderingContext2D): void {
  const center = isoToScreen(ATRIUM_CENTER.u, ATRIUM_CENTER.v, 0.5);
  // Glowing tile frame
  drawIsoTile(ctx, 9.7, 9.7, 4.6, 4.6, 0.4, '#08172E', CYAN, 2.2, 0.96);
  drawIsoTile(ctx, 10.0, 10.0, 4.0, 4.0, 0.5, '#0B1F3D', CYAN_SOFT, 1, 0.45);

  // Isometric plane matrix for crisp pixel-art circuit brain
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.transform(HALF_W / 16, HALF_H / 16, -HALF_W / 16, HALF_H / 16, 0, 0);

  // Circuit traces radiating from brain
  ctx.strokeStyle = CYAN;
  ctx.lineWidth = 1.6;
  ctx.globalAlpha = 0.85;
  for (const [x1, y1, x2, y2] of [
    [-26, 0, -17, 0],
    [17, 0, 26, 0],
    [0, -26, 0, -17],
    [0, 17, 0, 26],
    [-22, -16, -13, -10],
    [22, -16, 13, -10],
    [-22, 16, -13, 10],
    [22, 16, 13, 10],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.fillStyle = WHITE;
    ctx.fillRect(x1 - 1.5, y1 - 1.5, 3, 3);
  }

  // Left & Right brain hemispheres (circuit style)
  ctx.fillStyle = '#0D2F52';
  ctx.strokeStyle = CYAN;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-16, -14, 14, 28, 6);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.roundRect(2, -14, 14, 28, 6);
  ctx.fill();
  ctx.stroke();

  // Inner synaptic circuit lines & glowing nodes
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-12, -7);
  ctx.lineTo(-6, -7);
  ctx.lineTo(-6, 0);
  ctx.lineTo(-12, 5);
  ctx.moveTo(12, -7);
  ctx.lineTo(6, -7);
  ctx.lineTo(6, 4);
  ctx.lineTo(11, 8);
  ctx.moveTo(-2, 0);
  ctx.lineTo(2, 0);
  ctx.stroke();

  ctx.fillStyle = WHITE;
  for (const [nx, ny] of [[-12, -7], [-6, 0], [-12, 5], [12, -7], [6, 4], [11, 8]] as const) {
    ctx.fillRect(nx - 1.5, ny - 1.5, 3, 3);
  }
  ctx.restore();
}

function drawAtriumWallSign(ctx: CanvasRenderingContext2D): void {
  // Back-right wall of Atrium is v = 8, u = 8..16, height = 54
  const signLeft = isoToScreen(9.0, 8.0, 44);
  const signRight = isoToScreen(15.2, 8.0, 44);
  const panelB0 = isoToScreen(8.8, 8.0, 14);
  const panelB1 = isoToScreen(15.4, 8.0, 14);
  const panelT0 = isoToScreen(8.8, 8.0, 48);
  const panelT1 = isoToScreen(15.4, 8.0, 48);

  drawIsoPoly(ctx, [panelT0, panelT1, panelB1, panelB0], '#08162B', CYAN, 1.5, 0.95);

  const dx = signRight.x - signLeft.x;
  const dy = signRight.y - signLeft.y;
  const midX = (signLeft.x + signRight.x) / 2;
  const midY = (signLeft.y + signRight.y) / 2 + 11;

  ctx.save();
  ctx.translate(midX, midY);
  ctx.transform(1, dy / dx, 0, 1, 0, 0);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Crisp pixel-art institutional sign
  ctx.font = '800 13px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.fillStyle = '#040B16';
  ctx.fillText('Instituto Córtex', 1, -6);
  ctx.fillText('de Aprendizagem', 1, 9);

  ctx.fillStyle = CYAN;
  ctx.fillText('Instituto Córtex', 0, -7);
  ctx.fillStyle = WHITE;
  ctx.fillText('de Aprendizagem', 0, 8);
  ctx.restore();
}

function drawIsoDesk(ctx: CanvasRenderingContext2D, u: number, v: number, du = 1.4, dv = 0.8, withChair = true): void {
  drawIsoBox(ctx, u, v, du, dv, 0, 12, '#1D4476', '#132D52', '#0D213D', CYAN, 0.6);
  // Monitor on desk
  drawIsoBox(ctx, u + du * 0.28, v + dv * 0.25, 0.52, 0.26, 12, 11, '#102647', '#08172B', '#00F0FF', CYAN, 0.85);
  if (withChair) {
    drawIsoBox(ctx, u + du * 0.32, v + dv + 0.16, 0.48, 0.42, 0, 8, SLATE_BLUE, WALL_MAIN, WALL_DARK, CYAN, 0.45);
  }
}

function drawIsoBookcase(ctx: CanvasRenderingContext2D, u: number, v: number, du = 1.2, dv = 0.55): void {
  drawIsoBox(ctx, u, v, du, dv, 0, 28, WALL_TOP, WALL_MAIN, WALL_DARK, CYAN, 0.5);
  const bookColors = [CYAN, WHITE, '#67E8F9', '#38BDF8', '#93C5FD'];
  for (let shelf = 0; shelf < 2; shelf++) {
    const zShelf = 8 + shelf * 10;
    for (let i = 0; i < 4; i++) {
      drawIsoBox(
        ctx,
        u + 0.12 + i * 0.24,
        v + dv * 0.62,
        0.16,
        0.18,
        zShelf,
        6,
        bookColors[(i + shelf) % bookColors.length],
        '#143963',
        '#0E2847',
        CYAN,
        0.35,
      );
    }
  }
}

function drawIsoServerRack(ctx: CanvasRenderingContext2D, u: number, v: number): void {
  drawIsoBox(ctx, u, v, 0.72, 0.72, 0, 32, WALL_TRIM, '#0B1D36', '#081428', CYAN, 0.7);
  // LED strips on front-left face
  for (let i = 0; i < 4; i++) {
    const p = isoToScreen(u + 0.22, v + 0.74, 6 + i * 6);
    r(ctx, i % 2 === 0 ? CYAN : WHITE, p.x, p.y, 7, 2, 0.9);
  }
}

function drawIsoPlant(ctx: CanvasRenderingContext2D, u: number, v: number): void {
  drawIsoBox(ctx, u, v, 0.46, 0.46, 0, 8, '#1B416E', '#102847', '#0A1C33', CYAN, 0.4);
  drawIsoBox(ctx, u + 0.04, v + 0.04, 0.38, 0.38, 8, 9, '#0F4D66', '#0A394D', '#072A3A', CYAN, 0.7);
  drawIsoBox(ctx, u + 0.1, v + 0.1, 0.24, 0.24, 17, 6, '#1B7B91', '#11586B', '#0C4150', CYAN_SOFT, 0.75);
}

function drawAllStaticFurniture(ctx: CanvasRenderingContext2D): void {
  // Zone 03: Customer / RAG Intelligence (u: 0.5..6.5, v: 0..5)
  drawIsoBookcase(ctx, 1.0, 0.35, 1.3, 0.52);
  drawIsoBookcase(ctx, 2.6, 0.35, 1.3, 0.52);
  drawIsoBox(ctx, 4.3, 0.38, 1.1, 0.56, 0, 26, WALL_TRIM, '#0A203D', '#07162B', CYAN, 0.85);
  const ragLabelPos = isoToScreen(4.85, 1.05, 22);
  txt(ctx, 'RAG 20MB', ragLabelPos.x, ragLabelPos.y, CYAN, 7.5, 'center');
  drawIsoDesk(ctx, 3.3, 2.2, 1.5, 0.85, true);
  drawIsoPlant(ctx, 0.8, 3.9);

  // Zone 02: Security & Supervision (u: 0..5.5, v: 8..15)
  drawIsoServerRack(ctx, 0.35, 8.6);
  drawIsoServerRack(ctx, 0.35, 9.7);
  drawIsoServerRack(ctx, 0.35, 10.8);
  // Wall audit monitors
  const auditScreenA = isoToScreen(2.2, 8.05, 25);
  r(ctx, '#061428', auditScreenA.x - 16, auditScreenA.y - 10, 32, 16);
  sr(ctx, CYAN, auditScreenA.x - 16, auditScreenA.y - 10, 32, 16, 1, 0.8);
  r(ctx, CYAN, auditScreenA.x - 12, auditScreenA.y - 5, 18, 2, 0.85);
  r(ctx, WHITE, auditScreenA.x - 12, auditScreenA.y, 12, 2, 0.75);
  drawIsoDesk(ctx, 1.9, 9.6, 1.3, 0.8, true);
  drawIsoDesk(ctx, 3.6, 12.2, 1.3, 0.8, true);
  const auditTag = isoToScreen(3.7, 8.05, 36);
  txt(ctx, 'AUDIT', auditTag.x, auditTag.y, WHITE, 7.5, 'center');

  // Zone 05: Personas Lab (#teste1..#teste5) (u: 9..16, v: 0..5)
  drawIsoBox(ctx, 9.8, 1.3, 5.2, 0.9, 0, 12, '#1A3E6B', '#122B4D', '#0B1D36', CYAN, 0.7);
  for (let i = 0; i < 5; i++) {
    const tu = 10.05 + i * 0.98;
    drawIsoBox(ctx, tu, 1.48, 0.58, 0.36, 12, 10, '#0C2442', '#091A32', '#00F0FF', CYAN, 0.9);
    const numPos = isoToScreen(tu + 0.3, 2.0, 14);
    txt(ctx, `#${i + 1}`, numPos.x, numPos.y, WHITE, 7, 'center');
  }
  // Central holographic pedestal
  drawIsoBox(ctx, 12.1, 3.4, 0.9, 0.9, 0, 9, '#163D69', '#0E294A', '#091C34', CYAN, 0.9);
  drawIsoTile(ctx, 12.25, 3.55, 0.6, 0.6, 10, CYAN, WHITE, 1, 0.45);
  drawIsoPlant(ctx, 15.2, 0.5);

  // Zone 06: Bugger Workshop (u: 18.5..24.5, v: 4..10)
  drawIsoServerRack(ctx, 23.3, 4.4);
  drawIsoDesk(ctx, 20.6, 5.6, 1.6, 0.88, true);
  drawIsoBox(ctx, 19.2, 4.4, 1.1, 0.65, 0, 12, '#1B406D', '#122D4F', '#0B1D36', CYAN, 0.65);
  const uiMapPos = isoToScreen(21.4, 4.05, 31);
  r(ctx, '#061428', uiMapPos.x - 20, uiMapPos.y - 9, 40, 16);
  sr(ctx, CYAN, uiMapPos.x - 20, uiMapPos.y - 9, 40, 16, 1, 0.8);
  txt(ctx, 'UI MAP', uiMapPos.x, uiMapPos.y - 1, CYAN, 7, 'center');

  // Zone 01: Reception & Receptor Data Optical Scanner (u: 4..11, v: 17..24)
  // Curved/stepped Reception desk for Coordinator
  drawIsoBox(ctx, 5.2, 18.8, 2.3, 0.78, 0, 14, '#1D497D', '#133259', '#0D2442', CYAN, 0.85);
  drawIsoBox(ctx, 4.6, 19.2, 0.75, 1.4, 0, 14, '#1D497D', '#133259', '#0D2442', CYAN, 0.85);
  drawIsoBox(ctx, 6.0, 19.0, 0.52, 0.25, 14, 10, '#0B1F3A', '#08162B', CYAN, WHITE, 0.8);
  // Receptor Data optical scanner station
  drawIsoBox(ctx, 8.6, 18.4, 1.7, 1.35, 0, 13, '#13375E', '#0B2340', '#08192E', CYAN, 0.95);
  drawIsoTile(ctx, 8.85, 18.65, 1.2, 0.85, 13.5, '#092B45', CYAN, 1.6, 0.95);
  const scanLabelPos = isoToScreen(9.45, 19.8, 13);
  txt(ctx, 'SCAN', scanLabelPos.x, scanLabelPos.y, CYAN, 8, 'center');
  // Visitor waiting chairs
  drawIsoBox(ctx, 4.6, 22.3, 0.65, 0.65, 0, 8, SLATE_BLUE, WALL_MAIN, WALL_DARK, CYAN, 0.4);
  drawIsoBox(ctx, 5.5, 22.3, 0.65, 0.65, 0, 8, SLATE_BLUE, WALL_MAIN, WALL_DARK, CYAN, 0.4);
  drawIsoPlant(ctx, 4.4, 17.5);

  // Zone 04: Socratic Classroom (u: 18.5..25, v: 11.5..17.5)
  // Digital blackboard on back-right wall (v = 11.55)
  const bbB0 = isoToScreen(20.0, 11.55, 16);
  const bbB1 = isoToScreen(24.0, 11.55, 16);
  const bbT0 = isoToScreen(20.0, 11.55, 40);
  const bbT1 = isoToScreen(24.0, 11.55, 40);
  drawIsoPoly(ctx, [bbT0, bbT1, bbB1, bbB0], '#081D33', CYAN, 1.8, 0.98);
  const bbMidX = (bbT0.x + bbB1.x) / 2;
  const bbMidY = (bbT0.y + bbB1.y) / 2;
  ctx.save();
  ctx.translate(bbMidX, bbMidY);
  ctx.transform(1, (bbT1.y - bbT0.y) / Math.max(1, bbT1.x - bbT0.x), 0, 1, 0, 0);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.fillStyle = WHITE;
  ctx.fillText('f(x) = ax + b', 0, -2);
  ctx.fillStyle = CYAN;
  ctx.font = '700 7px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.fillText('MÉTODO CÓRTEX', 0, 8);
  ctx.restore();
  // Professor desk + 4 student desks
  drawIsoDesk(ctx, 20.4, 12.1, 1.4, 0.78, false);
  for (const [du, dv] of [[19.5, 14.3], [21.6, 14.3], [19.5, 15.8], [21.6, 15.8]] as const) {
    drawIsoDesk(ctx, du, dv, 1.05, 0.62, true);
  }
  drawIsoPlant(ctx, 24.1, 12.0);

  // Social Lounge: Coffee counter + Sofas + Ping-Pong Table (u: 13..20, v: 18..24)
  // Coffee counter & machine
  drawIsoBox(ctx, 13.5, 18.6, 1.7, 0.8, 0, 13, '#1C4473', '#122F52', '#0C213B', CYAN, 0.7);
  drawIsoBox(ctx, 13.8, 18.75, 0.55, 0.45, 13, 10, '#09182E', '#061121', '#14385E', CYAN, 0.85);
  // Lounge rug + dark navy/cyan sofas
  drawIsoTile(ctx, 14.6, 20.2, 4.6, 3.1, 0.3, '#0B2340', CYAN, 1, 0.5);
  drawIsoBox(ctx, 15.6, 18.7, 2.2, 0.75, 0, 10, '#193C66', '#112B4A', '#0C1F38', CYAN, 0.6);
  drawIsoBox(ctx, 18.8, 19.6, 0.75, 1.9, 0, 10, '#193C66', '#112B4A', '#0C1F38', CYAN, 0.6);
  // Ping-Pong Table (u: 15.6..18.2, v: 20.6..22.0)
  drawIsoBox(ctx, 15.6, 20.6, 2.6, 1.4, 0, 11, '#0E486B', '#0B3552', '#08273D', WHITE, 0.88);
  // White net line across middle of ping-pong table (u = 16.9)
  const netA = isoToScreen(16.9, 20.6, 13);
  const netB = isoToScreen(16.9, 22.0, 13);
  ctx.save();
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(netA.x, netA.y);
  ctx.lineTo(netB.x, netB.y);
  ctx.stroke();
  ctx.restore();
  drawIsoPlant(ctx, 13.4, 23.1);
  drawIsoPlant(ctx, 19.2, 23.1);
}

function buildStaticWorldCanvas(): HTMLCanvasElement {
  const off = document.createElement('canvas');
  off.width = WORLD_W;
  off.height = WORLD_H;
  const ctx = off.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // Deep Cortéx Navy void with subtle cyber blueprint grid
  r(ctx, BG_EXTERIOR, 0, 0, WORLD_W, WORLD_H);
  r(ctx, BG_VOID, 0, 0, WORLD_W, 84, 0.4);
  ctx.save();
  ctx.strokeStyle = CYAN;
  ctx.globalAlpha = 0.045;
  ctx.lineWidth = 1;
  for (let u = -8; u <= 34; u += 2) {
    const a = isoToScreen(u, -8, 0);
    const b = isoToScreen(u, 32, 0);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  for (let v = -8; v <= 32; v += 2) {
    const a = isoToScreen(-8, v, 0);
    const b = isoToScreen(34, v, 0);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();

  // Isometric walkway bridges linking Atrium to all 6 zones + Lounge
  drawConnectorWalkways(ctx);

  // Zones drawn back-to-front (painter's order)
  for (const zone of ISO_ZONES) {
    drawZoneShell(ctx, zone);
  }

  // Central Atrium Brain Emblem & Institutional Wall Sign
  drawAtriumBrainEmblem(ctx);
  drawAtriumWallSign(ctx);

  // All 2.5D isometric furniture
  drawAllStaticFurniture(ctx);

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
  ctx.font = '700 10.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  const maxWidth = 224;
  let text = rawText;
  while (text.length > 8 && ctx.measureText(text).width > maxWidth - 18) {
    text = `${text.slice(0, -2)}…`;
  }
  const w = Math.min(maxWidth, Math.max(88, Math.ceil(ctx.measureText(text).width) + 20));
  const h = 22;
  const bx = Math.max(12, Math.min(VIEW_W - w - 12, Math.round(x - w / 2)));
  const by = Math.max(36, Math.round(y - h - 10));

  ctx.save();
  steppedRectPath(ctx, bx, by, w, h, 3);
  ctx.fillStyle = alert ? WHITE : '#07172E';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = alert ? CYAN : CYAN;
  ctx.stroke();

  const tx = Math.max(bx + 10, Math.min(bx + w - 10, Math.round(x)));
  r(ctx, alert ? WHITE : CYAN, tx - 2, by + h, 4, 4);
  txt(ctx, text, bx + w / 2, by + h / 2, alert ? BG_EXTERIOR : WHITE, 10, 'center');
  ctx.restore();
}

function drawHourglassIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, time: number): void {
  const phase = Math.floor(time / 340) % 2;
  const x = Math.round(cx - 5);
  const y = Math.round(cy - 6);
  r(ctx, BG_VOID, x - 1, y - 1, 12, 14, 0.85);
  r(ctx, WHITE, x, y, 10, 2);
  r(ctx, WHITE, x, y + 10, 10, 2);
  r(ctx, CYAN, x + 1, y + 2, 8, 2);
  r(ctx, CYAN, x + 3, y + 4, 4, 2);
  r(ctx, phase === 0 ? WHITE : CYAN, x + 4, y + 6, 2, 2);
  r(ctx, phase === 1 ? WHITE : CYAN, x + 2, y + 8, 6, 2);
}

function traceKey(event?: OfficePixelEvent): string {
  return event ? `${event.runId}:${event.timestamp}:${event.type}:${event.room}:${event.status}` : '';
}

function interpolateIsoWaypoints(pts: readonly IsoPoint[], progress: number): IsoPoint {
  if (pts.length === 0) return ATRIUM_CENTER;
  if (pts.length === 1 || progress <= 0) return pts[0];
  if (progress >= 1) return pts[pts.length - 1];
  const segments = pts.length - 1;
  const scaled = progress * segments;
  const idx = Math.min(segments - 1, Math.floor(scaled));
  const localT = scaled - idx;
  return {
    u: pts[idx].u + (pts[idx + 1].u - pts[idx].u) * localT,
    v: pts[idx].v + (pts[idx + 1].v - pts[idx].v) * localT,
  };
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
  const ingestPulseUntilRef = useRef(0);
  const drawNowRef = useRef<((now?: number) => void) | null>(null);
  const latestEvent = events[events.length - 1];

  const fitZoom = Math.max(ZOOM_MIN, Math.min((VIEW_W - 64) / 1040, (VIEW_H - 52) / 624));
  const cameraRef = useRef({
    x: MODEL_CENTER_X,
    y: MODEL_CENTER_Y,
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
    cam.x = Math.max(160, Math.min(WORLD_W - 160, cam.x));
    cam.y = Math.max(110, Math.min(WORLD_H - 110, cam.y));
    setZoomLabel(`${Math.round(cam.zoom * 100)}%`);
    drawNowRef.current?.(performance.now());
  }, []);

  const resetCamera = useCallback(() => {
    cameraRef.current.x = MODEL_CENTER_X;
    cameraRef.current.y = MODEL_CENTER_Y;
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
        drawNowRef.current?.(performance.now());
      };
    }
    drawNowRef.current?.(performance.now());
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
    }, 820);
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
          cam.x += (target.worldX - cam.x) * 0.14;
          cam.y += (target.worldY - cam.y) * 0.14;
        }
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.imageSmoothingEnabled = false;
      r(ctx, BG_EXTERIOR, 0, 0, VIEW_W, VIEW_H);

      const offsetX = Math.round(VIEW_W / 2 - cam.x * cam.zoom);
      const offsetY = Math.round(VIEW_H / 2 - cam.y * cam.zoom);
      ctx.setTransform(cam.zoom, 0, 0, cam.zoom, offsetX, offsetY);
      ctx.imageSmoothingEnabled = false;

      if (baseCanvasRef.current) {
        ctx.drawImage(baseCanvasRef.current, 0, 0);
      }

      // Live Server LEDs pulse in Zone 02
      const ledTick = Math.floor(time / 420) % 2;
      for (let i = 0; i < 3; i++) {
        const lp = isoToScreen(0.58, 9.3 + i * 1.1, 20);
        r(ctx, (i + ledTick) % 2 === 0 ? CYAN : WHITE, lp.x, lp.y, 4, 2, 0.85);
      }

      // Active route highlight through Central Atrium
      if (activeRoute && time - activeRoute.startedAt < 4000) {
        const fromZone = ISO_ZONES.find(z => z.id === activeRoute.fromRoomId);
        const toZone = ISO_ZONES.find(z => z.id === activeRoute.toRoomId);
        if (fromZone && toZone) {
          const waypoints: IsoPoint[] = [
            fromZone.door,
            ATRIUM_CENTER,
            toZone.door,
          ];
          const phase = (time / 45) % 0.8;
          for (let s = 0; s < waypoints.length - 1; s++) {
            const p0 = waypoints[s];
            const p1 = waypoints[s + 1];
            const dist = Math.hypot(p1.u - p0.u, p1.v - p0.v);
            if (dist < 0.05) continue;
            for (let d = phase; d <= dist; d += 0.65) {
              const t = d / dist;
              const sp = isoToScreen(p0.u + (p1.u - p0.u) * t, p0.v + (p1.v - p0.v) * t, 2);
              r(ctx, WHITE, sp.x - 2, sp.y - 2, 4, 4, 0.9);
              r(ctx, CYAN, sp.x - 3, sp.y - 3, 6, 6, 0.45);
            }
          }
          const pulse = 0.55 + 0.4 * Math.sin(time / 120);
          drawIsoTile(
            ctx,
            toZone.u0,
            toZone.v0,
            toZone.u1 - toZone.u0,
            toZone.v1 - toZone.v0,
            1,
            'transparent',
            CYAN,
            2.4,
            pulse,
          );
        }
      }

      // Animated espresso steam in Social Lounge
      const coffeeOrigin = isoToScreen(14.08, 18.95, 24);
      for (let s = 0; s < 3; s++) {
        const phase = (time / 340 + s * 0.9) % 3;
        const sy = coffeeOrigin.y - phase * 6;
        const sx = coffeeOrigin.x - 3 + s * 3 + Math.round(Math.sin(time / 240 + s) * 2);
        r(ctx, s % 2 === 0 ? WHITE : CYAN_SOFT, sx, sy, 2.5, 2.5, Math.max(0.15, 0.85 - phase * 0.25));
      }

      // Animated Ping-Pong paddles & parabolic ball in Lounge
      const pt = time / 180;
      const ballU = 16.9 + Math.sin(pt) * 1.15;
      const ballV = 21.3 + Math.cos(pt * 0.5) * 0.25;
      const ballZ = 12 + Math.abs(Math.cos(pt * 2)) * 9;
      const paddleLeft = isoToScreen(15.5, 21.3 + Math.sin(pt) * 0.35, 13);
      const paddleRight = isoToScreen(18.3, 21.3 - Math.sin(pt) * 0.35, 13);
      r(ctx, CYAN, paddleLeft.x - 2, paddleLeft.y - 6, 4, 9);
      r(ctx, CYAN, paddleRight.x - 2, paddleRight.y - 6, 4, 9);
      const ballPos = isoToScreen(ballU, ballV, ballZ);
      const ballTrail = isoToScreen(ballU - Math.cos(pt) * 0.25, ballV, ballZ);
      r(ctx, CYAN, ballTrail.x - 1, ballTrail.y - 1, 3, 3, 0.45);
      r(ctx, WHITE, ballPos.x - 2, ballPos.y - 2, 4, 4, 0.98);

      // Determine SSE state for all 8 agents
      const currentAgent = activeAgentFor(latestEvent);
      const isStreamRunning = busyMode !== 'idle' || Boolean(
        latestEvent && ['chat.started', 'seed.started', 'ingest.started', 'room.transition'].includes(latestEvent.type),
      );
      const isAlert = Boolean(latestEvent && isAlertStatus(latestEvent.status));
      const pipelineIndex = currentAgent ? CHAT_PIPELINE.indexOf(currentAgent) : -1;

      // Optical Scanner beam for Receptor Data (ingest)
      const isIngestScanning = (isStreamRunning && currentAgent === 'ingest' && !isAlert)
        || time < ingestPulseUntilRef.current;
      if (isIngestScanning) {
        const scanU = 8.95 + ((Math.sin(time / 120) + 1) / 2) * 1.0;
        const bA = isoToScreen(scanU, 18.65, 15);
        const bB = isoToScreen(scanU, 19.5, 15);
        ctx.save();
        ctx.strokeStyle = CYAN;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(bA.x, bA.y);
        ctx.lineTo(bB.x, bB.y);
        ctx.stroke();
        ctx.strokeStyle = WHITE;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(bA.x, bA.y);
        ctx.lineTo(bB.x, bB.y);
        ctx.stroke();
        ctx.restore();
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
        const zoneGeom = ISO_ZONES.find(z => z.id === roomId) || ISO_ZONES[0];
        const isCurrent = (isStreamRunning || isAlert) && currentAgent === agentId;
        const isWaitingInChat =
          (busyMode === 'chat' || (isStreamRunning && latestEvent?.type !== 'seed.started' && latestEvent?.type !== 'ingest.started' && currentAgent !== 'personas' && currentAgent !== 'ingest'))
          && CHAT_PIPELINE.includes(agentId)
          && !isCurrent
          && (pipelineIndex < 0 ? agentId === 'professor' : CHAT_PIPELINE.indexOf(agentId) > pipelineIndex);

        let mode: AgentVisualState = 'IDLE';
        let isoPos = IDLE_SPOTS_ISO[agentId];
        let isPingPong = PINGPONG_AGENTS.includes(agentId);

        // Subtle social roaming in Idle
        if (mode === 'IDLE') {
          if (agentId === 'customer') {
            isoPos = {
              u: IDLE_SPOTS_ISO.customer.u + Math.sin(time / 1800) * 0.9,
              v: IDLE_SPOTS_ISO.customer.v + Math.cos(time / 2100) * 0.7,
            };
          } else if (agentId === 'ingest' || agentId === 'supervisor') {
            isoPos = {
              u: IDLE_SPOTS_ISO[agentId].u + Math.sin(time / 2200 + (agentId === 'ingest' ? 0 : 2)) * 0.45,
              v: IDLE_SPOTS_ISO[agentId].v + Math.cos(time / 2400) * 0.35,
            };
          }
        }

        if (isCurrent) {
          mode = isAlert ? 'ALERT' : 'WORKING';
          isoPos = WORK_SPOTS_ISO[agentId];
          isPingPong = false;
        } else if (isWaitingInChat) {
          mode = 'WAITING';
          isoPos = WORK_SPOTS_ISO[agentId];
          isPingPong = false;
        }

        if (walk?.agentId === agentId && walkProgressFactor(walk, time) < 1) {
          const loungeDoor: IsoPoint = { u: 15, v: 18 };
          const start = IDLE_SPOTS_ISO[agentId];
          const path = [start, loungeDoor, ATRIUM_CENTER, zoneGeom.door, WORK_SPOTS_ISO[agentId]];
          isoPos = interpolateIsoWaypoints(path, walkProgressFactor(walk, time));
          mode = 'WALKING';
          isPingPong = false;
        }

        const screenPos = isoToScreen(isoPos.u, isoPos.v, 0);
        const detail = isCurrent && latestEvent?.details
          ? latestEvent.details
          : mode === 'IDLE'
            ? (isPingPong ? 'Partida de ping-pong no Lounge' : agentId === 'supervisor' || agentId === 'ingest' ? 'Pausa no café do Lounge' : agentId === 'customer' ? 'Circulando pelo Átrio' : 'Posto de prontidão')
            : mode === 'WAITING'
              ? 'Aguardando etapa anterior'
              : 'Em operação ao vivo';

        if (mode === 'WORKING') {
          const pulse = 0.55 + 0.45 * Math.sin(time / 130);
          const ws = WORK_SPOTS_ISO[agentId];
          drawIsoTile(ctx, ws.u - 0.65, ws.v - 0.65, 1.3, 1.3, 1.5, CYAN, WHITE, 1.4, 0.24 * pulse);
        }

        renderQueue.push({
          agentId,
          roomId,
          x: screenPos.x,
          feetY: screenPos.y,
          mode,
          isPingPong,
          detail,
          bubbleText: shortStatusLabel(agentId, mode, isCurrent ? latestEvent : undefined),
        });
      }

      // Z-Sorting by screen feetY (Habbo isometric depth)
      renderQueue.sort((a, b) => a.feetY - b.feetY);

      const worldBoxes: HitBox[] = [];
      for (const item of renderQueue) {
        const stepFrame = Math.floor(time / (item.mode === 'WALKING' ? 130 : item.isPingPong ? 190 : 380)) % 2;
        const bob = item.mode === 'IDLE' ? Math.round(Math.sin(time / 420)) : 0;
        const drawW = 40;
        const drawH = 50;
        const dx = Math.round(item.x - drawW / 2);
        const dy = Math.round(item.feetY - drawH + 4 + bob);

        // Oval blob shadow under feet
        ctx.save();
        ctx.globalAlpha = 0.62;
        ctx.fillStyle = SHADOW_COLOR;
        ctx.beginPath();
        ctx.ellipse(Math.round(item.x), Math.round(item.feetY - 1), 14, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Selection or alert ring
        if (selectedAgentId === item.agentId) {
          ctx.save();
          ctx.strokeStyle = WHITE;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.ellipse(Math.round(item.x), Math.round(item.feetY - 1), 17, 9, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        if (item.mode === 'ALERT' && Math.sin(time / 100) > 0) {
          sr(ctx, WHITE, dx - 3, dy - 3, drawW + 6, drawH + 6, 2, 0.95);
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
          const pulse = Math.sin(time / 120) > 0;
          r(ctx, pulse ? WHITE : CYAN, item.x + 13, dy - 12, 14, 15);
          sr(ctx, BG_VOID, item.x + 13, dy - 12, 14, 15, 1);
          txt(ctx, '!', item.x + 20, dy - 4, BG_EXTERIOR, 11, 'center');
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
          h: (drawH + 16) * cam.zoom,
          agentId: item.agentId,
          roomId: item.roomId,
        });
      }

      // Pass 2: crisp screen-space zone tags, agent nameplates & Habbo status bubbles
      ctx.setTransform(1, 0, 0, 1, 0, 0);

      for (const zone of ISO_ZONES) {
        if (zone.id === 'atrium') continue;
        const anchor = isoToScreen((zone.u0 + zone.u1) / 2, zone.v0, zone.wallHeight + 16);
        const sx = anchor.x * cam.zoom + offsetX;
        const sy = anchor.y * cam.zoom + offsetY;
        if (sy < 12 || sy > VIEW_H - 12 || sx < 40 || sx > VIEW_W - 40) continue;
        const tw = Math.min(200, zone.label.length * 6.5 + 18);
        r(ctx, '#061428', sx - tw / 2, sy - 9, tw, 17, 0.9);
        sr(ctx, CYAN, sx - tw / 2, sy - 9, tw, 17, 1, 0.65);
        txt(ctx, zone.label, sx, sy, WHITE, 8.5, 'center');
      }

      for (const item of renderQueue) {
        const sx = item.x * cam.zoom + offsetX;
        const sy = (item.feetY + 11) * cam.zoom + offsetY;
        const label = agentLabels[item.agentId];
        const pillW = Math.max(66, label.length * 6.6 + 20);
        r(ctx, '#061325', sx - pillW / 2, sy - 8, pillW, 15, 0.9);
        sr(ctx, selectedAgentId === item.agentId ? WHITE : CYAN, sx - pillW / 2, sy - 8, pillW, 15, 1, selectedAgentId === item.agentId ? 1 : 0.6);
        r(ctx, AGENT_BADGE_COLORS[item.agentId], sx - pillW / 2 + 5, sy - 3, 5, 5);
        txt(ctx, label, sx + 3, sy, WHITE, 8.5, 'center');
      }

      // Habbo-style status bubbles for active/waiting/alerted agents
      const shownX: number[] = [];
      const sortedForBubbles = [...renderQueue].sort((a, b) => {
        const prio = (m: AgentVisualState) => (m === 'ALERT' ? 3 : m === 'WORKING' ? 2 : m === 'WAITING' ? 1 : 0);
        return prio(b.mode) - prio(a.mode);
      });
      for (const item of sortedForBubbles) {
        if (item.mode !== 'WORKING' && item.mode !== 'ALERT' && item.mode !== 'WAITING') continue;
        const sx = item.x * cam.zoom + offsetX;
        const sy = (item.feetY - 52) * cam.zoom + offsetY;
        if (shownX.some(px => Math.abs(px - sx) < 120)) continue;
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
    return Math.min(1, Math.max(0, (now - activeWalk.startedAt) / 760));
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

  function findZoneAtWorld(world: Point): { zone: IsoZoneGeom; iso: IsoPoint } | undefined {
    const iso = screenToIso(world.x, world.y);
    const zone = ISO_ZONES.find(
      z => z.id !== 'atrium' && z.id !== 'lounge' && iso.u >= z.u0 && iso.u <= z.u1 && iso.v >= z.v0 && iso.v <= z.v1,
    );
    return zone ? { zone, iso } : undefined;
  }

  function pickZoneAgent(zone: IsoZoneGeom, iso: IsoPoint): OfficeAgentId | null {
    if (zone.id === 'reception' && iso.u >= 8.2) return 'ingest';
    if (zone.id === 'security' && iso.v >= 12.0) return 'supervisor';
    const matched = rooms.find(rm => rm.id === zone.id);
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
    const found = findZoneAtWorld(canvasToWorld(pt));
    if (found) {
      const picked = pickZoneAgent(found.zone, found.iso);
      if (picked) {
        onAgentSelect(picked, found.zone.id);
      }
    }
  }

  function handleDoubleClick(clientX: number, clientY: number): void {
    const pt = pointerToCanvas(clientX, clientY);
    if (!pt) return;
    const found = findZoneAtWorld(canvasToWorld(pt));
    if (found) {
      const center = isoToScreen((found.zone.u0 + found.zone.u1) / 2, (found.zone.v0 + found.zone.v1) / 2, 16);
      setFollowSelected(false);
      cameraRef.current.x = center.x;
      cameraRef.current.y = center.y;
      cameraRef.current.zoom = 1.35;
      clampCamera();
      const picked = pickZoneAgent(found.zone, found.iso);
      if (picked) {
        onAgentSelect(picked, found.zone.id);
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
      <button type="button" onClick={resetCamera} title="Enquadrar maquete completa">⛶ Enquadrar</button>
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
      aria-label="Maquete isométrica 2.5D do Instituto Córtex de Aprendizagem com 8 agentes"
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
