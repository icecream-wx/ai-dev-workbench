package com.primeton.gocom.lowcode.common;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 应用级健康检查：用于前端确认后端已连通，不参与平台鉴权功能码。
 */
@RestController
@RequestMapping("/api")
public class HealthController {

    private static final DateTimeFormatter FORMATTER =
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    @GetMapping("/health")
    public Map<String, Object> health() {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("app", "{{APP_ID}}");
        data.put("status", "UP");
        data.put("time", LocalDateTime.now().format(FORMATTER));
        return Map.of("data", data);
    }
}
