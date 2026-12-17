package ph.landas.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.media.AudioAttributes;
import android.os.Binder;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;

public class LandasGuidanceService extends Service implements TextToSpeech.OnInitListener {

    private static final String TAG = "LandasGuidanceService";
    public static final String NOTIFICATION_CHANNEL_ID = "landas_guidance";
    public static final int NOTIFICATION_ID = 4107;
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_BODY = "body";
    public static final String ACTION_STOP = "ph.landas.app.ACTION_STOP_GUIDANCE";

    private static final long WAKE_LOCK_TIMEOUT_MS = 6L * 60L * 60L * 1000L;
    private static final long LOCATION_MIN_TIME_MS = 1000L;
    private static final float LOCATION_MIN_DISTANCE_M = 1.0f;

    public interface Listener {
        void onLocationFix(double lat, double lon, float accuracy, long timestampMs, @Nullable Float speedMps);

        void onLocationError(String code, String message);
    }

    private static final class PendingSpeech {
        final String text;
        final String lang;
        final float rate;
        final float volume;

        PendingSpeech(String text, String lang, float rate, float volume) {
            this.text = text;
            this.lang = lang;
            this.rate = rate;
            this.volume = volume;
        }
    }

    public final class LocalBinder extends Binder {
        public LandasGuidanceService getService() {
            return LandasGuidanceService.this;
        }
    }

    private static final AtomicReference<LandasGuidanceService> ACTIVE_INSTANCE = new AtomicReference<>();
    private static final AtomicReference<Listener> LISTENER_REF = new AtomicReference<>();
    private static final AtomicBoolean RUNNING = new AtomicBoolean(false);
    private static final AtomicBoolean TTS_READY = new AtomicBoolean(false);
    private static final AtomicInteger PROMPTS_DELIVERED = new AtomicInteger(0);
    private static final AtomicInteger TTS_SPOKEN_COUNT = new AtomicInteger(0);
    private static final AtomicInteger VIBRATION_COUNT = new AtomicInteger(0);
    private static final AtomicBoolean SCREEN_WAS_OFF_DURING_PROMPT = new AtomicBoolean(false);
    private static volatile String lastPromptText = "";

    private final IBinder binder = new LocalBinder();
    private final Object ttsLock = new Object();
    private final AtomicLong utteranceSeq = new AtomicLong(0);
    private final AtomicReference<PendingSpeech> pendingSpeech = new AtomicReference<>();

    private PowerManager powerManager;
    private PowerManager.WakeLock wakeLock;
    private LocationManager locationManager;
    private Vibrator vibrator;
    private TextToSpeech tts;
    private boolean locationUpdatesRegistered = false;

