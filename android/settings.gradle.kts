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

// Project dependencies (e.g. aapt2, resolved by the Android Gradle Plugin
// for resource linking) need repositories too: without this block Gradle
// reports "Cannot resolve external dependency ... because no repositories
// are defined" and :app:processDebugResources fails.
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "pasur-shelem-hokm"
include(":app")
