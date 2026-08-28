package com.zblog.admin;

import com.zblog.domain.Photo;
import com.zblog.domain.User;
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
    private final UploadService uploads;

    public PhotoService(PhotoRepository photos, UploadService uploads) {
        this.photos = photos;
        this.uploads = uploads;
    }

    /** album 传空表示不限；传具体相册名只看那一个 */
    public List<PhotoDto> list(String album) {
        List<Photo> found = StringUtils.hasText(album)
                ? photos.findByAlbumOrderBySortOrderAscIdDesc(album.trim())
                : photos.findAllByOrderByAlbumAscSortOrderAscIdDesc();

        return found.stream().map(this::toDto).collect(Collectors.toList());
    }

    /**
     * 某个人空间里的照片。
     *
     * space 是空间主人。站长的空间额外带上 owner_id 为空的历史照片 ——
     * 那些是 V7 之前传的，没有归属，当作站点公共内容。
     */
    public List<PhotoDto> listInSpace(User space, String album) {
        if (space == null) return list(album);

        boolean includeUnowned = Boolean.TRUE.equals(space.getOwner());
        List<Photo> found = StringUtils.hasText(album)
                ? photos.findInSpaceByAlbum(space.getId(), includeUnowned, album.trim())
                : photos.findInSpace(space.getId(), includeUnowned);

        return found.stream().map(this::toDto).collect(Collectors.toList());
    }

    /** 现有的相册名，供后台下拉选择 */
    public List<String> albums() {
        return albumsOf(photos.findAllByOrderByAlbumAscSortOrderAscIdDesc());
    }

    /** 某个人空间里的相册名 */
    public List<String> albumsInSpace(User space) {
        if (space == null) return albums();
        return albumsOf(photos.findInSpace(space.getId(), Boolean.TRUE.equals(space.getOwner())));
    }

    private static List<String> albumsOf(List<Photo> source) {
        Set<String> names = new LinkedHashSet<>();
        for (Photo p : source) {
            if (StringUtils.hasText(p.getAlbum())) names.add(p.getAlbum());
        }
        return new ArrayList<>(names);
    }

    @Transactional
    public PhotoDto create(PhotoRequest req) {
        return create(req, null);
    }

    /** owner 传 null 表示不归属任何人（站点公共内容） */
    @Transactional
    public PhotoDto create(PhotoRequest req, User owner) {
        if (req == null || !StringUtils.hasText(req.getUrl())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "图片地址不能为空");
        }

        Photo photo = new Photo();
        photo.setCreatedAt(Instant.now());
        photo.setUrl(req.getUrl().trim());
        photo.setOwner(owner);
        apply(photo, req);

        return toDto(photos.save(photo));
    }

    @Transactional
    public PhotoDto update(Long id, PhotoRequest req) {
        return update(id, req, null);
    }

    /**
     * requiredOwner 非空时，只允许改自己的照片。
     *
     * 不属于你时返回 404 而不是 403：403 等于确认了这个 id 存在，
     * 白送一个可以遍历的存在性探针。
     */
    @Transactional
    public PhotoDto update(Long id, PhotoRequest req, User requiredOwner) {
        Photo photo = requiredOwner == null ? mustFind(id) : mustOwn(id, requiredOwner);

        // url 允许不传：后台改标题时没必要把地址也回传一遍
        if (StringUtils.hasText(req.getUrl())) {
            photo.setUrl(req.getUrl().trim());
        }
        apply(photo, req);

        return toDto(photos.save(photo));
    }

    @Transactional
    public void delete(Long id) {
        delete(id, null);
    }

    @Transactional
    public void delete(Long id, User requiredOwner) {
        // 只删库里的记录，磁盘上的文件留着：同一张图可能已经被插进文章正文，
        // 顺手删文件会让那些文章裂图。清磁盘是另一件事，得单独做。
        photos.delete(requiredOwner == null ? mustFind(id) : mustOwn(id, requiredOwner));
    }

    private Photo mustOwn(Long id, User owner) {
        Photo photo = mustFind(id);
        boolean mine = photo.getOwner() != null && photo.getOwner().getId().equals(owner.getId());
        // 无主照片归站长，所以站长也能改它们
        boolean unownedAndImOwner = photo.getOwner() == null && Boolean.TRUE.equals(owner.getOwner());

        if (!mine && !unownedAndImOwner) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "照片不存在");
        }
        return photo;
    }

    // ── 内部 ────────────────────────────────────────────────

    /** 带缩略图的 DTO 转换 */
    private PhotoDto toDto(Photo p) {
        return PhotoDto.of(p, uploads.thumbUrlFor(p.getUrl()), uploads.mediumUrlFor(p.getUrl()));
    }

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
