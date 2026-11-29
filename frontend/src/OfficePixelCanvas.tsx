import { useEffect, useRef, useState } from 'react';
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
  onAgentSelect: (agentId: OfficeAgentId, roomId: string) => void;
};

type Point = { x: number; y: number };
type RoomRect = { x: number; y: number; w: number; h: number; doorX: number; doorY: number };
type HitBox = { x: number; y: number; w: number; h: number; agentId: OfficeAgentId; roomId: string };
type Walk = { key: string; agentId: OfficeAgentId; startedAt: number };
type BubbleSpec = {
  x: number;
  y: number;
  text: string;
  alert: boolean;
  priority: number;
};

const WIDTH = 980;
const HEIGHT = 600;
const NAVY = '#0A192F';
const NAVY_MID = '#102640';
const NAVY_LINE = '#17405b';
const CYAN = '#00F0FF';
const WHITE = '#FFFFFF';
const CORRIDOR_Y = 207;

const ROOM_TITLES: Record<string, string> = {
  reception: '01 RECEPÇÃO',
  security: '02 SEGURANÇA & SUPERVISÃO',
  customer: '03 INTELIGÊNCIA DO ALUNO',
  classroom: '04 SALA DE AULA',
  personas: '05 LAB DE PERSONAS',
  bugger: '06 OFICINA BUGGER',
};

const ROOM_RECTS: Record<string, RoomRect> = {
  reception: { x: 18, y: 26, w: 304, h: 158, doorX: 170, doorY: 184 },
  security: { x: 338, y: 26, w: 304, h: 158, doorX: 490, doorY: 184 },
  customer: { x: 658, y: 26, w: 304, h: 158, doorX: 810, doorY: 184 },
  classroom: { x: 18, y: 230, w: 304, h: 162, doorX: 170, doorY: 230 },
  personas: { x: 338, y: 230, w: 304, h: 162, doorX: 490, doorY: 230 },
  bugger: { x: 658, y: 230, w: 304, h: 162, doorX: 810, doorY: 230 },
};

const HOME_ROOM: Record<OfficeAgentId, string> = {
  coordinator: 'reception',
  security: 'security',
  supervisor: 'security',
  customer: 'customer',
  professor: 'classroom',
  personas: 'personas',
  bugger: 'bugger',
};

const WORK_SPOTS: Record<OfficeAgentId, Point> = {
  coordinator: { x: 170, y: 152 },
  security: { x: 438, y: 152 },
  supervisor: { x: 544, y: 152 },
  customer: { x: 830, y: 152 },
  professor: { x: 170, y: 356 },
  personas: { x: 490, y: 356 },
  bugger: { x: 810, y: 356 },
};

const SOCIAL_SPOTS: Record<OfficeAgentId, Point> = {
  coordinator: { x: 142, y: 542 },
  security: { x: 752, y: 516 },
  supervisor: { x: 846, y: 516 },
  customer: { x: 256, y: 512 },
  professor: { x: 804, y: 554 },
  personas: { x: 382, y: 522 },
  bugger: { x: 602, y: 522 },
};

const TRACE_AGENT: Record<string, OfficeAgentId> = {
  reception: 'coordinator',
  security: 'security',
  supervisor: 'supervisor',
  customer: 'customer',
  professor: 'professor',
  classroom: 'professor',
  personas: 'personas',
  bugger: 'bugger',
  lacuna: 'professor',
};

const CHAT_PIPELINE: readonly OfficeAgentId[] = ['coordinator', 'security', 'customer', 'professor', 'supervisor'];
const PINGPONG_AGENTS: readonly OfficeAgentId[] = ['personas', 'bugger'];

function isAlertStatus(status: string): boolean {
  return /BLOCKED|FAIL|FAILED|REVISION_REQUIRED|ERROR|NO_AI/.test(status);
}

function activeAgentFor(event?: OfficePixelEvent): OfficeAgentId | null {
  if (!event) return null;
  if (event.type === 'chat.started' || event.type === 'chat.failed' || event.type === 'chat.deterministic') return 'coordinator';
  if (event.type === 'seed.started' || event.type === 'seed.failed') return 'personas';
  if (event.type === 'seed.completed' && isAlertStatus(event.status)) return 'personas';
  if (event.type === 'room.transition') return TRACE_AGENT[event.room] || null;
  return null;
}

