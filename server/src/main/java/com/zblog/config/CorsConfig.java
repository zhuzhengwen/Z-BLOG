package com.zblog.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.util.StringUtils;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class CorsConfig implements WebMvcConfigurer {

    /** 逗号分隔；留空 = 允许所有来源（仅建议本地开发） */
    @Value("${zblog.allowed-origins:}")
    private String allowedOrigins;

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        String[] origins = !StringUtils.hasText(allowedOrigins)
                ? new String[]{"*"}
                : allowedOrigins.split("\\s*,\\s*");

        registry.addMapping("/**")
                .allowedOriginPatterns(origins)
                .allowedMethods("GET", "POST", "PUT", "DELETE", "OPTIONS")
                .allowedHeaders("*");
        // 不再暴露 Link 头：分页信息（total / hasNext）现在直接放在响应体里。
        // 靠响应头传分页是 GitHub API 的做法，跨域时还得记得在这里放行，
        // 忘一次「下一页」就永远置灰，而且从代码上完全看不出为什么。
    }
}
