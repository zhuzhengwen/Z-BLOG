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
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 把已经下线的门户模块（favlinks、page）就地转成一条「网址」应用（module=link）。
 *
 * 门户模块下拉现在只剩博客 / 相册 / 网址。favlinks（「收藏链接墙」）和 page
 * （「自定义页面」）都被砍了：前者是个不带配置的空壳图标，后者只是【指向】某个
 * 页面 slug —— 两者都能用一条 url 明明白白地表达，不必各占一个模块类型。
 *
 * 站长早先摆在门户上的那些图标不该跟着消失：转成 link，url 指向它们本来就会跳去
 * 的地址（收藏链接页 / 那个页面），图标、标题、颜色、排序、可见性全留，点上去
 * 结果分毫不差，只是现在看得见地址、能自己改。
 *
 * 不删行、只改 module 和 config，重复跑没有副作用（转完就没有 favlinks / page 了）。
 * 地址存成站内绝对路径，前台 PC 和 App 都拼得对。
 */
@Component
@Order(60)
public class RetiredModuleMigrationRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(RetiredModuleMigrationRunner.class);

    /** 收藏链接页地址，和 blog.html 的 hash 路由一致（app.js#_showLinks） */
    private static final String WALL_URL = "/blog.html#/category/link";

    /** 从老 page 应用的 config 里抠出 slug；抠不到就留空，落到博客首页也好过 404 */
    private static final Pattern SLUG = Pattern.compile("\"slug\"\\s*:\\s*\"([^\"]*)\"");

    private final AppRepository apps;

    public RetiredModuleMigrationRunner(AppRepository apps) {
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
                String module = app.getModule();
                String url;
                if ("favlinks".equals(module)) {
                    url = WALL_URL;
                } else if ("page".equals(module)) {
                    url = "/blog.html#/p/" + slugOf(app.getConfig());
                } else {
                    continue;
                }
                app.setModule("link");
                // 都是站内跳转：不勾「在博客链接展示」、当前标签页打开
                app.setConfig("{\"url\":\"" + url + "\",\"showOnWall\":false,\"newTab\":false}");
                apps.save(app);
                moved++;
            }
            if (moved > 0) {
                log.info("已下线模块（favlinks / page）转成「网址」应用：{} 个", moved);
            }
        } catch (RuntimeException e) {
            // 转换失败不该拦住启动：留着的老行在后台显示为不认识的类型，
            // 站长删掉重建就是了，比起因为一次迁移起不来服务要轻得多
            log.warn("已下线模块转换未完成: {}", e.getMessage());
        }
    }

    private static String slugOf(String config) {
        if (config == null) return "";
        Matcher m = SLUG.matcher(config);
        return m.find() ? m.group(1) : "";
    }
}
