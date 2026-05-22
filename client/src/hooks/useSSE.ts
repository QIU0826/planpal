import { useEffect, useRef, useCallback } from 'react';

type SSEHandler = (event: string, data: any) => void;

export function useSSE(sessionId: string | null, onEvent: SSEHandler) {
  const sourceRef = useRef<EventSource | null>(null);
  const onEventRef = useRef<SSEHandler>(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!sessionId) return;

    const es = new EventSource(`/api/plan/stream/${sessionId}`);
    sourceRef.current = es;

    es.onmessage = (msg: MessageEvent) => {
      try {
        const data = JSON.parse(msg.data);
        onEventRef.current('message', data);
      } catch {
        // Ignore parse errors for keepalive
      }
    };

    // Listen for named events
    const events = ['session_start', 'step_change', 'intent_parsed', 'search_start', 'search_result',
      'availability_result', 'phase_decided', 'route_calculated', 'weather_result', 'weather_alert',
      'fallback_triggered', 'plan_ready', 'execution_start', 'execution_progress', 'reservation_success',
      'reservation_failed', 'reservation_replaced', 'execution_complete', 'done', 'error'];

    events.forEach((evt) => {
      es.addEventListener(evt, (e: any) => {
        try { onEventRef.current(evt, JSON.parse(e.data)); } catch {}
      });
    });

    es.onerror = () => {
      // Auto-reconnect happens automatically
    };

    return () => {
      es.close();
      sourceRef.current = null;
    };
  }, [sessionId]);

  const close = useCallback(() => {
    sourceRef.current?.close();
    sourceRef.current = null;
  }, []);

  return { close };
}
