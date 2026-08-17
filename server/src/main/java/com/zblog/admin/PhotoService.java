package com.zblog.admin;

import com.zblog.domain.Photo;
import com.zblog.repo.PhotoRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/** 相册照片的增删改查 */
@Service
@Transactional(readOnly = true)
public class PhotoService {

    private final PhotoRepository photos;

    public PhotoService(PhotoRepository photos) {
        this.photos = photos;
    }

    /** album 传空表示不限；传具体相册名只看那一个 */
    public List<PhotoDto> list(String album) {
        List<Photo> found = StringUtils.hasText(album)
                ? photos.findByAlbumOrderBySortOrderAscIdDesc(album.trim())
                : photos.findAllByOrderByAlbumAscSortOrderAscIdDesc();

        return found.stream().map(PhotoDto::of).collect(Collectors.toList());
    }

    /** 现有的相册名，供后台下拉选择 */
    public List<String> albums() {
        Set<String> names = new LinkedHashSet<>();
        for (Photo p : photos.findAllByOrderByAlbumAscSortOrderAscIdDesc()) {
            if (StringUtils.hasText(p.getAlbum())) names.add(p.getAlbum());
        }
        return new ArrayList<>(names);
    }

    @Transactional
    public PhotoDto create(PhotoRequest req) {
        if (req == null || !StringUtils.hasText(req.getUrl())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "图片地址不能为空");
        }

        Photo photo = new Photo();
        photo.setCreatedAt(Instant.now());
        photo.setUrl(req.getUrl().trim());
        apply(photo, req);

        return PhotoDto.of(photos.save(photo));
    }

    @Transactional
    public PhotoDto update(Long id, PhotoRequest req) {
        Photo photo = mustFind(id);

        // url 允许不传：后台改标题时没必要把地址也回传一遍
        if (StringUtils.hasText(req.getUrl())) {
            photo.setUrl(req.getUrl().trim());
        }
        apply(photo, req);

        return PhotoDto.of(photos.save(photo));
    }

    @Transactional
    public void delete(Long id) {
        // 只删库里的记录，磁盘上的文件留着：同一张图可能已经被插进文章正文，
        // 顺手删文件会让那些文章裂图。清磁盘是另一件事，得单独做。
        photos.delete(mustFind(id));
    }

    // ── 内部 ────────────────────────────────────────────────

    private void apply(Photo photo, PhotoRequest req) {
        photo.setTitle(trimTo(req.getTitle(), 255));
        photo.setAlbum(trimTo(req.getAlbum(), 64));
        photo.setDescription(trimTo(req.getDescription(), 512));
        if (req.getSortOrder() != null) {
            photo.setSortOrder(req.getSortOrder());
        }
        photo.setTakenAt(parseInstant(req.getTakenAt()));
    }

    private Photo mustFind(Long id) {
        return photos.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "照片不存在"));
    }

    private static String trimTo(String raw, int max) {
        String v = raw == null ? "" : raw.trim();
        return v.length() > max ? v.substring(0, max) : v;
    }

    /**
     * 拍摄时间：接受完整 ISO 时刻，也接受 yyyy-MM-dd —— 后台那个日期选择器
     * 给出来的就是后者，按 UTC 零点补齐。
     */
    private static Instant parseInstant(String raw) {
        if (!StringUtils.hasText(raw)) return null;
        String v = raw.trim();
        try {
            if (v.matches("\\d{4}-\\d{2}-\\d{2}")) {
                return Instant.parse(v + "T00:00:00Z");
            }
            return Instant.parse(v);
        } catch (DateTimeParseException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "拍摄时间格式不对：" + v);
        }
    }
}
