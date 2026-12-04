import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// versionCode / versionName live in android/version.properties (app/version.json on the site must match them).
val versionProps = Properties().apply { rootProject.file("version.properties").inputStream().use { load(it) } }

// Release signing comes from the environment only (the CI workflow decodes the keystore secret to a temporary file).
// Without it the release APK is signed with the debug key: fine to try out, but it cannot update a properly signed install.
val keystoreFile = System.getenv("HARANGSZO_KEYSTORE_FILE")?.takeIf { it.isNotBlank() && file(it).exists() }
val keystorePassword = System.getenv("HARANGSZO_KEYSTORE_PASSWORD").orEmpty()
val keyAliasName = System.getenv("HARANGSZO_KEY_ALIAS").orEmpty()
val canSign = keystoreFile != null && keystorePassword.isNotEmpty() && keyAliasName.isNotEmpty()

android {
    namespace = "io.github.szbaliint.harangszo"
    compileSdk = 35

    defaultConfig {
        applicationId = "io.github.szbaliint.harangszo"
        minSdk = 26
        targetSdk = 35
        versionCode = versionProps.getProperty("versionCode").trim().toInt()
        versionName = versionProps.getProperty("versionName").trim()
    }

    signingConfigs {
        if (canSign) {
            create("release") {
                storeFile = file(keystoreFile!!)
                storeType = "pkcs12"
                storePassword = keystorePassword
                keyAlias = keyAliasName
                keyPassword = keystorePassword
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = if (canSign) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        abortOnError = true
        checkReleaseBuilds = true
    }

    testOptions {
        unitTests.isReturnDefaultValues = false
    }
}

kotlin {
    compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) }
}

dependencies {
    // WebViewCompat.addWebMessageListener: the page's bridge, offered only to the main frame of our own origin.
    implementation("androidx.webkit:webkit:1.14.0")

    testImplementation("junit:junit:4.13.2")
    // org.json is part of Android, but only as stubs in plain JVM unit tests: the real one for the parser's tests.
    testImplementation("org.json:json:20240303")
}