function fillRect(ctx: CanvasRenderingContext2D, color: string, alpha: number, x: number, y: number, w: number, h: number): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  ctx.globalAlpha = 1;
}

function strokeRect(ctx: CanvasRenderingContext2D, color: string, alpha: number, x: number, y: number, w: number, h: number, lineWidth = 2): void {
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.strokeRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  ctx.globalAlpha = 1;
}

function drawLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color = CYAN, size = 10, align: CanvasTextAlign = 'left'): void {
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, Math.round(x), Math.round(y));
  ctx.textAlign = 'left';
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

function drawShadow(ctx: CanvasRenderingContext2D, x: number, feetY: number): void {
  fillRect(ctx, CYAN, 0.16, x - 9, feetY - 2, 18, 4);
  fillRect(ctx, NAVY, 0.65, x - 7, feetY - 1, 14, 2);
}

function drawDesk(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, activeGlow: boolean, time: number): void {
  const pulse = activeGlow ? 0.65 + 0.35 * Math.sin(time / 140) : 0.35;
  if (activeGlow) {
    fillRect(ctx, CYAN, 0.14 * pulse, x - 4, y - 26, w + 8, 48);
  }
  fillRect(ctx, NAVY_MID, 1, x, y, w, 18);
  strokeRect(ctx, CYAN, activeGlow ? 1 : 0.72, x, y, w, 18);
  fillRect(ctx, NAVY, 1, x + w / 2 - 11, y - 22, 22, 18);
  strokeRect(ctx, activeGlow ? WHITE : CYAN, 0.95, x + w / 2 - 11, y - 22, 22, 18);
  fillRect(ctx, CYAN, activeGlow ? 0.85 * pulse : 0.35, x + w / 2 - 8, y - 19, 16, 12);
  if (activeGlow) {
    fillRect(ctx, WHITE, 0.9, x + w / 2 - 6, y - 16, 8, 2);
    fillRect(ctx, WHITE, 0.75, x + w / 2 - 6, y - 12, 11, 2);
  }
  fillRect(ctx, CYAN, 0.5, x + 5, y + 18, 3, 9);
  fillRect(ctx, CYAN, 0.5, x + w - 8, y + 18, 3, 9);
}

function drawPlant(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  fillRect(ctx, CYAN, 0.85, x + 5, y + 12, 12, 10);
  fillRect(ctx, NAVY, 1, x + 7, y + 14, 8, 6);
  fillRect(ctx, CYAN, 0.78, x + 9, y + 1, 4, 12);
  fillRect(ctx, CYAN, 0.62, x + 2, y + 5, 9, 4);
  fillRect(ctx, CYAN, 0.62, x + 11, y + 7, 9, 4);
}

function drawFloorGrid(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  fillRect(ctx, NAVY, 1, x, y, w, h);
  for (let gx = x + 12; gx < x + w; gx += 16) {
    fillRect(ctx, CYAN, 0.06, gx, y + 26, 1, h - 28);
  }
  for (let gy = y + 28; gy < y + h; gy += 16) {
    fillRect(ctx, CYAN, 0.06, x + 2, gy, w - 4, 1);
  }
}

