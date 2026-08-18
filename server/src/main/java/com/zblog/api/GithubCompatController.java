package com.zblog.api;

import com.zblog.api.dto.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.UriComponentsBuilder;

import javax.servlet.http.HttpServletRequest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * GitHub Issues API 兼容层。
 *
 * 前端 js/api.js 用到的全部端点，这里一一对应实现。
 * 只要形状对得上，前端把 baseUrl 从 api.github.com 指过来就能跑。
 */
@RestController
public class GithubCompatController {

    private final BlogService service;

    public GithubCompatController(BlogService service) {
        this.service = service;
    }

    // ── GET /repos/{owner}/{repo}/issues ───────────────────────
    @GetMapping("/repos/{owner}/{repo}/issues")
    public ResponseEntity<List<IssueDto>> listIssues(
            @PathVariable String owner,
            @PathVariable String repo,
            @RequestParam(defaultValue = "open") String state,
            @RequestParam(required = false) String labels,
            // GitHub 没有这个参数，是本项目自己加的：按导航菜单筛文章
            @RequestParam(required = false) Long menu,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(name = "per_page", defaultValue = "30") int perPage,
            @RequestParam(defaultValue = "created") String sort,
            @RequestParam(defaultValue = "desc") String direction,
            HttpServletRequest request) {

        int p = normalizePage(page);
        int pp = normalizePerPage(perPage);

        // owner 段在门户化之前是被忽略的，现在它就是「谁的空间」
        PageResult<IssueDto> result = service.listIssues(owner, state, labels, menu, p, pp, sort, direction);

        return ResponseEntity.ok()
                .headers(h -> linkHeader(request, p, pp, result.getTotal())
                        .ifPresent(v -> h.add("Link", v)))
                .body(result.getItems());
    }

    // ── GET /repos/{owner}/{repo}/issues/{number} ──────────────
    @GetMapping("/repos/{owner}/{repo}/issues/{number:\\d+}")
    public IssueDto getIssue(@PathVariable String owner, @PathVariable String repo,
                             @PathVariable int number) {
        return service.getIssue(number)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Not Found"));
    }

    // ── GET /repos/{owner}/{repo}/issues/{number}/comments ─────
    @GetMapping("/repos/{owner}/{repo}/issues/{number:\\d+}/comments")
    public List<CommentDto> listComments(@PathVariable String owner, @PathVariable String repo,
                                         @PathVariable int number) {
        return service.listComments(number)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Not Found"));
    }

    // ── GET /repos/{owner}/{repo}/labels ───────────────────────
    @GetMapping("/repos/{owner}/{repo}/labels")
    public List<LabelDto> listLabels(@PathVariable String owner, @PathVariable String repo) {
        return service.listLabels();
    }

    // ── GET /repos/{owner}/{repo} ──────────────────────────────
    @GetMapping("/repos/{owner}/{repo}")
    public RepoDto getRepo(@PathVariable String owner, @PathVariable String repo) {
        return service.getRepo(owner, repo);
    }

    // ── GET /users/{login} ─────────────────────────────────────
    @GetMapping("/users/{login}")
    public UserDto getUser(@PathVariable String login) {
        return service.getUser(login)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Not Found"));
    }

    // ── GET /search/issues ─────────────────────────────────────
    @GetMapping("/search/issues")
    public ResponseEntity<SearchResultDto> search(
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(name = "per_page", defaultValue = "30") int perPage,
            HttpServletRequest request) {

        int p = normalizePage(page);
        int pp = normalizePerPage(perPage);

        PageResult<IssueDto> result = service.search(q, p, pp);

        return ResponseEntity.ok()
                .headers(h -> linkHeader(request, p, pp, result.getTotal())
                        .ifPresent(v -> h.add("Link", v)))
                .body(new SearchResultDto(result.getTotal(), false, result.getItems()));
    }

    // ── 健康检查 ────────────────────────────────────────────────
    @GetMapping("/health")
    public Map<String, Object> health() {
        return Collections.singletonMap("ok", (Object) Boolean.TRUE);
    }

    // ── 工具 ────────────────────────────────────────────────────

    private static int normalizePage(int page) {
        return Math.max(1, page);
    }

    /** 跟 GitHub 一样上限 100，防止有人 per_page=99999 把库拖死 */
    private static int normalizePerPage(int perPage) {
        return Math.min(100, Math.max(1, perPage));
    }

    /**
     * 拼 Link 分页头。前端只判断是否含 rel="next"（api.js:70），
     * 但把 prev/first/last 都补齐，行为更贴近 GitHub。
     *
     * 注意：还必须在 CORS 里把 Link 加进 exposedHeaders，
     * 否则跨域时浏览器根本不让前端读到它。见 CorsConfig。
     */
    private static Optional<String> linkHeader(HttpServletRequest request,
                                               int page, int perPage, long total) {
        int lastPage = (int) Math.max(1, Math.ceil((double) total / perPage));
        List<String> parts = new ArrayList<>();

        if (page < lastPage) {
            parts.add(link(request, page + 1, perPage, "next"));
            parts.add(link(request, lastPage, perPage, "last"));
        }
        if (page > 1) {
            parts.add(link(request, 1, perPage, "first"));
            parts.add(link(request, page - 1, perPage, "prev"));
        }

        return parts.isEmpty() ? Optional.empty() : Optional.of(String.join(", ", parts));
    }

    private static String link(HttpServletRequest request, int page, int perPage, String rel) {
        UriComponentsBuilder b = UriComponentsBuilder.fromUriString(request.getRequestURL().toString());

        // 原样保留其余查询参数（state / labels / q ...），只覆盖分页那两个。
        // 用 getParameterMap 而不是 getQueryString：后者在 MockMvc 下是 null，
        // 依赖它会让「Link 保留参数」这件事没法被测到。
        request.getParameterMap().forEach((name, values) -> {
            if (!"page".equals(name) && !"per_page".equals(name)) {
                b.queryParam(name, (Object[]) values);
            }
        });
        b.queryParam("page", page).queryParam("per_page", perPage);

        return "<" + b.encode().toUriString() + ">; rel=\"" + rel + "\"";
    }
}
