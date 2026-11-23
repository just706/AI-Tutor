package com.aitutor.security;

import com.aitutor.config.AuthRateLimitProperties;
import com.aitutor.exception.BusinessException;
import org.springframework.stereotype.Component;

import java.util.Iterator;
import java.util.Queue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.atomic.AtomicLong;

@Component
public class AuthRateLimiter {

    private static final int MAX_TRACKED_KEYS = 2048;

    private final int maxAttempts;
    private final long windowMillis;
    private final ConcurrentHashMap<String, Queue<Long>> attempts = new ConcurrentHashMap<>();
    private final AtomicLong lastCleanup = new AtomicLong();

    public AuthRateLimiter(AuthRateLimitProperties properties) {
        this.maxAttempts = Math.max(1, properties.getLoginLimitMax());
        this.windowMillis = Math.max(1, properties.getLoginLimitWindowSeconds()) * 1000L;
    }

    public void check(String action, String clientIp) {
        String key = action + ":" + (clientIp == null || clientIp.isBlank() ? "unknown" : clientIp);
        long now = System.currentTimeMillis();
        Queue<Long> queue = attempts.computeIfAbsent(key, ignored -> new ConcurrentLinkedQueue<>());
        synchronized (queue) {
            evictExpired(queue, now);
            if (queue.size() >= maxAttempts) {
                throw new BusinessException(429, "操作过于频繁，请稍后再试");
            }
            queue.offer(now);
        }
        cleanupIfNeeded(now);
    }

    private void evictExpired(Queue<Long> queue, long now) {
        long cutoff = now - windowMillis;
        while (!queue.isEmpty() && queue.peek() < cutoff) {
            queue.poll();
        }
    }

    private void cleanupIfNeeded(long now) {
        if (attempts.size() <= MAX_TRACKED_KEYS || now - lastCleanup.get() < windowMillis) {
            return;
        }
        lastCleanup.set(now);
        Iterator<String> iterator = attempts.keySet().iterator();
        while (iterator.hasNext()) {
            Queue<Long> queue = attempts.get(iterator.next());
            if (queue == null) {
                continue;
            }
            synchronized (queue) {
                evictExpired(queue, now);
                if (queue.isEmpty()) {
                    iterator.remove();
                }
            }
        }
    }
}
