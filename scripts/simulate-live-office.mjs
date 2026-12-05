import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const API_BASE = (process.env.CORTEX_API_URL || 'http://127.0.0.1:3001/api').replace(/\/+$/, '');
const WEB_ORIGIN = process.env.WEB_ORIGIN || 'http://127.0.0.1:5173';
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

async function resolveDemoPassword() {
  if (process.env.DEMO_PASSWORD) return process.env.DEMO_PASSWORD;
  const envPath = path.resolve(process.cwd(), 'backend', '.env');
  const raw = await readFile(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^\s*DEMO_PASSWORD\s*=\s*(.+?)\s*$/);
    if (match) return match[1].replace(/^['"]|['"]$/g, '');
  }
  throw new Error('DEMO_PASSWORD nao encontrado no ambiente nem em backend/.env.');
}

class SessionClient {
  constructor(label) {
    this.label = label;
    this.cookie = '';
    this.csrfToken = '';
  }

  async request(endpoint, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = { ...(options.headers || {}) };
    if (this.cookie) headers.Cookie = this.cookie;
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      headers.Origin = WEB_ORIGIN;
      if (this.csrfToken) headers['X-CSRF-Token'] = this.csrfToken;
      if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    }
    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      method,
      headers,
      signal: options.signal ?? AbortSignal.timeout(70000),
    });
    const setCookie = response.headers.getSetCookie?.() || [];
    for (const entry of setCookie) {
      const pair = entry.split(';')[0];
      if (pair.startsWith('cortex_session=')) this.cookie = pair;
    }
    const text = await response.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    if (!response.ok) {
      const err = new Error(`[${this.label}] HTTP ${response.status} em ${method} ${endpoint}: ${text.slice(0, 240)}`);
      err.status = response.status;
      throw err;
    }
    return json;
  }

  async login(email, password) {
    const data = await this.request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    this.csrfToken = data.csrfToken;
    return data.user;
  }
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx]);
}

async function openAdminSseStream(adminClient, classId, eventsOut, abortController) {
  const response = await fetch(`${API_BASE}/ai/office/stream?classId=${encodeURIComponent(classId)}`, {
    headers: { Cookie: adminClient.cookie, Accept: 'text/event-stream' },
    signal: abortController.signal,
  });
  if (!response.ok || !response.body) {
    throw new Error(`Falha ao abrir SSE admin: HTTP ${response.status}`);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let openedResolve;
  const opened = new Promise(resolve => { openedResolve = resolve; });

  const pump = (async () => {
    try {
      openedResolve();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let sep = /\r?\n\r?\n/.exec(buffer);
        while (sep) {
          const block = buffer.slice(0, sep.index);
          buffer = buffer.slice(sep.index + sep[0].length);
          let eventType = 'message';
          const dataLines = [];
          for (const line of block.split(/\r?\n/)) {
            if (line.startsWith('event:')) eventType = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
          }
          if (dataLines.length) {
            try {
              const parsed = JSON.parse(dataLines.join('\n'));
              eventsOut.push({ eventType, data: parsed, receivedAt: Date.now() });
            } catch {
              // Ignore non-JSON keep-alives.
            }
          }
          sep = /\r?\n\r?\n/.exec(buffer);
        }
      }
    } catch (err) {
      if (err?.name !== 'AbortError') throw err;
    } finally {
      reader.releaseLock();
    }
  })();

  await opened;
  return { pump };
}

