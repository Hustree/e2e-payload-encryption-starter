package com.example.crypto;

import org.junit.jupiter.api.Test;

import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.*;

class ReplayCacheTest {

    private final AtomicLong now = new AtomicLong(1_000_000);
    private final ReplayCache cache = new ReplayCache(60_000, 2, now::get);

    @Test
    void sameNonce_isAcceptedOnce() {
        cache.accept("a", now.get());
        assertThrows(IllegalArgumentException.class, () -> cache.accept("a", now.get()));
    }

    @Test
    void futureDatedRequest_isRememberedForAsLongAsItStaysFresh() {
        long timestamp = now.get() + 60_000;
        cache.accept("a", timestamp);
        now.addAndGet(119_000);
        assertThrows(IllegalArgumentException.class, () -> cache.accept("a", timestamp));
    }

    @Test
    void timestampOutsideTheWindow_isRefused() {
        assertThrows(IllegalArgumentException.class, () -> cache.accept("a", now.get() - 60_001));
        assertThrows(IllegalArgumentException.class, () -> cache.accept("a", now.get() + 60_001));
        // now - timestamp overflows to Long.MIN_VALUE, whose absolute value is still negative
        assertThrows(IllegalArgumentException.class, () -> cache.accept("a", now.get() + Long.MIN_VALUE));
    }

    @Test
    void fullCache_refusesNewNoncesUntilOldOnesExpire() {
        cache.accept("a", now.get());
        cache.accept("b", now.get());
        assertThrows(IllegalStateException.class, () -> cache.accept("c", now.get()));

        now.addAndGet(60_001);
        assertDoesNotThrow(() -> cache.accept("c", now.get()));
    }
}
