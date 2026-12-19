# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Add any project specific keep options here:

# Fresco loads its animated GIF and WebP decoders and the animated factory by reflection;
# without these R8 strips their constructors and animated images render as a still frame.
-keep class com.facebook.animated.gif.GifImageDecoder { <init>(...); }
-keep class com.facebook.animated.webp.WebPImageDecoder { <init>(...); }
-keep class com.facebook.fresco.animation.factory.AnimatedFactoryV2Impl { <init>(...); }
