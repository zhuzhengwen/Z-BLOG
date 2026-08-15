import { PrismaClient } from '@prisma/client';

// 单例：避免 --watch 热重载时反复建连接池
const globalForPrisma = globalThis;

export const prisma =
  globalForPrisma.__zblogPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'production' ? ['error'] : ['warn', 'error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__zblogPrisma = prisma;
}
