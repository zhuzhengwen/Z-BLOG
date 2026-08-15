/**
 * GitHub Issues API 兼容层
 *
 * 前端 js/api.js 用到的全部端点，这里一一对应实现。
 * 只要形状对得上，前端把 baseUrl 从 api.github.com 指过来就能跑。
 */

import express from 'express';
import { prisma } from '../db.js';
import {
  serializeIssue,
  serializeUser,
  serializeLabel,
  serializeComment,
  serializeRepo,
} from '../serialize.js';

export const router = express.Router();

// 带上作者和标签，serializeIssue 依赖它们
const ISSUE_INCLUDE = {
  author: true,
  labels: { include: { label: true } },
};

// ── 工具 ────────────────────────────────────────────────────────

function parsePaging(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  // 跟 GitHub 一样上限 100，防止有人 per_page=99999 把库拖死
  const perPage = Math.min(100, Math.max(1, parseInt(query.per_page, 10) || 30));
  return { page, perPage, skip: (page - 1) * perPage, take: perPage };
}

/**
 * 拼 Link 分页头。前端只判断是否含 rel="next"（api.js:70），
 * 但把 prev/first/last 都补齐，行为更贴近 GitHub。
 */
function setLinkHeader(req, res, { page, perPage, total }) {
  const lastPage = Math.max(1, Math.ceil(total / perPage));
  const base = `${req.protocol}://${req.get('host')}${req.baseUrl}${req.path}`;

  const link = (p, rel) => {
    const params = new URLSearchParams(req.query);
    params.set('page', String(p));
    params.set('per_page', String(perPage));
    return `<${base}?${params.toString()}>; rel="${rel}"`;
  };

  const parts = [];
  if (page < lastPage) parts.push(link(page + 1, 'next'), link(lastPage, 'last'));
  if (page > 1) parts.push(link(1, 'first'), link(page - 1, 'prev'));

  if (parts.length) res.set('Link', parts.join(', '));
}

/** labels=a,b 表示「同时含有 a 和 b」，与 GitHub 语义一致 */
function labelFilter(labelsParam) {
  if (!labelsParam) return [];
  return String(labelsParam)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((name) => ({ labels: { some: { label: { name } } } }));
}

// ── GET /repos/:owner/:repo/issues ─────────────────────────────
router.get('/repos/:owner/:repo/issues', async (req, res, next) => {
  try {
    const { page, perPage, skip, take } = parsePaging(req.query);
    const state = req.query.state || 'open';

    const where = {};
    if (state !== 'all') where.state = state;

    const andFilters = labelFilter(req.query.labels);
    if (andFilters.length) where.AND = andFilters;

    // 前端固定用 sort=created&direction=desc，这里照单接收
    const direction = req.query.direction === 'asc' ? 'asc' : 'desc';
    const sortField = req.query.sort === 'updated' ? 'updatedAt' : 'createdAt';

    const [total, posts] = await Promise.all([
      prisma.post.count({ where }),
      prisma.post.findMany({
        where,
        include: ISSUE_INCLUDE,
        // 置顶优先，再按时间；GitHub 没这功能，属于 v2 白赚的
        orderBy: [{ pinned: 'desc' }, { [sortField]: direction }],
        skip,
        take,
      }),
    ]);

    setLinkHeader(req, res, { page, perPage, total });
    res.json(posts.map(serializeIssue));
  } catch (err) {
    next(err);
  }
});

// ── GET /repos/:owner/:repo/issues/:number ─────────────────────
// 放在 /issues 之后、且用 \d+ 限定，避免和 /issues/:number/comments 打架
router.get('/repos/:owner/:repo/issues/:number(\\d+)', async (req, res, next) => {
  try {
    const number = parseInt(req.params.number, 10);
    const post = await prisma.post.findUnique({
      where: { number },
      include: ISSUE_INCLUDE,
    });

    if (!post) {
      return res.status(404).json({ message: 'Not Found' });
    }

    // 顺手记一次阅读量（Issues 时代做不到的事）
    prisma.post
      .update({ where: { number }, data: { views: { increment: 1 } } })
      .catch(() => {});

    res.json(serializeIssue(post));
  } catch (err) {
    next(err);
  }
});

