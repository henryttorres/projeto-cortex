import ServiceDesk from './ServiceDesk';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import './connected-portal.css';

import { api, ApiError, clearCsrfToken, endSession, User } from './api';
export { login, restoreSession, ApiError } from './api';
export type { User } from './api';
import AiPanel from './AiPanel';
import Communications from './Communications';
import CortexBrandMark from './CortexBrandMark';
import CortexOffice from './CortexOffice';
import GuardianProgressView from './GuardianProgressView';
import type { NotebookLmSpaceData } from './NotebookLmSpace';
import Operations, { Availability } from './Operations';
import PedagogicalManagementDashboard from './PedagogicalManagementDashboard';
import StudentStudyView from './StudentStudyView';
import TeacherDashboard from './TeacherDashboard';
import Tickets from './Tickets';

type Student = { id: string; name: string; enrollments: { schoolClass: SchoolClass }[] };
type SchoolClass = { id: string; name: string; period: string };
type AgendaItem = { id: string; title: string; description: string; location: string; startsAt: string; endsAt: string };
export type PortalSubject = {
  id: string;
  name: string;
  ragChunkCount?: number;
  notebookLmUrl?: string | null;
  customNotebookLmUrl?: string | null;
};

const roleLabels: Record<string, string> = {
  guardian: 'Responsável',
  student: 'Aluno',
  teacher: 'Professor',
  admin: 'Administração',
  support: 'Atendente',
  supervisor: 'Supervisor',
  coordinator: 'Coordenador',
  director: 'Diretor',
};

