package com.zblog.api;

import lombok.AllArgsConstructor;
import lombok.Getter;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 解析前端传来的 GitHub 搜索语法。
 *
 * 前端实际会发这两种：
 *   `关键词 repo:owner/repo is:issue is:open`
 *   `repo:owner/repo is:issue is:open label:"article"`
 *
 * 把限定符剥掉，剩下的当自由文本。
 */
@Getter
@AllArgsConstructor
public class SearchQuery {

    private final String text;
    private final List<String> labels;
    private final String state;

    /**
     * `menu:12` —— GitHub 没有这个限定符，是本项目自己加的。
     * 前端统计某个菜单下有多少篇时会带上它。
     */
    private final Long menuId;

    /**
     * `repo:someone/blog` 里的 someone。
     *
     * 门户化之前这个限定符是整段丢掉的 —— 只有一个博客，谁的无所谓。
     * 现在它是「在谁的空间里搜」：搜索接口的 URL 上没有 owner 段，
     * 这里是唯一能拿到归属的地方。解析不出来就是 null，表示不限空间。
     */
    private final String repoOwner;

    private static final Pattern QUOTED_LABEL = Pattern.compile("label:\"([^\"]+)\"");
    private static final Pattern BARE_LABEL = Pattern.compile("label:(\\S+)");
    private static final Pattern MENU = Pattern.compile("menu:(\\d+)");
    private static final Pattern REPO = Pattern.compile("repo:(\\S+)");
    private static final Pattern IS = Pattern.compile("is:(\\S+)");

    public static SearchQuery parse(String raw) {
        if (raw == null) {
            return new SearchQuery("", Collections.<String>emptyList(), null, null, null);
        }

        List<String> labels = new ArrayList<>();
        String text = raw;

        text = extractInto(QUOTED_LABEL, text, labels);
        text = extractInto(BARE_LABEL, text, labels);

        List<String> menuIds = new ArrayList<>();
        text = extractInto(MENU, text, menuIds);
        // 正则只放行数字，走到这里一定能解析；多个 menu: 取第一个
        Long menuId = menuIds.isEmpty() ? null : Long.valueOf(menuIds.get(0));

        List<String> repos = new ArrayList<>();
        text = extractInto(REPO, text, repos);
        // "owner/name" 取斜杠前那一段；只写了名字没写属主时当作不限空间
        String repoOwner = null;
        if (!repos.isEmpty()) {
            String[] parts = repos.get(0).split("/", 2);
            if (parts.length == 2 && !parts[0].isEmpty()) repoOwner = parts[0];
        }

        String state = null;
        Matcher m = IS.matcher(text);
        while (m.find()) {
            String v = m.group(1);
            if ("open".equals(v) || "closed".equals(v)) state = v;
        }
        text = IS.matcher(text).replaceAll("");

        text = text.replaceAll("\\s+", " ").trim();
        return new SearchQuery(text, Collections.unmodifiableList(labels), state, menuId, repoOwner);
    }

    /**
     * 注意用的是 StringBuffer 而不是 StringBuilder：
     * Matcher.appendReplacement(StringBuilder,..) 是 Java 9 才加的重载，
     * Java 8 上只有 StringBuffer 版本。
     */
    private static String extractInto(Pattern pattern, String input, List<String> sink) {
        Matcher m = pattern.matcher(input);
        StringBuffer sb = new StringBuffer();
        while (m.find()) {
            sink.add(m.group(1));
            m.appendReplacement(sb, "");
        }
        m.appendTail(sb);
        return sb.toString();
    }
}
