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
                .allowedHeaders("*")
                // 关键：不暴露 Link，前端 api.js:70 读不到分页信息，"下一页" 会永远置灰
                .exposedHeaders("Link", "X-Total-Count");
    }
}
