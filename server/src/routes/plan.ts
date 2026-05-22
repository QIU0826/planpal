import { Router, Request, Response } from 'express';
import { parseIntent, continueToPlanning, confirmAndExecute, adjustPlan } from '../agent/orchestrator';
import { getSession, createShareToken } from '../agent/session';
import { SSE, registerSSE, unregisterSSE } from '../agent/sse';

const router = Router();

// POST /api/plan/parse — Parse intent from user input (returns immediately, continues via SSE)
router.post('/parse', async (req: Request, res: Response) => {
  try {
    const { input, lat, lng } = req.body;
    if (!input) {
      res.status(400).json({ error: 'input is required' });
      return;
    }
    const sessionId = await parseIntent(input, false, undefined, lat && lng ? { lat, lng } : undefined);
    res.json({ session_id: sessionId });
  } catch (err: any) {
    console.error('Parse error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/plan/confirm-intent/:id — User confirmed intent → continue to planning
router.post('/confirm-intent/:id', async (req: Request, res: Response) => {
  try {
    const { selected_tags, custom_tags } = req.body;
    const plan = await continueToPlanning(req.params.id, selected_tags || [], custom_tags || []);
    res.json({ status: 'planning', plan_id: req.params.id });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/plan/start — Start full pipeline (demo mode auto-continues; custom mode pauses at intent)
router.post('/start', async (req: Request, res: Response) => {
  try {
    const { input, demo_mode, demo_scenario, lat, lng } = req.body;
    const sessionId = await parseIntent(
      input || '',
      demo_mode || false,
      demo_scenario,
      lat && lng ? { lat, lng } : undefined
    );
    res.json({ session_id: sessionId, demo_mode: !!demo_mode });
  } catch (err: any) {
    console.error('Pipeline start error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/plan/stream/:id — SSE event stream
router.get('/stream/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const session = getSession(id);
  if (!session) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }

  const sse = new SSE(res);
  registerSSE(id, sse);

  // Replay current state
  if (session.intent) sse.send('intent_parsed', { intent: session.intent });
  if (session.plan) sse.send('plan_ready', session.plan);
  if (session.execution_result) sse.send('done', { plan_id: id, result: session.execution_result });

  req.on('close', () => unregisterSSE(id));
});

// GET /api/plan/:id — Get plan details
router.get('/:id', (req: Request, res: Response) => {
  const session = getSession(req.params.id);
  if (!session) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }
  res.json({
    session_id: session.id,
    step: session.step,
    intent: session.intent,
    plan: session.plan,
    selected_variant_id: session.selected_variant_id,
    execution_result: session.execution_result,
    adjustments: session.adjustments,
    demo_mode: session.demo_mode,
  });
});

// POST /api/plan/confirm/:id — Confirm plan and execute bookings
router.post('/confirm/:id', async (req: Request, res: Response) => {
  try {
    const { variant_id } = req.body;
    const result = await confirmAndExecute(req.params.id, variant_id);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/plan/adjust/:id — Adjust plan (replace phase)
router.post('/adjust/:id', async (req: Request, res: Response) => {
  try {
    const { adjustment } = req.body;
    if (!adjustment) {
      res.status(400).json({ error: 'adjustment text is required' });
      return;
    }
    const plan = await adjustPlan(req.params.id, adjustment);
    res.json(plan);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/plan/share/:id — Create share token and return share URL
router.post('/share/:id', (req: Request, res: Response) => {
  const token = createShareToken(req.params.id);
  if (!token) {
    res.status(404).json({ error: 'Session not found or no plan/execution data to share' });
    return;
  }
  const baseUrl = `${req.protocol}://${req.get('host')}`;
  res.json({
    share_url: `${baseUrl}/share/${token}`,
    share_token: token,
  });
});

export default router;