// ── GET /repos/:owner/:repo/issues/:number/comments ────────────
router.get('/repos/:owner/:repo/issues/:number(\\d+)/comments', async (req, res, next) => {
  try {
    const number = parseInt(req.params.number, 10);
    const post = await prisma.post.findUnique({ where: { number }, select: { id: true } });
    if (!post) return res.status(404).json({ message: 'Not Found' });

    const comments = await prisma.comment.findMany({
      where: { postId: post.id, approved: true },
      include: { author: true },
      orderBy: { createdAt: 'asc' },
    });

    res.json(comments.map(serializeComment));
  } catch (err) {
    next(err);
  }
});

// ── GET /repos/:owner/:repo/labels ─────────────────────────────
router.get('/repos/:owner/:repo/labels', async (req, res, next) => {
  try {
    const { skip, take } = parsePaging({ ...req.query, per_page: req.query.per_page || 100 });
    const labels = await prisma.label.findMany({ orderBy: { name: 'asc' }, skip, take });
    res.json(labels.map(serializeLabel));
  } catch (err) {
    next(err);
  }
});

// ── GET /repos/:owner/:repo ────────────────────────────────────
router.get('/repos/:owner/:repo', async (req, res, next) => {
  try {
    const rows = await prisma.setting.findMany();
    const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    res.json(serializeRepo({ owner: req.params.owner, repo: req.params.repo, settings }));
  } catch (err) {
    next(err);
  }
});

// ── GET /users/:login ──────────────────────────────────────────
router.get('/users/:login', async (req, res, next) => {
  try {
    let user = await prisma.user.findUnique({ where: { login: req.params.login } });
    // 迁移时 owner 的 login 可能和 config.js 里的 owner 不一致，兜底取站长
    if (!user) user = await prisma.user.findFirst({ where: { isOwner: true } });
    if (!user) return res.status(404).json({ message: 'Not Found' });

    res.json(serializeUser(user));
  } catch (err) {
    next(err);
  }
});

// ── GET /search/issues ─────────────────────────────────────────
/**
 * 前端传进来的 q 长这样：
 *   `关键词 repo:owner/repo is:issue is:open`
 *   `repo:owner/repo is:issue is:open label:"article"`
 * 把限定符剥掉，剩下的当自由文本。
 */
function parseSearchQuery(q = '') {
  const labels = [];
  let state = null;

  let text = String(q)
    .replace(/label:"([^"]+)"/g, (_, l) => (labels.push(l), ''))
    .replace(/label:(\S+)/g, (_, l) => (labels.push(l), ''))
    .replace(/repo:\S+/g, '')
    .replace(/is:(\S+)/g, (_, v) => {
      if (v === 'open' || v === 'closed') state = v;
      return '';
    })
    .replace(/\s+/g, ' ')
    .trim();

  return { text, labels, state };
}

router.get('/search/issues', async (req, res, next) => {
  try {
    const { page, perPage, skip, take } = parsePaging(req.query);
    const { text, labels, state } = parseSearchQuery(req.query.q);

    const where = {};
    if (state) where.state = state;

    const and = labels.map((name) => ({ labels: { some: { label: { name } } } }));

    if (text) {
      // 注意：Prisma 的 mode:'insensitive' 只支持 PostgreSQL。
      // MySQL 靠列排序规则（utf8mb4_0900_ai_ci）天然大小写不敏感，
      // 所以这里直接 contains 就够了。
      and.push({
        OR: [{ title: { contains: text } }, { body: { contains: text } }],
      });
    }

    if (and.length) where.AND = and;

    const [total, posts] = await Promise.all([
      prisma.post.count({ where }),
      prisma.post.findMany({
        where,
        include: ISSUE_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
    ]);

    setLinkHeader(req, res, { page, perPage, total });
    res.json({ total_count: total, incomplete_results: false, items: posts.map(serializeIssue) });
  } catch (err) {
    next(err);
  }
});
