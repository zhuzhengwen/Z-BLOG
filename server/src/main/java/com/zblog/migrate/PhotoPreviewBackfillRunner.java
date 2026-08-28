package com.zblog.migrate;

import com.zblog.admin.UploadService;
import com.zblog.domain.Photo;
import com.zblog.repo.PhotoRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * 给相册里的老照片补生成缺失的中等预览图（_preview.jpg）。
 *
 * 新上传的图在 {@link UploadService#store} 里当场就会生成预览图，这个 Runner 只
 * 管历史遗留的：升级前上传的照片没有预览图，手机全屏看图只能拉 2560px 原图、慢。
 *
 * 在后台守护线程里跑，绝不阻塞启动，也不占请求线程：一张一张读原图、缩到 1440px
 * 写盘，best-effort，单张失败只记日志不影响其余。跑完就退线程，下次启动时该做的都
 * 已存在（{@link UploadService#ensurePreview} 会跳过），几乎瞬间结束。
 */
@Component
@Order(50)
public class PhotoPreviewBackfillRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(PhotoPreviewBackfillRunner.class);

    private final PhotoRepository photos;
    private final UploadService uploads;

    public PhotoPreviewBackfillRunner(PhotoRepository photos, UploadService uploads) {
        this.photos = photos;
        this.uploads = uploads;
    }

    @Override
    public void run(ApplicationArguments args) {
        // 这些是一次性 CLI 任务（跑完会 System.exit），别掺进来
        if (args.containsOption("set-password") || args.containsOption("migrate")) return;

        Thread t = new Thread(this::backfill, "photo-preview-backfill");
        t.setDaemon(true);
        t.start();
    }

    private void backfill() {
        try {
            List<Photo> all = photos.findAll();
            int made = 0;
            for (Photo p : all) {
                try {
                    if (uploads.ensurePreview(p.getUrl())) made++;
                } catch (RuntimeException e) {
                    log.warn("回填预览图跳过 photo#{}: {}", p.getId(), e.getMessage());
                }
            }
            if (made > 0) log.info("相册预览图回填完成：新生成 {} 张（共 {} 张照片）", made, all.size());
        } catch (RuntimeException e) {
            log.warn("相册预览图回填未完成: {}", e.getMessage());
        }
    }
}
