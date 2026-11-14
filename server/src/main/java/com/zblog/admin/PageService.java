package com.zblog.admin;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zblog.domain.Page;
import com.zblog.repo.PageRepository;
import org.springframework.http.HttpStatus;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Objects;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * 搭建页面的增删改查。
 *
 * 服务端刻意【不认识】区块类型：layout 只校验「是不是一个 JSON 数组、大不大」，
 * 具体有哪些 type、各自什么字段由前端的 js/blocks.js 说了算。
 * 这样加一个新区块只改一处，不必前后端各改一遍再对齐。
 */
@Service
@Transactional(readOnly = true)
public class PageService {

    /** 够放几十个区块了；再大多半是前端出了 bug 在疯狂追加 */
    private static final int MAX_LAYOUT_CHARS = 512 * 1024;

    private static final Pattern SLUG = Pattern.compile("[a-z0-9][a-z0-9-]{0,63}");
    private static final String ABOUT_SLUG = "about";
    private static final String ABOUT_BLOCK_ID = "about-body";
    private static final TypeReference<List<Map<String, Object>>> BLOCKS =
            new TypeReference<List<Map<String, Object>>>() { };

    private final PageRepository pages;
    private final ObjectMapper json;

    public PageService(PageRepository pages, ObjectMapper json) {
        this.pages = pages;
        this.json = json;
    }

    public List<PageDto> listAll() {
        return pages.findAllByOrderByTitleAsc().stream()
                .map(this::toDto)
                .collect(Collectors.toList());
    }

    /** 前台用：只给已发布的，且只带 slug/title 这些索引信息 */
    public List<PageDto> listPublished() {
        return pages.findByPublishedTrueOrderByTitleAsc().stream()
                .map(this::toDto)
                .collect(Collectors.toList());
    }

    public PageDto get(Long id) {
        return toDto(mustFind(id));
    }

    public AboutPageContent getAbout() {
        return pages.findBySlug(ABOUT_SLUG)
                .map(this::aboutContent)
                .orElseGet(() -> new AboutPageContent("关于我", "", null));
    }

    @Transactional
    public AboutPageContent saveAbout(AboutPageContent content) {
        Page page = pages.lockAbout().orElse(null);
        String updatedAt = page == null ? null : page.getUpdatedAt().toString();
        if (!Objects.equals(content.getUpdatedAt(), updatedAt)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "关于我已在别处修改，请复制正文后重新打开编辑器");
        }
        if (page == null) {
            page = new Page();
            page.setSlug(ABOUT_SLUG);
        }

