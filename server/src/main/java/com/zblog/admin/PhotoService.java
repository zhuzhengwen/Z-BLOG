package com.zblog.admin;

import com.zblog.domain.Photo;
import com.zblog.domain.Post;
import com.zblog.domain.User;
import com.zblog.repo.PhotoRepository;
import com.zblog.repo.PostRepository;
import com.zblog.repo.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/** 相册照片的增删改查 */
@Service
@Transactional(readOnly = true)
public class PhotoService {

    private final PhotoRepository photos;
    private final UploadService uploads;
    private final PostRepository posts;
    private final UserRepository users;

    public PhotoService(PhotoRepository photos, UploadService uploads, PostRepository posts, UserRepository users) {
        this.photos = photos;
        this.uploads = uploads;
        this.posts = posts;
        this.users = users;
    }

    /**
     * 上传时没填标题就用原始文件名（去掉扩展名）当标题。
     *
     * 存盘后的文件名是一串 UUID，拿它当标题没有意义；而 App 的相册上传本来
     * 就没有「标题」这一栏，于是每张图在列表里都是「未命名」。原始文件名
     * （IMG_2034、海边 之类）虽然朴素，至少能认出是哪张。
     */
    public static String titleOrFileName(String title, String originalFilename) {
        if (StringUtils.hasText(title)) return title.trim();
        if (!StringUtils.hasText(originalFilename)) return "";
        String name = originalFilename.trim().replace('\\', '/');
        int slash = name.lastIndexOf('/');
        if (slash >= 0) name = name.substring(slash + 1);
        int dot = name.lastIndexOf('.');
        if (dot > 0) name = name.substring(0, dot);
        return name.length() > 60 ? name.substring(0, 60) : name;
    }

    /** album 传空表示不限；传具体相册名只看那一个 */
    public List<PhotoDto> list(String album) {
        List<Photo> found = StringUtils.hasText(album)
                ? photos.findByAlbumOrderBySortOrderAscIdDesc(album.trim())
                : photos.findAllByOrderByAlbumAscSortOrderAscIdDesc();

        // 站点相册是全站视图，把所有人的「资料照片」（头像/背景墙/个人照片）滤掉——
        // 那些只在各自的资料卡里展示，不该混进相册。
        found = dropProfilePhotos(found, users.findAll());
        return toDtos(found);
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

        // 空间相册里滤掉空间主人的资料照片（头像/背景墙/个人照片）——只在资料卡展示。
        found = dropProfilePhotos(found, Collections.singletonList(space));
        return toDtos(found);
    }

    /**
     * 从一批照片里剔除「资料照片」：头像 avatarUrl、背景墙 coverUrl、以及个人照片
     * photos（换行分隔）里的每个 URL。这些图属于各自的资料卡，历史上曾被顺手写进
     * photos 表（addToAlbum 默认 true 的老口子），这里在展示层统一滤掉，不动库、不删文件。
     */
    private List<Photo> dropProfilePhotos(List<Photo> found, Collection<User> owners) {
        Set<String> profileUrls = new HashSet<>();
        for (User u : owners) collectProfileUrls(u, profileUrls);
        if (profileUrls.isEmpty()) return found;
        return found.stream()
                .filter(p -> p.getUrl() == null || !profileUrls.contains(p.getUrl().trim()))
                .collect(Collectors.toList());
    }

