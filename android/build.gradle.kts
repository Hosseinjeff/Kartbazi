// Pinned intentionally: the APK is built on GitHub Actions, so every build
// must get the same Android Gradle Plugin without a lock file to keep.
plugins {
    id("com.android.application") version "8.5.2" apply false
}
