package com.zblog.api;

import com.zblog.api.dto.AuthorDto;
import com.zblog.api.dto.CommentDto;
import com.zblog.api.dto.LabelDto;
import com.zblog.api.dto.PostDto;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 前台读文章的公开接口。
 *
 * 前身是 GithubCompatController —— 一层把自己伪装成 api.github.com 的兼容层
 * （/repos/{owner}/{repo}/issues、Link 分页头、search 的查询语法…）。那层壳
 * 是 v1 迁到 v2 时为了不改前端而留的过渡，数据早就不在 GitHub 了，留着只会
 * 让每个读代码的人先问一句「我们跟 GitHub 什么关系」。
 *
 * 现在就是普通的 REST：分页信息放在响应体里（不用再读 Link 头，
 * 也就不必在 CORS 里额外暴露它），参数名照实起。
 */
@RestController
@RequestMapping("/api")
public class PostController {

    /** 一页最多给这么多，防止有人 perPage=99999 把库拖死 */
    private static final int MAX_PER_PAGE = 100;

    private final BlogService service;

    public PostController(BlogService service) {
        this.service = service;
    }

    /**
     * 文章列表 / 搜索。
     *
     * u      看谁的空间，不传就是全站
     * label  逗号分隔，多个表示「同时含有」
     * menu   按栏目菜单筛
     * excludeMoments  排除动态栏目
     * q      关键词，匹配标题和正文
     */
    @GetMapping("/posts")
    public Map<String, Object> listPosts(
            @RequestParam(required = false, name = "u") String space,
            @RequestParam(defaultValue = "open") String state,
            @RequestParam(required = false) String label,
            @RequestParam(required = false) Long menu,
            @RequestParam(defaultValue = "false") boolean excludeMoments,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "30") int perPage,
            @RequestParam(defaultValue = "created") String sort,
            @RequestParam(defaultValue = "desc") String direction) {

        int p = Math.max(1, page);
        int pp = Math.min(MAX_PER_PAGE, Math.max(1, perPage));

        PageResult<PostDto> result = service.listPosts(space, state, label, menu, excludeMoments, q, p, pp, sort, direction);

        Map<String, Object> body = new HashMap<String, Object>();
        body.put("items", result.getItems());
        body.put("total", result.getTotal());
        body.put("page", p);
        body.put("perPage", pp);
        // 前端翻页只关心这一个布尔值，让它自己拿 total 去算容易算错
        body.put("hasNext", (long) p * pp < result.getTotal());
        return body;
    }

    @GetMapping("/posts/{number:\\d+}")
    public PostDto getPost(@PathVariable int number) {
        return service.getPost(number)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "文章不存在"));
    }

    @GetMapping("/posts/{number:\\d+}/comments")
    public List<CommentDto> listComments(@PathVariable int number) {
        return service.listComments(number)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "文章不存在"));
    }

    /** 某篇文章的点赞人列表：给文章详情页底部「N 人点过赞」用 */
    @GetMapping("/posts/{number:\\d+}/likers")
    public List<AuthorDto> listLikers(@PathVariable int number) {
        return service.listLikers(number)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "文章不存在"));
    }

    @GetMapping("/labels")
    public List<LabelDto> listLabels() {
        return service.listLabels();
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        return Collections.singletonMap("ok", (Object) Boolean.TRUE);
    }
}
