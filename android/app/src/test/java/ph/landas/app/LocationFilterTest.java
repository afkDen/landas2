package ph.landas.app;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class LocationFilterTest {

    private final LocationFilter filter = new LocationFilter();

    @Test
    public void aPoorReadingPassesOnlyWhenNoGoodOneIsFresh() {
        assertTrue("Nothing better yet", filter.accept(true, 60f, 0));
        assertTrue(filter.accept(true, 5f, 1000));
        assertFalse(filter.accept(true, 30f, 2000));
        assertFalse(filter.accept(true, 30f, 15999));
        assertTrue("The good one is 15 seconds old", filter.accept(true, 30f, 16000));
        assertTrue(filter.accept(true, 25f, 17000));
    }

    @Test
    public void networkReadingsStandInOnlyWhenSatelliteOnesStop() {
        assertTrue(filter.accept(false, 20f, 0));
        assertTrue(filter.accept(true, 5f, 1000));
        assertFalse(filter.accept(false, 20f, 2000));
        assertFalse(filter.accept(false, 20f, 15999));
        assertTrue(filter.accept(false, 20f, 16000));
        assertFalse("A good network reading also outranks a poor one", filter.accept(true, 80f, 17000));
    }

    @Test
    public void aClockThatJumpsBackDoesNotShutReadingsOut() {
        assertTrue(filter.accept(true, 5f, 1_000_000));
        assertTrue(filter.accept(false, 20f, 100_000));
    }
}
