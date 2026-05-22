import { EventEmitter } from 'events';

interface ConfirmationRequest {
  message: string;
  options: { id: string; label: string; summary: object }[];
  default_option_id: string;
  timeout_seconds: number;
}

interface ConfirmationResponse {
  selected_option_id: string;
  user_overrides?: object;
  confirmed: boolean;
}

const pendingConfirmations = new Map<string, { resolve: (v: ConfirmationResponse) => void; timer: NodeJS.Timeout }>();
export const confBus = new EventEmitter();

export async function waitForConfirmation(
  sessionId: string,
  request: ConfirmationRequest
): Promise<ConfirmationResponse> {
  confBus.emit('confirm_required', { sessionId, request });

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingConfirmations.delete(sessionId);
      resolve({ selected_option_id: request.default_option_id, confirmed: true });
    }, request.timeout_seconds * 1000);

    pendingConfirmations.set(sessionId, { resolve, timer });
  });
}

export function resolveConfirmation(sessionId: string, response: ConfirmationResponse) {
  const pending = pendingConfirmations.get(sessionId);
  if (pending) {
    clearTimeout(pending.timer);
    pendingConfirmations.delete(sessionId);
    pending.resolve(response);
  }
}
