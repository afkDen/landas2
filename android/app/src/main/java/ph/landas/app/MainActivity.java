package ph.landas.app;

import android.os.Bundle;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.BridgeActivity;

/** Shows the LANDAS website (capacitor.config.ts, server.url) with the phone's location, voice and vibration. */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LandasGuidancePlugin.class);
        super.onCreate(savedInstanceState);
        // Passkeys are asked for in the app's own name, which public/.well-known/assetlinks.json ties to the site.
        if (getBridge() != null && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_AUTHENTICATION)) {
            WebSettingsCompat.setWebAuthenticationSupport(
                getBridge().getWebView().getSettings(),
                WebSettingsCompat.WEB_AUTHENTICATION_SUPPORT_FOR_APP
            );
        }
    }
}
