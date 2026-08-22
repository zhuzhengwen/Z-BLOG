package com.zblog.admin;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import javax.annotation.PostConstruct;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Arrays;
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
 */
@Service
public class UploadService {

    /**
     * 【不含 svg】。SVG 是 XML，可以内嵌 &lt;script&gt;，而这些文件是从
     * /uploads/** 同源提供的 —— 浏览器直接打开一张上传的 SVG 就等于
     * 在本站执行了上传者的脚本。白名单挡住 .jsp/.html 却放行 .svg，
     * 等于把前门锁了留着后门。要显示矢量图请转成 png 再传。
     */
    private static final List<String> ALLOWED_EXT =
            Arrays.asList("jpg", "jpeg", "png", "gif", "webp", "bmp");

    private static final DateTimeFormatter MONTH = DateTimeFormatter.ofPattern("yyyy/MM");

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
        String name = UUID.randomUUID().toString().replace("-", "") + "." + ext;

        try {
            Path dir = root.resolve(subDir).normalize();
            // 双保险：解析后必须仍在 root 之下
            if (!dir.startsWith(root)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "非法路径");
            }
            Files.createDirectories(dir);

            try (InputStream in = file.getInputStream()) {
                Files.copy(in, dir.resolve(name), StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "写入失败: " + e.getMessage());
        }

        return "/uploads/" + subDir + "/" + name;
    }

    private static String extensionOf(String filename) {
        if (!StringUtils.hasText(filename)) return "";
        int dot = filename.lastIndexOf('.');
        if (dot < 0 || dot == filename.length() - 1) return "";
        return filename.substring(dot + 1).toLowerCase(Locale.ROOT);
    }
}
