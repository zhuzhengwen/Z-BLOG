package com.zblog.migrate;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zblog.domain.Comment;
import com.zblog.domain.Label;
import com.zblog.domain.Post;
import com.zblog.domain.Setting;
import com.zblog.domain.User;
import com.zblog.repo.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ApplicationContext;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * 一次性迁移：把 GitHub Issues 的全部内容搬进 PostgreSQL。
 *
 * 用法（本机默认 java 是 1.8，正好就是本项目的目标版本）：
 *   mvn spring-boot:run -Dspring-boot.run.arguments=--migrate
 * 或打包后：
 *   java -jar zblog-server.jar --migrate
 *
 * 特点：
 *  - 幂等。重复跑不会产生重复数据，限流中断后直接重跑即可。
 *  - 保留原 issue number，所以旧链接 #/post/12 迁移后依然有效。
 *  - 会连评论一起搬（含评论者头像）。
 *
 * 网络层用 RestTemplate 而不是 java.net.http.HttpClient —— 后者是 Java 11+ 的 API，
 * 本项目要跑在 Java 8 上。
 */
@Component
public class GithubMigrationRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(GithubMigrationRunner.class);
    private static final String API = "https://api.github.com";

    private final PostRepository posts;
    private final LabelRepository labels;
    private final CommentRepository comments;
    private final UserRepository users;
    private final SettingRepository settings;

    private final ApplicationContext context;

    private final RestTemplate http = new RestTemplate();
    private final ObjectMapper json = new ObjectMapper();

    @Value("${zblog.github.owner}")
    private String owner;

    @Value("${zblog.github.repo}")
    private String repo;

    @Value("${zblog.github.token:}")
    private String token;

    public GithubMigrationRunner(PostRepository posts, LabelRepository labels, CommentRepository comments,
                                 UserRepository users, SettingRepository settings,
                                 ApplicationContext context) {
        this.posts = posts;
        this.labels = labels;
        this.comments = comments;
        this.users = users;
        this.settings = settings;
        this.context = context;
    }

    @Override
    public void run(ApplicationArguments args) throws Exception {
        // 只有显式传 --migrate 才执行，正常启动服务时什么都不做
        if (!args.containsOption("migrate")) return;

        log.info("开始迁移 {}/{}{}", owner, repo,
                StringUtils.hasText(token) ? "" : "（未配置 Token，注意 60次/小时 限流）");

        boolean ok;
        try {
            migrate();
            log.info("迁移完成。");
            ok = true;
        } catch (Exception e) {
            log.error("迁移失败：{}", e.getMessage());
            ok = false;
        }

        // lambda 捕获的变量必须是 effectively final，所以这里另起一个
        final int exitCode = ok ? 0 : 1;

        // ApplicationRunner 返回后 Spring Boot 会继续把 Web 服务挂着，
        // 但 --migrate 是一次性任务，跑完就该退出，否则会占着端口等人来 Ctrl+C。
        System.exit(SpringApplication.exit(context, () -> exitCode));
    }

    /**
     * 故意不加 @Transactional：
     *  1) 同类内部调用走不到 Spring 代理，加了也是摆设；
     *  2) 把整场迁移塞进一个事务反而更糟 —— 拉几百篇文章期间长期占着连接，
     *     中途限流一失败就全部回滚。
     * 每次 repository 调用各自成事务，迁移本身是幂等的，失败直接重跑即可。
     */
    public void migrate() throws Exception {
        // ── 1. 站长信息 ──────────────────────────────────────────
        JsonNode ownerNode = get("/users/" + owner, null);
        User ownerUser = upsertUser(ownerNode, true, ownerNode);
        log.info("站长: {}", ownerUser.getLogin());

        // ── 2. 仓库统计（star / fork 数，侧边栏要用）────────────
        JsonNode repoNode = get("/repos/" + owner + "/" + repo, null);
        putSetting("description", text(repoNode, "description"));
        putSetting("html_url", text(repoNode, "html_url"));
        putSetting("stargazers_count", String.valueOf(repoNode.path("stargazers_count").asInt()));
        putSetting("forks_count", String.valueOf(repoNode.path("forks_count").asInt()));
        putSetting("open_issues_count", String.valueOf(repoNode.path("open_issues_count").asInt()));
        log.info("仓库: ★{} / Fork {}",
                repoNode.path("stargazers_count").asInt(), repoNode.path("forks_count").asInt());

        // ── 3. 标签 ─────────────────────────────────────────────
        Map<String, Label> labelByName = new HashMap<>();
        Map<String, String> labelParams = new HashMap<>();
        labelParams.put("per_page", "100");

        JsonNode labelNodes = get("/repos/" + owner + "/" + repo + "/labels", labelParams);
        for (JsonNode l : labelNodes) {
            String name = l.path("name").asText();
            labelByName.put(name, upsertLabel(name, text(l, "color"), text(l, "description")));
        }
        log.info("标签: {} 个", labelByName.size());

        // ── 4. 文章（分页拉全量，含已关闭的）─────────────────────
        List<JsonNode> issues = new ArrayList<>();
        for (int page = 1; ; page++) {
            Map<String, String> params = new HashMap<>();
            params.put("state", "all");
            params.put("page", String.valueOf(page));
            params.put("per_page", "100");
            params.put("sort", "created");
            params.put("direction", "asc");

            JsonNode batch = get("/repos/" + owner + "/" + repo + "/issues", params);
            int count = 0;
            for (JsonNode i : batch) {
                count++;
                // PR 也会混在 issues 接口里，必须剔掉
                if (!i.has("pull_request")) issues.add(i);
            }
            if (count < 100) break;
        }
        log.info("文章: {} 篇，开始写库...", issues.size());

        int commentTotal = 0;
        int done = 0;
        int skipped = 0;

        for (JsonNode issue : issues) {
            User author = issue.hasNonNull("user") ? upsertUser(issue.get("user"), false, null) : null;
            if (author == null) author = ownerUser;   // 作者被注销的老 issue，挂到站长名下
            int number = issue.path("number").asInt();

            Post existing = posts.findByNumber(number).orElse(null);

            // 后台编辑过的文章标记为 local，迁移器必须绕开，
            // 否则重跑一次 --migrate 就把站长在后台的修改全冲掉了
            if (existing != null && "local".equals(existing.getSource())) {
                log.info("  跳过 #{}（已在后台编辑过）", number);
                skipped++;
                done++;
                continue;
            }

            Post post = existing != null ? existing : new Post();
            post.setNumber(number);
            post.setTitle(blankTo(text(issue, "title"), "(无标题)"));
            post.setBody(text(issue, "body"));
            post.setState("closed".equals(text(issue, "state")) ? "closed" : "open");
            post.setCommentsCount(issue.path("comments").asInt());
            post.setHtmlUrl(text(issue, "html_url"));
            post.setAuthor(author);
            post.setCreatedAt(instant(issue, "created_at"));
            post.setUpdatedAt(instant(issue, "updated_at"));

            // 标签关联：整体替换，保证与 GitHub 现状一致
            Set<Label> attached = new LinkedHashSet<>();
            for (JsonNode l : issue.path("labels")) {
                String name = l.isTextual() ? l.asText() : l.path("name").asText();
                if (!StringUtils.hasText(name)) continue;

                Label label = labelByName.get(name);
                // issue 上挂了标签列表里没有的标签（被删过），补建一个
                if (label == null) {
                    label = upsertLabel(name, text(l, "color"), text(l, "description"));
                    labelByName.put(name, label);
                }
                attached.add(label);
            }
            post.setLabels(attached);

            posts.save(post);

            // 评论
            if (issue.path("comments").asInt() > 0) {
                Map<String, String> params = new HashMap<>();
                params.put("per_page", "100");

                JsonNode commentNodes = get(
                        "/repos/" + owner + "/" + repo + "/issues/" + number + "/comments", params);

                comments.deleteByPostId(post.getId());
                for (JsonNode c : commentNodes) {
                    User cAuthor = c.hasNonNull("user") ? upsertUser(c.get("user"), false, null) : null;
                    if (cAuthor == null) cAuthor = ownerUser;

                    Comment comment = new Comment();
                    comment.setBody(text(c, "body"));
                    comment.setPost(post);
                    comment.setAuthor(cAuthor);
                    comment.setCreatedAt(instant(c, "created_at"));
                    comment.setUpdatedAt(instant(c, "updated_at"));
                    comments.save(comment);
                    commentTotal++;
                }
            }

            if (++done % 10 == 0 || done == issues.size()) {
                log.info("  已导入 {}/{}", done, issues.size());
            }
        }

        log.info("完成：{} 篇文章、{} 条评论、{} 个标签{}",
                issues.size(), commentTotal, labelByName.size(),
                skipped > 0 ? "（其中 " + skipped + " 篇因已在后台编辑而跳过）" : "");
    }

    // ── GitHub HTTP ────────────────────────────────────────────

    private JsonNode get(String path, Map<String, String> params) throws Exception {
        UriComponentsBuilder b = UriComponentsBuilder.fromHttpUrl(API + path);
        if (params != null) {
            for (Map.Entry<String, String> e : params.entrySet()) {
                b.queryParam(e.getKey(), e.getValue());
            }
        }
        String url = b.encode().toUriString();

        HttpHeaders headers = new HttpHeaders();
        headers.set(HttpHeaders.ACCEPT, "application/vnd.github.v3+json");
        // GitHub 会拒绝没有 User-Agent 的请求
        headers.set(HttpHeaders.USER_AGENT, "Z-BLOG-Migrator");
        if (StringUtils.hasText(token)) {
            headers.set(HttpHeaders.AUTHORIZATION, "token " + token);
        }

        try {
            ResponseEntity<String> res = http.exchange(
                    url, HttpMethod.GET, new HttpEntity<>(headers), String.class);
            return json.readTree(res.getBody());
        } catch (HttpClientErrorException e) {
            if (e.getStatusCode() == HttpStatus.FORBIDDEN) {
                String reset = Optional.ofNullable(e.getResponseHeaders())
                        .map(h -> h.getFirst("X-RateLimit-Reset"))
                        .orElse(null);
                String at = StringUtils.hasText(reset)
                        ? Instant.ofEpochSecond(Long.parseLong(reset)).toString()
                        : "稍后";
                throw new IllegalStateException(
                        "GitHub 限流了，请于 " + at + " 后重试；配置 GITHUB_TOKEN 可提升到 5000次/小时");
            }
            throw new IllegalStateException("GitHub " + e.getStatusCode() + " — " + url, e);
        }
    }

    // ── 写库 ───────────────────────────────────────────────────

    private User upsertUser(JsonNode node, boolean isOwner, JsonNode detail) {
        final String login = node.path("login").asText();
        if (!StringUtils.hasText(login)) return null;

        User user = users.findByLogin(login).orElseGet(() -> {
            User u = new User();
            u.setLogin(login);
            return u;
        });

        user.setAvatarUrl(text(node, "avatar_url"));
        user.setHtmlUrl(text(node, "html_url"));
        if (isOwner) {
            user.setOwner(true);
            // 权限按 role 发（见 Roles#authoritiesOf），只翻 is_owner 会漏
            user.setRole(com.zblog.account.Roles.OWNER);
            user.setStatus(com.zblog.account.Roles.ACTIVE);
        }

        if (detail != null) {
            user.setName(blankTo(text(detail, "name"), login));
            user.setBio(nullIfBlank(text(detail, "bio")));
            user.setLocation(nullIfBlank(text(detail, "location")));
            user.setBlog(nullIfBlank(text(detail, "blog")));
            user.setFollowers(detail.path("followers").asInt());
            user.setPublicRepos(detail.path("public_repos").asInt());
        } else if (!StringUtils.hasText(user.getName())) {
            user.setName(login);
        }

        user.setUpdatedAt(Instant.now());
        return users.save(user);
    }

    private Label upsertLabel(String name, String color, String description) {
        Label label = labels.findByName(name).orElseGet(() -> {
            Label l = new Label();
            l.setName(name);
            return l;
        });
        // GitHub 返回的 color 本来就不带 #，保持原样存，前端会自己拼
        String c = StringUtils.hasText(color) ? color : "64748b";
        label.setColor(c.startsWith("#") ? c.substring(1) : c);
        label.setDescription(nullIfBlank(description));
        return labels.save(label);
    }

    private void putSetting(String key, String value) {
        Setting s = settings.findById(key).orElseGet(() -> {
            Setting n = new Setting();
            n.setKey(key);
            return n;
        });
        s.setValue(value == null ? "" : value);
        s.setUpdatedAt(Instant.now());
        settings.save(s);
    }

    // ── 小工具 ─────────────────────────────────────────────────

    private static String text(JsonNode node, String field) {
        JsonNode v = node.path(field);
        return v.isNull() || v.isMissingNode() ? "" : v.asText();
    }

    private static Instant instant(JsonNode node, String field) {
        String v = text(node, field);
        return StringUtils.hasText(v) ? OffsetDateTime.parse(v).toInstant() : Instant.now();
    }

    private static String blankTo(String value, String fallback) {
        return StringUtils.hasText(value) ? value : fallback;
    }

    private static String nullIfBlank(String value) {
        return StringUtils.hasText(value) ? value : null;
    }
}
