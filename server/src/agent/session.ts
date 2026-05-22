import { v4 as uuid } from 'uuid';

export interface SessionState {
  id: string;
  step: number;
  created_at: string;
  updated_at: string;
  geo_granted: boolean;
  geo_method?: 'gps' | 'manual';
  geo_location?: { lat: number; lng: number };
  geo_address?: string;
  raw_input?: string;
  intent?: any;
  selected_tags: string[];
  weather?: any;
  plan?: any;
  selected_variant_id?: string;
  adjustments: any[];
  execution_result?: any;
  share_token?: string;
  peer_feedback?: any;
  demo_mode: boolean;
  demo_scenario?: 'family' | 'friends';
}

const sessions = new Map<string, SessionState>();

// Share store — persisted share tokens for share links
const shareStore = new Map<string, { plan: any; execution: any; created_at: string }>();

export function createShareToken(sessionId: string): string | null {
  const session = sessions.get(sessionId);
  if (!session || (!session.plan && !session.execution_result)) return null;
  const token = sessionId.slice(0, 8); // Use first 8 chars of session ID as share token
  shareStore.set(token, {
    plan: session.plan,
    execution: session.execution_result,
    created_at: new Date().toISOString(),
  });
  return token;
}

export function getShareData(token: string) {
  return shareStore.get(token) || null;
}

export function createSession(demoMode = false, demoScenario?: string): SessionState {
  const session: SessionState = {
    id: uuid(),
    step: 0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    geo_granted: false,
    selected_tags: [],
    adjustments: [],
    demo_mode: demoMode,
    demo_scenario: demoScenario as any,
  };
  sessions.set(session.id, session);
  return session;
}

export function getSession(id: string): SessionState | undefined {
  return sessions.get(id);
}

export function updateSession(id: string, updates: Partial<SessionState>): SessionState {
  const session = sessions.get(id);
  if (!session) throw new Error(`Session ${id} not found`);
  Object.assign(session, updates, { updated_at: new Date().toISOString() });
  return session;
}