function drawRoomFurniture(
  ctx: CanvasRenderingContext2D,
  roomId: string,
  rect: RoomRect,
  activeAgents: Set<OfficeAgentId>,
  time: number,
): void {
  const y = rect.y + 106;
  const cx = rect.x + rect.w / 2;
  if (roomId === 'reception') {
    const active = activeAgents.has('coordinator');
    fillRect(ctx, NAVY_MID, 1, cx - 70, y, 140, 26);
    strokeRect(ctx, active ? WHITE : CYAN, 0.9, cx - 70, y, 140, 26);
    fillRect(ctx, CYAN, active ? 0.85 : 0.45, cx - 42, y + 7, 84, 3);
    fillRect(ctx, NAVY, 1, cx - 14, y - 20, 28, 17);
    strokeRect(ctx, CYAN, 0.9, cx - 14, y - 20, 28, 17);
    fillRect(ctx, CYAN, active ? 0.85 : 0.3, cx - 10, y - 16, 20, 9);
    drawPlant(ctx, rect.x + 20, rect.y + 74);
  } else if (roomId === 'security') {
    drawDesk(ctx, cx - 88, y, 64, activeAgents.has('security'), time);
    drawDesk(ctx, cx + 22, y, 64, activeAgents.has('supervisor'), time);
    fillRect(ctx, NAVY_MID, 1, cx - 20, rect.y + 42, 40, 22);
    strokeRect(ctx, CYAN, 0.75, cx - 20, rect.y + 42, 40, 22);
    drawLabel(ctx, 'AUDIT', cx, rect.y + 53, WHITE, 9, 'center');
  } else if (roomId === 'customer') {
    fillRect(ctx, NAVY_MID, 1, rect.x + 22, rect.y + 62, 54, 48);
    strokeRect(ctx, CYAN, 0.8, rect.x + 22, rect.y + 62, 54, 48);
    for (let i = 0; i < 4; i++) {
      fillRect(ctx, CYAN, 0.65, rect.x + 29, rect.y + 70 + i * 9, 40, 3);
    }
    drawDesk(ctx, cx + 16, y, 70, activeAgents.has('customer'), time);
  } else if (roomId === 'classroom') {
    fillRect(ctx, NAVY_MID, 1, rect.x + 42, rect.y + 42, 220, 36);
    strokeRect(ctx, CYAN, 0.9, rect.x + 42, rect.y + 42, 220, 36);
    drawLabel(ctx, 'f(x) = ax + b', cx, rect.y + 60, WHITE, 10, 'center');
    drawDesk(ctx, cx - 34, y, 68, activeAgents.has('professor'), time);
    fillRect(ctx, CYAN, 0.16, rect.x + 30, rect.y + 128, 36, 14);
    strokeRect(ctx, CYAN, 0.55, rect.x + 30, rect.y + 128, 36, 14);
    fillRect(ctx, CYAN, 0.16, rect.x + 238, rect.y + 128, 36, 14);
    strokeRect(ctx, CYAN, 0.55, rect.x + 238, rect.y + 128, 36, 14);
  } else if (roomId === 'personas') {
    const active = activeAgents.has('personas');
    fillRect(ctx, NAVY_MID, 1, cx - 84, y, 168, 22);
    strokeRect(ctx, active ? WHITE : CYAN, 0.9, cx - 84, y, 168, 22);
    for (let i = 0; i < 5; i++) {
      const tx = cx - 72 + i * 31;
      fillRect(ctx, NAVY, 1, tx, y - 16, 20, 14);
      strokeRect(ctx, CYAN, active ? 0.95 : 0.65, tx, y - 16, 20, 14);
      fillRect(ctx, CYAN, active ? 0.8 : 0.3, tx + 3, y - 13, 14, 8);
    }
  } else {
    drawDesk(ctx, cx - 36, y, 72, activeAgents.has('bugger'), time);
    fillRect(ctx, NAVY_MID, 1, rect.x + 24, rect.y + 52, 46, 32);
    strokeRect(ctx, CYAN, 0.75, rect.x + 24, rect.y + 52, 46, 32);
    drawLabel(ctx, 'UI MAP', rect.x + 47, rect.y + 68, CYAN, 8, 'center');
  }
}

function drawRoom(
  ctx: CanvasRenderingContext2D,
  room: OfficePixelRoom,
  isRoomActive: boolean,
  isRoomSelected: boolean,
  activeAgents: Set<OfficeAgentId>,
  time: number,
): void {
  const rect = ROOM_RECTS[room.id];
  if (!rect) return;
  drawFloorGrid(ctx, rect.x, rect.y, rect.w, rect.h);
  const borderColor = isRoomSelected ? WHITE : CYAN;
  const borderAlpha = isRoomActive || isRoomSelected ? 1 : 0.55;
  strokeRect(ctx, borderColor, borderAlpha, rect.x, rect.y, rect.w, rect.h);
  fillRect(ctx, CYAN, isRoomActive ? 0.2 : 0.11, rect.x + 2, rect.y + 2, rect.w - 4, 22);

  // Doorway gap facing central corridor
  fillRect(ctx, NAVY, 1, rect.doorX - 18, rect.doorY - 2, 36, 5);
  fillRect(ctx, CYAN, 0.85, rect.doorX - 18, rect.doorY - 2, 4, 5);
  fillRect(ctx, CYAN, 0.85, rect.doorX + 14, rect.doorY - 2, 4, 5);

  drawRoomFurniture(ctx, room.id, rect, activeAgents, time);
}

