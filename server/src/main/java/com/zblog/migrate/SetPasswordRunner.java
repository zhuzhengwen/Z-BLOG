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
        } else if (password.length() < 8) {
            log.error("密码太短，至少 8 位。");
            exitCode = 1;
        } else {
            // 站长账号通常已由 --migrate 建好；没跑过迁移时这里补建一个
            Optional<User> existing = users.findFirstByOwnerTrue();
            User admin = existing.orElseGet(() -> {
                User u = new User();
                u.setLogin(ownerLogin);
                u.setName(ownerLogin);
                u.setOwner(true);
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
}