export default function ConnectedPortal({
  user,
  onLogout,
  onViewPublicSite,
}: {
  user: User;
  onLogout: () => void;
  onViewPublicSite?: () => void;
}) {
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [selected, setSelected] = useState('');
  const [subjects, setSubjects] = useState<PortalSubject[]>([]);
  const [subjectsLoading, setSubjectsLoading] = useState(false);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [notebookSpace, setNotebookSpace] = useState<NotebookLmSpaceData | null>(null);
  const [queuedOfficePrompt, setQueuedOfficePrompt] = useState<{ key: string; subjectId: string; prompt: string } | null>(null);
  const [events, setEvents] = useState<AgendaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [focusMode, setFocusMode] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [section, setSection] = useState<'agenda' | 'communications' | 'support' | 'metrics' | 'service' | 'teacher-dashboard' | 'management-dashboard' | 'ai-panel' | 'cortex-office' | 'student-study' | 'guardian-progress'>(
    user.roles.includes('admin')
      ? 'cortex-office'
      : user.roles.includes('teacher')
        ? 'teacher-dashboard'
        : user.roles.some(r => ['coordinator', 'director'].includes(r))
          ? 'management-dashboard'
          : user.roles.includes('student')
            ? 'student-study'
            : user.roles.includes('guardian')
              ? 'guardian-progress'
              : user.roles.some(r => ['support', 'supervisor'].includes(r))
                ? 'support'
                : 'agenda',
  );
  const [draftActive, setDraftActive] = useState(false);
  const requestId = useRef(0);
  const shellRef = useRef<HTMLDivElement>(null);
  const isAdmin = user.roles.includes('admin');
  const isManager = !isAdmin && user.roles.some(r => r === 'coordinator' || r === 'director');
  const isTeacher = !isAdmin && !isManager && user.roles.includes('teacher');
  const canWrite = isAdmin || isTeacher;
  const hasClassAccess = isAdmin || isManager || isTeacher;
  const isStudent = !hasClassAccess && user.roles.includes('student');
  const isGuardian = !hasClassAccess && user.roles.includes('guardian');
  const academicAccess = hasClassAccess || isStudent || isGuardian;
  const canSeeOperations = isAdmin || user.roles.some(r => r === 'support' || r === 'supervisor');
  const canUseServiceDesk = isAdmin || user.roles.some(r => r === 'support' || r === 'supervisor');
  const contextOptions = hasClassAccess ? classes : students;
  const context = contextOptions.find(item => item.id === selected);
  const showSubjectInHeader = canWrite && ['cortex-office', 'ai-panel', 'teacher-dashboard'].includes(section);

  const handleError = useCallback((err: unknown) => {
    if (err instanceof ApiError && (err.status === 401 || (err.status === 403 && /sess[aã]o|entre novamente/i.test(err.message)))) {
      clearCsrfToken();
      onLogout();
      return;
    }
    setError(err instanceof Error ? err.message : 'Conexão indisponível. Tente novamente.');
  }, [onLogout]);

  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    Promise.all([api<Student[]>('/students'), api<SchoolClass[]>('/classes')]).then(([s, c]) => {
      if (!active) return;
      const availableStudents = isGuardian ? s.filter(student => student.enrollments.length > 0) : s;
      const options = hasClassAccess ? c : availableStudents;
      setStudents(availableStudents); setClasses(c);
      setSelected(previous => options.some(x => x.id === previous) ? previous : options[0]?.id || '');
    }).catch(err => { if (active) handleError(err); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user.id, refresh, hasClassAccess, isGuardian, handleError]);

  const loadSubjects = useCallback(async () => {
    if (!canWrite || !selected) {
      setSubjects([]);
      setSelectedSubjectId('');
      setNotebookSpace(null);
      return;
    }
    setSubjectsLoading(true);
    try {
      const items = await api<PortalSubject[]>(`/classes/${selected}/subjects`);
      setSubjects(items);
      setSelectedSubjectId(prev => (items.some(item => item.id === prev) ? prev : items[0]?.id || ''));
    } catch (err) {
      handleError(err);
    } finally {
      setSubjectsLoading(false);
    }
  }, [canWrite, selected, handleError]);

  useEffect(() => {
    void loadSubjects();
  }, [loadSubjects, refresh]);

  const refreshNotebookSpace = useCallback(async () => {
    if (!canWrite || !selected || !selectedSubjectId) {
      setNotebookSpace(null);
      return;
    }
    try {
      const data = await api<NotebookLmSpaceData>(`/classes/${selected}/subjects/${selectedSubjectId}/notebooklm`);
      setNotebookSpace(data);
    } catch {
      setNotebookSpace(null);
    }
  }, [canWrite, selected, selectedSubjectId]);

  useEffect(() => {
    void refreshNotebookSpace();
  }, [refreshNotebookSpace]);

  useEffect(() => {
    const current = ++requestId.current;
    setEvents([]); setError('');
    if (!selected) return;
    setLoading(true);
    api<AgendaItem[]>(`/${hasClassAccess ? 'classes' : 'students'}/${selected}/agenda`).then(items => {
      if (current === requestId.current) setEvents(items);
    }).catch(err => { if (current === requestId.current) handleError(err); }).finally(() => { if (current === requestId.current) setLoading(false); });
    return () => { requestId.current++; };
  }, [selected, refresh, hasClassAccess, handleError]);

  async function logout() {
    try {
      await endSession();
    } catch {
      clearCsrfToken();
    } finally {
      onLogout();
    }
  }

  async function createEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      const startsAt = new Date(String(data.get('startsAt'))).toISOString();
      const endsAt = new Date(String(data.get('endsAt'))).toISOString();
      await api(`/classes/${selected}/agenda`, { method: 'POST', body: JSON.stringify({ title: data.get('title'), description: data.get('description'), location: data.get('location'), startsAt, endsAt }) });
      form.reset(); setNotice('Compromisso salvo. Os estudantes e responsáveis vinculados já podem consultá-lo.'); setRefresh(value => value + 1);
    } catch (err) { handleError(err); } finally { setSaving(false); }
  }

  function toggleFocusMode() {
    const next = !focusMode;
    setFocusMode(next);
    if (next && !document.fullscreenElement) {
      void shellRef.current?.requestFullscreen?.().catch(() => {});
    } else if (!next && document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
  }

  const activeSubject = subjects.find(item => item.id === selectedSubjectId);
  const headerChunkCount = notebookSpace?.ragChunkCount ?? activeSubject?.ragChunkCount ?? 0;
  const headerNbUnreachable = notebookSpace?.availability?.state === 'unreachable';
  const isWideStage = section === 'cortex-office' || section === 'student-study' || focusMode;
  const isOfficeCockpit = section === 'cortex-office';
  const navItems: { id: typeof section; label: string; icon: string; extraClass?: string }[] = [
    ...(isStudent ? [{ id: 'student-study' as const, label: 'Estudar com IA', icon: '✦' }] : []),
    ...(isGuardian ? [{ id: 'guardian-progress' as const, label: 'Acompanhamento Pedagógico', icon: '◈' }] : []),
    ...(academicAccess ? [
      { id: 'agenda' as const, label: 'Agenda', icon: '◷' },
      { id: 'communications' as const, label: 'Comunicados', icon: '✉' },
    ] : []),
    ...(canWrite ? [{ id: 'teacher-dashboard' as const, label: 'Painel docente', icon: '▤' }] : []),
    ...((isManager || isAdmin) ? [{ id: 'management-dashboard' as const, label: 'Gestão pedagógica', icon: '◎' }] : []),
    ...(canWrite ? [{ id: 'ai-panel' as const, label: 'Acervo e IA', icon: '❖' }] : []),
    ...(isAdmin ? [{ id: 'cortex-office' as const, label: 'Escritório IA', icon: '⬡', extraClass: 'connected-nav__office-tab' }] : []),
    { id: 'support' as const, label: 'Atendimento', icon: '◇' },
    ...(canSeeOperations ? [{ id: 'metrics' as const, label: 'Indicadores operacionais', icon: '▥' }] : []),
    ...(canUseServiceDesk ? [{ id: 'service' as const, label: 'Secretaria e equipes', icon: '☰' }] : []),
  ];
  const hasMobileOverflow = navItems.length > 4;
  const mobilePrimaryItems = hasMobileOverflow ? navItems.slice(0, 3) : navItems;
  const mobileDrawerItems = hasMobileOverflow ? navItems.slice(3) : [];
  function selectSection(next: typeof section) {
    setSection(next);
    setMobileMenuOpen(false);
  }

  return <div ref={shellRef} className={`connected-shell${focusMode ? ' connected-shell--focus' : ''}${isOfficeCockpit ? ' connected-shell--office-cockpit' : ''}`}>
    <header className="connected-header">
      <div className="connected-header__brand">
        <CortexBrandMark variant="compact" theme="dark" />
        <div className="connected-header__user">
          <span className="connected-role-badge">{user.roles.map(role => roleLabels[role]).join(' · ')}</span>
          <strong>Olá, {user.name}</strong>
        </div>
      </div>

      <div className="connected-header__actions">
        {['agenda', 'communications', 'teacher-dashboard', 'management-dashboard', 'ai-panel', 'cortex-office', 'guardian-progress'].includes(section) && contextOptions.length > 0 && (
          <div className="connected-context-unified" aria-label="Contexto acadêmico unificado">
            <label className="connected-context-unified__label" htmlFor="real-context">{hasClassAccess ? 'Turma' : 'Estudante'}</label>
            <select id="real-context" disabled={draftActive} value={selected} onChange={event => { setSelected(event.target.value); setNotice(''); }}>
              {contextOptions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>

            {showSubjectInHeader && (
              <>
                <span className="connected-context-unified__sep" aria-hidden="true">·</span>
                <label className="connected-context-unified__label" htmlFor="portal-subject-context">Disciplina</label>
                <select
                  id="portal-subject-context"
                  disabled={draftActive || subjectsLoading || !subjects.length}
                  value={selectedSubjectId}
                  onChange={event => setSelectedSubjectId(event.target.value)}
                >
                  <option value="">{subjectsLoading ? 'Carregando…' : 'Sem disciplina'}</option>
                  {subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
                </select>
                {selectedSubjectId && (
                  <span
                    className={`connected-context-unified__pill${headerNbUnreachable ? ' connected-context-unified__pill--attention' : headerChunkCount > 0 ? ' connected-context-unified__pill--ready' : ''}`}
                    title={notebookSpace?.status || 'Estado das fontes indexadas'}
                  >
                    <span aria-hidden="true">{headerNbUnreachable ? '◐' : '●'}</span>
                    {headerChunkCount} {headerChunkCount === 1 ? 'fonte' : 'fontes'}
                  </span>
                )}
              </>
            )}
          </div>
        )}

        {isAdmin && section !== 'cortex-office' && (
          <button
            type="button"
            className="button connected-nav__office-cta"
            disabled={draftActive}
            onClick={() => setSection('cortex-office')}
          >
            Escritório IA ↗
          </button>
        )}

        <button
          type="button"
          className={`button connected-nav__focus-btn${focusMode ? ' connected-nav__focus-btn--active' : ''}`}
          aria-pressed={focusMode}
          onClick={toggleFocusMode}
        >
          {focusMode ? 'Sair do Foco' : 'Tela Cheia'}
        </button>

        {onViewPublicSite && (
          <button
            type="button"
            className="button button--secondary connected-public-btn"
            disabled={draftActive}
            onClick={onViewPublicSite}
          >
            Site público
          </button>
        )}

        <button className="button button--secondary connected-logout-btn" disabled={draftActive} onClick={logout}>Sair</button>
      </div>
    </header>

    <main className={`connected-main${isWideStage ? ' connected-main--wide' : ''}${isOfficeCockpit ? ' connected-main--office' : ''}`}>
      <div className="connected-nav-wrap">
        <nav className="connected-nav" aria-label="Serviços do portal">
          {navItems.map(item => (
            <button
              key={item.id}
              type="button"
              className={`button button--secondary${item.extraClass ? ` ${item.extraClass}` : ''}`}
              disabled={draftActive}
              aria-current={section === item.id ? 'page' : undefined}
              onClick={() => selectSection(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <p className="connected-note">{academicAccess ? 'Rotina acadêmica e agentes pedagógicos em um só painel.' : 'Atendimento institucional conectado.'}</p>
      </div>

      {draftActive && <p role="status">Conclua ou descarte o rascunho antes de navegar ou sair da conta.</p>}
      {user.roles.includes('support') && <Availability onExpired={onLogout} />}
      {section === 'student-study' && isStudent && <StudentStudyView />}
      {section === 'guardian-progress' && isGuardian && selected && <GuardianProgressView key={selected} studentId={selected} studentName={context?.name || ''} onSessionExpired={onLogout} />}
      {section === 'guardian-progress' && isGuardian && !selected && <p role="status">{loading ? 'Carregando dependentes…' : error || 'Nenhum dependente com vínculo acadêmico ativo disponível.'}</p>}
      {section === 'service' && canUseServiceDesk && <ServiceDesk user={user} onDraftChange={setDraftActive} onExpired={onLogout} />}
      {section === 'metrics' && canSeeOperations && <Operations onExpired={onLogout} />}
      {section === 'support' && <Tickets user={user} onSessionExpired={onLogout} onDraftChange={setDraftActive} />}
      {section === 'teacher-dashboard' && canWrite && selected && <TeacherDashboard key={selected} classId={selected} className={context?.name || ''} onSessionExpired={onLogout} />}
      {section === 'teacher-dashboard' && !selected && <p role="status">{loading ? 'Carregando turmas…' : error || 'Nenhuma turma disponível para esta conta.'}</p>}
      {section === 'management-dashboard' && (isManager || isAdmin) && selected && <PedagogicalManagementDashboard key={selected} classId={selected} className={context?.name || ''} onSessionExpired={onLogout} />}
      {section === 'management-dashboard' && (isManager || isAdmin) && !selected && <p role="status">{loading ? 'Carregando turmas…' : error || 'Nenhuma turma disponível para esta conta.'}</p>}
      {section === 'ai-panel' && canWrite && selected && (
        <AiPanel
          key={selected}
          classId={selected}
          className={context?.name || ''}
          subjects={subjects}
          selectedSubjectId={selectedSubjectId}
          onSelectSubject={setSelectedSubjectId}
          notebookSpace={notebookSpace}
          onRefreshNotebookSpace={refreshNotebookSpace}
          onOpenOfficeWithPrompt={(subjId, prompt) => {
            setSelectedSubjectId(subjId);
            setQueuedOfficePrompt({ key: `${Date.now()}`, subjectId: subjId, prompt });
            setSection('cortex-office');
          }}
          onSessionExpired={onLogout}
        />
      )}
      {section === 'ai-panel' && !selected && <p role="status">{loading ? 'Carregando turmas…' : 'Nenhuma turma disponível para esta conta.'}</p>}
      {section === 'cortex-office' && isAdmin && selected && (
        <CortexOffice
          key={selected}
          classId={selected}
          className={context?.name || ''}
          subjects={subjects}
          subjectsLoading={subjectsLoading}
          selectedSubjectId={selectedSubjectId}
          onSelectSubject={setSelectedSubjectId}
          notebookSpace={notebookSpace}
          onRefreshNotebookSpace={refreshNotebookSpace}
          queuedPrompt={queuedOfficePrompt}
          onConsumeQueuedPrompt={() => setQueuedOfficePrompt(null)}
          focusMode={focusMode}
          onToggleFocus={toggleFocusMode}
          onSessionExpired={onLogout}
        />
      )}
      {section === 'cortex-office' && isAdmin && !selected && <p role="status">{loading ? 'Carregando turmas…' : 'Nenhuma turma disponível para esta conta.'}</p>}
      {section === 'communications' && selected && <Communications key={selected} contextId={selected} contextName={context?.name || ''} canWrite={canWrite} onSessionExpired={onLogout} onDraftChange={setDraftActive} />}
      {section === 'communications' && !selected && <p role="status">{loading ? 'Carregando vínculos…' : error || 'Nenhum vínculo acadêmico disponível para esta conta.'}</p>}
      {section === 'agenda' && <section className="connected-card" aria-labelledby="agenda-title">
        <div className="connected-heading"><h2 id="agenda-title">Agenda</h2><button className="button button--secondary" onClick={() => setRefresh(value => value + 1)} disabled={loading}>Atualizar agenda</button></div>
        {error && <p className="field__error" role="alert">{error}</p>}
        {notice && <p className="confirmation" role="status">{notice}</p>}
        {loading ? <p role="status">Carregando agenda…</p> : !selected ? <p>Nenhum vínculo acadêmico disponível para esta conta. O atendimento de suporte será integrado na próxima etapa.</p> : events.length === 0 && !error ? <p>Nenhum compromisso cadastrado para este contexto.</p> : <div className="connected-events">{events.map(item => <article key={item.id}><p className="eyebrow">{new Date(item.startsAt).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}</p><h3>{item.title}</h3><p>{item.description}</p><p><time dateTime={item.startsAt}>{new Date(item.startsAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time> – <time dateTime={item.endsAt}>{new Date(item.endsAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time> · {item.location}</p></article>)}</div>}
      </section>}
      {section === 'agenda' && canWrite && selected && <section className="connected-card"><h2>Novo compromisso</h2><p>Será publicado apenas na turma selecionada.</p><form className="form" onSubmit={createEvent}>
        <div className="field"><label htmlFor="event-title">Título</label><input id="event-title" name="title" required minLength={3} maxLength={120} /></div>
        <div className="field"><label htmlFor="event-description">Descrição</label><textarea id="event-description" name="description" maxLength={1500} /></div>
        <div className="field"><label htmlFor="event-location">Local</label><input id="event-location" name="location" required maxLength={120} /></div>
        <div className="connected-dates"><div className="field"><label htmlFor="event-start">Início</label><input id="event-start" name="startsAt" type="datetime-local" required /></div><div className="field"><label htmlFor="event-end">Término</label><input id="event-end" name="endsAt" type="datetime-local" required /></div></div>
        <button className="button button--primary" type="submit" disabled={saving || loading}>{saving ? 'Salvando…' : 'Publicar compromisso'}</button>
      </form></section>}
    </main>
    {mobileMenuOpen && hasMobileOverflow && (
      <div className="connected-mobile-drawer" role="dialog" aria-label="Mais seções do portal">
        <div className="connected-mobile-drawer__head">
          <span>Navegação rápida</span>
          <button type="button" onClick={() => setMobileMenuOpen(false)} aria-label="Fechar menu">✕</button>
        </div>
        <div className="connected-mobile-drawer__grid">
          {mobileDrawerItems.map(item => (
            <button
              key={item.id}
              type="button"
              disabled={draftActive}
              aria-current={section === item.id ? 'page' : undefined}
              onClick={() => selectSection(item.id)}
            >
              <span aria-hidden="true">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>
    )}
    <nav className="connected-mobile-nav" aria-label="Navegação móvel do portal">
      {mobilePrimaryItems.map(item => (
        <button
          key={item.id}
          type="button"
          className="connected-mobile-nav__btn"
          disabled={draftActive}
          aria-current={section === item.id ? 'page' : undefined}
          onClick={() => selectSection(item.id)}
        >
          <span className="connected-mobile-nav__icon" aria-hidden="true">{item.icon}</span>
          <span className="connected-mobile-nav__label">{item.label}</span>
        </button>
      ))}
      {hasMobileOverflow && (
        <button
          type="button"
          className={`connected-mobile-nav__btn${mobileDrawerItems.some(item => item.id === section) ? ' connected-mobile-nav__btn--active' : ''}`}
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen(open => !open)}
        >
          <span className="connected-mobile-nav__icon" aria-hidden="true">☰</span>
          <span className="connected-mobile-nav__label">Menu</span>
        </button>
      )}
    </nav>
  </div>;
}
