import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { prisma } from './db.js';
import { router as githubCompat } from './routes/github-compat.js';

const app = express();
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1); // 生产环境走 nginx 反代，让 req.protocol 拿到真实的 https

app.use(express.json({ limit: '2mb' }));

// CORS：ALLOWED_ORIGINS 留空表示放行所有来源（本地开发用）
const allowed = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowed.length ? allowed : true,
    // 关键：不暴露 Link，前端 api.js:70 读不到分页信息，"下一页" 会永远置灰
    exposedHeaders: ['Link', 'X-Total-Count'],
  })
);

app.get('/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true, db: 'up' });
  } catch {
    res.status(503).json({ ok: false, db: 'down' });
  }
});

// GitHub 兼容层挂在根路径，前端只需把 baseUrl 从
// https://api.github.com 换成 http://your-server:3000
app.use('/', githubCompat);

app.use((_req, res) => res.status(404).json({ message: 'Not Found' }));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error('[error]', err);
  res.status(500).json({ message: 'Internal Server Error' });
});

const server = app.listen(PORT, () => {
  console.log(`Z-BLOG API 已启动: http://localhost:${PORT}`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  });
}
