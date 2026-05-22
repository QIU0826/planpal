import { useState, useCallback } from 'react';
import { AppStep, PlanIntent, PlanResult, ExecutedStep } from '../types';

interface PlanState {
  step: AppStep;
  sessionId: string | null;
  intent: PlanIntent | null;
  plan: PlanResult | null;
  selectedVariantId: string | null;
  executedSteps: ExecutedStep[];
  executionSummary: any | null;
  loading: boolean;
  error: string | null;
}

export function usePlanState() {
  const [state, setState] = useState<PlanState>({
    step: 'input',
    sessionId: null,
    intent: null,
    plan: null,
    selectedVariantId: null,
    executedSteps: [],
    executionSummary: null,
    loading: false,
    error: null,
  });

  const startPlan = useCallback((sessionId: string) => {
    setState((s) => ({ ...s, sessionId, step: 'planning', loading: true, error: null }));
  }, []);

  const setIntent = useCallback((intent: PlanIntent) => {
    setState((s) => ({ ...s, intent }));
  }, []);

  const setPlan = useCallback((plan: PlanResult) => {
    setState((s) => ({
      ...s,
      plan,
      step: 'result',
      loading: false,
      selectedVariantId: plan.alternatives[plan.recommended_index]?.id || null,
    }));
  }, []);

  const selectVariant = useCallback((variantId: string) => {
    setState((s) => ({ ...s, selectedVariantId: variantId }));
  }, []);

  const startExecution = useCallback(() => {
    setState((s) => ({ ...s, step: 'execute', loading: true }));
  }, []);

  const setExecutionComplete = useCallback((steps: ExecutedStep[], summary: any) => {
    setState((s) => ({
      ...s,
      executedSteps: steps,
      executionSummary: summary,
      step: 'share',
      loading: false,
    }));
  }, []);

  const setError = useCallback((error: string) => {
    setState((s) => ({ ...s, error, loading: false }));
  }, []);

  const reset = useCallback(() => {
    setState({
      step: 'input',
      sessionId: null,
      intent: null,
      plan: null,
      selectedVariantId: null,
      executedSteps: [],
      executionSummary: null,
      loading: false,
      error: null,
    });
  }, []);

  const goToStep = useCallback((step: AppStep) => {
    setState((s) => ({ ...s, step }));
  }, []);

  return {
    ...state,
    startPlan,
    setIntent,
    setPlan,
    selectVariant,
    startExecution,
    setExecutionComplete,
    setError,
    reset,
    goToStep,
  };
}
