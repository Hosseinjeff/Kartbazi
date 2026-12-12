plugins {
    id("com.android.application")
}

// The address the app opens. Override it at build time when the game moves:
//   gradle assembleDebug -PpasurSiteUrl=https://game.example.com
// The same address can be changed on the phone itself (the app shows an
// address box when the page cannot be reached) and is kept there.
val pasurSiteUrl: String = (project.findProperty("pasurSiteUrl") as String?)?.trim()
    ?.takeIf { it.isNotEmpty() }
    ?: ""

android {
    namespace = "ir.mryamani.pasur"
    compileSdk = 34

    defaultConfig {
        applicationId = "ir.mryamani.pasur"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0"
        val escapedSiteUrl = pasurSiteUrl.replace("\\", "\\\\").replace("\"", "\\\"")
            .replace("\r", "\\r").replace("\n", "\\n")
        buildConfigField("String", "SITE_URL", "\"$escapedSiteUrl\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
