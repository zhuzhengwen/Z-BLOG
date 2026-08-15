package com.zblog.api;

import java.util.ArrayList;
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
public record SearchQuery(String text, List<String> labels, String state) {

    private static final Pattern QUOTED_LABEL = Pattern.compile("label:\"([^\"]+)\"");
    private static final Pattern BARE_LABEL = Pattern.compile("label:(\\S+)");
    private static final Pattern REPO = Pattern.compile("repo:\\S+");
    private static final Pattern IS = Pattern.compile("is:(\\S+)");

    public static SearchQuery parse(String raw) {
        if (raw == null) return new SearchQuery("", List.of(), null);

        List<String> labels = new ArrayList<>();
        String text = raw;

        text = extractInto(QUOTED_LABEL, text, labels);
        text = extractInto(BARE_LABEL, text, labels);
        text = REPO.matcher(text).replaceAll("");

        String state = null;
        Matcher m = IS.matcher(text);
        while (m.find()) {
            String v = m.group(1);
            if ("open".equals(v) || "closed".equals(v)) state = v;
        }
        text = IS.matcher(text).replaceAll("");

        text = text.replaceAll("\\s+", " ").trim();
        return new SearchQuery(text, List.copyOf(labels), state);
    }

    private static String extractInto(Pattern pattern, String input, List<String> sink) {
        Matcher m = pattern.matcher(input);
        StringBuilder sb = new StringBuilder();
        while (m.find()) {
            sink.add(m.group(1));
            m.appendReplacement(sb, "");
        }
        m.appendTail(sb);
        return sb.toString();
    }
}