    private static void collectProfileUrls(User u, Set<String> out) {
        if (u == null) return;
        if (StringUtils.hasText(u.getAvatarUrl())) out.add(u.getAvatarUrl().trim());
        if (StringUtils.hasText(u.getCoverUrl())) out.add(u.getCoverUrl().trim());
        if (StringUtils.hasText(u.getPhotos())) {
            for (String line : u.getPhotos().split("\n")) {
                String s = line.trim();
                if (!s.isEmpty()) out.add(s);
            }
        }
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

    /** 带缩略图的 DTO 转换（单张：现查它来自哪篇文章，一次 LIKE 查询） */
    private PhotoDto toDto(Photo p) {
        return toDto(p, posts.findUsing(p.getUrl()).stream().findFirst().orElse(null));
    }

    private PhotoDto toDto(Photo p, Post article) {
        return PhotoDto.of(p, uploads.thumbUrlFor(p.getUrl()), uploads.mediumUrlFor(p.getUrl()), article);
    }

    /**
     * 一批照片转 DTO。来源文章（part 4：相册里标出「来自《标题》· 作者」）一次性
     * 把文章都取来在内存里按 URL 匹配，避免逐张查库（N+1）。个人博客文章量不大，
     * 这样比每张一条 LIKE 查询划算。
     */
    private List<PhotoDto> toDtos(List<Photo> found) {
        if (found.isEmpty()) return Collections.emptyList();
        List<Post> allPosts = posts.findAll();
        List<PhotoDto> out = new ArrayList<>(found.size());
        for (Photo p : found) {
            out.add(toDto(p, firstArticleUsing(allPosts, p.getUrl())));
        }
        return out;
    }

    /** allPosts 里正文引用了这个 URL 的、最早发布的一篇；没有就 null */
    private static Post firstArticleUsing(List<Post> allPosts, String url) {
        if (!StringUtils.hasText(url)) return null;
        Post best = null;
        for (Post p : allPosts) {
            String body = p.getBody();
            if (body != null && body.contains(url)
                    && (best == null || p.getCreatedAt().isBefore(best.getCreatedAt()))) {
                best = p;
            }
        }
        return best;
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

    /**
     * 文章保存时清理「当初上传入库」的照片记录。
     *
     * 触发条件：这篇文章的「图片同步到相册」被关掉了（syncPhotos=false）。
     * 编辑器里插图时默认 addToAlbum=true，上传那一刻就在 photos 表建了记录；
     * 之后编辑文章删图、关开关都不会动到它，照片就永远留在墙上 —— 关掉开关
     * 等于没关。这里在保存文章时把正文里那些图对应的照片记录清掉。
     *
     * 两个保护条件，缺一个都会误删：
     *  1. 所有权：只清文章作者名下（或站长视角下无主）的照片。别人空间里
     *     的同 URL 照片不碰 —— 注册用户不能因为在自己的文章里贴了张站长的
     *     图，就把站长的相册记录删掉。
     *  2. 还有别的文章在用：只要还有一篇开着同步的文章正文带着这张图，
     *     记录就留着 —— 那张图还在相册里展示，删了会丢它的元数据。
     *
     * @param body       文章正文，从里面提取图片 URL
     * @param excludeId  正在保存的这篇文章，不算「别的文章」
     * @param author     文章作者，用来限定能删谁的照片
     * @param privileged 站长路径 true：能碰无主照片和作者的照片；注册用户
     *                   路径 false：只能碰自己名下的
     * @return 删掉的记录数
     */
    @Transactional
    public int cleanupArticlePhotos(String body, Long excludeId, User author, boolean privileged) {
        if (author == null || !StringUtils.hasText(body)) return 0;

        Set<String> urls = extractImageUrls(body);
        if (urls.isEmpty()) return 0;

        int removed = 0;
        for (Photo photo : photos.findByUrlIn(urls)) {
            boolean deletable = Boolean.TRUE.equals(privileged)
                    ? (photo.getOwner() == null || photo.getOwner().getId().equals(author.getId()))
                    : (photo.getOwner() != null && photo.getOwner().getId().equals(author.getId()));
            if (!deletable) continue;
            if (posts.countOtherPostsUsing(excludeId, photo.getUrl()) > 0) continue;
            photos.delete(photo);
            removed++;
        }
        return removed;
    }

    /**
     * 文章保存时把正文里的站内图片补进相册记录（「图片同步到相册」开着时）。
     *
     * 开关的状态原本是在【上传那一刻】读的：编辑器插图时把 addToAlbum 跟着开关一起
     * 发给后端，开着才建 photos 记录。于是先插图、后打开开关（新文章默认关），那张图
     * 就永远没有记录 —— 前台照片墙从正文实时提取，照样看得到它；图片管理读的是
     * photos 表，什么也没有。同一张图一边在墙上、一边不在管理里，就是这么来的。
     *
     * 这里在保存时按开关的【当前】状态补齐，和 cleanupArticlePhotos 正好一对：
     * 关掉就清、打开就补，以保存那一刻为准，不再取决于插图和拨开关的先后顺序。
     *
     * 几条界限：
     *  1. 只补站内上传的图（/uploads/...）。外链不是本站的文件，管理不了也删不掉，
     *     它在照片墙上由正文提取那一路负责显示。
     *  2. 已经有记录的 URL 不重复建 —— 谁名下的都算。
     *  3. 作者的资料图（头像/背景墙/个人照片）不补：那些本来就被展示层滤掉。
     *
     * 副作用是明确的：同步开着时在图片管理里删掉文章配图，下次保存这篇文章又会补
     * 回来。这是对的 —— 只要同步开着，这张图就还挂在照片墙上，记录不该缺席；真要
     * 让它消失，关掉这篇文章的同步开关。
     *
     * @return 新建的记录数
     */
    @Transactional
    public int backfillArticlePhotos(String body, User author, boolean privileged) {
        if (!StringUtils.hasText(body)) return 0;

        Set<String> urls = new LinkedHashSet<>();
        for (String url : extractImageUrls(body)) {
            if (url.startsWith("/uploads/")) urls.add(url);
        }
        if (urls.isEmpty()) return 0;

        for (Photo existing : photos.findByUrlIn(urls)) {
            if (existing.getUrl() != null) urls.remove(existing.getUrl().trim());
        }

        Set<String> profileUrls = new HashSet<>();
        collectProfileUrls(author, profileUrls);
        urls.removeAll(profileUrls);
        if (urls.isEmpty()) return 0;

        // 站长路径沿用 /api/admin/upload 的归属口径：无主 = 站点公共内容。
        User owner = Boolean.TRUE.equals(privileged) ? null : author;

        int added = 0;
        for (String url : urls) {
            Photo photo = new Photo();
            photo.setCreatedAt(Instant.now());
            photo.setUrl(url);
            photo.setOwner(owner);
            photos.save(photo);
            added++;
        }
        return added;
    }

    /**
     * 从 Markdown 正文里提取图片 URL，和前台照片墙（js/render.js 的
     * extractImages）同一套规则：认 ![](…) 和 <img src="…"> 两种写法，
     * 站内相对路径（/uploads/…）和外链都算。去重、去空白。
     */
    private static final Pattern MD_IMG =
            Pattern.compile("!\\[[^\\]]*]\\(\\s*(/[^\\s)]+|https?://[^\\s)]+)");
    private static final Pattern HTML_IMG =
            Pattern.compile("<img\\b[^>]*?\\bsrc\\s*=\\s*[\"'](/[^\"']+|https?://[^\"']+)[\"']",
                    Pattern.CASE_INSENSITIVE);

    static Set<String> extractImageUrls(String markdown) {
        Set<String> urls = new LinkedHashSet<>();
        if (!StringUtils.hasText(markdown)) return urls;

        Matcher md = MD_IMG.matcher(markdown);
        while (md.find()) {
            String url = md.group(1).trim();
            if (StringUtils.hasText(url)) urls.add(url);
        }
        Matcher tag = HTML_IMG.matcher(markdown);
        while (tag.find()) {
            String url = tag.group(1).trim();
            if (StringUtils.hasText(url)) urls.add(url);
        }
        return urls;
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
