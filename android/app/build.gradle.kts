import java.util.Properties

plugins {
    id("com.android.application")
}

// The web app URL is baked into BuildConfig.APP_URL at build time.
// Override with:  gradle assembleRelease -PshelemAppUrl=https://example.com
val appUrl = (project.findProperty("shelemAppUrl") as String?)
    ?: "https://shelem.ccmaker.ir"

android {
    namespace = "com.shelem.live"
    compileSdk = 35
    buildToolsVersion = "35.0.0"

    defaultConfig {
        applicationId = "com.shelem.live"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "APP_URL", "\"$appUrl\"")
    }

    buildFeatures {
        buildConfig = true
    }

    // Release signing: android/keystore.properties (kept OUT of git, see .gitignore).
    val ksFile = rootProject.file("keystore.properties")
    val ksProps = Properties().also { p ->
        if (ksFile.exists()) ksFile.inputStream().use { p.load(it) }
    }
    signingConfigs {
        if (ksFile.exists()) {
            create("release") {
                storeFile = rootProject.file(ksProps.getProperty("storeFile"))
                storePassword = ksProps.getProperty("storePassword")
                keyAlias = ksProps.getProperty("keyAlias")
                keyPassword = ksProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        getByName("release") {
            isMinifyEnabled = false
            if (ksFile.exists()) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
        getByName("debug") {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        abortOnError = false
    }
}
