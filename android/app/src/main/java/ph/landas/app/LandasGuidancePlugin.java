package ph.landas.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Vibrator;
import android.speech.tts.TextToSpeech;
import androidx.annotation.Nullable;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import org.json.JSONException;

@CapacitorPlugin(
    name = "LandasGuidance",
    permissions = {
        @Permission(
            alias = "location",
            strings = {
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            }
        ),
        @Permission(
            alias = "notifications",
            strings = {
                Manifest.permission.POST_NOTIFICATIONS
            }
        )
    }
)
public class LandasGuidancePlugin extends Plugin {

    private final AtomicBoolean notificationsPrompted = new AtomicBoolean(false);
    private final AtomicBoolean fallbackTtsReady = new AtomicBoolean(false);
    private final AtomicLong fallbackUtteranceSeq = new AtomicLong(0);
    private TextToSpeech fallbackTts;
    private Vibrator fallbackVibrator;

    @PluginMethod
    public void startGuidance(PluginCall call) {
        if (!hasLocationPermission()) {
            requestPermissionForAlias("location", call, "locationPermissionCallback");
            return;
        }
        if (needsNotificationPermission() && notificationsPrompted.compareAndSet(false, true)) {
            requestPermissionForAlias("notifications", call, "notificationsPermissionCallback");
            return;
        }
        launchForegroundService(call);
    }

    @com.getcapacitor.annotation.PermissionCallback
    private void locationPermissionCallback(PluginCall call) {
        if (!hasLocationPermission()) {
            call.reject("Location permission denied.", "PERMISSION_DENIED");
            return;
        }
        if (needsNotificationPermission() && notificationsPrompted.compareAndSet(false, true)) {
            requestPermissionForAlias("notifications", call, "notificationsPermissionCallback");
            return;
        }
        launchForegroundService(call);
    }

    @com.getcapacitor.annotation.PermissionCallback
    private void notificationsPermissionCallback(PluginCall call) {
        if (!hasLocationPermission()) {
            call.reject("Location permission denied.", "PERMISSION_DENIED");
            return;
        }
        launchForegroundService(call);
    }

    @PluginMethod
    public void stopGuidance(PluginCall call) {
        LandasGuidanceService.setListener(null);
        Context context = getContext();
        context.stopService(new Intent(context, LandasGuidanceService.class));
        call.resolve();
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text");
        if (text == null || text.trim().isEmpty()) {
            JSObject result = new JSObject();
            result.put("spoken", false);
            call.resolve(result);
            return;
        }
        String lang = call.getString("lang", "en-PH");
        Float rateObj = call.getFloat("rate", 1.0f);
        Float volumeObj = call.getFloat("volume", 1.0f);
        float rate = rateObj != null ? rateObj : 1.0f;
        float volume = volumeObj != null ? volumeObj : 1.0f;

        LandasGuidanceService service = LandasGuidanceService.getInstance();
        boolean spoken;
        if (service != null) {
            spoken = service.speakPrompt(text, lang, rate, volume);
        } else {
            spoken = speakWithFallbackTts(text.trim(), lang, rate, volume);
        }
        JSObject result = new JSObject();
        result.put("spoken", spoken);
        call.resolve(result);
    }

    @PluginMethod
    public void stopSpeech(PluginCall call) {
        LandasGuidanceService service = LandasGuidanceService.getInstance();
        if (service != null) {
            service.stopSpeech();
        }
        if (fallbackTts != null) {
            fallbackTts.stop();
        }
        call.resolve();
    }

    @PluginMethod
    public void vibrate(PluginCall call) {
        JSArray timingsArray = call.getArray("timings");
        long[] timings = parseTimings(timingsArray);
        boolean vibrated = false;
        if (timings.length > 0) {
            LandasGuidanceService service = LandasGuidanceService.getInstance();
            if (service != null) {
                vibrated = service.vibratePattern(timings);
            } else {
                if (fallbackVibrator == null) {
                    fallbackVibrator = LandasGuidanceService.resolveVibrator(getContext());
                }
                vibrated = LandasGuidanceService.executeVibration(fallbackVibrator, timings);
            }
        }
        JSObject result = new JSObject();
        result.put("vibrated", vibrated);
        call.resolve(result);
    }