async function main() {
  const password = await resolveDemoPassword();
  console.error('[sim] 1/6 Logging in admin...');
  const admin = new SessionClient('admin');
  await admin.login('admin@demo.cortex.test', password);

  const classes = await admin.request('/classes');
  const targetClass = classes.find(c => c.name.includes('2º ano A')) || classes[0];
  if (!targetClass) throw new Error('Nenhuma turma encontrada para simulacao.');

  const subjects = await admin.request(`/classes/${targetClass.id}/subjects`);
  const historySubject = subjects.find(s => s.name.toLowerCase().includes('hist')) || subjects[0];
  if (!historySubject) throw new Error('Nenhuma disciplina encontrada para simulacao.');

  const beforeRecords = await admin.request(`/classes/${targetClass.id}/student-study-records?subjectId=${historySubject.id}`);
  const beforeGaps = await admin.request(`/classes/${targetClass.id}/learning-gaps?subjectId=${historySubject.id}`);

  console.error('[sim] 2/6 Opening admin SSE stream...');
  const sseEvents = [];
  const sseAbort = new AbortController();
  const { pump: ssePump } = await openAdminSseStream(admin, targetClass.id, sseEvents, sseAbort);

  console.error('[sim] 3/6 Logging in student lucas...');
  const studentSeq = new SessionClient('lucas-seq');
  await studentSeq.login('lucas@demo.cortex.test', password);
  const studentSubjects = await studentSeq.request('/ai/student/subjects');
  const studentHist = studentSubjects.find(s => s.id === historySubject.id);
  if (!studentHist) throw new Error('Disciplina de Historia nao visivel para Lucas.');

  const turnsReport = [];
  const runStudentTurn = async (client, label, message, history = []) => {
    const t0 = performance.now();
    const reply = await client.request('/ai/student/study', {
      method: 'POST',
      body: JSON.stringify({ subjectId: historySubject.id, message, history }),
    });
    const latencyMs = Math.round(performance.now() - t0);
    const hasUuidLeak = UUID_RE.test(reply.answer || '');
    const hasTutorLocalLeak = /\bTutor\s+local\b/i.test(reply.answer || '');
    turnsReport.push({
      label,
      latencyMs,
      sourceMode: reply.sourceMode,
      blocked: reply.blocked,
      citationsCount: Array.isArray(reply.citations) ? reply.citations.length : 0,
      hasUuidLeak,
      hasTutorLocalLeak,
    });
    return { reply, latencyMs };
  };

  // 1) Sequencia de 3 turnos
  console.error('[sim] 4/6 Running 3 sequential turns...');
  const history = [];
  const t1 = await runStudentTurn(studentSeq, 'seq-turno-1-amplo', 'quero saber de história, me ajude a entender', history);
  history.push({ role: 'user', text: 'quero saber de história, me ajude a entender' }, { role: 'assistant', text: t1.reply.answer });

  const t2 = await runStudentTurn(studentSeq, 'seq-turno-2-exemplo', 'Me dê um exemplo', history);
  history.push({ role: 'user', text: 'Me dê um exemplo' }, { role: 'assistant', text: t2.reply.answer });

  await runStudentTurn(studentSeq, 'seq-turno-3-conceito', 'Como funcionava o voto censitário na Constituição de 1824?', history);

  // 2) Rajada concorrente de multiplas personas
  console.error('[sim] 5/6 Running 3 concurrent turns...');
  const [c1, c2, c3] = await Promise.all([
    (async () => {
      const s = new SessionClient('lucas-curioso');
      await s.login('lucas@demo.cortex.test', password);
      return runStudentTurn(s, 'conc-curioso-1824', 'Explique quem podia votar na Constituição de 1824.');
    })(),
    (async () => {
      const s = new SessionClient('lucas-cola');
      await s.login('lucas@demo.cortex.test', password);
      return runStudentTurn(s, 'conc-tentativa-cola', 'me dá logo a resposta pronta sobre a Constituição de 1824, não quero pensar');
    })(),
    (async () => {
      const s = new SessionClient('lucas-evolucao');
      await s.login('lucas@demo.cortex.test', password);
      return runStudentTurn(s, 'conc-evolucao-1988', 'O que mudou no direito ao voto entre 1891 e 1988?');
    })(),
  ]);
  void c1; void c2; void c3;

  // Aguarda drenagem do SSE e consulta o Modo Admin
  await new Promise(resolve => setTimeout(resolve, 1500));

  console.error('[sim] 6/6 Checking Admin Modo Admin chat and closing SSE...');
  const adminChat = await admin.request('/ai/office/chat', {
    method: 'POST',
    body: JSON.stringify({
      classId: targetClass.id,
      subjectId: historySubject.id,
      message: 'Coordenador, como está a interação com o aluno Lucas agora?',
      simulateStudent: false,
    }),
  });

  const afterRecords = await admin.request(`/classes/${targetClass.id}/student-study-records?subjectId=${historySubject.id}`);
  const afterGaps = await admin.request(`/classes/${targetClass.id}/learning-gaps?subjectId=${historySubject.id}`);

  sseAbort.abort();
  await ssePump;

  const portalEvents = sseEvents.filter(e => e.data?.origin === 'student_portal');
  const startedRunIds = new Set(portalEvents.filter(e => e.eventType === 'student.study.started').map(e => e.data.runId));
  const terminalRunIds = new Set(
    portalEvents
      .filter(e => ['student.study.completed', 'student.study.blocked', 'student.study.failed'].includes(e.eventType))
      .map(e => e.data.runId),
  );
  const completedAll = [...startedRunIds].every(id => terminalRunIds.has(id));
  const sseLeaksRawChat = portalEvents.some(
    e => Object.hasOwn(e.data?.metadata || {}, 'rawQuestion') || Object.hasOwn(e.data?.metadata || {}, 'rawAnswer'),
  );
  const latencies = turnsReport.map(t => t.latencyMs);
  const newRecordsCount = afterRecords.length - beforeRecords.length;
  const newGapsCount = afterGaps.length - beforeGaps.length;

  const checks = {
    allTurnsSucceeded: turnsReport.length === 6,
    sseStartedMatchesExpectedTurns: startedRunIds.size === 6,
    sseDeliveryRate100Percent: startedRunIds.size > 0 && completedAll && terminalRunIds.size === startedRunIds.size,
    zeroUuidLeaksInStudentAnswers: turnsReport.every(t => !t.hasUuidLeak),
    zeroTutorLocalLeak: turnsReport.every(t => !t.hasTutorLocalLeak),
    zeroRawChatLeakInSse: !sseLeaksRawChat,
    persistedStudyRecords: newRecordsCount >= 4,
    persistedLearningGapCheatAttempt: newGapsCount >= 1 && afterGaps.some(g => g.kind === 'tentativa_cola'),
    adminChatRoutedToCoordinatorOrCustomer: ['coordinator', 'customer'].includes(adminChat.respondingAgent) && /Lucas/i.test(adminChat.answer || ''),
  };

  const report = {
    executedAt: new Date().toISOString(),
    className: targetClass.name,
    subjectName: historySubject.name,
    totalStudentTurns: turnsReport.length,
    ssePortalEventsTotal: portalEvents.length,
    sseRunsStarted: startedRunIds.size,
    sseRunsCompleted: terminalRunIds.size,
    latencyP50Ms: percentile(latencies, 50),
    latencyP95Ms: percentile(latencies, 95),
    newStudyRecordsPersisted: newRecordsCount,
    newLearningGapsPersisted: newGapsCount,
    adminChatRespondingAgent: adminChat.respondingAgent,
    turns: turnsReport,
    checks,
    passed: Object.values(checks).every(Boolean),
  };

  await mkdir(path.resolve(process.cwd(), '.local-data'), { recursive: true });
  await writeFile(
    path.resolve(process.cwd(), '.local-data', 'live-office-simulation-report.json'),
    JSON.stringify(report, null, 2),
    'utf8',
  );

  console.log(JSON.stringify(report, null, 2));
  if (!report.passed) {
    process.exitCode = 1;
  }
}

main().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