    private final LocationListener locationListener = new LocationListener() {
        @Override
        public void onLocationChanged(@NonNull Location location) {
            Float speed = location.hasSpeed() ? location.getSpeed() : null;
            float accuracy = location.hasAccuracy() ? location.getAccuracy() : 25.0f;
            long timestampMs = location.getTime() > 0 ? location.getTime() : System.currentTimeMillis();
            dispatchLocationFix(location.getLatitude(), location.getLongitude(), accuracy, timestampMs, speed);
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onStatusChanged(String provider, int status, Bundle extras) {
            // Required on older Android API levels.
        }

        @Override
        public void onProviderEnabled(@NonNull String provider) {
            // No action needed when provider returns.
        }

        @Override
        public void onProviderDisabled(@NonNull String provider) {
            // Keep service running so another active provider can continue.
        }
    };

    public static void setListener(@Nullable Listener listener) {
        LISTENER_REF.set(listener);
    }

    @Nullable
    public static LandasGuidanceService getInstance() {
        return ACTIVE_INSTANCE.get();
    }

    public static boolean isRunning() {
        return RUNNING.get();
    }

    public static boolean isTtsReady() {
        return TTS_READY.get();
    }

    public static int getPromptsDelivered() {
        return PROMPTS_DELIVERED.get();
    }

    public static int getTtsSpokenCount() {
        return TTS_SPOKEN_COUNT.get();
    }

    public static int getVibrationCount() {
        return VIBRATION_COUNT.get();
    }

    public static boolean wasScreenOffDuringPrompt() {
        return SCREEN_WAS_OFF_DURING_PROMPT.get();
    }

    public static String getLastPromptText() {
        return lastPromptText;
    }

    public static void resetTelemetry() {
        PROMPTS_DELIVERED.set(0);
        TTS_SPOKEN_COUNT.set(0);
        VIBRATION_COUNT.set(0);
        SCREEN_WAS_OFF_DURING_PROMPT.set(false);
        lastPromptText = "";
    }

    @Override
    public void onCreate() {
        super.onCreate();
        ACTIVE_INSTANCE.set(this);
        powerManager = (PowerManager) getSystemService(Context.POWER_SERVICE);
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        vibrator = resolveVibrator(this);
        TTS_READY.set(false);
        tts = new TextToSpeech(getApplicationContext(), this);
    }

    @Override
    public int onStartCommand(@Nullable Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopGuidanceAndSelf();
            return START_NOT_STICKY;
        }

        String title = intent != null ? intent.getStringExtra(EXTRA_TITLE) : null;
        String body = intent != null ? intent.getStringExtra(EXTRA_BODY) : null;
        if (title == null || title.trim().isEmpty()) {
            title = "Walking guidance active";
        }
        if (body == null || body.trim().isEmpty()) {
            body = "Guiding your walk while the screen is off.";
        }

        createNotificationChannel();
        Notification notification = buildNotification(title.trim(), body.trim());
        try {
            ServiceCompat.startForeground(
                this,
                NOTIFICATION_ID,
                notification,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0
            );
        } catch (SecurityException ex) {
            Log.e(TAG, "Missing location permission for foreground service", ex);
            Listener listener = LISTENER_REF.get();
            if (listener != null) {
                listener.onLocationError("PERMISSION_DENIED", "Location permission is required.");
            }
            RUNNING.set(false);
            stopSelf();
            return START_NOT_STICKY;
        }

        acquireWakeLock();
        startLocationUpdates();
        RUNNING.set(true);
        return START_STICKY;
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return binder;
    }

    @Override
    public void onDestroy() {
        RUNNING.set(false);
        stopLocationUpdates();
        stopSpeech();
        stopVibration();
        synchronized (ttsLock) {
            if (tts != null) {
                tts.shutdown();
                tts = null;
            }
            TTS_READY.set(false);
        }
        pendingSpeech.set(null);
        releaseWakeLock();
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        ACTIVE_INSTANCE.compareAndSet(this, null);
        super.onDestroy();
    }

    @Override
    public void onInit(int status) {
        synchronized (ttsLock) {
            if (status != TextToSpeech.SUCCESS || tts == null) {
                Log.w(TAG, "TextToSpeech init failed with status " + status);
                TTS_READY.set(false);
                return;
            }
            configureLocale("en-PH");
            tts.setOnUtteranceProgressListener(
                new UtteranceProgressListener() {
                    @Override
                    public void onStart(String utteranceId) {
                        // Utterance started.
                    }

                    @Override
                    public void onDone(String utteranceId) {
                        // Utterance finished.
                    }

                    @Override
                    @SuppressWarnings("deprecation")
                    public void onError(String utteranceId) {
                        Log.w(TAG, "TextToSpeech utterance error for " + utteranceId);
                    }

                    @Override
                    public void onError(String utteranceId, int errorCode) {
                        Log.w(TAG, "TextToSpeech utterance error " + errorCode + " for " + utteranceId);
                    }
                }
            );
            TTS_READY.set(true);
        }
        PendingSpeech queued = pendingSpeech.getAndSet(null);
        if (queued != null) {
            speakPrompt(queued.text, queued.lang, queued.rate, queued.volume);
        }
    }

    public void injectLocationFix(double lat, double lon, float accuracy, long timestampMs) {
        dispatchLocationFix(lat, lon, accuracy, timestampMs, null);
    }

    public void injectLocationFix(double lat, double lon, float accuracy, long timestampMs, @Nullable Float speedMps) {
        dispatchLocationFix(lat, lon, accuracy, timestampMs, speedMps);
    }

    public void deliverPrompt(String text, String lang, @Nullable long[] timings, float rate, float volume) {
        if (text == null || text.trim().isEmpty()) {
            return;
        }
        String trimmed = text.trim();
        lastPromptText = trimmed;
        PROMPTS_DELIVERED.incrementAndGet();
        if (powerManager != null && !powerManager.isInteractive()) {
            SCREEN_WAS_OFF_DURING_PROMPT.set(true);
        }
        if (timings != null && timings.length > 0) {
            vibratePattern(timings);
        }
        speakPrompt(trimmed, lang, rate, volume);
    }

