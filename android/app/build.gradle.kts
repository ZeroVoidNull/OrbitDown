plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

val ciVersionName = providers.gradleProperty("orbitdown.versionName").orNull
val ciVersionCode = providers.gradleProperty("orbitdown.versionCode").orNull?.toIntOrNull()
val releaseStorePath = System.getenv("ANDROID_KEYSTORE_PATH")
    ?: providers.gradleProperty("orbitdown.keystorePath").orNull
val releaseStoreFile = releaseStorePath?.takeIf { it.isNotBlank() }?.let { file(it) }?.takeIf { it.isFile }

android {
    namespace = "com.orbitdown.android"
    compileSdk = 37

    defaultConfig {
        applicationId = "com.orbitdown.android"
        minSdk = 26
        targetSdk = 36
        versionCode = ciVersionCode ?: 1
        versionName = ciVersionName ?: "1.0.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        if (releaseStoreFile != null) {
            create("release") {
                storeFile = releaseStoreFile
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                    ?: providers.gradleProperty("orbitdown.keystorePassword").orNull
                    ?: ""
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                    ?: providers.gradleProperty("orbitdown.keyAlias").orNull
                    ?: ""
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
                    ?: providers.gradleProperty("orbitdown.keyPassword").orNull
                    ?: ""
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (releaseStoreFile != null) {
                signingConfig = signingConfigs.getByName("release")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    lint {
        abortOnError = false
        checkReleaseBuilds = false
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

val syncSharedAssets = tasks.register<Copy>("syncSharedAssets") {
    from(rootProject.file("../shared"))
    into(layout.projectDirectory.dir("src/main/assets"))
    include("preferences.json", "locales/*.json")
}

tasks.named("preBuild") {
    dependsOn(syncSharedAssets)
}

dependencies {
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.foundation)
    implementation(libs.androidx.compose.material.icons)

    implementation(libs.miuix.ui)
    implementation(libs.miuix.preference)
    implementation(libs.miuix.blur)
    implementation(libs.miuix.glass)

    implementation(libs.okhttp)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.androidx.datastore.preferences)

    testImplementation(libs.junit)
    testImplementation(libs.okhttp.mockwebserver)
    testImplementation(libs.kotlinx.coroutines.test)
}
