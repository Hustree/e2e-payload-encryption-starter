package com.example.crypto;

import org.jboss.logging.Logger;

import java.util.Comparator;
import java.util.HashSet;
import java.util.PriorityQueue;
import java.util.Set;
import java.util.function.LongSupplier;

/**
 * Accepts each request nonce once, and only while its timestamp is fresh.
 *
 * <p>The memory is bounded and lives in this process only. More than one instance sharing a key pair
 * needs a shared store instead. When the cache is full, new requests are refused rather than
 * letting an old one be accepted twice.
 */
class ReplayCache {

    private static final Logger LOG = Logger.getLogger(ReplayCache.class);

    private record Entry(String nonce, long expiresAt) {}

    private final long maxSkewMillis;
    private final int capacity;
    private final LongSupplier clock;
    private final Set<String> seen = new HashSet<>();
    private final PriorityQueue<Entry> byExpiry = new PriorityQueue<>(Comparator.comparingLong(Entry::expiresAt));

    ReplayCache(long maxSkewMillis, int capacity, LongSupplier clock) {
        this.maxSkewMillis = maxSkewMillis;
        this.capacity = capacity;
        this.clock = clock;
    }

    // One clock reading covers both the freshness check and the eviction, so they cannot disagree.
    synchronized void accept(String nonce, long timestamp) {
        long now = clock.getAsLong();
        // Compared as a range: subtracting a hostile timestamp could overflow.
        if (timestamp < now - maxSkewMillis || timestamp > now + maxSkewMillis) {
            throw new IllegalArgumentException("Stale timestamp");
        }
        while (!byExpiry.isEmpty() && byExpiry.peek().expiresAt() < now) {
            seen.remove(byExpiry.poll().nonce());
        }
        if (seen.contains(nonce)) {
            throw new IllegalArgumentException("Replayed request");
        }
        if (seen.size() >= capacity) {
            LOG.warn("Replay cache is full, refusing new requests");
            throw new IllegalStateException("Replay cache is full");
        }
        seen.add(nonce);
        // A request stays acceptable until timestamp + skew, which can be later than now + skew.
        byExpiry.add(new Entry(nonce, timestamp + maxSkewMillis));
    }
}