        String title = content.getTitle() == null ? "" : content.getTitle().trim();
        if (title.isEmpty() || title.length() > 128) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "标题需要填写，最多 128 个字符");
        }
        String body = content.getBody() == null ? "" : content.getBody();
        List<Map<String, Object>> blocks = readBlocks(page.getLayout());
        Map<String, Object> block = aboutBlock(blocks).orElse(null);
        if (block != null || StringUtils.hasText(body)) {
            if (block == null) {
                block = new LinkedHashMap<>();
                blocks.add(block);
            }
            block.put("id", ABOUT_BLOCK_ID);
            block.put("type", "markdown");
            block.put("visible", StringUtils.hasText(body));
            Map<String, Object> props = new LinkedHashMap<>(blockProps(block));
            props.put("content", body);
            block.put("props", props);
        }

        try {
            page.setLayout(validLayout(json.writeValueAsString(blocks)));
        } catch (IOException e) {
            throw new IllegalStateException("无法保存关于我正文", e);
        }
        page.setTitle(title);
        page.setPublished(blocks.stream().anyMatch(PageService::visibleBlock));
        page.setUpdatedAt(Instant.now().truncatedTo(ChronoUnit.MICROS));
        try {
            return aboutContent(pages.saveAndFlush(page));
        } catch (DataIntegrityViolationException e) {
            if (updatedAt == null) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "关于我已在别处创建，请重新打开编辑器", e);
            }
            throw e;
        }
    }

    private AboutPageContent aboutContent(Page page) {
        String body = aboutBlock(readBlocks(page.getLayout()))
                .map(block -> blockProps(block).get("content"))
                .filter(String.class::isInstance)
                .map(String.class::cast)
                .orElse("");
        return new AboutPageContent(page.getTitle(), body, page.getUpdatedAt().toString());
    }

    private List<Map<String, Object>> readBlocks(String raw) {
        try {
            List<Map<String, Object>> blocks = json.readValue(raw, BLOCKS);
            return blocks == null ? new ArrayList<>() : blocks;
        } catch (IOException e) {
            throw new IllegalStateException("关于我页面的区块无法读取", e);
        }
    }

    private Optional<Map<String, Object>> aboutBlock(List<Map<String, Object>> blocks) {
        Optional<Map<String, Object>> managed = blocks.stream()
                .filter(block -> block != null && "markdown".equals(block.get("type")) && ABOUT_BLOCK_ID.equals(block.get("id")))
                .findFirst();
        if (managed.isPresent()) return managed;
        return blocks.stream().filter(block -> visibleBlock(block) && "markdown".equals(block.get("type"))).findFirst();
    }

    private static boolean visibleBlock(Map<String, Object> block) {
        return block != null && block.get("type") instanceof String && !Boolean.FALSE.equals(block.get("visible"));
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> blockProps(Map<String, Object> block) {
        Object props = block.get("props");
        return props instanceof Map ? (Map<String, Object>) props : Collections.emptyMap();
    }

    /** 前台按 slug 取，未发布的当作不存在 */
    public Optional<PageDto> published(String slug) {
        return pages.findBySlugAndPublishedTrue(slug).map(this::toDto);
    }

    @Transactional
    public PageDto create(PageRequest req) {
        String slug = validSlug(req);

        if (pages.findBySlug(slug).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "已经有一个页面用了 /" + slug);
        }

        Page page = new Page();
        page.setSlug(slug);
        page.setCreatedAt(Instant.now());
        apply(page, req);

        return toDto(pages.save(page));
    }

    @Transactional
    public PageDto update(Long id, PageRequest req) {
        Page page = mustFind(id);

        // slug 允许改，但 home 不行：前台靠这个固定 slug 认首页
        if (StringUtils.hasText(req.getSlug()) && !req.getSlug().equals(page.getSlug())) {
            if (Page.HOME_SLUG.equals(page.getSlug())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "首页的地址不能改");
            }
            String slug = validSlug(req);
            Optional<Page> clash = pages.findBySlug(slug);
            if (clash.isPresent() && !clash.get().getId().equals(id)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "已经有一个页面用了 /" + slug);
            }
            page.setSlug(slug);
        }

        apply(page, req);
        return toDto(pages.save(page));
    }

    @Transactional
    public void delete(Long id) {
        Page page = mustFind(id);
        if (Page.HOME_SLUG.equals(page.getSlug())) {
            // 删了就没法再建回来（slug 唯一但前台只认 'home'），不如禁掉，需要的话取消发布即可
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "首页不能删除，不想用就取消发布");
        }
        pages.delete(page);
    }

    // ── 内部 ────────────────────────────────────────────────

    private void apply(Page page, PageRequest req) {
        if (!StringUtils.hasText(req.getTitle())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "页面标题不能为空");
        }
        page.setTitle(req.getTitle().trim());
        page.setDescription(req.getDescription() == null ? "" : req.getDescription().trim());
        page.setLayout(validLayout(req.getLayout()));
        page.setPublished(Boolean.TRUE.equals(req.getPublished()));
        page.setUpdatedAt(Instant.now());
    }

    private String validSlug(PageRequest req) {
        String slug = req.getSlug() == null ? "" : req.getSlug().trim().toLowerCase(Locale.ROOT);
        if (!SLUG.matcher(slug).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "地址只能用小写字母、数字和连字符，例如 about-me");
        }
        return slug;
    }

    /**
     * 只校验形状，不校验内容：必须是 JSON 数组，且不能大得离谱。
     * 里面的 type 认不认识由前端判断 —— 前端认不出的区块会渲染成一句提示，
     * 而不是让整页崩掉。
     */
    private String validLayout(String raw) {
        String layout = StringUtils.hasText(raw) ? raw.trim() : "[]";

        if (layout.length() > MAX_LAYOUT_CHARS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "页面内容过大");
        }
        try {
            json.readValue(layout, BLOCKS);
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "页面结构不是合法的区块数组");
        }
        return layout;
    }

    private int blockCount(Page page) {
        try {
            return readBlocks(page.getLayout()).size();
        } catch (IllegalStateException e) {
            return 0;   // 存进去时校验过，这里再炸也不该连累列表
        }
    }

    private PageDto toDto(Page page) {
        return PageDto.of(page, blockCount(page));
    }

    private Page mustFind(Long id) {
        return pages.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "页面不存在"));
    }
}