function drawCorridor(ctx: CanvasRenderingContext2D): void {
  fillRect(ctx, NAVY_MID, 0.72, 18, 188, WIDTH - 36, 38);
  strokeRect(ctx, CYAN, 0.35, 18, 188, WIDTH - 36, 38, 1);
  for (let x = 36; x < WIDTH - 48; x += 36) {
    fillRect(ctx, CYAN, 0.22, x, CORRIDOR_Y - 1, 14, 2);
  }
  drawLabel(ctx, 'ALA 1 · OPERAÇÃO AO VIVO', 28, 13, CYAN, 9);
  drawLabel(ctx, 'ALA 2 · QA & ENGENHARIA', 656, 207, WHITE, 9);
}

function drawLounge(ctx: CanvasRenderingContext2D, time: number): void {
  const rect = { x: 18, y: 406, w: 944, h: 178 };
  drawFloorGrid(ctx, rect.x, rect.y, rect.w, rect.h);
  strokeRect(ctx, CYAN, 0.72, rect.x, rect.y, rect.w, rect.h);
  fillRect(ctx, CYAN, 0.12, rect.x + 2, rect.y + 2, rect.w - 4, 22);

  // Coffee bar on the left
  const barX = rect.x + 34;
  const barY = rect.y + 52;
  fillRect(ctx, NAVY_MID, 1, barX, barY, 152, 26);
  strokeRect(ctx, CYAN, 0.85, barX, barY, 152, 26);
  // Espresso machine + cups
  fillRect(ctx, NAVY, 1, barX + 14, barY - 18, 30, 18);
  strokeRect(ctx, WHITE, 0.9, barX + 14, barY - 18, 30, 18);
  fillRect(ctx, CYAN, 0.8, barX + 20, barY - 13, 18, 6);
  fillRect(ctx, WHITE, 0.9, barX + 64, barY - 8, 8, 8);
  fillRect(ctx, WHITE, 0.9, barX + 82, barY - 8, 8, 8);
  // Animated steam particles
  for (let s = 0; s < 3; s++) {
    const phase = ((time / 320 + s * 0.9) % 3);
    const sy = barY - 12 - phase * 6;
    const sx = barX + 67 + (s % 2) * 18 + Math.round(Math.sin(time / 240 + s) * 2);
    fillRect(ctx, WHITE, Math.max(0.15, 0.85 - phase * 0.25), sx, sy, 2, 2);
  }
  drawLabel(ctx, 'CAFÉ', barX + 124, barY + 13, WHITE, 9, 'center');

  // Ping-pong table in the center
  const tableX = rect.x + rect.w / 2 - 86;
  const tableY = rect.y + 68;
  fillRect(ctx, NAVY_MID, 1, tableX, tableY, 172, 54);
  strokeRect(ctx, CYAN, 0.95, tableX, tableY, 172, 54);
  fillRect(ctx, WHITE, 0.95, tableX + 84, tableY - 2, 3, 58);
  fillRect(ctx, CYAN, 0.35, tableX + 6, tableY + 26, 160, 2);
  // Animated ping-pong paddles & ball
  const t = time / 170;
  const paddleLeftY = tableY + 22 + Math.round(Math.sin(t) * 10);
  const paddleRightY = tableY + 22 - Math.round(Math.sin(t) * 10);
  fillRect(ctx, CYAN, 1, tableX - 8, paddleLeftY, 5, 14);
  fillRect(ctx, CYAN, 1, tableX + 175, paddleRightY, 5, 14);
  const ballX = tableX + 86 + Math.sin(t) * 68;
  const ballY = tableY + 26 - Math.abs(Math.cos(t * 2)) * 12;
  fillRect(ctx, CYAN, 0.45, ballX - Math.cos(t) * 6, ballY + 1, 3, 3);
  fillRect(ctx, WHITE, 1, ballX, ballY, 4, 4);

  // Lounge sofas on the right
  fillRect(ctx, NAVY_MID, 1, rect.x + rect.w - 220, rect.y + 58, 92, 22);
  strokeRect(ctx, CYAN, 0.78, rect.x + rect.w - 220, rect.y + 58, 92, 22);
  fillRect(ctx, NAVY_MID, 1, rect.x + rect.w - 104, rect.y + 58, 64, 22);
  strokeRect(ctx, CYAN, 0.78, rect.x + rect.w - 104, rect.y + 58, 64, 22);
  drawPlant(ctx, rect.x + rect.w - 38, rect.y + 132);
  drawPlant(ctx, rect.x + 12, rect.y + 132);
}

