import { useState, useCallback, useEffect, useRef } from 'react';
import { usePlanState } from './hooks/usePlanState';
import { useSSE } from './hooks/useSSE';
import InputPage from './components/InputPage';
import ConfirmPage from './components/ConfirmPage';
import PlanningPage from './components/PlanningPage';
import ResultPage from './components/ResultPage';
import ExecutionPage from './components/ExecutionPage';
import SharePage from './components/SharePage';
import SharePreviewPage from './components/SharePreviewPage';

export default function App() {
  const plan = usePlanState();
  const [sseLog, setSseLog] = useState<{ type: string; data: any; ts: number }[]>([]);
  const [intentReceived, setIntentReceived] = useState(false);
  const [planReceived, setPlanReceived] = useState(false);
  const popStateNavRef = useRef(false); // prevents auto-transition loops on browser back

  const handleSSE = useCallback((event: string, data: any) => {
    setSseLog((prev) => [...prev.slice(-50), { type: event, data, ts: Date.now() }]);

    switch (event) {
      case 'intent_parsed':
        plan.setIntent(data.intent);
        setIntentReceived(true);
        break;
      case 'plan_ready':
        plan.setPlan(data);
        setPlanReceived(true);
        break;
      case 'execution_complete':
        plan.setExecutionComplete(data.executed_steps, data.summary);
        break;
      case 'done':
        if (data.result) {
          plan.setExecutionComplete(data.result.executed_steps, data.result.summary);
        }
        break;
      case 'error':
        plan.setError(data.message || '未知错误');
        break;
    }
  }, [plan]);

  useSSE(plan.sessionId, handleSSE);

  // Browser back/forward support
  // Only push history for stable pages (input, confirm, result, share) — not internal transitions
  useEffect(() => {
    const stableSteps = ['input', 'confirm', 'result', 'share'];
    if (!stableSteps.includes(plan.step)) return;

    const titles: Record<string, string> = { input: 'PlanPal - 首页', confirm: '确认需求', result: '方案', share: '完成' };
    if (window.history.state?.step !== plan.step) {
      window.history.pushState({ step: plan.step }, titles[plan.step] || plan.step, '');
    }

    const onPopState = (e: PopStateEvent) => {
      if (e.state?.step) {
        popStateNavRef.current = true;
        plan.goToStep(e.state.step);
        // Reset the flag after a tick so subsequent render skips auto-transitions
        setTimeout(() => { popStateNavRef.current = false; }, 100);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [plan.step]);

  // Phase 1: Custom input → parse intent → show ConfirmPage
  const handleStartCustom = useCallback(async (input: string) => {
    setIntentReceived(false);
    setPlanReceived(false);
    plan.goToStep('planning');
    try {
      const res = await fetch('/api/plan/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input }),
      });
      const { session_id } = await res.json();
      plan.startPlan(session_id);
      // Wait for intent_parsed SSE → then show ConfirmPage
    } catch (err: any) {
      plan.setError(err.message);
    }
  }, [plan]);

  // Auto-transitions: skip when navigating via browser back/forward to prevent loop
  if (!popStateNavRef.current) {
    if (plan.step === 'planning' && intentReceived && !plan.plan && !plan.intent) {
      // Still waiting
    } else if (plan.step === 'planning' && plan.intent && !planReceived) {
      plan.goToStep('confirm');
    } else if (plan.step === 'planning' && plan.plan) {
      plan.goToStep('result');
    }
  }

  // Phase 2: User confirmed intent + tags → continue to planning
  const handleConfirmIntent = useCallback(async (selectedTags?: string[], customTags?: string[]) => {
    if (!plan.sessionId) return;
    setPlanReceived(false);
    plan.goToStep('planning');
    try {
      await fetch(`/api/plan/confirm-intent/${plan.sessionId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selected_tags: selectedTags || [], custom_tags: customTags || [] }),
      });
      // Wait for plan_ready SSE
    } catch (err: any) {
      plan.setError(err.message);
    }
  }, [plan.sessionId]);

  const handleSkipConfirm = useCallback(() => {
    handleConfirmIntent([], []);
  }, [handleConfirmIntent]);

  // Demo mode: auto flow (no confirm page needed)
  const handleStartDemo = useCallback(async (scenario: 'family' | 'friends') => {
    setIntentReceived(false);
    setPlanReceived(false);
    plan.goToStep('planning');
    try {
      const res = await fetch('/api/plan/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: '', demo_mode: true, demo_scenario: scenario }),
      });
      const { session_id } = await res.json();
      plan.startPlan(session_id);
    } catch (err: any) {
      plan.setError(err.message);
    }
  }, [plan]);

  const handleConfirm = useCallback(async (variantId?: string) => {
    if (!plan.sessionId) return;
    plan.startExecution();
    try {
      const res = await fetch(`/api/plan/confirm/${plan.sessionId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ variant_id: variantId || plan.selectedVariantId }),
      });
      const result = await res.json();
      plan.setExecutionComplete(result.executed_steps, result.summary);
    } catch (err: any) {
      plan.setError(err.message);
    }
  }, [plan]);

  const handleAdjust = useCallback(async (adjustment: string) => {
    if (!plan.sessionId) return;
    try {
      const res = await fetch(`/api/plan/adjust/${plan.sessionId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adjustment }),
      });
      const newPlan = await res.json();
      plan.setPlan(newPlan);
    } catch (err: any) {
      plan.setError(err.message);
    }
  }, [plan]);

  // Share preview route — no session needed
  if (window.location.pathname.startsWith('/share/')) {
    return <SharePreviewPage />;
  }

  if (plan.error) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="bg-red-50 border border-red-200 rounded-2xl p-8 max-w-md text-center">
          <p className="text-red-700 text-lg font-medium mb-4">出错了</p>
          <p className="text-red-600 text-sm mb-4">{plan.error}</p>
          <button onClick={plan.reset} className="px-6 py-2 bg-brand-500 text-white rounded-full font-medium">
            重新开始
          </button>
        </div>
      </div>
    );
  }

  switch (plan.step) {
    case 'input':
      return <InputPage onStartDemo={handleStartDemo} onStartCustom={handleStartCustom} />;
    case 'confirm':
      return (
        <ConfirmPage
          intent={plan.intent}
          onConfirm={handleConfirmIntent}
          onSkip={handleSkipConfirm}
        />
      );
    case 'planning':
      return <PlanningPage sseLog={sseLog} />;
    case 'result':
      return (
        <ResultPage
          plan={plan.plan!}
          selectedVariantId={plan.selectedVariantId}
          partySize={plan.intent?.personas?.length || 2}
          onSelectVariant={plan.selectVariant}
          onConfirm={handleConfirm}
          onAdjust={handleAdjust}
          onSaveLater={() => {
            // Save plan to localStorage for later retrieval
            if (plan.plan && plan.sessionId) {
              localStorage.setItem('planpal_draft', JSON.stringify({
                sessionId: plan.sessionId,
                plan: plan.plan,
                savedAt: new Date().toISOString(),
              }));
            }
          }}
        />
      );
    case 'execute':
      return <ExecutionPage sseLog={sseLog} />;
    case 'share':
      return (
        <SharePage
          sessionId={plan.sessionId || undefined}
          executedSteps={plan.executedSteps}
          summary={plan.executionSummary}
          weather={plan.plan?.weather}
          onReset={plan.reset}
        />
      );
    default:
      return <InputPage onStartDemo={handleStartDemo} onStartCustom={handleStartCustom} />;
  }
}
