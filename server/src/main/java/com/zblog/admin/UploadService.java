package com.zblog.admin;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import javax.annotation.PostConstruct;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Arrays;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * 图片上传。文件落在本地磁盘，通过 /uploads/** 对外提供。
 *
 * 安全上做了三件事：
 *  1) 只认白名单里的扩展名，杜绝上传 .jsp/.html 之类可被解析的东西
 *  2) 文件名一律重新生成（UUID），不采信客户端传来的名字，避免路径穿越
 *  3) 限制单文件大小（见 application.yml 的 spring.servlet.multipart）
 *
 * 性能优化：
 *  - 大图自动压缩到 2560px 以内，减少磁盘和带宽占用
 *  - 自动生成 400px 缩略图（_thumb 后缀），前台列表页用小图，点开看大图
 */
@Service
public class UploadService {

    private static final Logger log = LoggerFactory.getLogger(UploadService.class);

    /**
     * 【不含 svg】。SVG 是 XML，可以内嵌 &lt;script&gt;，而这些文件是从
     * /uploads/** 同源提供的 —— 浏览器直接打开一张上传的 SVG 就等于
     * 在本站执行了上传者的脚本。白名单挡住 .jsp/.html 却放行 .svg，
     * 等于把前门锁了留着后门。要显示矢量图请转成 png 再传。
     *
     * heic/heif：iPhone 默认拍照格式，前端会先转成 JPEG 再上传，
     * 但万一前端没转成功（老浏览器），后端也认这个扩展名——
     * 只不过 ImageIO 读不了，会降级存原文件、不生成缩略图。
     */
    private static final List<String> ALLOWED_EXT = Arrays.asList(
            "jpg", "jpeg", "png", "gif", "webp", "bmp",
            "tiff", "tif",          // 相机 RAW 导出常见格式，TwelveMonkeys 支持
            "heic", "heif",         // iPhone 默认，前端转 JPEG 后上传
            "avif",                 // 新一代格式
            "ico"                   // 图标
    );

    /**
     * 可以做有损压缩的格式：ImageIO（含 TwelveMonkeys 插件）能解码的。
     * gif 不动（保留动图帧），ico 不动（尺寸本来就小）。
     * heic/heif/avif 如果 ImageIO 读不了，会自动降级存原文件。
     */
    private static final List<String> COMPRESSIBLE_EXT = Arrays.asList(
            "jpg", "jpeg", "png", "webp",
            "tiff", "tif", "bmp",
            "heic", "heif", "avif"
    );

    /**
     * 允许上传的音频扩展名。音频不做任何转码/压缩，原样落盘 —— 服务端没有
     * 音频处理库，硬转反而毁音质；歌曲体积由 application.yml 的 multipart 上限兜住。
     * 同样不含任何可被浏览器当脚本解析的类型。
     */
    private static final List<String> ALLOWED_AUDIO_EXT = Arrays.asList(
            "mp3", "m4a", "aac", "ogg", "oga", "wav", "flac", "opus", "weba"
    );

    private static final DateTimeFormatter MONTH = DateTimeFormatter.ofPattern("yyyy/MM");

    /** 原图最大边。超过就等比缩 —— 手机相机出来的 4000~8000px 在网页上纯属浪费 */
    private static final int MAX_EDGE = 2560;

    /** 缩略图短边 */
    private static final int THUMB_WIDTH = 400;

    /**
     * 中等预览图最大边。手机全屏看图用这张：1440px 在手机屏（多为 1080px 宽）上
     * 已经足够清晰，体积却只有 2560px 原图的三分之一左右，打开快很多。
     * 原图短边 ≤ 1440 时不另存预览图，直接用原图（本来就不大）。
     */
    private static final int MEDIUM_EDGE = 1440;

    /** JPEG 压缩质量（0~1）；0.85 在视觉无损和体积之间是个好平衡 */
    private static final float QUALITY = 0.85f;
    private static final float THUMB_QUALITY = 0.75f;
    private static final float MEDIUM_QUALITY = 0.82f;

    private final Path root;

    public UploadService(@Value("${zblog.upload-dir:./uploads}") String uploadDir) {
        this.root = Paths.get(uploadDir).toAbsolutePath().normalize();
    }

    @PostConstruct
    void ensureDir() {
        try {
            Files.createDirectories(root);
        } catch (IOException e) {
            throw new IllegalStateException("无法创建上传目录: " + root, e);
        }
    }

    public Path getRoot() {
        return root;
    }

