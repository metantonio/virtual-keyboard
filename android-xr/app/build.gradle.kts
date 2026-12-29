plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "com.virtualkeyboard.xr"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.virtualkeyboard.xr"
        minSdk = 30
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
    }

    sourceSets {
        getByName("main") {
            // Pull shared keyboard-layouts.json directly from monorepo /shared
            assets.srcDirs("src/main/assets", "../../shared/layouts")
        }
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2025.02.00")
    implementation(composeBom)

    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.activity:activity-compose:1.10.1")

    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")

    // Jetpack XR SDK (Compose for XR, SceneCore, ARCore for Hand Tracking & Plane Detection)
    implementation("androidx.xr.runtime:runtime:1.0.0-alpha03")
    implementation("androidx.xr.arcore:arcore:1.0.0-alpha03")
    implementation("androidx.xr.scenecore:scenecore:1.0.0-alpha03")
    implementation("androidx.xr.compose:compose:1.0.0-alpha03")

    debugImplementation("androidx.compose.ui:ui-tooling")
}
