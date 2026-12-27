# OrbitDown Android R8 / ProGuard rules

# Preserve kotlinx.serialization generated serializers and DTOs
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt

-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class com.orbitdown.android.**$$serializer { *; }
-keepclassmembers class com.orbitdown.android.** {
    *** Companion;
}
-keepclasseswithmembers class com.orbitdown.android.** {
    kotlinx.serialization.KSerializer serializer(...);
}

# Preserve Android components declared in AndroidManifest.xml
-keep class com.orbitdown.android.MainActivity { *; }
-keep class com.orbitdown.android.data.LiveTransferService { *; }

# Keep Miuix shader/reflection interop intact
-keep class top.yukonga.miuix.kmp.** { *; }
-dontwarn top.yukonga.miuix.kmp.**

# OkHttp / Okio optional JVM platform classes
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
