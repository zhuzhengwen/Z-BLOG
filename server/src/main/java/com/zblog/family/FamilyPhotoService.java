package com.zblog.family;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/** 家庭照片保存在静态资源目录之外，必须经 /api/family/photos/{id} 鉴权读取。 */
@Service
public class FamilyPhotoService {
    private static final long MAX_BYTES = 10L * 1024 * 1024;
    private static final int MAX_PIXELS = 40_000_000;
    private static final int MAX_EDGE = 1800;

    private final Path root;
    private final FamilyService family;

    public FamilyPhotoService(@Value("${zblog.family-photo-dir:family-uploads}") String directory, FamilyService family) {
        this.root = Paths.get(directory).toAbsolutePath().normalize();
        this.family = family;
    }

    public Map<String, Object> upload(MultipartFile file) {
        family.requireAdult();
        if (file == null || file.isEmpty() || file.getSize() > MAX_BYTES)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请选择不超过 10MB 的照片");
        Path target = null;
        try {
            byte[] input = file.getBytes();
            if (input.length > MAX_BYTES) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "照片超过 10MB");
            BufferedImage image = decode(input);
            int width = image.getWidth(), height = image.getHeight();
            double scale = Math.min(1.0, (double) MAX_EDGE / Math.max(width, height));
            int w = Math.max(1, (int) Math.round(width * scale));
            int h = Math.max(1, (int) Math.round(height * scale));
            BufferedImage jpg = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
            Graphics2D graphics = jpg.createGraphics();
            try {
                graphics.setColor(Color.WHITE);
                graphics.fillRect(0, 0, w, h);
                graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
                graphics.drawImage(image, 0, 0, w, h, null);
            } finally {
                graphics.dispose();
            }
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            if (!ImageIO.write(jpg, "jpg", output)) throw new IOException("JPEG 编码器不可用");
            Files.createDirectories(root);
            String key = UUID.randomUUID().toString() + ".jpg";
            target = root.resolve(key);
            Files.write(target, output.toByteArray());
            long id = family.savePhoto(key);
            if (TransactionSynchronizationManager.isSynchronizationActive()) {
                Path stored = target;
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override
                    public void afterCompletion(int status) {
                        if (status == STATUS_ROLLED_BACK) remove(stored);
                    }
                });
            }
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("id", id);
            result.put("url", "/api/family/photos/" + id);
            return result;
        } catch (ResponseStatusException e) {
            remove(target);
            throw e;
        } catch (Exception e) {
            remove(target);
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "照片无法处理，请换一张再试", e);
        }
    }

    private static BufferedImage decode(byte[] input) throws IOException {
        try (ImageInputStream stream = ImageIO.createImageInputStream(new ByteArrayInputStream(input))) {
            if (stream == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "不是有效图片");
            Iterator<ImageReader> readers = ImageIO.getImageReaders(stream);
            if (!readers.hasNext()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "不支持的图片格式");
            ImageReader reader = readers.next();
            try {
                reader.setInput(stream, true, true);
                int width = reader.getWidth(0), height = reader.getHeight(0);
                if (width < 1 || height < 1 || (long) width * height > MAX_PIXELS)
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "图片尺寸过大");
                return reader.read(0);
            } finally {
                reader.dispose();
            }
        }
    }

    public byte[] read(long photoId) {
        String key = (String) family.photo(photoId).get("storageKey");
        Path path = root.resolve(key).normalize();
        if (!path.startsWith(root)) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "照片不存在");
        try {
            return Files.readAllBytes(path);
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "照片不存在");
        }
    }

    void removeAfterCommit(String key) {
        Path path = root.resolve(key).normalize();
        if (!path.startsWith(root)) return;
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                remove(path);
            }
        });
    }

    private static void remove(Path path) {
        if (path != null) try { Files.deleteIfExists(path); } catch (IOException ignored) { }
    }
}