    @PluginMethod
    public void stopVibration(PluginCall call) {
        LandasGuidanceService service = LandasGuidanceService.getInstance();
        if (service != null) {
            service.stopVibration();
        }
        LandasGuidanceService.cancelVibration(fallbackVibrator);
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        LandasGuidanceService.setListener(null);
        if (fallbackTts != null) {
            fallbackTts.shutdown();
            fallbackTts = null;
        }
        fallbackTtsReady.set(false);
        super.handleOnDestroy();
    }

    private boolean hasLocationPermission() {
        Context context = getContext();
        return ActivityCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION)
            == PackageManager.PERMISSION_GRANTED
            || ActivityCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION)
            == PackageManager.PERMISSION_GRANTED;
    }

    private boolean needsNotificationPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return false;
        }
        return ActivityCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED;
    }

    private void launchForegroundService(PluginCall call) {
        Context context = getContext();
        String title = call.getString("title", "Walking guidance active");
        String body = call.getString("body", "Guiding your walk while the screen is off.");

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
                    JSObject payload = new JSObject();
                    payload.put("lat", lat);
                    payload.put("lon", lon);
                    payload.put("accuracy", accuracy);
                    payload.put("timestamp", timestampMs);
                    if (speedMps != null) {
                        payload.put("speed", speedMps);
                    }
                    notifyListeners("location", payload);
                }

                @Override
                public void onLocationError(String code, String message) {
                    JSObject payload = new JSObject();
                    payload.put("code", code);
                    payload.put("message", message);
                    notifyListeners("locationError", payload);
                }
            }
        );

        Intent serviceIntent = new Intent(context, LandasGuidanceService.class);
        serviceIntent.putExtra(LandasGuidanceService.EXTRA_TITLE, title);
        serviceIntent.putExtra(LandasGuidanceService.EXTRA_BODY, body);
        try {
            ContextCompat.startForegroundService(context, serviceIntent);
            JSObject result = new JSObject();
            result.put("started", true);
            call.resolve(result);
        } catch (SecurityException ex) {
            LandasGuidanceService.setListener(null);
            call.reject("Location permission denied.", "PERMISSION_DENIED", ex);
        } catch (IllegalStateException ex) {
            LandasGuidanceService.setListener(null);
            call.reject("Guidance service unavailable.", "UNAVAILABLE", ex);
        }
    }

    private boolean speakWithFallbackTts(String text, @Nullable String lang, float rate, float volume) {
        if (fallbackTts == null) {
            fallbackTtsReady.set(false);
            fallbackTts = new TextToSpeech(
                getContext().getApplicationContext(),
                status -> fallbackTtsReady.set(status == TextToSpeech.SUCCESS)
            );
            return false;
        }
        if (!fallbackTtsReady.get()) {
            return false;
        }
        Locale locale = lang != null && !lang.trim().isEmpty() ? Locale.forLanguageTag(lang.trim()) : Locale.US;
        if (fallbackTts.isLanguageAvailable(locale) >= TextToSpeech.LANG_AVAILABLE) {
            fallbackTts.setLanguage(locale);
        } else if (fallbackTts.isLanguageAvailable(Locale.US) >= TextToSpeech.LANG_AVAILABLE) {
            fallbackTts.setLanguage(Locale.US);
        }
        fallbackTts.setSpeechRate(Math.max(0.1f, Math.min(2.0f, rate)));
        Bundle params = new Bundle();
        params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, Math.max(0.0f, Math.min(1.0f, volume)));
        String id = "landas-preview-" + fallbackUtteranceSeq.incrementAndGet();
        return fallbackTts.speak(text, TextToSpeech.QUEUE_FLUSH, params, id) == TextToSpeech.SUCCESS;
    }

    private static long[] parseTimings(@Nullable JSArray array) {
        if (array == null || array.length() == 0) {
            return new long[0];
        }
        long[] timings = new long[array.length()];
        int count = 0;
        for (int i = 0; i < array.length(); i++) {
            try {
                Object item = array.get(i);
                if (item instanceof Number) {
                    long value = Math.round(((Number) item).doubleValue());
                    if (value >= 0) {
                        timings[count++] = value;
                    }
                }
            } catch (JSONException ex) {
                // Skip non-numeric entries.
            }
        }
        if (count == timings.length) {
            return timings;
        }
        long[] trimmed = new long[count];
        System.arraycopy(timings, 0, trimmed, 0, count);
        return trimmed;
    }
}
