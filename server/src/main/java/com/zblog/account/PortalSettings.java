package com.zblog.account;

import com.zblog.domain.Setting;
import com.zblog.repo.SettingRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

/**
 * 门户的登录与注册设置。
 *
 * 这两项原来挂在「我的」那个应用的 config 上，V9 之后搬到了 settings 表：
 * 账号是全站的，换个应用不会换一批用户，把开关放在某个应用底下会让人以为
 * 停用那个应用就等于关掉了注册。
 *
 * 存在 settings 而不是新开一张表：它就是两个标量，而 settings 这张
 * 键值表本来就是干这个的。
 */
@Service
@Transactional(readOnly = true)
public class PortalSettings {

    static final String KEY_ALLOW_REGISTER = "portal.allow_register";
    static final String KEY_REGISTER_NOTICE = "portal.register_notice";
    static final String KEY_BG_IMAGE = "portal.bg_image";
    static final String KEY_BG_DIM = "portal.bg_dim";

    /** 压在背景图上那层底色的默认厚度，和 portal.css 里 --portal-bg-dim 的兜底一致 */
    private static final int DEFAULT_BG_DIM = 55;

    private final SettingRepository settings;

    public PortalSettings(SettingRepository settings) {
        this.settings = settings;
    }

    /**
     * 是否开放注册。
     *
     * 取不到这一行时返回 true —— 和 V9 之前的默认一致。宁可默认开放
     * 也不要因为少一行配置就把注册悄悄关掉，后者站长根本察觉不到。
     */
    public boolean allowRegister() {
        return settings.findById(KEY_ALLOW_REGISTER)
                .map(s -> !"false".equalsIgnoreCase(s.getValue().trim()))
                .orElse(true);
    }

    public String registerNotice() {
        return settings.findById(KEY_REGISTER_NOTICE)
                .map(Setting::getValue)
                .orElse("");
    }

    /** 前台一次拿齐，塞进 /api/site/config 里 */
    public Map<String, Object> forPortal() {
        Map<String, Object> body = new HashMap<String, Object>();
        body.put("allowRegister", allowRegister());
        body.put("notice", registerNotice());
        return body;
    }

    // ── 门户外观 ────────────────────────────────────────────

    /**
     * 背景图地址。空字符串表示不用图，门户就只剩纯 CSS 那几层背景 ——
     * 那也是默认状态，一个字节的图片都不会下载。
     */
    public String backgroundImage() {
        return settings.findById(KEY_BG_IMAGE).map(Setting::getValue).orElse("");
    }

    /** 压在背景图上那层底色的厚度，0~100。越大图越淡、文字越清楚 */
    public int backgroundDim() {
        return settings.findById(KEY_BG_DIM)
                .map(s -> clampDim(s.getValue()))
                .orElse(DEFAULT_BG_DIM);
    }

    public Map<String, Object> appearance() {
        Map<String, Object> body = new HashMap<String, Object>();
        body.put("bgImage", backgroundImage());
        body.put("bgDim", backgroundDim());
        return body;
    }

    @Transactional
    public Map<String, Object> updateAppearance(String bgImage, Integer bgDim) {
        if (bgImage != null) {
            put(KEY_BG_IMAGE, bgImage.trim());
        }
        if (bgDim != null) {
            // 存进来先夹到 0~100：前端那个滑块给不出越界值，但接口是公开的，
            // 一个 -300 会让整个门户变成一块纯色板，而站长看不出哪里出了问题
            put(KEY_BG_DIM, String.valueOf(clamp(bgDim)));
        }
        return appearance();
    }

    private static int clampDim(String raw) {
        try {
            return clamp(Integer.parseInt(raw.trim()));
        } catch (NumberFormatException e) {
            return DEFAULT_BG_DIM;
        }
    }

    private static int clamp(int value) {
        return Math.max(0, Math.min(100, value));
    }

    // ── 登录与注册 ──────────────────────────────────────────

    @Transactional
    public Map<String, Object> update(Boolean allowRegister, String notice) {
        if (allowRegister != null) {
            put(KEY_ALLOW_REGISTER, allowRegister ? "true" : "false");
        }
        if (notice != null) {
            put(KEY_REGISTER_NOTICE, notice.trim());
        }
        return forPortal();
    }

    private void put(String key, String value) {
        Setting row = settings.findById(key).orElseGet(() -> {
            Setting created = new Setting();
            created.setKey(key);
            return created;
        });
        row.setValue(value);
        row.setUpdatedAt(Instant.now());
        settings.save(row);
    }
}
