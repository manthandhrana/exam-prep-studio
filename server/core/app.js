// Express app shared by local dev, Render (server/index.js) and Vercel (api/index.js).
import express from 'express';
import { storageInfo } from '@server/services/storage.js';
import { accessCode, fail } from '@server/lib/http.js';
import storageRoutes from '@server/routes/storage.js';
import publicRoutes from '@server/routes/public.js';
import bridgeRoutes, { bridgeEnabled } from '@server/routes/bridge.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '20mb' }));

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    storage: storageInfo(),
    bridge: bridgeEnabled(),
    accessCodeRequired: Boolean(accessCode()),
    accessCodeValid: Boolean(accessCode()) && req.get('x-access-code') === accessCode(),
  });
});

app.use('/api/store', storageRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/bridge', bridgeRoutes);
app.use('/api', (req, res) => fail(res, 404, 'Unknown API route.'));

export default app;
