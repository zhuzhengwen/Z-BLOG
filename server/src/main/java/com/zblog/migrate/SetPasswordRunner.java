package com.zblog.migrate;

import com.zblog.domain.User;
import com.zblog.repo.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ApplicationContext;
import org.springframework.core.annotation.Order;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.util.Optional;

/**
 * 设置后台管理员密码。
 *
 * 用法（密码走环境变量，避免出现在命令行历史和进程列表里）：
 *
 *   Windows PowerShell:
 *     $env:ZBLOG_ADMIN_PASSWORD="你的密码"; java -jar zblog-server.jar --set-password
 *
 *   Git Bash / Linux:
 *     ZBLOG_ADMIN_PASSWORD="你的密码" java -jar zblog-server.jar --set-password
 *
 * 也可以写进 application-local.yml 的 zblog.admin.password（该文件已被 gitignore）。
 *
 * 密码以 BCrypt 哈希存入 users.password_hash，明文不落库。
 */
@Component
@Order(1)   // 排在迁移之前，保证 --migrate 和 --set-password 同时传时行为可预期
public class SetPasswordRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(SetPasswordRunner.class);

    /** 放宽到 6 位是为了方便本地调试；弱密码会在下面单独告警 */
    private static final int MIN_LENGTH = 6;

    /** 常见弱密码，命中就大声提醒。列表不求全，够拦住最典型的几个即可 */
    private static final java.util.List<String> COMMON = java.util.Arrays.asList(
            "123456", "1234567", "12345678", "123456789", "password", "111111",
            "000000", "abc123", "qwerty", "admin", "admin123", "666666", "888888");

    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final ApplicationContext context;

    @Value("${zblog.admin.password:}")
    private String password;

    @Value("${zblog.github.owner:admin}")
    private String ownerLogin;

    public SetPasswordRunner(UserRepository users, PasswordEncoder encoder, ApplicationContext context) {
        this.users = users;
        this.encoder = encoder;
        this.context = context;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (!args.containsOption("set-password")) return;

        int exitCode = 0;

        if (!StringUtils.hasText(password)) {
            log.error("没有拿到密码。请设置环境变量 ZBLOG_ADMIN_PASSWORD，"
                    + "或在 application-local.yml 里配置 zblog.admin.password");
            exitCode = 1;
        } else if (password.length() < MIN_LENGTH) {
            log.error("密码太短，至少 {} 位。", MIN_LENGTH);
            exitCode = 1;
        } else {
            warnIfWeak(password);
            // 站长账号通常已由 --migrate 建好；没跑过迁移时这里补建一个
            Optional<User> existing = users.findFirstByOwnerTrue();
            User admin = existing.orElseGet(() -> {
                User u = new User();
                u.setLogin(ownerLogin);
                u.setName(ownerLogin);
                u.setOwner(true);
                // role/status 得跟着一起写：门户化之后权限是按 role 发的，
                // 只翻 is_owner 会让新建的站长拿到普通用户权限，进不去后台
                u.setRole(com.zblog.account.Roles.OWNER);
                u.setStatus(com.zblog.account.Roles.ACTIVE);
                log.info("尚无站长账号，已新建: {}", ownerLogin);
                return u;
            });

            admin.setPasswordHash(encoder.encode(password));
            admin.setUpdatedAt(Instant.now());
            users.save(admin);

            log.info("已设置管理员密码，登录用户名: {}", admin.getLogin());
            log.info("后台地址: /admin");
        }

        final int code = exitCode;
        System.exit(SpringApplication.exit(context, () -> code));
    }

    /**
     * 弱密码不阻断（本地调试常用简单密码），但要提醒得足够醒目 ——
     * 这个后台能改博客全部内容，一旦服务对公网开放，
     * 弱密码会在几小时内被自动化扫描器爆破。
     */
    private void warnIfWeak(String pwd) {
        boolean common = COMMON.contains(pwd.toLowerCase());
        boolean allDigits = pwd.matches("\\d+");

        if (!common && !allDigits && pwd.length() >= 8) return;

        log.warn("");
        log.warn("╔══════════════════════════════════════════════════════╗");
        log.warn("║  ⚠  这是一个弱密码                                    ║");
        log.warn("║                                                      ║");
        log.warn("║  本地调试无妨，但服务一旦对公网开放，                  ║");
        log.warn("║  自动化扫描器几小时内就能爆破进来改你的博客。          ║");
        log.warn("║                                                      ║");
        log.warn("║  部署上线前请务必重跑 --set-password 换一个强密码。    ║");
        log.warn("╚══════════════════════════════════════════════════════╝");
        log.warn("");
    }
}
