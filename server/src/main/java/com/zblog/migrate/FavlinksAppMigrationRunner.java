package com.zblog.migrate;

import com.zblog.domain.App;
import com.zblog.repo.AppRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * 把老的「收藏链接墙」应用（module=favlinks）转成一条普通的「网址」应用。
 *
 * favlinks 是个不带任何配置的空壳图标，点开就是博客的收藏链接页。它和「网址」
 * 模块重名到分不清谁装谁（一个是墙、一个是墙上的一条），而且门户首页只要有
 * 收藏的网址就自带一块墙、博客也有那一页 —— 空壳图标只是第三个入口。
 * 类型删了，但站长摆在门户上的那个图标不该跟着消失：换成一条 url 指向同一页
 * 的 link 应用，点上去的结果分毫不差，只是现在看得见地址、能自己改。
 *
 * 不删行、不动标题图标颜色排序，因此重复跑没有副作用（跑完就没有 favlinks 了）。
 * 地址存成站内绝对路径，PC 和 App 都能拼对。
 */
@Component
@Order(60)
public class FavlinksAppMigrationRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(FavlinksAppMigrationRunner.class);

    /** 收藏链接页的地址，和 blog.html 的 hash 路由一致（app.js#_showLinks） */
    private static final String WALL_URL = "/blog.html#/category/link";

    private final AppRepository apps;

    public FavlinksAppMigrationRunner(AppRepository apps) {
        this.apps = apps;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        // 这些是一次性 CLI 任务（跑完会 System.exit），别掺进来
        if (args.containsOption("set-password") || args.containsOption("migrate")) return;

        try {
            List<App> all = apps.findAll();
            int moved = 0;
            for (App app : all) {
                if (!"favlinks".equals(app.getModule())) continue;
                app.setModule("link");
                // placement=portal：它本来就是门户上的一个图标，不是墙上的一条
                app.setConfig("{\"url\":\"" + WALL_URL + "\",\"placement\":\"portal\",\"newTab\":false}");
                apps.save(app);
                moved++;
            }
            if (moved > 0) {
                log.info("「收藏链接墙」应用已转成「网址」应用：{} 个，地址 {}", moved, WALL_URL);
            }
        } catch (RuntimeException e) {
            // 转换失败不该拦住启动：留着的 favlinks 行在后台显示为不认识的类型，
            // 站长删掉重建就是了，比起因为一次迁移起不来服务要轻得多
            log.warn("「收藏链接墙」应用转换未完成: {}", e.getMessage());
        }
    }
}
