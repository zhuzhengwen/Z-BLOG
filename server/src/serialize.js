/**
 * 把数据库记录转成 GitHub API 的 JSON 形状。
 *
 * 这是整个 v2 的关键：只要这里吐出的字段和 GitHub 一致，
 * 前端 5000+ 行 (render.js / app.js / photos.js / music.js) 就一行都不用改。
 *
 * 字段依据（改动前请先核对这些调用点）：
 *   render.js:271  issue.user.avatar_url / login   —— 详情页无保护直接取，user 必须存在
 *   render.js:401  `${issue.user.avatar_url}&s=40` —— 头像 URL 必须自带 "?" 查询串
 *   render.js:306  `#${t.color}`                   —— label.color 不能带 "#"
 *   render.js:287  issue.comments                  —— 数字，不是数组
 *   api.js:83      data.filter(i => !i.pull_request) —— 我们永远不设这个字段
 */

const SITE_URL = () => (process.env.SITE_URL || '').replace(/\/$/, '');

/** 头像兜底：保证结尾能安全拼接 "&s=40" */
function normalizeAvatar(url, login) {
  const fallback = `https://github.com/${login || 'ghost'}.png?v=4`;
  if (!url) return fallback;
  // 已有查询串就直接用，否则补一个，避免前端拼出 "...png&s=40" 这种坏 URL
  return url.includes('?') ? url : `${url}?v=4`;
}

/** 文章作者 / 评论作者的精简用户对象 */
export function serializeUserRef(user) {
  if (!user) {
    return { login: 'ghost', avatar_url: normalizeAvatar(null, 'ghost'), html_url: '' };
  }
  return {
    login: user.login,
    avatar_url: normalizeAvatar(user.avatarUrl, user.login),
    html_url: user.htmlUrl || '',
  };
}

/** /users/:login 的完整用户对象（侧边栏用，见 app.js:414-441） */
export function serializeUser(user) {
  return {
    login: user.login,
    name: user.name || user.login,
    avatar_url: normalizeAvatar(user.avatarUrl, user.login),
    bio: user.bio || '',
    location: user.location || '',
    blog: user.blog || '',
    html_url: user.htmlUrl || '',
    followers: user.followers || 0,
    public_repos: user.publicRepos || 0,
  };
}

export function serializeLabel(label) {
  return {
    name: label.name,
    // 去掉可能被误存进来的 "#"，前端会自己加
    color: String(label.color || '64748b').replace(/^#/, ''),
    description: label.description || '',
  };
}

/**
 * 单篇文章 → GitHub Issue 形状
 * @param post 需带上 author 和 labels: [{ label }]
 */
export function serializeIssue(post) {
  const labels = (post.labels || [])
    .map((pl) => pl.label || pl)
    .filter(Boolean)
    .map(serializeLabel);

  return {
    number: post.number,
    title: post.title,
    body: post.body || '',
    state: post.state,
    labels,
    user: serializeUserRef(post.author),
    comments: post.commentsCount ?? 0,
    html_url: post.htmlUrl || `${SITE_URL()}/#/post/${post.number}`,
    created_at: post.createdAt.toISOString(),
    updated_at: post.updatedAt.toISOString(),
  };
}

export function serializeComment(comment) {
  return {
    id: comment.id,
    body: comment.body || '',
    user: serializeUserRef(comment.author),
    created_at: comment.createdAt.toISOString(),
    updated_at: comment.updatedAt.toISOString(),
  };
}

/** /repos/:owner/:repo —— 侧边栏的 star / fork 数（app.js:444-449） */
export function serializeRepo({ owner, repo, settings }) {
  const num = (k) => Number(settings[k] || 0) || 0;
  return {
    name: repo,
    full_name: `${owner}/${repo}`,
    description: settings.description || '',
    html_url: settings.html_url || SITE_URL() || `https://github.com/${owner}/${repo}`,
    stargazers_count: num('stargazers_count'),
    forks_count: num('forks_count'),
    open_issues_count: num('open_issues_count'),
  };
}