    public boolean speakPrompt(String text, @Nullable String lang, float rate, float volume) {
        if (text == null || text.trim().isEmpty()) {
            return false;
        }
        String trimmed = text.trim();
        float clampedRate = Float.isFinite(rate) ? Math.max(0.1f, Math.min(2.0f, rate)) : 1.0f;
        float clampedVolume = Float.isFinite(volume) ? Math.max(0.0f, Math.min(1.0f, volume)) : 1.0f;

        synchronized (ttsLock) {
            if (!TTS_READY.get() || tts == null) {
                pendingSpeech.set(new PendingSpeech(trimmed, lang, clampedRate, clampedVolume));
                return false;
            }

            configureLocale(lang);
            tts.setSpeechRate(clampedRate);
            Bundle params = new Bundle();
            params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, clampedVolume);
            String utteranceId = "landas-" + utteranceSeq.incrementAndGet();
            int result = tts.speak(trimmed, TextToSpeech.QUEUE_FLUSH, params, utteranceId);
            if (result == TextToSpeech.SUCCESS) {
                TTS_SPOKEN_COUNT.incrementAndGet();
                return true;
            }
            return false;
        }
    }

    public void stopSpeech() {
        pendingSpeech.set(null);
        synchronized (ttsLock) {
            if (tts != null) {
                tts.stop();
            }
        }
    }

    public boolean vibratePattern(@Nullable long[] timings) {
        boolean ran = executeVibration(vibrator, timings);
        if (ran) {
            VIBRATION_COUNT.incrementAndGet();
        }
        return ran;
    }

    public void stopVibration() {
        cancelVibration(vibrator);
    }

    @Nullable
    static Vibrator resolveVibrator(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            VibratorManager vm = (VibratorManager) context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            return vm != null ? vm.getDefaultVibrator() : null;
        }
        return resolveLegacyVibrator(context);
    }

    @Nullable
    @SuppressWarnings("deprecation")
    private static Vibrator resolveLegacyVibrator(Context context) {
        return (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
    }

    static boolean executeVibration(@Nullable Vibrator target, @Nullable long[] timings) {
        if (timings == null || timings.length == 0 || target == null || !target.hasVibrator()) {
            return false;
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                VibrationEffect effect;
                if (timings.length == 1) {
                    long duration = Math.max(1L, timings[0]);
                    effect = VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE);
                } else {
                    // Android waveform timings start with an initial pause before the first vibration.
                    long[] waveformTimings = new long[timings.length + 1];
                    waveformTimings[0] = 0L;
                    for (int i = 0; i < timings.length; i++) {
                        waveformTimings[i + 1] = Math.max(0L, timings[i]);
                    }
                    effect = VibrationEffect.createWaveform(waveformTimings, -1);
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    VibrationAttributes attrs = new VibrationAttributes.Builder()
                        .setUsage(VibrationAttributes.USAGE_ACCESSIBILITY)
                        .build();
                    target.vibrate(effect, attrs);
                } else {
                    AudioAttributes attrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build();
                    vibrateLegacyAttributes(target, effect, attrs);
                }
            } else {
                vibratePreOreo(target, timings);
            }
            return true;
        } catch (Exception ex) {
            Log.w(TAG, "Vibration failed", ex);
            return false;
        }
    }

    @SuppressWarnings("deprecation")
    private static void vibrateLegacyAttributes(Vibrator target, VibrationEffect effect, AudioAttributes attrs) {
        target.vibrate(effect, attrs);
    }

    @SuppressWarnings("deprecation")
    private static void vibratePreOreo(Vibrator target, long[] timings) {
        if (timings.length == 1) {
            target.vibrate(Math.max(1L, timings[0]));
        } else {
            long[] waveformTimings = new long[timings.length + 1];
            waveformTimings[0] = 0L;
            for (int i = 0; i < timings.length; i++) {
                waveformTimings[i + 1] = Math.max(0L, timings[i]);
            }
            target.vibrate(waveformTimings, -1);
        }
    }

    static void cancelVibration(@Nullable Vibrator target) {
        if (target != null) {
            try {
                target.cancel();
            } catch (Exception ex) {
                Log.w(TAG, "Unable to cancel vibration", ex);
            }
        }
    }

    private void dispatchLocationFix(double lat, double lon, float accuracy, long timestampMs, @Nullable Float speedMps) {
        if (!Double.isFinite(lat) || !Double.isFinite(lon)) {
            return;
        }
        Listener listener = LISTENER_REF.get();
        if (listener != null) {
            listener.onLocationFix(lat, lon, accuracy, timestampMs, speedMps);
        }
    }

    private void configureLocale(@Nullable String langTag) {
        if (tts == null) {
            return;
        }
        Locale requested = langTag != null && !langTag.trim().isEmpty()
            ? Locale.forLanguageTag(langTag.trim())
            : Locale.US;
        Locale[] candidates = new Locale[] {
            requested,
            Locale.forLanguageTag("en-PH"),
            Locale.US,
            Locale.ENGLISH,
            Locale.getDefault(),
        };
        for (Locale candidate : candidates) {
            if (candidate == null) {
                continue;
            }
            int availability = tts.isLanguageAvailable(candidate);
            if (availability >= TextToSpeech.LANG_AVAILABLE) {
                tts.setLanguage(candidate);
                return;
            }
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                NOTIFICATION_CHANNEL_ID,
                "Walking guidance",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Ongoing walking route guidance updates");
            channel.setShowBadge(false);
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private Notification buildNotification(String title, String body) {
        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this,
            0,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        int iconRes = getApplicationInfo().icon;
        if (iconRes == 0) {
            iconRes = android.R.drawable.ic_dialog_map;
        }

        return new NotificationCompat.Builder(this, NOTIFICATION_CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(body)
            .setSmallIcon(iconRes)
            .setContentIntent(contentIntent)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build();
    }

    private void acquireWakeLock() {
        if (powerManager == null) {
            return;
        }
        if (wakeLock == null) {
            wakeLock = powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ph.landas.app:guidance");
            wakeLock.setReferenceCounted(false);
        }
        if (!wakeLock.isHeld()) {
            wakeLock.acquire(WAKE_LOCK_TIMEOUT_MS);
        }
    }

    private void releaseWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (RuntimeException ex) {
                Log.w(TAG, "WakeLock release error", ex);
            }
        }
    }

    private void startLocationUpdates() {
        if (locationManager == null) {
            return;
        }
        boolean hasFine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
            == PackageManager.PERMISSION_GRANTED;
        boolean hasCoarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION)
            == PackageManager.PERMISSION_GRANTED;
        if (!hasFine && !hasCoarse) {
            Listener listener = LISTENER_REF.get();
            if (listener != null) {
                listener.onLocationError("PERMISSION_DENIED", "Location permission denied.");
            }
            return;
        }

        stopLocationUpdates();
        boolean registeredAny = false;
        String[] providers = new String[] { LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER };
        for (String provider : providers) {
            try {
                if (hasLocationProvider(locationManager, provider)) {
                    locationManager.requestLocationUpdates(
                        provider,
                        LOCATION_MIN_TIME_MS,
                        LOCATION_MIN_DISTANCE_M,
                        locationListener,
                        Looper.getMainLooper()
                    );
                    registeredAny = true;
                }
            } catch (SecurityException ex) {
                Log.w(TAG, "Permission error requesting " + provider, ex);
            } catch (IllegalArgumentException ex) {
                Log.w(TAG, "Unavailable location provider " + provider, ex);
            }
        }
        locationUpdatesRegistered = registeredAny;
        if (!registeredAny) {
            Listener listener = LISTENER_REF.get();
            if (listener != null) {
                listener.onLocationError("POSITION_UNAVAILABLE", "No location provider available.");
            }
        }
    }

    private static boolean hasLocationProvider(LocationManager manager, String provider) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return manager.hasProvider(provider);
        }
        return manager.getAllProviders().contains(provider);
    }

    private void stopLocationUpdates() {
        if (locationManager != null && locationUpdatesRegistered) {
            try {
                locationManager.removeUpdates(locationListener);
            } catch (SecurityException ex) {
                Log.w(TAG, "Error removing location updates", ex);
            }
        }
        locationUpdatesRegistered = false;
    }

    private void stopGuidanceAndSelf() {
        RUNNING.set(false);
        stopLocationUpdates();
        releaseWakeLock();
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }
}
