package com.primeton.gocom.lowcode.common;

import java.net.URI;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestTemplate;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.primeton.gocom.afcenter.common.context.UserManager;

import jakarta.servlet.http.HttpServletRequest;

/**
 * 微应用没有 AFC 登录过滤器，使用前端透传的 token 换取当前用户与机构。
 * 解析失败时仅回退到平台 MUO 的当前用户名，不信任前端传入的用户 ID。
 */
@Service
public class CurrentUserService {

    private static final Logger LOG = LoggerFactory.getLogger(CurrentUserService.class);
    private static final long CACHE_MILLIS = 5 * 60 * 1000L;

    private final RestTemplate restTemplate = new RestTemplate();
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final Map<String, CachedUser> cache = new ConcurrentHashMap<>();

    @Value("${afc.client.base-url:http://127.0.0.1:28077}")
    private String afcBaseUrl;

    public CurrentUser resolve(HttpServletRequest request) {
        String token = request == null ? null : request.getHeader("Authorization");
        if (StringUtils.hasText(token)) {
            CachedUser cached = cache.get(token);
            if (cached != null && cached.expiresAt > System.currentTimeMillis()) {
                return cached.user;
            }
            try {
                CurrentUser user = loadFromAfc(token);
                cache.put(token, new CachedUser(user, System.currentTimeMillis() + CACHE_MILLIS));
                return user;
            } catch (Exception e) {
                LOG.warn("获取当前用户失败，回退到平台上下文: {}", e.getMessage());
            }
        }
        return fallback();
    }

    private CurrentUser loadFromAfc(String token) throws Exception {
        String base = baseUrl();
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("Authorization", token);

        ResponseEntity<String> userResponse = restTemplate.exchange(
                URI.create(base + "/api/afc/login/user-object"),
                HttpMethod.POST,
                new HttpEntity<>("{}", headers),
                String.class);
        JsonNode userNode = objectMapper.readTree(userResponse.getBody());
        String userId = findText(userNode, "userId", "id", "code");
        String creatorName = findText(userNode, "userName", "empName", "realName", "name", "code");

        String orgId = null;
        String orgName = null;
        try {
            ResponseEntity<String> orgResponse = restTemplate.exchange(
                    URI.create(base + "/api/afc/employees/first-org"),
                    HttpMethod.GET,
                    new HttpEntity<>(headers),
                    String.class);
            JsonNode orgNode = objectMapper.readTree(orgResponse.getBody());
            orgId = findText(orgNode, "orgId", "id", "code");
            orgName = findText(orgNode, "orgName", "name");
        } catch (Exception e) {
            LOG.warn("获取当前用户机构失败: {}", e.getMessage());
        }

        return new CurrentUser(userId, creatorName, orgId, orgName);
    }

    private CurrentUser fallback() {
        String userName = null;
        try {
            userName = UserManager.getCurrentUserName();
        } catch (Exception e) {
            LOG.debug("平台当前用户上下文不可用: {}", e.getMessage());
        }
        if (!StringUtils.hasText(userName)
                || "anonymous".equalsIgnoreCase(userName)
                || "server".equalsIgnoreCase(userName)) {
            userName = null;
        }
        return new CurrentUser(null, userName, null, null);
    }

    private String baseUrl() {
        if (!StringUtils.hasText(afcBaseUrl)) {
            return "http://127.0.0.1:28077";
        }
        return afcBaseUrl.endsWith("/") ? afcBaseUrl.substring(0, afcBaseUrl.length() - 1) : afcBaseUrl;
    }

    private String findText(JsonNode node, String... keys) {
        if (node == null || node.isNull()) {
            return null;
        }
        if (node.isObject()) {
            for (String key : keys) {
                JsonNode value = node.get(key);
                if (value != null && value.isValueNode() && StringUtils.hasText(value.asText())) {
                    return value.asText();
                }
            }
            Iterator<Map.Entry<String, JsonNode>> fields = node.fields();
            while (fields.hasNext()) {
                String found = findText(fields.next().getValue(), keys);
                if (StringUtils.hasText(found)) {
                    return found;
                }
            }
        } else if (node.isArray()) {
            for (JsonNode child : node) {
                String found = findText(child, keys);
                if (StringUtils.hasText(found)) {
                    return found;
                }
            }
        }
        return null;
    }

    private static class CachedUser {
        private final CurrentUser user;
        private final long expiresAt;

        private CachedUser(CurrentUser user, long expiresAt) {
            this.user = user;
            this.expiresAt = expiresAt;
        }
    }
}
