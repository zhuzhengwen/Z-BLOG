package com.zblog.config;

import com.zblog.admin.UploadService;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.concurrent.TimeUnit;

/** 上传目录的对外映射，以及后台入口的转发 */
@Configuration
public class WebConfig implements WebMvcConfigurer {

    private final UploadService uploads;

    public WebConfig(UploadService uploads) {
        this.uploads = uploads;
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        // 注意末尾的斜杠不能少，否则 Spring 会把它当文件而不是目录。
        // 文件名是 UUID，内容不会变，直接给一年公共缓存。
        registry.addResourceHandler("/uploads/**")
                .addResourceLocations(uploads.getRoot().toUri().toString())
                .setCacheControl(CacheControl.maxAge(365, TimeUnit.DAYS).cachePublic());
    }

    @Override
    public void addViewControllers(ViewControllerRegistry registry) {
        registry.addViewController("/").setViewName("forward:/blog.html");
        registry.addViewController("/index.html").setViewName("forward:/blog.html");
        registry.addRedirectViewController("/app", "/app/");
        registry.addViewController("/app/").setViewName("forward:/app/index.html");
        registry.addViewController("/admin").setViewName("forward:/admin/index.html");
        registry.addViewController("/admin/").setViewName("forward:/admin/index.html");
    }
}
