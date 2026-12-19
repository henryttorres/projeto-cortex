// Runner de conversas multi-turno contra POST /api/ai/office/chat, capturando o trace via SSE.
// Uso: node --env-file=backend/.env converse.mjs <cenarios.json> [saida.json]
import { readFileSync, writeFileSync } from 'node:fs';

const BASE = process.env.CORTEX_API_BASE || 'http://127.0.0.1:3001/api';
const ORIGIN = process.env.CORTEX_ORIGIN || 'http://127.0.0.1:5173';
const CLASS_ID = 'a2686ef2-1ffa-4615-8ebb-67cd76af6aa9';
const SUBJECT_ID = '7ae80355-3a6d-4c42-b624-1665c4e739ea';

const scenarios = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const outPath = process.argv[3];

async function login() {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    body: JSON.stringify({ email: 'admin@demo.cortex.test', password: process.env.DEMO_PASSWORD }),
  });
  if (!res.ok) throw new Error(`login HTTP ${res.status}`);
  const json = await res.json();
  const cookies = res.headers.getSetCookie?.() || [];
  return {
    cookie: cookies.map(c => c.split(';')[0]).join('; '),
    'content-type': 'application/json',
    origin: ORIGIN,
    'x-csrf-token': json.csrfToken,
  };
}

function startTrace(headers, sink) {
  const ctrl = new AbortController();
  (async () => {
    try {
      const res = await fetch(`${BASE}/ai/office/stream?classId=${CLASS_ID}`, { headers, signal: ctrl.signal });
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          const data = block.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('\n');
          if (!data) continue;
          try { sink.push(JSON.parse(data)); } catch { /* ignora */ }
        }
      }
    } catch { /* abortado */ }
  })();
  return () => ctrl.abort();
}

async function main() {
  const headers = await login();
  const traceEvents = [];
  const stop = startTrace(headers, traceEvents);
  await new Promise(r => setTimeout(r, 500));
  const results = [];
  try {
    for (const sc of scenarios) {
      const history = [];
      const turns = [];
      for (const message of sc.turns) {
        const t0 = Date.now();
        const before = traceEvents.length;
        const res = await fetch(`${BASE}/ai/office/chat`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            classId: CLASS_ID,
            subjectId: SUBJECT_ID,
            message,
            modelOverride: sc.modelOverride || 'auto',
            simulateStudent: Boolean(sc.simulateStudent),
            history: history.slice(-12),
          }),
        });
        const elapsedMs = Date.now() - t0;
        const payload = await res.json().catch(() => ({}));
        await new Promise(r => setTimeout(r, 300));
        const runTrace = traceEvents.slice(before)
          .filter(e => !payload.runId || e.runId === payload.runId)
          .map(e => `${e.room || e.type}:${e.status || ''}:${String(e.details || '').slice(0, 140)}`);
        const answer = String(payload.answer || payload.message || '');
        const citations = [...new Set([...answer.matchAll(/\[([0-9a-f]{8})(?:-[0-9a-f-]{27})?\]/gi)].map(m => m[1].toLowerCase()))];
        turns.push({
          message,
          httpStatus: res.status,
          elapsedMs,
          sourceMode: payload.sourceMode ?? null,
          modelUsed: payload.modelUsed ?? null,
          fallbackReason: payload.fallbackReason ?? null,
          respondingAgent: payload.respondingAgent ?? null,
          respondingRoom: payload.respondingRoom ?? null,
          citations,
          answer,
          trace: runTrace,
        });
        history.push({ role: 'user', text: message.slice(0, 2000) });
        if (answer) history.push({ role: 'assistant', text: answer.slice(0, 2000) });
        console.error(`[${sc.name} | ${sc.modelOverride || 'auto'}] ${elapsedMs}ms ${payload.sourceMode} ${payload.respondingAgent} cits=${citations.join(',')} :: ${message}`);
      }
      results.push({ name: sc.name, modelOverride: sc.modelOverride || 'auto', simulateStudent: Boolean(sc.simulateStudent), turns });
    }
  } finally {
    stop();
    await fetch(`${BASE}/auth/logout`, { method: 'POST', headers }).catch(() => {});
  }
  const out = JSON.stringify(results, null, 2);
  if (outPath) writeFileSync(outPath, out, 'utf8');
  else console.log(out);
}

main().catch(err => { console.error(err); process.exit(1); });
