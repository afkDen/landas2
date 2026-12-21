package ph.landas.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.Manifest;
import android.content.Context;
import android.os.SystemClock;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.rule.GrantPermissionRule;
import androidx.test.uiautomator.UiDevice;
import java.io.File;
import java.util.Arrays;
import java.util.HashSet;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Rule;
import org.junit.Test;
import org.junit.runner.RunWith;

/**
 * Starts the real app and asks its page what it sees. The three tests are run one at a time by
 * .github/workflows/android.yml, in this order, because the phone's signal and the app's process change between them.
 */
@RunWith(AndroidJUnit4.class)
public class LiveSiteInstrumentedTest {

    private static final String SITE = "https://landas2.vercel.app";
    private static final long WAIT_MS = 120_000L;
    private static final String MAP_PAGE = "!!document.querySelector('#root .map-shell.home')";
    private static final String NATIVE_ANSWER =
        "window.Capacitor.nativePromise('LandasGuidance', 'vibrate', { timings: [50] })" +
        ".then((r) => typeof r.vibrated)";

    @Rule
    public GrantPermissionRule permissions = GrantPermissionRule.grant(
        Manifest.permission.ACCESS_FINE_LOCATION,
        Manifest.permission.ACCESS_COARSE_LOCATION
    );

    /** 1. Airplane mode, freshly installed. */
    @Test
    public void firstStartWithoutSignalExplainsItself() throws Exception {
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            waitFor(app, "location.origin", "\"https://localhost\"");
            waitFor(app, "!!document.getElementById('again')", "true");
            screenshot("1-first-start-without-signal");
        }
    }

    /** 2. With signal. */
    @Test
    public void opensTheLiveSiteWithServerAndPhone() throws Exception {
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            waitFor(app, "location.origin", "\"" + SITE + "\"");
            waitFor(app, MAP_PAGE, "true");

            assertEquals("\"200 application/json\"", answer(app, get("/api/health")));
            assertEquals("\"200 application/json\"", answer(app, get("/api/reports?cell=145_1209")));
            // An empty sign-in answer is refused for what it lacks (422). 403 would mean the server takes the app for
            // another site, and then sign-in, reports and Hatid could not work.
            assertEquals(
                "422",
                answer(
                    app,
                    "fetch('/api/auth/login/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })" +
                    ".then((r) => r.status)"
                )
            );

            assertEquals("\"android\"", js(app, "window.Capacitor.getPlatform()"));
            assertEquals("\"boolean\"", answer(app, NATIVE_ANSWER));
            assertEquals("\"boolean\"", answer(app, plugin("passkeys", "available")));
            AtomicReference<Object> origins = new AtomicReference<>();
            app.onActivity((a) -> origins.set(new HashSet<>(a.getBridge().getAllowedOriginRules())));
            assertEquals(
                "Only the site and the page inside the app may use the phone",
                new HashSet<>(Arrays.asList(SITE, "https://localhost")),
                origins.get()
            );

            // What the restart without signal opens from.
            waitFor(
                app,
                "navigator.serviceWorker.getRegistration().then((r) => (window.landasWorker = r?.active?.state)) && window.landasWorker",
                "\"activated\""
            );
            screenshot("2-with-signal");
        }
    }

    /** 3. Airplane mode again, in a new process. */
    @Test
    public void restartWithoutSignalOpensTheMap() throws Exception {
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            waitFor(app, "location.origin", "\"" + SITE + "\"");
            waitFor(app, MAP_PAGE, "true");
            assertEquals("The test needs airplane mode", "\"no signal\"", answer(app, "fetch('/api/health').then(() => 'signal', () => 'no signal')"));
            assertEquals("\"boolean\"", answer(app, NATIVE_ANSWER));
            screenshot("3-restart-without-signal");
        }
    }

    private static String get(String path) {
        return "fetch('" + path + "').then(async (r) => { const type = r.headers.get('content-type'); await r.json(); return r.status + ' ' + type.split(';')[0]; })";
    }

    private static String plugin(String method, String field) {
        return "window.Capacitor.nativePromise('LandasGuidance', '" + method + "', {}).then((r) => typeof r." + field + ")";
    }

    /** What an expression in the page is worth now, as JSON. */
    private static String js(ActivityScenario<MainActivity> app, String expression) throws Exception {
        AtomicReference<String> value = new AtomicReference<>("");
        CountDownLatch done = new CountDownLatch(1);
        app.onActivity((a) ->
            a.getBridge().getWebView().evaluateJavascript("(() => { try { return " + expression + "; } catch (e) { return String(e); } })()", (v) -> {
                value.set(v);
                done.countDown();
            })
        );
        assertTrue("The page did not answer", done.await(30, TimeUnit.SECONDS));
        return value.get();
    }

    private static void waitFor(ActivityScenario<MainActivity> app, String expression, String expected) throws Exception {
        long end = SystemClock.elapsedRealtime() + WAIT_MS;
        String value;
        do {
            value = js(app, expression);
            if (expected.equals(value)) {
                return;
            }
            Thread.sleep(500);
        } while (SystemClock.elapsedRealtime() < end);
        screenshot("failed");
        assertEquals(expression, expected, value);
    }

    /** What a promise in the page comes to, as JSON. */
    private static String answer(ActivityScenario<MainActivity> app, String promise) throws Exception {
        js(app, "(window.landasTest = undefined, " + promise + ".then((v) => (window.landasTest = v), (e) => (window.landasTest = String(e))), true)");
        long end = SystemClock.elapsedRealtime() + 60_000L;
        String value;
        do {
            Thread.sleep(200);
            value = js(app, "window.landasTest");
        } while ("null".equals(value) && SystemClock.elapsedRealtime() < end);
        return value;
    }

    private static void screenshot(String name) {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        SystemClock.sleep(3000);
        UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
            .takeScreenshot(new File(context.getExternalFilesDir(null), name + ".png"));
    }
}
