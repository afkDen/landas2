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
import android.media.AudioFocusRequest;
import android.media.AudioManager;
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
import java.util.LinkedHashSet;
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
    public static final String EXTRA_STOP_LABEL = "stop_label";
    public static final String DEFAULT_TITLE = "Walking guidance active";
    public static final String DEFAULT_BODY = "Guiding your walk while the screen is off.";
    public static final String DEFAULT_STOP_LABEL = "Stop guidance";
    public static final String ACTION_STOP = "ph.landas.app.ACTION_STOP_GUIDANCE";

    private static final long WAKE_LOCK_TIMEOUT_MS = 6L * 60L * 60L * 1000L;
    private static final long LOCATION_MIN_TIME_MS = 1000L;
    /** Zero: someone waiting at a crossing still needs a reading every second, or the walk looks like a lost signal. */
    private static final float LOCATION_MIN_DISTANCE_M = 0.0f;

    public interface Listener {
        void onLocationFix(double lat, double lon, float accuracy, long timestampMs, @Nullable Float speedMps);

        void onLocationError(String code, String message);

        /** The walker pressed Stop in the notification. */
        default void onStopPressed() {}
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
    private final AtomicReference<String> activeUtteranceId = new AtomicReference<>();

    private PowerManager powerManager;
    private PowerManager.WakeLock wakeLock;
    private LocationManager locationManager;
    private Vibrator vibrator;
    private NavigationAudioFocus navigationAudioFocus;
    private TextToSpeech tts;
    @Nullable
    private volatile VoiceEngine voiceEngineOverride;
    private boolean locationUpdatesRegistered = false;
    private final LocationFilter locationFilter = new LocationFilter();
    private volatile String notificationTitle = DEFAULT_TITLE;
    private volatile String notificationBody = DEFAULT_BODY;
    private volatile String notificationStopLabel = DEFAULT_STOP_LABEL;

    private final LocationListener locationListener = new LocationListener() {
        @Override
        public void onLocationChanged(@NonNull Location location) {
            Float speed = location.hasSpeed() ? location.getSpeed() : null;
            float accuracy = location.hasAccuracy() ? location.getAccuracy() : 25.0f;
            long timestampMs = location.getTime() > 0 ? location.getTime() : System.currentTimeMillis();
            boolean satellite = LocationManager.GPS_PROVIDER.equals(location.getProvider());
            dispatchLocationFix(location.getLatitude(), location.getLongitude(), accuracy, timestampMs, speed, satellite);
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
        navigationAudioFocus = new NavigationAudioFocus(this, this::stopSpeech);
        TTS_READY.set(false);
        tts = new TextToSpeech(getApplicationContext(), this);
    }

    @Override
    public int onStartCommand(@Nullable Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            Listener pressed = LISTENER_REF.get();
            if (pressed != null) {
                pressed.onStopPressed();
            }
            stopGuidanceAndSelf();
            return START_NOT_STICKY;
        }

        String title = intent != null ? intent.getStringExtra(EXTRA_TITLE) : null;
        String body = intent != null ? intent.getStringExtra(EXTRA_BODY) : null;
        String stopLabel = intent != null ? intent.getStringExtra(EXTRA_STOP_LABEL) : null;
        notificationTitle = (title != null && !title.trim().isEmpty()) ? title.trim() : DEFAULT_TITLE;
        notificationBody = (body != null && !body.trim().isEmpty()) ? body.trim() : DEFAULT_BODY;
        notificationStopLabel = (stopLabel != null && !stopLabel.trim().isEmpty())
            ? stopLabel.trim()
            : DEFAULT_STOP_LABEL;

        createNotificationChannel();
        Notification notification = buildNotification(notificationTitle, notificationBody, notificationStopLabel);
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
        return START_NOT_STICKY;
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
        if (navigationAudioFocus != null) {
            navigationAudioFocus.abandon();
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
            tts.setAudioAttributes(navigationAudioAttributes());
            configureLocale("en-PH");
            tts.setOnUtteranceProgressListener(
                new UtteranceProgressListener() {
                    @Override
                    public void onStart(String utteranceId) {
                        // Utterance started.
                    }

                    @Override
                    public void onDone(String utteranceId) {
                        releaseFocusForUtterance(utteranceId);
                    }

                    @Override
                    @SuppressWarnings("deprecation")
                    public void onError(String utteranceId) {
                        Log.w(TAG, "TextToSpeech utterance error for " + utteranceId);
                        releaseFocusForUtterance(utteranceId);
                    }

                    @Override
                    public void onError(String utteranceId, int errorCode) {
                        Log.w(TAG, "TextToSpeech utterance error " + errorCode + " for " + utteranceId);
                        releaseFocusForUtterance(utteranceId);
                    }

                    @Override
                    public void onStop(String utteranceId, boolean interrupted) {
                        releaseFocusForUtterance(utteranceId);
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
        dispatchLocationFix(lat, lon, accuracy, timestampMs, null, true);
    }

    public void injectLocationFix(double lat, double lon, float accuracy, long timestampMs, @Nullable Float speedMps) {
        dispatchLocationFix(lat, lon, accuracy, timestampMs, speedMps, true);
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

            if (!configureLocale(lang)) {
                return false;
            }
            tts.setSpeechRate(clampedRate);
            Bundle params = new Bundle();
            params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, clampedVolume);
            String utteranceId = "landas-" + utteranceSeq.incrementAndGet();
            activeUtteranceId.set(utteranceId);
            if (navigationAudioFocus != null) {
                navigationAudioFocus.request();
            }
            int result = tts.speak(trimmed, TextToSpeech.QUEUE_FLUSH, params, utteranceId);
            if (result == TextToSpeech.SUCCESS) {
                TTS_SPOKEN_COUNT.incrementAndGet();
                return true;
            }
            if (activeUtteranceId.compareAndSet(utteranceId, null) && navigationAudioFocus != null) {
                navigationAudioFocus.abandon();
            }
            return false;
        }
    }

    public void stopSpeech() {
        pendingSpeech.set(null);
        activeUtteranceId.set(null);
        synchronized (ttsLock) {
            if (tts != null) {
                tts.stop();
            }
        }
        if (navigationAudioFocus != null) {
            navigationAudioFocus.abandon();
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

    private void dispatchLocationFix(
        double lat,
        double lon,
        float accuracy,
        long timestampMs,
        @Nullable Float speedMps,
        boolean satellite
    ) {
        if (!Double.isFinite(lat) || !Double.isFinite(lon)) {
            return;
        }
        if (!locationFilter.accept(satellite, accuracy, timestampMs)) {
            return;
        }
        Listener listener = LISTENER_REF.get();
        if (listener != null) {
            listener.onLocationFix(lat, lon, accuracy, timestampMs, speedMps);
        }
    }

    public static boolean isFilipinoLanguageTag(@Nullable String langTag) {
        if (langTag == null) {
            return false;
        }
        String normalized = langTag.trim().replace('_', '-').toLowerCase(Locale.ROOT);
        return normalized.equals("fil")
            || normalized.startsWith("fil-")
            || normalized.equals("tl")
            || normalized.startsWith("tl-");
    }

    public static Locale[] localeCandidates(@Nullable String langTag) {
        String trimmed = langTag != null ? langTag.trim().replace('_', '-') : "";
        if (isFilipinoLanguageTag(trimmed)) {
            Locale requested = Locale.forLanguageTag(trimmed);
            LinkedHashSet<Locale> candidates = new LinkedHashSet<>();
            if (!requested.getLanguage().isEmpty()) {
                candidates.add(requested);
            }
            candidates.add(Locale.forLanguageTag("fil-PH"));
            candidates.add(Locale.forLanguageTag("fil"));
            candidates.add(Locale.forLanguageTag("tl-PH"));
            candidates.add(Locale.forLanguageTag("tl"));
            return candidates.toArray(new Locale[0]);
        }
        Locale requested = !trimmed.isEmpty() ? Locale.forLanguageTag(trimmed) : Locale.US;
        if (requested.getLanguage().isEmpty()) {
            requested = Locale.US;
        }
        LinkedHashSet<Locale> candidates = new LinkedHashSet<>();
        candidates.add(requested);
        candidates.add(Locale.forLanguageTag("en-PH"));
        candidates.add(Locale.US);
        candidates.add(Locale.ENGLISH);
        candidates.add(Locale.getDefault());
        return candidates.toArray(new Locale[0]);
    }

    /**
     * The two TextToSpeech calls that decide which voice speaks. A seam so the instrumented test can
     * stand in for a phone with no Filipino voice, whatever voices the emulator image ships.
     */
    interface VoiceEngine {
        int isLanguageAvailable(Locale locale);

        int setLanguage(Locale locale);
    }

    @Nullable
    static VoiceEngine voiceEngineOf(@Nullable TextToSpeech engine) {
        if (engine == null) {
            return null;
        }
        return new VoiceEngine() {
            @Override
            public int isLanguageAvailable(Locale locale) {
                return engine.isLanguageAvailable(locale);
            }

            @Override
            public int setLanguage(Locale locale) {
                return engine.setLanguage(locale);
            }
        };
    }

    /** True only when a voice for the requested language family is installed (never English for Filipino). */
    static boolean isLanguageSupportedOn(@Nullable VoiceEngine engine, @Nullable String langTag) {
        if (engine == null) {
            return false;
        }
        for (Locale candidate : localeCandidates(langTag)) {
            if (candidate != null && engine.isLanguageAvailable(candidate) >= TextToSpeech.LANG_AVAILABLE) {
                return true;
            }
        }
        return false;
    }

    /** Selects the first installed candidate voice; returns false, leaving the engine untouched, when none fits. */
    static boolean configureLocaleOn(@Nullable VoiceEngine engine, @Nullable String langTag) {
        if (engine == null) {
            return false;
        }
        for (Locale candidate : localeCandidates(langTag)) {
            if (candidate == null) {
                continue;
            }
            if (engine.isLanguageAvailable(candidate) >= TextToSpeech.LANG_AVAILABLE) {
                if (engine.setLanguage(candidate) >= TextToSpeech.LANG_AVAILABLE) {
                    return true;
                }
            }
        }
        return false;
    }

    public static AudioAttributes navigationAudioAttributes() {
        return new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build();
    }

    public boolean isLanguageSupported(@Nullable String langTag) {
        synchronized (ttsLock) {
            if (!TTS_READY.get() || tts == null) {
                return false;
            }
            return isLanguageSupportedOn(currentVoiceEngine(), langTag);
        }
    }

    /** Test-only: replace the installed-voice lookup. Pass null to use the real engine again. */
    void setVoiceEngineForTest(@Nullable VoiceEngine engine) {
        voiceEngineOverride = engine;
    }

    @Nullable
    private VoiceEngine currentVoiceEngine() {
        VoiceEngine override = voiceEngineOverride;
        return override != null ? override : voiceEngineOf(tts);
    }

    private boolean configureLocale(@Nullable String langTag) {
        return configureLocaleOn(currentVoiceEngine(), langTag);
    }

    private void releaseFocusForUtterance(@Nullable String utteranceId) {
        if (utteranceId != null && activeUtteranceId.compareAndSet(utteranceId, null)) {
            if (navigationAudioFocus != null) {
                navigationAudioFocus.abandon();
            }
        }
    }

    boolean isAudioFocusHeld() {
        return navigationAudioFocus != null && navigationAudioFocus.isHeld();
    }

    String getNotificationTitle() {
        return notificationTitle;
    }

    String getNotificationBody() {
        return notificationBody;
    }

    String getNotificationStopLabel() {
        return notificationStopLabel;
    }

    static final class NavigationAudioFocus {
        private final Object lock = new Object();

        @Nullable
        private final AudioManager audioManager;

        private final AudioManager.OnAudioFocusChangeListener listener;

        @Nullable
        private AudioFocusRequest focusRequest;

        private boolean hasFocus = false;

        NavigationAudioFocus(@Nullable Context context, Runnable onFocusLost) {
            this.audioManager = context != null
                ? (AudioManager) context.getSystemService(Context.AUDIO_SERVICE)
                : null;
            this.listener = focusChange -> {
                if (
                    focusChange == AudioManager.AUDIOFOCUS_LOSS ||
                    focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT
                ) {
                    synchronized (lock) {
                        hasFocus = false;
                    }
                    onFocusLost.run();
                }
            };
        }

        @SuppressWarnings("deprecation")
        void request() {
            if (audioManager == null) {
                return;
            }
            synchronized (lock) {
                int result;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    if (focusRequest == null) {
                        focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                            .setAudioAttributes(navigationAudioAttributes())
                            .setAcceptsDelayedFocusGain(false)
                            .setWillPauseWhenDucked(false)
                            .setOnAudioFocusChangeListener(listener)
                            .build();
                    }
                    result = audioManager.requestAudioFocus(focusRequest);
                } else {
                    result = audioManager.requestAudioFocus(
                        listener,
                        AudioManager.STREAM_MUSIC,
                        AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
                    );
                }
                hasFocus = (result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
            }
        }

        boolean isHeld() {
            synchronized (lock) {
                return hasFocus;
            }
        }

        @SuppressWarnings("deprecation")
        void abandon() {
            if (audioManager == null) {
                return;
            }
            synchronized (lock) {
                if (!hasFocus) {
                    return;
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    if (focusRequest != null) {
                        audioManager.abandonAudioFocusRequest(focusRequest);
                    }
                } else {
                    audioManager.abandonAudioFocus(listener);
                }
                hasFocus = false;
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

    Notification buildNotification(String title, String body, @Nullable String stopLabel) {
        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this,
            0,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent stopIntent = new Intent(this, LandasGuidanceService.class);
        stopIntent.setAction(ACTION_STOP);
        PendingIntent stopPendingIntent = PendingIntent.getService(
            this,
            1,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String effectiveStopLabel = (stopLabel != null && !stopLabel.trim().isEmpty())
            ? stopLabel.trim()
            : DEFAULT_STOP_LABEL;

        int iconRes = getApplicationInfo().icon;
        if (iconRes == 0) {
            iconRes = android.R.drawable.ic_dialog_map;
        }

        return new NotificationCompat.Builder(this, NOTIFICATION_CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(body)
            .setSmallIcon(iconRes)
            .setContentIntent(contentIntent)
            .addAction(0, effectiveStopLabel, stopPendingIntent)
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
        stopSpeech();
        stopVibration();
        releaseWakeLock();
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }
}
