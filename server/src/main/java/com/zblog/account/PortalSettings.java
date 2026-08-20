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

    static final String KEY_BEIAN_ICP = "site.beian_icp";
    static final String KEY_BEIAN_POLICE = "site.beian_police";
    static final String KEY_BEIAN_POLICE_CODE = "site.beian_police_code";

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

    // ── 备案信息 ────────────────────────────────────────────

    /**
     * ICP 与公安网备案号。
     *
     * 三项都是纯展示文本，前台页脚照着渲染，空的那项就不显示。
     * 存在 settings 而不是写在 config.js 里：备案号是【这个部署】的属性，
     * 换个服务器就得改，让站长为改一行文案去改静态文件再重新部署不合理。
     *
     * policeCode 是公安备案链接里的那串数字（不含省份和「号」字），
     * 只有它能拼出跳转到备案信息页的地址；没填就退回公安部首页。
     */
    public Map<String, Object> beian() {
        Map<String, Object> body = new HashMap<String, Object>();
        body.put("icp", text(KEY_BEIAN_ICP));
        body.put("police", text(KEY_BEIAN_POLICE));
        body.put("policeCode", text(KEY_BEIAN_POLICE_CODE));
        return body;
    }

    @Transactional
    public Map<String, Object> updateBeian(String icp, String police, String policeCode) {
        if (icp != null) put(KEY_BEIAN_ICP, trimTo(icp, 128));
        if (police != null) put(KEY_BEIAN_POLICE, trimTo(police, 128));
        // 备案链接里只放得下数字，顺手把站长可能连带粘进来的
        // 「京公网安备」「号」这些字剔掉，省得拼出一个打不开的地址
        if (policeCode != null) put(KEY_BEIAN_POLICE_CODE, trimTo(policeCode.replaceAll("\\D", ""), 32));
        return beian();
    }

    private String text(String key) {
        return settings.findById(key).map(Setting::getValue).orElse("");
    }

    private static String trimTo(String raw, int max) {
        String v = raw == null ? "" : raw.trim();
        return v.length() > max ? v.substring(0, max) : v;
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
