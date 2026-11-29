package se.osirisai.app;

import android.app.UiModeManager;
import android.content.ComponentName;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.webkit.CookieManager;
import androidx.appcompat.app.AppCompatDelegate;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    // The site's sun/moon switch saves "background-theme=dark" or "=light"
    // as a cookie. The app reads it and picks the next splash screen to
    // match, so the splash (drawn by Android before the site loads) has the
    // same colors and logo as the site's intro. With no cookie yet, the
    // splash follows the phone, and so does the site.
    private static final String SITE = "https://osiris-ai.se";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        matchSiteLook();
        super.onCreate(savedInstanceState);
    }

    @Override
    public void onPause() {
        super.onPause();
        // The web view keeps new cookies (your light/dark choice, your
        // sign-in) in memory for a while before writing them to the phone.
        // Write them now: swapping the home-screen icon can close the app,
        // and anything not written yet would be forgotten.
        saveCookies();
        // The switch may have flipped while the app was open.
        matchSiteLook();
    }

    private void saveCookies() {
        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {
            // No web view yet: nothing to save.
        }
    }

    @Override
    public void onStop() {
        super.onStop();
        // Swap the home-screen icon only once the app is out of sight:
        // some phones briefly close an app whose icon changes.
        matchHomeScreenIcon();
    }

    // Turns on the bright or the dark home-screen entry (the two
    // activity-alias entries in AndroidManifest.xml) and turns off the other.
    private void matchHomeScreenIcon() {
        saveCookies();
        try {
            String look = siteLook();
            boolean dark = look != null
                ? "dark".equals(look)
                : (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
            PackageManager pm = getPackageManager();
            ComponentName light = new ComponentName(this, getPackageName() + ".LauncherLight");
            ComponentName night = new ComponentName(this, getPackageName() + ".LauncherDark");
            ComponentName on = dark ? night : light;
            ComponentName off = dark ? light : night;
            if (pm.getComponentEnabledSetting(on) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) return;
            pm.setComponentEnabledSetting(on, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
            pm.setComponentEnabledSetting(off, PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
        } catch (Exception ignored) {
            // Keep whatever icon the phone shows now.
        }
    }

    private String siteLook() {
        try {
            String cookies = CookieManager.getInstance().getCookie(SITE);
            if (cookies == null) return null;
            for (String cookie : cookies.split(";")) {
                String part = cookie.trim();
                if (part.equals("background-theme=dark")) return "dark";
                if (part.equals("background-theme=light")) return "light";
            }
        } catch (Exception ignored) {
            // No WebView on this phone yet: just follow the phone.
        }
        return null;
    }

    private void matchSiteLook() {
        String look = siteLook();
        SharedPreferences prefs = getSharedPreferences("osiris_look", MODE_PRIVATE);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            // Android 13+: choose the splash theme itself. Each one has a
            // fixed logo and background, so they always belong together.
            int theme = "dark".equals(look) ? R.style.AppTheme_NoActionBarLaunch_Dark
                : "light".equals(look) ? R.style.AppTheme_NoActionBarLaunch_Light
                : R.style.AppTheme_NoActionBarLaunch;
            if (prefs.getInt("splash_theme", 0) != theme) {
                getSplashScreen().setSplashScreenTheme(theme);
                prefs.edit().putInt("splash_theme", theme).apply();
            }
            // An earlier version of the app changed the whole app's
            // light/dark mode instead. Undo that once.
            if (prefs.getInt("night_mode", -1) != -1) {
                UiModeManager uiModeManager = getSystemService(UiModeManager.class);
                if (uiModeManager != null) uiModeManager.setApplicationNightMode(UiModeManager.MODE_NIGHT_AUTO);
                prefs.edit().remove("night_mode").apply();
            }
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // Android 12: the phone remembers the app's own mode and uses it
            // for the splash screen too.
            int mode = "dark".equals(look) ? UiModeManager.MODE_NIGHT_YES
                : "light".equals(look) ? UiModeManager.MODE_NIGHT_NO
                : UiModeManager.MODE_NIGHT_AUTO;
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
