import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from './api';
import { StudentStudyInsightsPanel } from './CortexOffice';
import PedagogicalActionPlans from './PedagogicalActionPlans';

type Subject = { id: string; name: string };
type PedagogicalSummary = {
  recordCount: number;
  mainTopics: { topic: string; count: number }[];
  topDifficulties: { topic: string; signalType: string; count: number }[];
};

export default function PedagogicalManagementDashboard({
  classId,
  className,
  onSessionExpired,
}: {
  classId: string;
  className: string;
  onSessionExpired: () => void;
}) {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [summary, setSummary] = useState<PedagogicalSummary | null>(null);
  const [loadingSubjects, setLoadingSubjects] = useState(true);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [error, setError] = useState('');

  const handleError = useCallback((err: unknown) => {
    if (err instanceof ApiError && err.status === 401) {
      onSessionExpired();
      return;
    }
    setError(err instanceof Error ? err.message : 'Não foi possível carregar os indicadores pedagógicos.');
  }, [onSessionExpired]);

  useEffect(() => {
    let active = true;
    setLoadingSubjects(true);
    setError('');
    api<Subject[]>(`/classes/${classId}/subjects`)
      .then(items => {
        if (!active) return;
        setSubjects(items);
        setSelectedSubjectId(current => items.some(item => item.id === current) ? current : items[0]?.id || '');
      })
      .catch(err => { if (active) handleError(err); })
      .finally(() => { if (active) setLoadingSubjects(false); });
    return () => { active = false; };
  }, [classId, handleError]);

  useEffect(() => {
    let active = true;
    if (!selectedSubjectId) {
      setSummary(null);
      setLoadingSummary(false);
      return () => { active = false; };
    }
    setLoadingSummary(true);
    setError('');
    api<PedagogicalSummary>(`/subjects/${selectedSubjectId}/pedagogical-summary`)
      .then(value => { if (active) setSummary(value); })
      .catch(err => { if (active) handleError(err); })
      .finally(() => { if (active) setLoadingSummary(false); });
    return () => { active = false; };
  }, [selectedSubjectId, handleError]);

  return <section className="teacher-dashboard management-dashboard" aria-labelledby="management-dashboard-title">
    <header className="teacher-dashboard__header">
      <div><p className="eyebrow">Gestão pedagógica</p><h2 id="management-dashboard-title">{className}</h2></div>
      {subjects.length > 0 && <div className="field management-dashboard__subject">
        <label htmlFor="management-subject">Disciplina</label>
        <select id="management-subject" value={selectedSubjectId} onChange={event => setSelectedSubjectId(event.target.value)}>
          {subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
        </select>
      </div>}
    </header>
    {error && <p className="field__error" role="alert">{error}</p>}
    <section className="teacher-card" aria-labelledby="school-indicators-title">
      <h3 id="school-indicators-title">Indicadores de aprendizagem</h3>
      <p className="teacher-note">Consolidados dos registros estruturados; sem transcrições brutas.</p>
      {loadingSubjects || loadingSummary ? <p role="status">Consolidando os indicadores…</p>
        : !summary || summary.recordCount === 0
          ? <p>Ainda não há registros pedagógicos para esta disciplina.</p>
          : <div className="teacher-metrics">
            <article><span>Registros estruturados</span><strong>{summary.recordCount}</strong></article>
            <article><span>Temas acompanhados</span><strong>{summary.mainTopics.length}</strong></article>
            <article><span>Dificuldades recorrentes</span><strong>{summary.topDifficulties.length}</strong></article>
          </div>}
    </section>
    {subjects.length > 0 && selectedSubjectId
      ? <StudentStudyInsightsPanel classId={classId} subjectId={selectedSubjectId} onSessionExpired={onSessionExpired} canAudit={false} />
      : <section className="teacher-card"><h3>Sala 03 · Customer</h3><p>Nenhuma disciplina cadastrada para esta turma.</p></section>}
    <PedagogicalActionPlans classId={classId} subjects={subjects} onSessionExpired={onSessionExpired} />
  </section>;
}
