import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, api } from './api';

type Subject = { id: string; name: string };
type ActionPlan = {
  id: string;
  title: string;
  objective: string;
  actions: string;
  responsible: string;
  dueDate: string;
  status: 'aberto' | 'em_andamento' | 'concluido';
  subject: Subject;
};

const statusLabels: Record<ActionPlan['status'], string> = {
  aberto: 'Aberto',
  em_andamento: 'Em andamento',
  concluido: 'Concluído',
};

export default function PedagogicalActionPlans({
  classId,
  subjects,
  onSessionExpired,
}: {
  classId: string;
  subjects: Subject[];
  onSessionExpired: () => void;
}) {
  const [plans, setPlans] = useState<ActionPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);

  const handleError = useCallback((err: unknown) => {
    if (err instanceof ApiError && err.status === 401) {
      onSessionExpired();
      return;
    }
    setError(err instanceof Error ? err.message : 'Não foi possível carregar os planos de ação.');
  }, [onSessionExpired]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api<ActionPlan[]>(`/classes/${classId}/pedagogical-action-plans`)
      .then(items => { if (active) setPlans(items); })
      .catch(err => { if (active) handleError(err); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [classId, refresh, handleError]);

  async function createPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await api(`/classes/${classId}/pedagogical-action-plans`, {
        method: 'POST',
        body: JSON.stringify(values),
      });
      form.reset();
      setNotice('Plano de ação pedagógico registrado.');
      setRefresh(value => value + 1);
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus(plan: ActionPlan, status: ActionPlan['status']) {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const updated = await api<ActionPlan>(`/classes/${classId}/pedagogical-action-plans/${plan.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setPlans(current => current.map(item => item.id === plan.id ? updated : item));
      setNotice('Status do plano atualizado.');
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  }

  return <section className="teacher-card action-plans" aria-labelledby="action-plans-title">
    <h3 id="action-plans-title">Planos de Ação Pedagógicos</h3>
    <p className="teacher-note">Ações acompanháveis vinculadas à turma e à disciplina.</p>
    {error && <p className="field__error" role="alert">{error}</p>}
    {notice && <p className="confirmation" role="status">{notice}</p>}
    <form className="teacher-form" onSubmit={event => void createPlan(event)}>
      <div className="field">
        <label htmlFor={`action-plan-subject-${classId}`}>Disciplina</label>
        <select id={`action-plan-subject-${classId}`} name="subjectId" required defaultValue="">
          <option value="">Selecione uma disciplina</option>
          {subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
        </select>
      </div>
      <div className="field"><label htmlFor={`action-plan-title-${classId}`}>Título</label><input id={`action-plan-title-${classId}`} name="title" required minLength={3} maxLength={160} /></div>
      <div className="field"><label htmlFor={`action-plan-objective-${classId}`}>Objetivo</label><textarea id={`action-plan-objective-${classId}`} name="objective" required minLength={3} maxLength={2000} /></div>
      <div className="field"><label htmlFor={`action-plan-actions-${classId}`}>Ações práticas</label><textarea id={`action-plan-actions-${classId}`} name="actions" required minLength={3} maxLength={8000} /></div>
      <div className="teacher-form--inline">
        <div className="field"><label htmlFor={`action-plan-responsible-${classId}`}>Responsável</label><input id={`action-plan-responsible-${classId}`} name="responsible" required minLength={2} maxLength={160} /></div>
        <div className="field"><label htmlFor={`action-plan-due-date-${classId}`}>Prazo</label><input id={`action-plan-due-date-${classId}`} name="dueDate" type="date" required /></div>
      </div>
      <button className="button button--primary" disabled={saving || !subjects.length}>{saving ? 'Salvando…' : 'Criar plano de ação'}</button>
    </form>
    <div className="action-plans__list">
      <h4>Acompanhamento</h4>
      {loading ? <p role="status">Carregando planos…</p>
        : plans.length === 0 ? <p>Nenhum plano de ação registrado para esta turma.</p>
          : plans.map(plan => <article key={plan.id}>
            <header><div><p className="eyebrow">{plan.subject.name} · Prazo {plan.dueDate.slice(0, 10)}</p><h4>{plan.title}</h4></div>
              <label className="action-plans__status" htmlFor={`action-plan-status-${plan.id}`}>Status
                <select id={`action-plan-status-${plan.id}`} value={plan.status} disabled={saving} onChange={event => void updateStatus(plan, event.target.value as ActionPlan['status'])}>
                  {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            </header>
            <p><strong>Objetivo:</strong> {plan.objective}</p>
            <p><strong>Ações:</strong> {plan.actions}</p>
            <p><strong>Responsável:</strong> {plan.responsible}</p>
          </article>)}
    </div>
  </section>;
}
