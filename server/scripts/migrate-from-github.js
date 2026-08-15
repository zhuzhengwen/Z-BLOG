/**
 * 一次性迁移：把 GitHub Issues 的全部内容搬进 MySQL。
 *
 * 用法：
 *   cd server
 *   npm run migrate:github
 *
 * 特点：
 *  - 幂等。全部走 upsert，重复跑不会产生重复数据，可以放心重试。
 *  - 保留原 issue number，所以旧链接 #/post/12 迁移后依然有效。
 *  - 会连评论一起搬（含评论者头像），本地留档。
 */

import 'dotenv/config';
import { prisma } from '../src/db.js';

const OWNER = process.env.GITHUB_OWNER;
const REPO = process.env.GITHUB_REPO;
const TOKEN = process.env.GITHUB_TOKEN || '';

if (!OWNER || !REPO) {
  console.error('缺少 GITHUB_OWNER / GITHUB_REPO，请先配置 server/.env');
  process.exit(1);
}

const API = 'https://api.github.com';

async function gh(path, params = {}) {
  const qs = new URLSearchParams(params).toString();
  const url = `${API}${path}${qs ? `?${qs}` : ''}`;

  const headers = { Accept: 'application/vnd.github.v3+json' };
  if (TOKEN) headers.Authorization = `token ${TOKEN}`;

  const res = await fetch(url, { headers });

  if (res.status === 403) {
    const reset = res.headers.get('X-RateLimit-Reset');
    const at = reset ? new Date(reset * 1000).toLocaleTimeString() : '稍后';
    throw new Error(`GitHub 限流了，请于 ${at} 后重试；在 .env 里填 GITHUB_TOKEN 可提升到 5000次/小时`);
  }
  if (!res.ok) throw new Error(`GitHub ${res.status} ${res.statusText} — ${url}`);

  return res.json();
}

/** 写入（或更新）一个用户，返回其数据库 id */
async function upsertUser(ghUser, { isOwner = false, detail = null } = {}) {
  if (!ghUser?.login) return null;

  const data = {
    name: detail?.name ?? ghUser.login,
    avatarUrl: ghUser.avatar_url || '',
    htmlUrl: ghUser.html_url || '',
    ...(detail
      ? {
          bio: detail.bio || null,
          location: detail.location || null,
          blog: detail.blog || null,
          followers: detail.followers || 0,
          publicRepos: detail.public_repos || 0,
        }
      : {}),
    ...(isOwner ? { isOwner: true } : {}),
  };

  const user = await prisma.user.upsert({
    where: { login: ghUser.login },
    create: { login: ghUser.login, ...data },
    update: data,
  });

  return user.id;
}

async function main() {
  console.log(`开始迁移 ${OWNER}/${REPO}${TOKEN ? '' : '（未配置 Token，注意 60次/小时 限流）'}`);

  // ── 1. 站长信息 ───────────────────────────────────────────────
  const ownerDetail = await gh(`/users/${OWNER}`);
  const ownerId = await upsertUser(ownerDetail, { isOwner: true, detail: ownerDetail });
  console.log(`站长: ${ownerDetail.login}`);

  // ── 2. 仓库统计（star / fork 数，侧边栏要用）──────────────────
  const repoInfo = await gh(`/repos/${OWNER}/${REPO}`);
  const settings = {
    description: repoInfo.description || '',
    html_url: repoInfo.html_url || '',
    stargazers_count: String(repoInfo.stargazers_count ?? 0),
    forks_count: String(repoInfo.forks_count ?? 0),
    open_issues_count: String(repoInfo.open_issues_count ?? 0),
  };
  for (const [key, value] of Object.entries(settings)) {
    await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
  }
  console.log(`仓库: ★${repoInfo.stargazers_count} / Fork ${repoInfo.forks_count}`);

  // ── 3. 标签 ──────────────────────────────────────────────────
  const ghLabels = await gh(`/repos/${OWNER}/${REPO}/labels`, { per_page: 100 });
  const labelIdByName = new Map();

  for (const l of ghLabels) {
    // GitHub 返回的 color 本来就不带 #，保持原样存，前端会自己拼
    const data = { color: (l.color || '64748b').replace(/^#/, ''), description: l.description || null };
    const saved = await prisma.label.upsert({
      where: { name: l.name },
      create: { name: l.name, ...data },
      update: data,
    });
    labelIdByName.set(l.name, saved.id);
  }
  console.log(`标签: ${ghLabels.length} 个`);

  // ── 4. 文章（分页拉全量，含已关闭的）──────────────────────────
  const issues = [];
  for (let page = 1; ; page++) {
    const batch = await gh(`/repos/${OWNER}/${REPO}/issues`, {
      state: 'all',
      page,
      per_page: 100,
      sort: 'created',
      direction: 'asc',
    });
    // PR 也会混在 issues 接口里，必须剔掉
    issues.push(...batch.filter((i) => !i.pull_request));
    if (batch.length < 100) break;
  }
  console.log(`文章: ${issues.length} 篇，开始写库...`);

  let commentTotal = 0;
  let done = 0;

  for (const issue of issues) {
    const authorId = (await upsertUser(issue.user)) ?? ownerId;

    const data = {
      title: issue.title || '(无标题)',
      body: issue.body || '',
      state: issue.state === 'closed' ? 'closed' : 'open',
      commentsCount: issue.comments || 0,
      htmlUrl: issue.html_url || '',
      authorId,
      createdAt: new Date(issue.created_at),
      updatedAt: new Date(issue.updated_at),
    };

    const post = await prisma.post.upsert({
      where: { number: issue.number },
      create: { number: issue.number, ...data },
      update: data,
    });

    // 标签关联：先清空再重建，保证与 GitHub 现状一致
    await prisma.postLabel.deleteMany({ where: { postId: post.id } });
    for (const l of issue.labels || []) {
      const name = typeof l === 'string' ? l : l.name;
      let labelId = labelIdByName.get(name);

      // issue 上挂了标签列表里没有的标签（被删过），补建一个
      if (!labelId) {
        const created = await prisma.label.upsert({
          where: { name },
          create: { name, color: (l.color || '64748b').replace(/^#/, '') },
          update: {},
        });
        labelId = created.id;
        labelIdByName.set(name, labelId);
      }

      await prisma.postLabel.create({ data: { postId: post.id, labelId } });
    }

    // 评论
    if (issue.comments > 0) {
      const ghComments = await gh(`/repos/${OWNER}/${REPO}/issues/${issue.number}/comments`, {
        per_page: 100,
      });

      await prisma.comment.deleteMany({ where: { postId: post.id } });
      for (const c of ghComments) {
        const cAuthorId = (await upsertUser(c.user)) ?? ownerId;
        await prisma.comment.create({
          data: {
            body: c.body || '',
            postId: post.id,
            authorId: cAuthorId,
            createdAt: new Date(c.created_at),
            updatedAt: new Date(c.updated_at),
          },
        });
      }
      commentTotal += ghComments.length;
    }

    process.stdout.write(`\r  已导入 ${++done}/${issues.length}`);
  }

  console.log(`\n完成：${issues.length} 篇文章、${commentTotal} 条评论、${labelIdByName.size} 个标签`);
}

main()
  .catch((err) => {
    console.error('\n迁移失败:', err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
