import express from 'express';
import dotenv from 'dotenv';
import helmet from 'helmet';
import cors from 'cors';
import { connectRedis } from './config/redis.js';
import { connectDb, runMigrations } from './config/db.js';
import { validateSecrets, loadCorsOrigins } from './config/secrets.js';
import authRoutes from './routes/auth.js';
import financialRoutes from './routes/financial.js';
import publicRoutes from './routes/public.js';
import shopRoutes from './routes/shops.js';
import platformRoutes from './routes/platform.js';
import subscriptionRoutes from './routes/subscription.js';
import { startBackupScheduler } from './scheduler/backupScheduler.js';
import { initUsers } from './routes/auth.js';
import { SubscriptionPlanModel } from './models/index.js';
import { preventPrototypePollution, requireJsonBody } from './middleware/inputValidation.js';
import { csrfProtection } from './middleware/csrf.js';

dotenv.config();

// Fail fast on missing/weak secrets before the server can serve any request.
validateSecrets();

const app = express();

app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
  hsts: {
    maxAge: 31536000, // 1 year
    includeSubDomains: true,
    preload: true,
  },
  crossOriginResourcePolicy: { policy: 'same-site' },
}));

// Trust proxy for correct IP and HSTS behind reverse proxy (nginx/Caddy).
app.set('trust proxy', true);

// CORS restricted to explicitly approved origins; wildcard '*' is rejected by
// validateSecrets() at startup.
const corsOrigins = loadCorsOrigins();
app.use(cors({
  origin: corsOrigins,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Shop-Id', 'X-CSRF-Token', 'X-Step-Up-Token'],
}));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

app.use((req, res, next) => {
  req.startTime = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - req.startTime;
    if (duration > 1000) {
      console.warn(`Slow request: ${req.method} ${req.path} - ${duration}ms`);
    }
  });
  next();
});

// Prototype-pollution prevention and JSON body enforcement for all API routes.
app.use('/api', preventPrototypePollution);
app.use('/api', requireJsonBody);

// CSRF protection for state-changing financial endpoints (cookie-based clients).
app.use('/api', csrfProtection);

app.use('/api/auth', authRoutes);
app.use('/api/shops', shopRoutes);
app.use('/api/platform', platformRoutes);
app.use('/api/subscription', subscriptionRoutes);
app.use('/api', financialRoutes);
app.use('/api/public', publicRoutes);

app.get('/health', async (req, res) => {
  let dbOk = false;
  try {
    await connectDb();
    dbOk = true;
  } catch (err) {
    console.warn('Health DB check failed:', err.message);
  }
  res.json({ ok: true, database: dbOk, timestamp: new Date().toISOString() });
});

app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal Server Error', message: 'An unexpected error occurred' });
});

app.use((req, res) => {
  res.status(404).json({ error: 'Not Found', message: 'Endpoint not found' });
});

async function startServer() {
  await connectDb();
  await runMigrations();
  await initUsers();
  await SubscriptionPlanModel.seedDefaultPlans();

  const redisConnected = await connectRedis();
  if (!redisConnected) {
    console.warn('Running without Redis - rate limiting will use in-memory store (not suitable for production multi-instance deployments)');
  }

  const port = process.env.PORT || 4000;
  app.listen(port, () => {
    console.log(`RatnaOS backend running on port ${port}`);
    console.log(`Health check: http://localhost:${port}/health`);
    console.log(`API base: http://localhost:${port}/api`);
    startBackupScheduler();
  });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

export default app;