function drawAgentHeadAccent(ctx: CanvasRenderingContext2D, agentId: OfficeAgentId, left: number, top: number): void {
  if (agentId === 'coordinator') {
    // Reception headset & mic
    fillRect(ctx, WHITE, 0.95, left + 4, top + 4, 2, 7);
    fillRect(ctx, CYAN, 1, left + 5, top + 10, 5, 2);
  } else if (agentId === 'security') {
    // Cyan security visor
    fillRect(ctx, WHITE, 0.95, left + 7, top + 7, 10, 3);
  } else if (agentId === 'supervisor') {
    // Crest pin + glasses
    fillRect(ctx, WHITE, 1, left + 10, top, 4, 2);
    fillRect(ctx, WHITE, 0.9, left + 7, top + 7, 4, 2);
    fillRect(ctx, WHITE, 0.9, left + 13, top + 7, 4, 2);
  } else if (agentId === 'customer') {
    // Analytics glasses
    fillRect(ctx, CYAN, 1, left + 7, top + 7, 10, 2);
  } else if (agentId === 'professor') {
    // Professor glasses + tie
    fillRect(ctx, WHITE, 0.95, left + 7, top + 7, 4, 2);
    fillRect(ctx, WHITE, 0.95, left + 13, top + 7, 4, 2);
    fillRect(ctx, WHITE, 0.95, left + 11, top + 15, 2, 7);
  } else if (agentId === 'personas') {
    // Cap visor
    fillRect(ctx, WHITE, 0.95, left + 6, top + 1, 14, 3);
  } else {
    // Bugger goggles on forehead
    fillRect(ctx, WHITE, 0.95, left + 6, top + 3, 5, 3);
    fillRect(ctx, WHITE, 0.95, left + 13, top + 3, 5, 3);
  }
}

function drawPixelAgent(
  ctx: CanvasRenderingContext2D,
  x: number,
  feetY: number,
  mode: AgentVisualState,
  isPingPong: boolean,
  label: string,
  agentId: OfficeAgentId,
  roomId: string,
  selected: boolean,
  time: number,
): HitBox {
  const stepMs = mode === 'WALKING' ? 120 : isPingPong ? 180 : mode === 'WORKING' ? 220 : 420;
  const frame = Math.floor(time / stepMs) % 2;
  const bob = mode === 'IDLE' ? Math.round(Math.sin(time / 420)) : mode === 'WORKING' ? (frame ? 1 : 0) : 0;
  const left = Math.round(x - 12);
  const top = Math.round(feetY - 38 + bob);

  drawShadow(ctx, x, feetY);

  if (selected) {
    strokeRect(ctx, WHITE, 0.95, left - 5, top - 4, 34, 46, 2);
  }
  if (mode === 'ALERT' && Math.sin(time / 100) > 0) {
    strokeRect(ctx, WHITE, 1, left - 6, top - 5, 36, 48, 2);
  }

  // Head + face
  fillRect(ctx, CYAN, 0.92, left + 6, top + 1, 12, 12);
  fillRect(ctx, NAVY, 1, left + 6, top + 1, 12, 4);
  fillRect(ctx, WHITE, 1, left + 8, top + 8, 2, 2);
  fillRect(ctx, WHITE, 1, left + 14, top + 8, 2, 2);
  drawAgentHeadAccent(ctx, agentId, left, top);

  // Torso
  fillRect(ctx, CYAN, 0.9, left + 4, top + 14, 16, 13);
  fillRect(ctx, NAVY, 1, left + 7, top + 16, 10, 8);

  // Arms
  const armLift = isPingPong ? (frame ? -5 : 0) : mode === 'ALERT' ? -6 : mode === 'WORKING' ? (frame ? 1 : 3) : 0;
  fillRect(ctx, CYAN, 0.95, left + 1, top + 16 + armLift, 4, 10);
  fillRect(ctx, CYAN, 0.95, left + 19, top + 16 + (mode === 'WALKING' && frame ? -3 : -armLift), 4, 10);

  // Legs + shoes
  const legOffset = mode === 'WALKING' && frame ? 3 : isPingPong && frame ? 2 : 0;
  fillRect(ctx, NAVY_MID, 1, left + 6 - legOffset, top + 27, 5, 9);
  fillRect(ctx, NAVY_MID, 1, left + 13 + legOffset, top + 27, 5, 9);
  fillRect(ctx, WHITE, 0.92, left + 5 - legOffset, top + 34, 7, 3);
  fillRect(ctx, WHITE, 0.92, left + 12 + legOffset, top + 34, 7, 3);

  // State props
  if (mode === 'WORKING') {
    fillRect(ctx, WHITE, 0.95, left + 9, top + 19, 6, 2);
  } else if (isPingPong) {
    fillRect(ctx, WHITE, 1, left + (frame ? 19 : -1), top + 17, 4, 8);
  } else if (mode === 'WAITING') {
    const dotPhase = Math.floor(time / 280) % 3;
    for (let d = 0; d < 3; d++) {
      fillRect(ctx, d === dotPhase ? WHITE : CYAN, d === dotPhase ? 1 : 0.45, left + 6 + d * 5, top - 8, 3, 3);
    }
  } else if (mode === 'ALERT') {
    fillRect(ctx, WHITE, 1, left + 22, top - 6, 10, 12);
    drawLabel(ctx, '!', left + 27, top, NAVY, 11, 'center');
  }

  return { x: left - 5, y: top - 5, w: 34, h: 52, agentId, roomId };
}

