// The Android build for «پاسور، شلم، حکم آنلاین». It is a thin WebView
// shell around the same public/ pages the browser opens, so the phone app and
// the site always show one game. GitHub Actions builds the debug APK (see
// .github/workflows/android.yml) because the game's own machine has no shell.
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

rootProject.name = "pasur-shelem-hokm"
include(":app")
