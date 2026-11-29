package se.osirisai.app;

import android.app.UiModeManager;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.webkit.CookieManager;
import androidx.appcompat.app.AppCompatDelegate;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    // The site's sun/moon switch saves "background-theme=dark" or "=light"
    // as a cookie. The app reads it and sets its own light/dark mode to
    // match, so the next splash screen (drawn by Android before the site
    // loads) has the same colors and logo as the site's intro. With no
    // cookie yet, the app follows the phone, and so does the site.
    private static final String SITE = "https://osiris-ai.se";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        matchSiteLook();
        super.onCreate(savedInstanceState);
    }

    @Override
    public void onPause() {
        super.onPause();
        // The switch may have flipped while the app was open.
        matchSiteLook();
    }

    private void matchSiteLook() {
        String look = null;
        try {
            String cookies = CookieManager.getInstance().getCookie(SITE);
            if (cookies != null) {
                for (String cookie : cookies.split(";")) {
                    String part = cookie.trim();
                    if (part.equals("background-theme=dark")) look = "dark";
                    if (part.equals("background-theme=light")) look = "light";
                }
            }
        } catch (Exception ignored) {
            // No WebView on this phone yet: just follow the phone.
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // Android 12+: the phone itself remembers this per app and uses
            // it for the splash screen too.
            int mode = "dark".equals(look) ? UiModeManager.MODE_NIGHT_YES
                : "light".equals(look) ? UiModeManager.MODE_NIGHT_NO
                : UiModeManager.MODE_NIGHT_AUTO;
            // Only tell the phone when it changed since last time.
            SharedPreferences prefs = getSharedPreferences("osiris_look", MODE_PRIVATE);
            UiModeManager uiModeManager = getSystemService(UiModeManager.class);
            if (uiModeManager != null && prefs.getInt("night_mode", -1) != mode) {
                uiModeManager.setApplicationNightMode(mode);
                prefs.edit().putInt("night_mode", mode).apply();
            }
        } else {
            int mode = "dark".equals(look) ? AppCompatDelegate.MODE_NIGHT_YES
                : "light".equals(look) ? AppCompatDelegate.MODE_NIGHT_NO
                : AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM;
            if (AppCompatDelegate.getDefaultNightMode() != mode) {
                AppCompatDelegate.setDefaultNightMode(mode);
            }
        }
    }
}
