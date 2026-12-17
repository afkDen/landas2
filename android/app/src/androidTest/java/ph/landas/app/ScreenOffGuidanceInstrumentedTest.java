package ph.landas.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.Manifest;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.PowerManager;
import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.rule.GrantPermissionRule;
import androidx.test.uiautomator.UiDevice;
import java.util.ArrayList;
import java.util.List;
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
