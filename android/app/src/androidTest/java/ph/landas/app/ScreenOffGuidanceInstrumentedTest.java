package ph.landas.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.Manifest;
import android.app.Instrumentation;
import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.PowerManager;
import android.speech.tts.TextToSpeech;
import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.rule.GrantPermissionRule;
import androidx.test.uiautomator.UiDevice;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BooleanSupplier;
import org.junit.After;
import org.junit.Rule;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class ScreenOffGuidanceInstrumentedTest {

    @Rule
    public GrantPermissionRule permissionRule = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
        ? GrantPermissionRule.grant(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
            Manifest.permission.POST_NOTIFICATIONS
        )
        : GrantPermissionRule.grant(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION
        );

    @After
    public void tearDown() throws Exception {
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        Context context = instrumentation.getTargetContext();
        LandasGuidanceService.setListener(null);
        context.stopService(new Intent(context, LandasGuidanceService.class));
        waitUntil(
            () -> !LandasGuidanceService.isRunning() && LandasGuidanceService.getInstance() == null,
            5000
        );

        UiDevice device = UiDevice.getInstance(instrumentation);
        PowerManager powerManager = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        if (powerManager != null && !powerManager.isInteractive()) {
            device.wakeUp();
            if (!waitUntil(powerManager::isInteractive, 3000)) {
                device.executeShellCommand("input keyevent 224");
                waitUntil(powerManager::isInteractive, 3000);
            }
        }
    }

    @Test
    public void foregroundServiceGuidesWithScreenOff() throws Exception {
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        Context context = instrumentation.getTargetContext();
        UiDevice device = UiDevice.getInstance(instrumentation);
        PowerManager powerManager = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        assertNotNull(powerManager);

        LandasGuidanceService.resetTelemetry();
        List<double[]> receivedFixes = new ArrayList<>();
        LandasGuidanceService.setListener(
            new LandasGuidanceService.Listener() {
                @Override
                public void onLocationFix(
                    double lat,
                    double lon,
                    float accuracy,
                    long timestampMs,
                    @Nullable Float speedMps
                ) {
                    synchronized (receivedFixes) {
                        receivedFixes.add(new double[] { lat, lon, accuracy });
                    }
                }

                @Override
                public void onLocationError(String code, String message) {
                    // Errors are ignored during scripted injection.
                }
            }
        );

        Intent serviceIntent = new Intent(context, LandasGuidanceService.class);
        serviceIntent.putExtra(LandasGuidanceService.EXTRA_TITLE, "Walking guidance active");
        serviceIntent.putExtra(LandasGuidanceService.EXTRA_BODY, "Guiding your walk while the screen is off.");
        ContextCompat.startForegroundService(context, serviceIntent);

        assertTrue(
            "Foreground service did not start in time",
            waitUntil(() -> LandasGuidanceService.isRunning() && LandasGuidanceService.getInstance() != null, 15000)
        );
        assertTrue(
            "TextToSpeech did not initialize in time",
            waitUntil(LandasGuidanceService::isTtsReady, 15000)
        );

        LandasGuidanceService service = LandasGuidanceService.getInstance();
        assertNotNull(service);

        if (powerManager.isInteractive()) {
            device.sleep();
            if (!waitUntil(() -> !powerManager.isInteractive(), 5000)) {
                device.executeShellCommand("input keyevent 223");
                waitUntil(() -> !powerManager.isInteractive(), 5000);
            }
        }
        assertFalse("Screen should be off before delivering prompts", powerManager.isInteractive());

        long baseTime = System.currentTimeMillis();
        service.injectLocationFix(14.58937, 120.98196, 4.0f, baseTime, 1.1f);
        Thread.sleep(200);

        service.injectLocationFix(14.58975, 120.98215, 4.0f, baseTime + 1000L, 1.2f);
        service.deliverPrompt(
            "Turn left onto Taft Avenue.",
            "en-US",
            new long[] { 400L, 120L, 100L },
            1.0f,
            1.0f
        );
        Thread.sleep(300);

        service.injectLocationFix(14.59020, 120.98230, 4.0f, baseTime + 2000L, 1.2f);
        service.deliverPrompt(
            "Marked pedestrian crossing ahead.",
            "en-US",
            new long[] { 120L, 100L, 120L, 100L, 120L },
            1.0f,
            1.0f
        );
        Thread.sleep(300);

        service.injectLocationFix(14.59065, 120.98245, 4.0f, baseTime + 3000L, 1.1f);
        Thread.sleep(200);

        assertTrue("Foreground service must stay running while screen is off", LandasGuidanceService.isRunning());
        assertTrue("Prompt must have been delivered while screen was off", LandasGuidanceService.wasScreenOffDuringPrompt());
        assertTrue("Expected at least 2 delivered prompts", LandasGuidanceService.getPromptsDelivered() >= 2);
        assertTrue("Expected native TTS to speak at least once", LandasGuidanceService.getTtsSpokenCount() >= 1);
        assertTrue("Expected native vibrator to trigger at least once", LandasGuidanceService.getVibrationCount() >= 1);
        assertEquals("Marked pedestrian crossing ahead.", LandasGuidanceService.getLastPromptText());
        synchronized (receivedFixes) {
            assertTrue("Expected all 4 Manila walk fixes to dispatch", receivedFixes.size() >= 4);
        }
    }

    @Test
    public void aPoorReadingDoesNotReachThePageWhileAGoodOneIsFresh() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        List<Float> received = new ArrayList<>();
        LandasGuidanceService.setListener(
            new LandasGuidanceService.Listener() {
                @Override
                public void onLocationFix(double lat, double lon, float accuracy, long timestampMs, @Nullable Float speedMps) {
                    // The emulator sends readings of its own; the ones sent here are all north of 60.
                    if (lat > 60) {
                        synchronized (received) {
                            received.add(accuracy);
                        }
                    }
                }

                @Override
                public void onLocationError(String code, String message) {
                    // Not part of this test.
                }
            }
        );
        ContextCompat.startForegroundService(context, new Intent(context, LandasGuidanceService.class));
        assertTrue(waitUntil(() -> LandasGuidanceService.isRunning() && LandasGuidanceService.getInstance() != null, 15000));

        LandasGuidanceService service = LandasGuidanceService.getInstance();
        // An hour ahead, so the emulator's own readings are never the fresh ones.
        long start = System.currentTimeMillis() + 3_600_000L;
        for (float[] step : new float[][] { { 0, 5 }, { 1, 5 }, { 2, 30 }, { 3, 5 }, { 17, 40 }, { 18, 40 } }) {
            service.injectLocationFix(60.5, 121, step[1], start + (long) (step[0] * 1000));
        }
        synchronized (received) {
            assertEquals(Arrays.asList(5f, 5f, 5f, 40f), received);
        }
    }

    @Test
    public void filipinoVoiceMatchingNeverFallsBackToEnglish() {
        assertTrue(LandasGuidanceService.isFilipinoLanguageTag("fil-PH"));
        assertTrue(LandasGuidanceService.isFilipinoLanguageTag("fil"));
        assertTrue(LandasGuidanceService.isFilipinoLanguageTag("tl_PH"));
        assertTrue(LandasGuidanceService.isFilipinoLanguageTag("tl"));
        assertFalse(LandasGuidanceService.isFilipinoLanguageTag("en-PH"));
        assertFalse(LandasGuidanceService.isFilipinoLanguageTag("filipino"));
        assertFalse(LandasGuidanceService.isFilipinoLanguageTag(null));

        for (Locale candidate : LandasGuidanceService.localeCandidates("fil-PH")) {
            String lang = candidate.getLanguage().toLowerCase(Locale.ROOT);
            assertTrue(
                "Filipino candidates must stay Filipino or Tagalog, got: " + candidate.toLanguageTag(),
                "fil".equals(lang) || "tl".equals(lang)
            );
        }

        // A phone with English voices only: Filipino is rejected and the engine language is never switched.
        FakeVoiceEngine englishOnly = new FakeVoiceEngine("en");
        assertFalse(LandasGuidanceService.isLanguageSupportedOn(englishOnly, "fil-PH"));
        assertFalse(LandasGuidanceService.configureLocaleOn(englishOnly, "fil-PH"));
        assertFalse(LandasGuidanceService.configureLocaleOn(englishOnly, "tl-PH"));
        assertTrue("No voice may be selected for a rejected Filipino prompt", englishOnly.selected.isEmpty());
        assertTrue(LandasGuidanceService.configureLocaleOn(englishOnly, "en-PH"));

        // Voice data listed but not downloaded counts as missing.
        FakeVoiceEngine missingData = new FakeVoiceEngine("en");
        missingData.missingData.add("fil");
        assertFalse(LandasGuidanceService.isLanguageSupportedOn(missingData, "fil-PH"));

        // A Tagalog-only voice is an acceptable Filipino voice.
        FakeVoiceEngine tagalog = new FakeVoiceEngine("en", "tl");
        assertTrue(LandasGuidanceService.isLanguageSupportedOn(tagalog, "fil-PH"));
        assertTrue(LandasGuidanceService.configureLocaleOn(tagalog, "fil-PH"));
        assertEquals("tl", tagalog.selected.get(tagalog.selected.size() - 1).getLanguage());

        assertFalse(LandasGuidanceService.isLanguageSupportedOn(null, "fil-PH"));
        assertFalse(LandasGuidanceService.configureLocaleOn(null, "en-PH"));

        AudioAttributes attrs = LandasGuidanceService.navigationAudioAttributes();
        assertEquals(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE, attrs.getUsage());
        assertEquals(AudioAttributes.CONTENT_TYPE_SPEECH, attrs.getContentType());
    }

    @Test
    public void serviceAndBridgeRejectFilipinoPromptWithoutFilipinoVoice() throws Exception {
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        Context context = instrumentation.getTargetContext();
        LandasGuidanceService.resetTelemetry();
        startService(context, null);
        assertTrue("TextToSpeech did not initialize in time", waitUntil(LandasGuidanceService::isTtsReady, 15000));
        LandasGuidanceService service = LandasGuidanceService.getInstance();
        assertNotNull(service);

        FakeVoiceEngine englishOnly = new FakeVoiceEngine("en");
        service.setVoiceEngineForTest(englishOnly);
        try {
            assertFalse(service.isLanguageSupported("fil-PH"));
            assertTrue(service.isLanguageSupported("en-PH"));

            int spokenBefore = LandasGuidanceService.getTtsSpokenCount();
            assertFalse(
                "A Filipino prompt must be rejected, not read with an English voice",
                service.speakPrompt("Lumiko sa kanan.", "fil-PH", 1.0f, 1.0f)
            );
            assertEquals(spokenBefore, LandasGuidanceService.getTtsSpokenCount());
            assertTrue(englishOnly.selected.isEmpty());
            assertFalse("A rejected prompt must not hold audio focus", service.isAudioFocusHeld());

            // Screen-off delivery still vibrates when the voice is missing.
            int vibrationsBefore = LandasGuidanceService.getVibrationCount();
            service.deliverPrompt("Tawiran sa unahan.", "fil-PH", new long[] { 120L, 100L, 120L }, 1.0f, 1.0f);
            assertEquals(spokenBefore, LandasGuidanceService.getTtsSpokenCount());
            if (LandasGuidanceService.resolveVibrator(context) != null
                && LandasGuidanceService.resolveVibrator(context).hasVibrator()) {
                assertEquals(vibrationsBefore + 1, LandasGuidanceService.getVibrationCount());
            }

            // The JavaScript bridge gives the same answers.
            LandasGuidancePlugin plugin = new LandasGuidancePlugin();
            assertFalse(callHasVoice(plugin, "fil-PH"));
            assertFalse(callHasVoice(plugin, "tl-PH"));
            assertTrue(callHasVoice(plugin, "en-PH"));
            assertFalse(callSpeak(plugin, "Lumiko sa kanan.", "fil-PH"));
            assertEquals(spokenBefore, LandasGuidanceService.getTtsSpokenCount());

            assertTrue(callSpeak(plugin, "Turn right.", "en-PH"));
            assertEquals(spokenBefore + 1, LandasGuidanceService.getTtsSpokenCount());
            service.stopSpeech();
            assertFalse("Audio focus must be released when speech stops", service.isAudioFocusHeld());
        } finally {
            service.setVoiceEngineForTest(null);
        }

        // On the real engine, whatever it reports for Filipino must match what speak does.
        boolean realFilipino = service.isLanguageSupported("fil-PH");
        int spokenBefore = LandasGuidanceService.getTtsSpokenCount();
        boolean spoken = service.speakPrompt("Lumiko sa kanan.", "fil-PH", 1.0f, 1.0f);
        assertEquals(realFilipino, spoken);
        assertEquals(spokenBefore + (spoken ? 1 : 0), LandasGuidanceService.getTtsSpokenCount());
        service.stopSpeech();
    }

    @Test
    public void bridgePreviewEngineRejectsFilipinoWhenServiceStopped() throws Exception {
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        Context context = instrumentation.getTargetContext();
        context.stopService(new Intent(context, LandasGuidanceService.class));
        assertTrue(
            "Service did not stop in time",
            waitUntil(() -> !LandasGuidanceService.isRunning() && LandasGuidanceService.getInstance() == null, 5000)
        );

        LandasGuidancePlugin plugin = new LandasGuidancePlugin();
        plugin.setTestContext(context);
        plugin.load();
        plugin.setVoiceEngineForTest(new FakeVoiceEngine("en"));
        try {
            // The preview engine starts asynchronously; English answers true once it is ready.
            assertTrue("Preview TextToSpeech did not become ready", waitUntil(() -> callHasVoiceUnchecked(plugin, "en-PH"), 15000));
            assertFalse(callHasVoice(plugin, "fil-PH"));
            assertFalse(callSpeak(plugin, "Lumiko sa kanan.", "fil-PH"));
            assertTrue(callSpeak(plugin, "Turn left.", "en-PH"));
        } finally {
            plugin.setVoiceEngineForTest(null);
            plugin.handleOnDestroy();
        }
    }

    @Test
    public void startCommandReturnsNotStickyAndAppliesLocalizedStopLabel() throws Exception {
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        Context context = instrumentation.getTargetContext();

        Intent serviceIntent = new Intent(context, LandasGuidanceService.class);
        serviceIntent.putExtra(LandasGuidanceService.EXTRA_TITLE, "Aktibo ang gabay sa paglakad");
        serviceIntent.putExtra(LandasGuidanceService.EXTRA_BODY, "Ginagabayan ang lakad mo kahit patay ang screen.");
        serviceIntent.putExtra(LandasGuidanceService.EXTRA_STOP_LABEL, "Itigil ang gabay");
        ContextCompat.startForegroundService(context, serviceIntent);

        assertTrue(
            "Foreground service did not start in time",
            waitUntil(() -> LandasGuidanceService.isRunning() && LandasGuidanceService.getInstance() != null, 15000)
        );

        LandasGuidanceService service = LandasGuidanceService.getInstance();
        assertNotNull(service);
        assertEquals("Aktibo ang gabay sa paglakad", service.getNotificationTitle());
        assertEquals("Ginagabayan ang lakad mo kahit patay ang screen.", service.getNotificationBody());
        assertEquals("Itigil ang gabay", service.getNotificationStopLabel());

        Notification localizedNotification = service.buildNotification(
            service.getNotificationTitle(),
            service.getNotificationBody(),
            service.getNotificationStopLabel()
        );
        assertNotNull(localizedNotification.actions);
        assertEquals(1, localizedNotification.actions.length);
        assertEquals("Itigil ang gabay", String.valueOf(localizedNotification.actions[0].title));

        AtomicInteger nullIntentResult = new AtomicInteger(-1);
        instrumentation.runOnMainSync(() -> nullIntentResult.set(service.onStartCommand(null, 0, 1)));
        assertEquals(Service.START_NOT_STICKY, nullIntentResult.get());
        assertEquals(LandasGuidanceService.DEFAULT_STOP_LABEL, service.getNotificationStopLabel());

        Intent blankStopIntent = new Intent(context, LandasGuidanceService.class);
        blankStopIntent.putExtra(LandasGuidanceService.EXTRA_STOP_LABEL, "   ");
        AtomicInteger blankIntentResult = new AtomicInteger(-1);
        instrumentation.runOnMainSync(() -> blankIntentResult.set(service.onStartCommand(blankStopIntent, 0, 2)));
        assertEquals(Service.START_NOT_STICKY, blankIntentResult.get());
        assertEquals(LandasGuidanceService.DEFAULT_STOP_LABEL, service.getNotificationStopLabel());
    }

    private static void startService(Context context, @Nullable String stopLabel) throws InterruptedException {
        Intent serviceIntent = new Intent(context, LandasGuidanceService.class);
        serviceIntent.putExtra(LandasGuidanceService.EXTRA_TITLE, "Walking guidance active");
        serviceIntent.putExtra(LandasGuidanceService.EXTRA_BODY, "Guiding your walk while the screen is off.");
        if (stopLabel != null) {
            serviceIntent.putExtra(LandasGuidanceService.EXTRA_STOP_LABEL, stopLabel);
        }
        ContextCompat.startForegroundService(context, serviceIntent);
        assertTrue(
            "Foreground service did not start in time",
            waitUntil(() -> LandasGuidanceService.isRunning() && LandasGuidanceService.getInstance() != null, 15000)
        );
    }

    private static boolean callHasVoice(LandasGuidancePlugin plugin, String lang) throws InterruptedException {
        CapturingPluginCall call = new CapturingPluginCall("hasVoice", new JSObject().put("lang", lang));
        plugin.hasVoice(call);
        assertTrue("hasVoice(" + lang + ") did not resolve", call.await(5000));
        assertNotNull("hasVoice(" + lang + ") was rejected", call.resolvedData);
        return Boolean.TRUE.equals(call.resolvedData.getBool("available"));
    }

    private static boolean callHasVoiceUnchecked(LandasGuidancePlugin plugin, String lang) {
        try {
            return callHasVoice(plugin, lang);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private static boolean callSpeak(LandasGuidancePlugin plugin, String text, String lang) throws InterruptedException {
        CapturingPluginCall call = new CapturingPluginCall(
            "speak",
            new JSObject().put("text", text).put("lang", lang)
        );
        plugin.speak(call);
        assertTrue("speak(" + lang + ") did not resolve", call.await(5000));
        assertNotNull("speak(" + lang + ") was rejected", call.resolvedData);
        return Boolean.TRUE.equals(call.resolvedData.getBool("spoken"));
    }

    /** Stands in for a device TTS engine with a fixed set of installed voice languages. */
    private static final class FakeVoiceEngine implements LandasGuidanceService.VoiceEngine {
        final Set<String> installed = new HashSet<>();
        final Set<String> missingData = new HashSet<>();
        final List<Locale> selected = new ArrayList<>();

        FakeVoiceEngine(String... languages) {
            for (String language : languages) {
                installed.add(language);
            }
        }

        @Override
        public int isLanguageAvailable(Locale locale) {
            String language = locale.getLanguage().toLowerCase(Locale.ROOT);
            if (installed.contains(language)) {
                return TextToSpeech.LANG_COUNTRY_AVAILABLE;
            }
            return missingData.contains(language) ? TextToSpeech.LANG_MISSING_DATA : TextToSpeech.LANG_NOT_SUPPORTED;
        }

        @Override
        public int setLanguage(Locale locale) {
            int status = isLanguageAvailable(locale);
            if (status >= TextToSpeech.LANG_AVAILABLE) {
                selected.add(locale);
            }
            return status;
        }
    }

    private static final class CapturingPluginCall extends PluginCall {
        final CountDownLatch latch = new CountDownLatch(1);
        volatile JSObject resolvedData;

        CapturingPluginCall(String methodName, JSObject data) {
            super(null, "LandasGuidance", "test-cb", methodName, data);
        }

        @Override
        public void resolve(JSObject data) {
            this.resolvedData = data;
            latch.countDown();
        }

        @Override
        public void resolve() {
            this.resolvedData = new JSObject();
            latch.countDown();
        }

        @Override
        public void reject(String msg, String code, Exception ex, JSObject data) {
            latch.countDown();
        }

        boolean await(long timeoutMs) throws InterruptedException {
            return latch.await(timeoutMs, TimeUnit.MILLISECONDS);
        }
    }

    private static boolean waitUntil(BooleanSupplier condition, long timeoutMs) throws InterruptedException {
        long deadline = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < deadline) {
            if (condition.getAsBoolean()) {
                return true;
            }
            Thread.sleep(150);
        }
        return condition.getAsBoolean();
    }
}