    /** 存盘并返回可直接放进 Markdown 的 URL */
    public String store(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "没有收到文件");
        }

        String ext = extensionOf(file.getOriginalFilename());
        if (!ALLOWED_EXT.contains(ext)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "只允许上传图片：" + String.join(" / ", ALLOWED_EXT));
        }

        // 按年月分目录，免得单目录堆几千个文件
        String subDir = LocalDate.now().format(MONTH);
        String baseName = UUID.randomUUID().toString().replace("-", "");
        String name = baseName + "." + ext;

        try {
            Path dir = root.resolve(subDir).normalize();
            // 双保险：解析后必须仍在 root 之下
            if (!dir.startsWith(root)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "非法路径");
            }
            Files.createDirectories(dir);

            Path target = dir.resolve(name);

            if (COMPRESSIBLE_EXT.contains(ext)) {
                // 可压缩的图片：读进内存 → 缩到合理尺寸 → 压缩写盘 → 生成缩略图
                BufferedImage original = readImage(file);
                if (original != null) {
                    // 原图压缩
                    BufferedImage compressed = scaleDown(original, MAX_EDGE);
                    writeJpeg(compressed, target, QUALITY);

                    // 缩略图
                    BufferedImage thumb = scaleDown(original, THUMB_WIDTH);
                    Path thumbPath = dir.resolve(baseName + "_thumb.jpg");
                    writeJpeg(thumb, thumbPath, THUMB_QUALITY);

                    // 中等预览图：手机全屏看图用，只有原图明显更大时才值得多存一张
                    if (Math.max(original.getWidth(), original.getHeight()) > MEDIUM_EDGE) {
                        BufferedImage medium = scaleDown(original, MEDIUM_EDGE);
                        writeJpeg(medium, dir.resolve(baseName + "_preview.jpg"), MEDIUM_QUALITY);
                    }

                    // 原图和缩略图都写完了，把扩展名统一成 jpg
                    // （PNG 原图压成 JPEG 后体积大幅缩小，值得换格式）
                    String savedName = baseName + ".jpg";
                    if (!ext.equals("jpg") && !ext.equals("jpeg")) {
                        Path renamed = dir.resolve(savedName);
                        Files.move(target, renamed, StandardCopyOption.REPLACE_EXISTING);
                        name = savedName;
                    }
                } else {
                    // ImageIO 读不了（比如 webp 在某些 JDK 上没解码器），保存原文件
                    saveRaw(file, target);
                }
            } else {
                // gif / bmp —— 直接保存原文件，不做压缩（gif 是动图，压了会丢帧）
                saveRaw(file, target);
            }
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "写入失败: " + e.getMessage());
        }

        return "/uploads/" + subDir + "/" + name;
    }

    /**
     * 存一个音频文件，返回可直接喂给 &lt;audio&gt; 的 URL。
     *
     * 和 {@link #store} 分开：图片那条会读进内存缩放压缩，对着一首几 MB 的歌
     * 跑 ImageIO 只会抛错。音频白名单单列、原样落盘，文件名照样重新生成成 UUID
     * 杜绝路径穿越，扩展名保留（前端和浏览器靠它判断 MIME）。
     */
    public String storeAudio(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "没有收到文件");
        }

        String ext = extensionOf(file.getOriginalFilename());
        if (!ALLOWED_AUDIO_EXT.contains(ext)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "只允许上传音频：" + String.join(" / ", ALLOWED_AUDIO_EXT));
        }

        String subDir = "music/" + LocalDate.now().format(MONTH);
        String name = UUID.randomUUID().toString().replace("-", "") + "." + ext;

        try {
            Path dir = root.resolve(subDir).normalize();
            if (!dir.startsWith(root)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "非法路径");
            }
            Files.createDirectories(dir);
            saveRaw(file, dir.resolve(name));
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "写入失败: " + e.getMessage());
        }

        return "/uploads/" + subDir + "/" + name;
    }

    /**
     * 给定一个原图 URL（/uploads/2024/08/abc.jpg），返回缩略图 URL。
     *
     * 约定：缩略图和原图同目录，文件名去掉扩展名加 _thumb.jpg。
     * 如果缩略图不存在（老图没生成过），返回原 URL —— 前端兜底用原图。
     */
    public String thumbUrlFor(String originalUrl) {
        if (originalUrl == null || !originalUrl.startsWith("/uploads/")) {
            return originalUrl;
        }
        int dot = originalUrl.lastIndexOf('.');
        if (dot < 0) return originalUrl;

        String thumbUrl = originalUrl.substring(0, dot) + "_thumb.jpg";

        // 检查磁盘上有没有这个文件
        String relative = thumbUrl.substring("/uploads/".length());
        Path thumbPath = root.resolve(relative).normalize();
        if (!thumbPath.startsWith(root)) return originalUrl;
        return Files.exists(thumbPath) ? thumbUrl : originalUrl;
    }

    /**
     * 中等预览图 URL（_preview.jpg）。约定同 {@link #thumbUrlFor}：同目录、去扩展名加
     * _preview.jpg。原图不够大（上传时没生成预览）或老图没有预览时，回退成原图 URL。
     */
    public String mediumUrlFor(String originalUrl) {
        Path p = derivedPath(originalUrl, "_preview.jpg");
        if (p == null) return originalUrl;
        return Files.exists(p) ? previewUrlOf(originalUrl) : originalUrl;
    }

    /**
     * 给一张已存在的原图补生成缺失的 _preview.jpg（老图批量回填用）。
     * 已存在、不是本站 /uploads 图、原图读不出或本来就不大，都直接跳过。
     * 返回是否真的新生成了一张。
     */
    public boolean ensurePreview(String originalUrl) {
        Path preview = derivedPath(originalUrl, "_preview.jpg");
        if (preview == null || Files.exists(preview)) return false;

        Path original = derivedPath(originalUrl, null);
        if (original == null || !Files.exists(original)) return false;

        try {
            BufferedImage src = ImageIO.read(original.toFile());
            if (src == null) return false;
            if (Math.max(src.getWidth(), src.getHeight()) <= MEDIUM_EDGE) return false;
            writeJpeg(scaleDown(src, MEDIUM_EDGE), preview, MEDIUM_QUALITY);
            return true;
        } catch (IOException e) {
            log.warn("生成预览图失败 {}: {}", originalUrl, e.getMessage());
            return false;
        }
    }

    /**
     * 把一个 /uploads 原图 URL 换算成同目录的派生文件磁盘路径。
     * suffix 传 null 表示要原图本身；否则去掉扩展名再拼上 suffix（如 _preview.jpg）。
     * 非本站图、越界路径一律返回 null。
     */
    private Path derivedPath(String originalUrl, String suffix) {
        if (originalUrl == null || !originalUrl.startsWith("/uploads/")) return null;
        String url = originalUrl;
        if (suffix != null) {
            int dot = originalUrl.lastIndexOf('.');
            if (dot < 0) return null;
            url = originalUrl.substring(0, dot) + suffix;
        }
        Path path = root.resolve(url.substring("/uploads/".length())).normalize();
        return path.startsWith(root) ? path : null;
    }

    private static String previewUrlOf(String originalUrl) {
        int dot = originalUrl.lastIndexOf('.');
        return originalUrl.substring(0, dot) + "_preview.jpg";
    }

    // ── 内部 ────────────────────────────────────────────────

    private static BufferedImage readImage(MultipartFile file) throws IOException {
        try (InputStream in = file.getInputStream()) {
            return ImageIO.read(in);
        }
    }

    /**
     * 等比缩放到 maxEdge 以内。已经够小就返回原图，不做无意义的重编码放大。
     */
    private static BufferedImage scaleDown(BufferedImage src, int maxEdge) {
        int w = src.getWidth(), h = src.getHeight();
        if (w <= maxEdge && h <= maxEdge) {
            // 即使不缩放也要确保是 RGB（PNG 的 ARGB 写成 JPEG 会变色）
            return ensureRgb(src);
        }

        double ratio = Math.min((double) maxEdge / w, (double) maxEdge / h);
        int nw = Math.max(1, (int) (w * ratio));
        int nh = Math.max(1, (int) (h * ratio));

        BufferedImage dest = new BufferedImage(nw, nh, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = dest.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        // 先填白底，防止 PNG 透明区域变黑
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, nw, nh);
        g.drawImage(src, 0, 0, nw, nh, null);
        g.dispose();
        return dest;
    }

    /** PNG 的 ARGB 直接写 JPEG 会把透明通道解释成颜色偏移，先转 RGB */
    private static BufferedImage ensureRgb(BufferedImage src) {
        if (src.getType() == BufferedImage.TYPE_INT_RGB) return src;

        BufferedImage rgb = new BufferedImage(src.getWidth(), src.getHeight(), BufferedImage.TYPE_INT_RGB);
        Graphics2D g = rgb.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, rgb.getWidth(), rgb.getHeight());
        g.drawImage(src, 0, 0, null);
        g.dispose();
        return rgb;
    }

    /** 用指定质量写 JPEG */
    private static void writeJpeg(BufferedImage img, Path path, float quality) throws IOException {
        Iterator<ImageWriter> writers = ImageIO.getImageWritersByFormatName("jpeg");
        if (!writers.hasNext()) throw new IOException("JDK 里找不到 JPEG 编码器");

        ImageWriter writer = writers.next();
        try {
            ImageWriteParam param = writer.getDefaultWriteParam();
            param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            param.setCompressionQuality(quality);

            try (OutputStream out = Files.newOutputStream(path);
                 ImageOutputStream ios = ImageIO.createImageOutputStream(out)) {
                writer.setOutput(ios);
                writer.write(null, new IIOImage(img, null, null), param);
            }
        } finally {
            writer.dispose();
        }
    }

    private static void saveRaw(MultipartFile file, Path target) throws IOException {
        try (InputStream in = file.getInputStream()) {
            Files.copy(in, target, StandardCopyOption.REPLACE_EXISTING);
        }
    }

    private static String extensionOf(String filename) {
        if (!StringUtils.hasText(filename)) return "";
        int dot = filename.lastIndexOf('.');
        if (dot < 0 || dot == filename.length() - 1) return "";
        return filename.substring(dot + 1).toLowerCase(Locale.ROOT);
    }
}
