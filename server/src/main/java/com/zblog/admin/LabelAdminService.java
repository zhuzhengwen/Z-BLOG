package com.zblog.admin;

import com.zblog.domain.Label;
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

    public List<AdminLabelDto> list() {
        return labels.findAllByOrderByNameAsc().stream()
                .map(l -> new AdminLabelDto(
                        l.getId(),
                        l.getName(),
                        l.getColor(),
                        l.getDescription() == null ? "" : l.getDescription(),
                        labels.countPosts(l.getId())))
                .collect(Collectors.toList());
    }

    @Transactional
    public AdminLabelDto create(LabelRequest req) {
        String name = validName(req);

        if (labels.findByName(name).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "标签「" + name + "」已存在");
        }

        Label label = new Label();
        label.setName(name);
        label.setColor(MenuService.normalizeColor(req.getColor()));
        label.setDescription(description(req));

        return toDto(labels.save(label));
    }

    @Transactional
    public AdminLabelDto update(Long id, LabelRequest req) {
        String name = validName(req);
        Label label = mustFind(id);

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
    public void delete(Long id, boolean force) {
        Label label = mustFind(id);
        long used = labels.countPosts(id);

        if (used > 0 && !force) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "还有 " + used + " 篇文章在用这个标签，确认要删就再点一次");
        }
        labels.delete(label);
    }

    // ── 内部 ────────────────────────────────────────────────

    private AdminLabelDto toDto(Label l) {
        return new AdminLabelDto(l.getId(), l.getName(), l.getColor(),
                l.getDescription() == null ? "" : l.getDescription(),
                labels.countPosts(l.getId()));
    }

    private String validName(LabelRequest req) {
        if (req == null || !StringUtils.hasText(req.getName())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "标签名不能为空");
        }
        String name = req.getName().trim();
        if (name.length() > 64) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "标签名过长（最多 64 字）");
        }
        return name;
    }

    private String description(LabelRequest req) {
        String d = req.getDescription() == null ? "" : req.getDescription().trim();
        return d.length() > 255 ? d.substring(0, 255) : d;
    }

    private Label mustFind(Long id) {
        return labels.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "标签不存在"));
    }
}
