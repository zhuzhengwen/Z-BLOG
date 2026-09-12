package com.zblog.admin;

import com.zblog.domain.Label;
import com.zblog.domain.User;
import com.zblog.repo.LabelRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

/**
 * 标签管理。
 *
 * 注意重命名是【原地改】而不是删旧建新：labels.id 不变，post_labels
 * 里的关联就全都跟着走，所有引用这个标签的文章无需改动。
 */
@Service
@Transactional(readOnly = true)
public class LabelAdminService {

    private final LabelRepository labels;

    public LabelAdminService(LabelRepository labels) {
        this.labels = labels;
    }

    /** 全站所有标签（站长视角） */
    public List<AdminLabelDto> list() {
        return labels.findAllByOrderByNameAsc().stream()
                .map(this::toDto)
                .collect(Collectors.toList());
    }

    /** 某人创建的标签（注册用户在后台只看/管自己建的） */
    public List<AdminLabelDto> listOwnedBy(User me) {
        if (me == null) return java.util.Collections.emptyList();
        return labels.findByOwnerIdOrderByNameAsc(me.getId()).stream()
                .map(this::toDto)
                .collect(Collectors.toList());
    }

    @Transactional
    public AdminLabelDto create(LabelRequest req, User owner) {
        String name = validName(req);

        if (labels.findByName(name).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "标签「" + name + "」已存在");
        }

        Label label = new Label();
        label.setName(name);
        label.setColor(MenuService.normalizeColor(req.getColor()));
        label.setDescription(description(req));
        label.setOwner(owner);

        return toDto(labels.save(label));
    }

    @Transactional
    public AdminLabelDto update(Long id, LabelRequest req, User actor) {
        String name = validName(req);
        Label label = mustEdit(id, actor);

        Optional<Label> clash = labels.findByName(name);
        if (clash.isPresent() && !clash.get().getId().equals(id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "标签「" + name + "」已存在");
        }

        label.setName(name);
        label.setColor(MenuService.normalizeColor(req.getColor()));
        label.setDescription(description(req));

        return toDto(labels.save(label));
    }

    /**
     * 删除标签。
     *
     * post_labels 上有 ON DELETE CASCADE，关联行会自己消失，文章本身不受影响。
     * 但标签下还挂着文章时要求带 force=true，避免手滑点掉一个用了几十篇的分类。
     */
    @Transactional
    public void delete(Long id, boolean force, User actor) {
        Label label = mustEdit(id, actor);
        long used = labels.countPosts(id);

        if (used > 0 && !force) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "还有 " + used + " 篇文章在用这个标签，确认要删就再点一次");
        }
        labels.delete(label);
    }

    // ── 内部 ────────────────────────────────────────────────

    private AdminLabelDto toDto(Label l) {
        User owner = l.getOwner();
        String ownerLogin = owner == null ? "" : owner.getLogin();
        String ownerName = owner == null
                ? ""
                : (owner.getName() != null && !owner.getName().isEmpty() ? owner.getName() : owner.getLogin());
        return new AdminLabelDto(l.getId(), l.getName(), l.getColor(),
                l.getDescription() == null ? "" : l.getDescription(),
                labels.countPosts(l.getId()),
                ownerName, ownerLogin);
    }

    /**
     * 找到标签并校验 actor 有没有权改它：站长能改所有人的；注册用户只能改自己
     * 创建的。无主标签（历史/创建者已注销）只有站长能动。为不泄露「存在但无权」，
     * 越权和不存在都回 404。
     */
    private Label mustEdit(Long id, User actor) {
        Label label = mustFind(id);
        boolean imSiteOwner = actor != null && Boolean.TRUE.equals(actor.getOwner());
        boolean mine = actor != null && label.getOwner() != null
                && label.getOwner().getId().equals(actor.getId());
        if (!imSiteOwner && !mine) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "标签不存在");
        }
        return label;
    }

    private String validName(LabelRequest req) {
        if (req == null || !StringUtils.hasText(req.getName())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "标签名不能为空");
        }
        String name = req.getName().trim();
        if (name.length() > 64) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "标签名过长（最多 64 字）");
        }
        // 标签名会被前台拼进 HTML（徽章、时间线），而建标签的不只有站长 ——
        // /api/me/labels 对任何注册用户开放。前端已经转义，这里再挡一道：
        // 尖括号和引号是注入的必需品，标签名里也从来用不到它们。
        if (HTML_UNSAFE.matcher(name).find()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "标签名不能包含 < > \" ' \\ 这些字符");
        }
        return name;
    }

    /** 尖括号、引号、反斜杠，以及控制字符 */
    private static final java.util.regex.Pattern HTML_UNSAFE =
            java.util.regex.Pattern.compile("[<>\"'\\\\\\p{Cntrl}]");

    private String description(LabelRequest req) {
        String d = req.getDescription() == null ? "" : req.getDescription().trim();
        return d.length() > 255 ? d.substring(0, 255) : d;
    }

    private Label mustFind(Long id) {
        return labels.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "标签不存在"));
    }
}
