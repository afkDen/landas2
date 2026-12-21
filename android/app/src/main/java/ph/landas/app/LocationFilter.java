package ph.landas.app;

/**
 * Decides which location readings reach the page. A phone mixes exact satellite readings with rough ones from the
 * network, and one rough reading must not stop the directions. The page applies the same 25 m and 15 seconds
 * (src/guidance/engine/index.ts): change both together.
 */
final class LocationFilter {

    static final float ACCURATE_M = 25.0f;
    static final long GOOD_FOR_MS = 15000L;

    private Long lastGoodMs;
    private Long lastSatelliteMs;

    /** False for a reading to leave out because a better one is still fresh. */
    synchronized boolean accept(boolean satellite, float accuracy, long timestampMs) {
        if (!satellite && isFresh(lastSatelliteMs, timestampMs)) {
            return false;
        }
        if (accuracy > 0 && accuracy <= ACCURATE_M) {
            lastGoodMs = timestampMs;
            if (satellite) {
                lastSatelliteMs = timestampMs;
            }
            return true;
        }
        return !isFresh(lastGoodMs, timestampMs);
    }

    /** Both ways round, so a clock that jumps back cannot keep readings out for long. */
    private static boolean isFresh(Long earlierMs, long timestampMs) {
        return earlierMs != null && Math.abs(timestampMs - earlierMs) < GOOD_FOR_MS;
    }
}