function drawBubble(ctx: CanvasRenderingContext2D, bubble: BubbleSpec): void {
  ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  const maxWidth = 220;
  let text = bubble.text;
  while (text.length > 8 && ctx.measureText(text).width > maxWidth - 18) {
    text = `${text.slice(0, -2)}…`;
  }
  const w = Math.min(maxWidth, Math.max(82, Math.ceil(ctx.measureText(text).width) + 18));
  const h = 22;
  const bx = Math.max(24, Math.min(WIDTH - w - 24, Math.round(bubble.x - w / 2)));
  const by = Math.max(8, Math.round(bubble.y - h - 8));

  ctx.save();
  steppedRectPath(ctx, bx, by, w, h, 3);
  ctx.fillStyle = bubble.alert ? WHITE : NAVY_MID;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = bubble.alert ? WHITE : CYAN;
  ctx.stroke();

  // Bubble pointer tail
  const tx = Math.max(bx + 8, Math.min(bx + w - 8, Math.round(bubble.x)));
  fillRect(ctx, bubble.alert ? WHITE : CYAN, 1, tx - 2, by + h, 4, 4);
  drawLabel(ctx, text, bx + w / 2, by + h / 2, bubble.alert ? NAVY : WHITE, 10, 'center');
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
  onAgentSelect,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hitBoxes = useRef<HitBox[]>([]);
  const lastWalkKey = useRef('');
  const latestEvent = events[events.length - 1];
  const [walk, setWalk] = useState<Walk | null>(null);

  useEffect(() => {
    if (!latestEvent || !['room.transition', 'chat.started', 'seed.started'].includes(latestEvent.type)) {
      setWalk(null);
      return;
    }
    const key = traceKey(latestEvent);
    if (lastWalkKey.current === key) return;
    lastWalkKey.current = key;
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
    ctx.imageSmoothingEnabled = false;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frameId = 0;

    const draw = (time: number) => {
      ctx.imageSmoothingEnabled = false;
      fillRect(ctx, NAVY, 1, 0, 0, WIDTH, HEIGHT);

      const currentAgent = activeAgentFor(latestEvent);
      const isStreamRunning = busyMode !== 'idle' || Boolean(
        latestEvent && ['chat.started', 'seed.started', 'room.transition'].includes(latestEvent.type),
      );
      const isAlert = Boolean(latestEvent && isAlertStatus(latestEvent.status));
      const activeRoom = currentAgent ? HOME_ROOM[currentAgent] : '';
      const activeAgents = new Set<OfficeAgentId>();
      if (isStreamRunning && currentAgent) activeAgents.add(currentAgent);
      if (isAlert && currentAgent) activeAgents.add(currentAgent);

      const selectedRoomId = HOME_ROOM[selectedAgentId];
      for (const room of rooms) {
        drawRoom(
          ctx,
          room,
          activeRoom === room.id && (isStreamRunning || isAlert),
          selectedRoomId === room.id,
          activeAgents,
          time,
        );
      }
      drawCorridor(ctx);
      drawLounge(ctx, time);

      const walkProgress = walk ? Math.min(1, Math.max(0, (time - walk.startedAt) / 720)) : 1;
      const pipelineIndex = currentAgent ? CHAT_PIPELINE.indexOf(currentAgent) : -1;

      const renderQueue: Array<{
        agentId: OfficeAgentId;
        roomId: string;
        x: number;
        feetY: number;
        mode: AgentVisualState;
        isPingPong: boolean;
      }> = [];

      for (const agentId of Object.keys(HOME_ROOM) as OfficeAgentId[]) {
        const roomId = HOME_ROOM[agentId];
        const roomRect = ROOM_RECTS[roomId];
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

        if (walk?.agentId === agentId && walkProgress < 1) {
          const start = SOCIAL_SPOTS[agentId];
          const midA = { x: roomRect.doorX, y: CORRIDOR_Y };
          const midB = { x: roomRect.doorX, y: roomRect.doorY };
          pos = interpolatePath(start, midA, midB, WORK_SPOTS[agentId], walkProgress);
          mode = 'WALKING';
          isPingPong = false;
        }

        renderQueue.push({
          agentId,
          roomId,
          x: pos.x,
          feetY: pos.y,
          mode,
          isPingPong,
        });
      }

      // Pass 1 depth sorting by feetY
      renderQueue.sort((a, b) => a.feetY - b.feetY);

      const boxes: HitBox[] = [];
      const bubbles: BubbleSpec[] = [];

      for (const item of renderQueue) {
        const hit = drawPixelAgent(
          ctx,
          item.x,
          item.feetY,
          item.mode,
          item.isPingPong,
          agentLabels[item.agentId],
          item.agentId,
          item.roomId,
          selectedAgentId === item.agentId,
          time,
        );
        boxes.push(hit);

        if (item.agentId === selectedAgentId || item.mode === 'WORKING' || item.mode === 'ALERT') {
          const statusDetail = item.agentId === currentAgent && latestEvent?.details
            ? `${agentLabels[item.agentId]} · ${item.mode}: ${latestEvent.details}`
            : `${agentLabels[item.agentId]} · ${item.mode}`;
          bubbles.push({
            x: item.x,
            y: item.feetY - 38,
            text: statusDetail,
            alert: item.mode === 'ALERT',
            priority: item.agentId === selectedAgentId ? 3 : item.mode === 'ALERT' ? 2 : 1,
          });
        }
      }

      // Pass 2: crisp screen-space titles, nameplates, and status bubbles
      for (const room of rooms) {
        const rect = ROOM_RECTS[room.id];
        if (!rect) continue;
        drawLabel(ctx, ROOM_TITLES[room.id] || room.title.toUpperCase(), rect.x + 10, rect.y + 13, WHITE, 10);
      }
      drawLabel(ctx, 'ÁREA DE CONVIVÊNCIA · PING-PONG & CAFÉ', 28, 419, WHITE, 10);

      for (const item of renderQueue) {
        drawLabel(
          ctx,
          agentLabels[item.agentId].toUpperCase(),
          item.x,
          item.feetY + 10,
          selectedAgentId === item.agentId ? WHITE : CYAN,
          9,
          'center',
        );
      }

      bubbles.sort((a, b) => a.priority - b.priority);
      const shownPositions: number[] = [];
      for (const bubble of bubbles.reverse()) {
        if (shownPositions.some(px => Math.abs(px - bubble.x) < 120) && bubble.priority < 3) continue;
        shownPositions.push(bubble.x);
        drawBubble(ctx, bubble);
      }

      hitBoxes.current = boxes;
      if (!reducedMotion) frameId = window.requestAnimationFrame(draw);
    };

    draw(performance.now());
    return () => window.cancelAnimationFrame(frameId);
  }, [rooms, agentLabels, events, latestEvent, selectedAgentId, busyMode, walk]);

  function selectAtPoint(clientX: number, clientY: number): void {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const x = ((clientX - bounds.left) * WIDTH) / bounds.width;
    const y = ((clientY - bounds.top) * HEIGHT) / bounds.height;
    const hit = [...hitBoxes.current].reverse().find(
      box => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h,
    );
    if (hit) onAgentSelect(hit.agentId, hit.roomId);
  }

  return <div className="office-pixel-scene">
    <canvas
      ref={canvasRef}
      className="office-pixel-scene__canvas"
      width={WIDTH}
      height={HEIGHT}
      aria-label="Mapa 2D pixelado do Escritório Virtual Cortéx"
      onClick={event => selectAtPoint(event.clientX, event.clientY)}
    />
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
  </div>;
}
