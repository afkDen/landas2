package ph.landas.app;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Vibrator;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import androidx.activity.result.ActivityResult;
import androidx.annotation.Nullable;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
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

    private static final long VOICE_PROBE_TIMEOUT_MS = 2000L;

    private enum TtsState {
        UNINITIALIZED,
        INITIALIZING,
        READY,
        FAILED,
    }

    private static final class VoiceWaiter {
        final PluginCall call;
        final String lang;
        final AtomicBoolean resolved = new AtomicBoolean(false);
        Runnable timeoutTask;

        VoiceWaiter(PluginCall call, String lang) {
            this.call = call;
            this.lang = lang;
        }

        void resolve(boolean available) {
            if (resolved.compareAndSet(false, true)) {
                resolveHasVoice(call, available);
            }
        }
    }

    private final Object fallbackTtsLock = new Object();
    private final List<VoiceWaiter> pendingVoiceWaiters = new ArrayList<>();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final AtomicBoolean notificationsPrompted = new AtomicBoolean(false);
    private final AtomicBoolean fallbackTtsReady = new AtomicBoolean(false);
    private final AtomicLong fallbackUtteranceSeq = new AtomicLong(0);
    private final AtomicReference<String> activeFallbackUtteranceId = new AtomicReference<>();
    private TtsState fallbackTtsState = TtsState.UNINITIALIZED;
    private LandasGuidanceService.NavigationAudioFocus fallbackAudioFocus;
    private TextToSpeech fallbackTts;
    private Vibrator fallbackVibrator;
    @Nullable
    private Context testContext;
    @Nullable
    private volatile LandasGuidanceService.VoiceEngine voiceEngineOverride;

    @Override
    public void load() {
        super.load();
        Context context = resolveContext();
        if (context != null) {
            ensureFallbackTts(context);
        }
    }

    void setTestContext(@Nullable Context context) {
        this.testContext = context;
    }

    /** Test-only: replace the installed-voice lookup of the preview engine. Pass null to use the real engine. */
    void setVoiceEngineForTest(@Nullable LandasGuidanceService.VoiceEngine engine) {
        this.voiceEngineOverride = engine;
    }

    @Nullable
    private LandasGuidanceService.VoiceEngine fallbackVoiceEngine(@Nullable TextToSpeech engine) {
        LandasGuidanceService.VoiceEngine override = voiceEngineOverride;
        return override != null ? override : LandasGuidanceService.voiceEngineOf(engine);
    }

    @Nullable
    private Context resolveContext() {
        return testContext != null ? testContext : getContext();
    }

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
    public void hasVoice(PluginCall call) {
        String lang = call.getString("lang", "en-PH");
        LandasGuidanceService service = LandasGuidanceService.getInstance();
        if (service != null && LandasGuidanceService.isTtsReady()) {
            resolveHasVoice(call, service.isLanguageSupported(lang));
            return;
        }
        Context context = resolveContext();
        if (context == null) {
            resolveHasVoice(call, false);
            return;
        }
        ensureFallbackTts(context);
        boolean resolvedImmediately = false;
        boolean immediateAvailable = false;
        VoiceWaiter waiter = null;
        synchronized (fallbackTtsLock) {
            if (fallbackTtsState == TtsState.READY && fallbackTtsReady.get() && fallbackTts != null) {
                resolvedImmediately = true;
                immediateAvailable = LandasGuidanceService.isLanguageSupportedOn(fallbackVoiceEngine(fallbackTts), lang);
            } else if (fallbackTtsState == TtsState.FAILED) {
                resolvedImmediately = true;
                immediateAvailable = false;
            } else {
                waiter = new VoiceWaiter(call, lang);
                final VoiceWaiter scheduled = waiter;
                scheduled.timeoutTask = () -> {
                    synchronized (fallbackTtsLock) {
                        pendingVoiceWaiters.remove(scheduled);
                    }
                    scheduled.resolve(false);
                };
                pendingVoiceWaiters.add(scheduled);
            }
        }
        if (resolvedImmediately) {
            resolveHasVoice(call, immediateAvailable);
            return;
        }
        mainHandler.postDelayed(waiter.timeoutTask, VOICE_PROBE_TIMEOUT_MS);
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
        stopFallbackSpeech();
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

    /** Whether the page can make and use passkeys here; MainActivity turns them on where the WebView has them. */
    @PluginMethod
    public void passkeys(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            boolean available = WebViewFeature.isFeatureSupported(WebViewFeature.WEB_AUTHENTICATION)
                && WebSettingsCompat.getWebAuthenticationSupport(getBridge().getWebView().getSettings())
                == WebSettingsCompat.WEB_AUTHENTICATION_SUPPORT_FOR_APP;
            JSObject result = new JSObject();
            result.put("available", available);
            call.resolve(result);
        });
    }

    /** Opens the sign-in page in the phone's browser. The page cannot choose the address. */
    @PluginMethod
    public void openInBrowser(PluginCall call) {
        Uri page = Uri.parse(getBridge().getServerUrl()).buildUpon().path("/signin").build();
        JSObject result = new JSObject();
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, page));
            result.put("opened", true);
        } catch (ActivityNotFoundException ex) {
            result.put("opened", false);
        }
        call.resolve(result);
    }

    /** A WebView has no downloads, so the phone's own screen asks where the file goes. */
    @PluginMethod
    public void saveFile(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(call.getString("type", "text/plain"));
        intent.putExtra(Intent.EXTRA_TITLE, call.getString("name", "landas.txt"));
        try {
            startActivityForResult(call, intent, "saveFileResult");
        } catch (ActivityNotFoundException ex) {
            resolveSaved(call, false);
        }
    }

    @ActivityCallback
    private void saveFileResult(PluginCall call, ActivityResult picked) {
        if (call == null) {
            return;
        }
        Intent data = picked.getData();
        Uri target = picked.getResultCode() == Activity.RESULT_OK && data != null ? data.getData() : null;
        if (target == null) {
            resolveSaved(call, false);
            return;
        }
        try (OutputStream out = getContext().getContentResolver().openOutputStream(target)) {
            if (out != null) {
                out.write(call.getString("text", "").getBytes(StandardCharsets.UTF_8));
            }
            resolveSaved(call, out != null);
        } catch (IOException ex) {
            resolveSaved(call, false);
        }
    }

    private static void resolveSaved(PluginCall call, boolean saved) {
        JSObject result = new JSObject();
        result.put("saved", saved);
        call.resolve(result);
    }

    @Override
    protected void handleOnDestroy() {
        LandasGuidanceService.setListener(null);
        List<VoiceWaiter> waiters;
        synchronized (fallbackTtsLock) {
            waiters = new ArrayList<>(pendingVoiceWaiters);
            pendingVoiceWaiters.clear();
            activeFallbackUtteranceId.set(null);
            if (fallbackTts != null) {
                fallbackTts.stop();
                fallbackTts.shutdown();
                fallbackTts = null;
            }
            fallbackTtsReady.set(false);
            fallbackTtsState = TtsState.UNINITIALIZED;
        }
        for (VoiceWaiter waiter : waiters) {
            if (waiter.timeoutTask != null) {
                mainHandler.removeCallbacks(waiter.timeoutTask);
            }
            waiter.resolve(false);
        }
        if (fallbackAudioFocus != null) {
            fallbackAudioFocus.abandon();
        }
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
        String title = call.getString("title", LandasGuidanceService.DEFAULT_TITLE);
        String body = call.getString("body", LandasGuidanceService.DEFAULT_BODY);
        String stopLabel = call.getString("stopLabel", LandasGuidanceService.DEFAULT_STOP_LABEL);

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

                @Override
                public void onStopPressed() {
                    notifyListeners("stopPressed", new JSObject());
                }
            }
        );

        Intent serviceIntent = new Intent(context, LandasGuidanceService.class);
        serviceIntent.putExtra(LandasGuidanceService.EXTRA_TITLE, title);
        serviceIntent.putExtra(LandasGuidanceService.EXTRA_BODY, body);
        serviceIntent.putExtra(LandasGuidanceService.EXTRA_STOP_LABEL, stopLabel);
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

    private static void resolveHasVoice(PluginCall call, boolean available) {
        JSObject result = new JSObject();
        result.put("available", available);
        call.resolve(result);
    }

    private void ensureFallbackTts(@Nullable Context context) {
        if (context == null) {
            return;
        }
        Context appContext = context.getApplicationContext();
        synchronized (fallbackTtsLock) {
            if (fallbackAudioFocus == null) {
                fallbackAudioFocus = new LandasGuidanceService.NavigationAudioFocus(
                    appContext,
                    this::stopFallbackSpeech
                );
            }
            if (fallbackTts != null && fallbackTtsState != TtsState.UNINITIALIZED) {
                return;
            }
            fallbackTtsReady.set(false);
            fallbackTtsState = TtsState.INITIALIZING;
            fallbackTts = new TextToSpeech(appContext, this::onFallbackTtsInit);
        }
    }

    private void onFallbackTtsInit(int status) {
        List<VoiceWaiter> waiters;
        TextToSpeech engine;
        boolean ready;
        synchronized (fallbackTtsLock) {
            engine = fallbackTts;
            ready = (status == TextToSpeech.SUCCESS && engine != null);
            if (ready) {
                engine.setAudioAttributes(LandasGuidanceService.navigationAudioAttributes());
                engine.setOnUtteranceProgressListener(
                    new UtteranceProgressListener() {
                        @Override
                        public void onStart(String utteranceId) {
                            // Utterance started.
                        }

                        @Override
                        public void onDone(String utteranceId) {
                            releaseFallbackFocusForUtterance(utteranceId);
                        }

                        @Override
                        @SuppressWarnings("deprecation")
                        public void onError(String utteranceId) {
                            releaseFallbackFocusForUtterance(utteranceId);
                        }

                        @Override
                        public void onError(String utteranceId, int errorCode) {
                            releaseFallbackFocusForUtterance(utteranceId);
                        }

                        @Override
                        public void onStop(String utteranceId, boolean interrupted) {
                            releaseFallbackFocusForUtterance(utteranceId);
                        }
                    }
                );
                fallbackTtsState = TtsState.READY;
                fallbackTtsReady.set(true);
            } else {
                fallbackTtsState = TtsState.FAILED;
                fallbackTtsReady.set(false);
            }
            waiters = new ArrayList<>(pendingVoiceWaiters);
            pendingVoiceWaiters.clear();
        }
        for (VoiceWaiter waiter : waiters) {
            if (waiter.timeoutTask != null) {
                mainHandler.removeCallbacks(waiter.timeoutTask);
            }
            boolean available = ready && LandasGuidanceService.isLanguageSupportedOn(fallbackVoiceEngine(engine), waiter.lang);
            waiter.resolve(available);
        }
    }

    private void releaseFallbackFocusForUtterance(@Nullable String utteranceId) {
        if (utteranceId != null && activeFallbackUtteranceId.compareAndSet(utteranceId, null)) {
            if (fallbackAudioFocus != null) {
                fallbackAudioFocus.abandon();
            }
        }
    }

    private void stopFallbackSpeech() {
        activeFallbackUtteranceId.set(null);
        synchronized (fallbackTtsLock) {
            if (fallbackTts != null && fallbackTtsReady.get()) {
                fallbackTts.stop();
            }
        }
        if (fallbackAudioFocus != null) {
            fallbackAudioFocus.abandon();
        }
    }

    private boolean speakWithFallbackTts(String text, @Nullable String lang, float rate, float volume) {
        Context context = resolveContext();
        if (fallbackTts == null && context != null) {
            ensureFallbackTts(context);
            return false;
        }
        float clampedRate = Float.isFinite(rate) ? Math.max(0.1f, Math.min(2.0f, rate)) : 1.0f;
        float clampedVolume = Float.isFinite(volume) ? Math.max(0.0f, Math.min(1.0f, volume)) : 1.0f;
        synchronized (fallbackTtsLock) {
            if (fallbackTtsState != TtsState.READY || !fallbackTtsReady.get() || fallbackTts == null) {
                return false;
            }
            if (!LandasGuidanceService.configureLocaleOn(fallbackVoiceEngine(fallbackTts), lang)) {
                return false;
            }
            fallbackTts.setSpeechRate(clampedRate);
            Bundle params = new Bundle();
            params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, clampedVolume);
            String id = "landas-preview-" + fallbackUtteranceSeq.incrementAndGet();
            activeFallbackUtteranceId.set(id);
            if (fallbackAudioFocus != null) {
                fallbackAudioFocus.request();
            }
            int result = fallbackTts.speak(text, TextToSpeech.QUEUE_FLUSH, params, id);
            if (result == TextToSpeech.SUCCESS) {
                return true;
            }
            if (activeFallbackUtteranceId.compareAndSet(id, null) && fallbackAudioFocus != null) {
                fallbackAudioFocus.abandon();
            }
            return false;
        }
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
