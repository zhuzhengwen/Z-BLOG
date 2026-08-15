package com.zblog.config;

import com.zblog.admin.UploadService;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** 上传目录的对外映射，以及后台入口的转发 */
@Configuration
public class WebConfig implements WebMvcConfigurer {

    private final UploadService uploads;

    public WebConfig(UploadService uploads) {
        this.uploads = uploads;
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        // 注意末尾的斜杠不能少，否则 Spring 会把它当文件而不是目录
        registry.addResourceHandler("/uploads/**")
                .addResourceLocations(uploads.getRoot().toUri().toString());
    }

    @Override
    public void addViewControllers(ViewControllerRegistry registry) {
        // Spring Boot 只给根路径 "/" 自动挂 index.html，子目录不管，
        // 所以访问 /admin 或 /admin/ 会 404。这里手动转发过去。
        registry.addViewController("/admin").setViewName("forward:/admin/index.html");
        registry.addViewController("/admin/").setViewName("forward:/admin/index.html");
    }
}
