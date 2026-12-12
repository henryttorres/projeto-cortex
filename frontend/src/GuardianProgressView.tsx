import { useEffect, useMemo, useState } from 'react';
import { ApiError, api, clearCsrfToken } from './api';

type GuardianFeedbackItem = {
  id: string;
  subjectName: string;
  createdAt: string;
  topic: string;
  progressStatus: 'evolucao' | 'ponto_de_atencao';
  structuredSummary: string;
  guidance: string;
  numericGrade?: number | null;
  gradeNotice?: string;
};

export default function GuardianProgressView({ studentId, studentName, onSessionExpired }: {
  studentId: string;
  studentName: string;
  onSessionExpired: () => void;
}) {
  const [feedback, setFeedback] = useState<GuardianFeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setFeedback([]);
    setLoading(true);
    setError('');
    api<GuardianFeedbackItem[]>(`/guardian/students/${encodeURIComponent(studentId)}/feedback`)
      .then(items => { if (active) setFeedback(items); })
      .catch(err => {
        if (!active) return;
        if (err instanceof ApiError && (err.status === 401 || (err.status === 403 && /sess[aã]o|entre novamente/i.test(err.message)))) {
          clearCsrfToken();
          onSessionExpired();
          return;
        }
        setError(err instanceof Error ? err.message : 'Não foi possível carregar o acompanhamento pedagógico.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [studentId, onSessionExpired]);

  const bySubject = useMemo(() => {
    const groups = new Map<string, GuardianFeedbackItem[]>();
    for (const item of feedback) {
      groups.set(item.subjectName, [...(groups.get(item.subjectName) || []), item]);
    }
    return [...groups.entries()];
  }, [feedback]);

  const anyNumericGrade = useMemo(
    () => feedback.some(item => typeof item.numericGrade === 'number' && Number.isFinite(item.numericGrade)),
    [feedback],
  );

  return <section className="guardian-progress" aria-labelledby="guardian-progress-title">
    <header className="guardian-progress__header">
      <div>
        <p className="eyebrow">Acompanhamento aprovado pela coordenação</p>
        <h2 id="guardian-progress-title">Acompanhamento Pedagógico</h2>
        <p>
          Resumo simples das atividades de {studentName} liberadas pela escola. Conversas privadas não são exibidas.{' '}
          <strong>
            {anyNumericGrade
              ? 'Confira abaixo as notas numéricas liberadas por atividade.'
              : `Nenhuma nota numérica foi liberada para ${studentName || 'este dependente'} até o momento.`}
          </strong>
        </p>
      </div>
    </header>
    {error && <p className="field__error" role="alert">{error}</p>}
    {loading ? <p role="status">Carregando registros liberados…</p>
      : error ? null
        : feedback.length === 0
          ? <p className="guardian-progress__empty">Ainda não há relatórios pedagógicos nem notas numéricas liberadas para este dependente.</p>
          : <div className="guardian-progress__subjects">{bySubject.map(([subjectName, items]) => (
            <section className="guardian-progress__subject" key={subjectName} aria-label={`Disciplina ${subjectName}`}>
              <h3>{subjectName}</h3>
              <div className="guardian-progress__records">{items.map(item => {
                const hasGrade = typeof item.numericGrade === 'number' && Number.isFinite(item.numericGrade);
                const gradeLabel = hasGrade
                  ? `Nota liberada: ${item.numericGrade!.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`
                  : (item.gradeNotice || 'Nenhuma nota numérica foi liberada para esta atividade.');
                return (
                  <article className={`guardian-progress__record guardian-progress__record--${item.progressStatus}`} key={item.id}>
                    <div className="guardian-progress__record-head">
                      <strong>{item.topic}</strong>
                      <span>{item.progressStatus === 'evolucao' ? 'Evolução' : 'Ponto de atenção'}</span>
                    </div>
                    <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}</time>
                    <p>{item.structuredSummary}</p>
                    <p className="guardian-progress__grade" data-has-numeric-grade={hasGrade ? 'true' : 'false'}>
                      <strong>Avaliação numérica:</strong> {gradeLabel}
                    </p>
                    <div className="guardian-progress__guidance">
                      <strong>Como apoiar em casa</strong>
                      <p>{item.guidance}</p>
                    </div>
                  </article>
                );
              })}</div>
            </section>
          ))}</div>}
  </section>;
}
