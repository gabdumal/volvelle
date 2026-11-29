import dev.detekt.gradle.extensions.DetektExtension
import org.jetbrains.kotlin.gradle.dsl.KotlinJvmProjectExtension

plugins {
    alias(libs.plugins.kotlin.jvm) apply false
    alias(libs.plugins.ktlint) apply false
    alias(libs.plugins.detekt) apply false
}

group = "com.gabdumal.volvelle"
version = "0.1.0"

// Resolve plugin IDs and shared test dependencies once in the root project.
val kotlinJvmPluginId =
    libs.plugins.kotlin.jvm
        .get()
        .pluginId
val ktlintPluginId =
    libs.plugins.ktlint
        .get()
        .pluginId
val detektPluginId =
    libs.plugins.detekt
        .get()
        .pluginId

val sharedTestDependencies =
    listOf(
        libs.kotest.runner,
        libs.kotest.assertions,
        libs.kotest.property,
    )

subprojects {
    group = rootProject.group
    version = rootProject.version

    // Every module in this build is a Kotlin/JVM module.
    apply(plugin = kotlinJvmPluginId)
    apply(plugin = ktlintPluginId)
    apply(plugin = detektPluginId)

    extensions.configure<KotlinJvmProjectExtension> {
        jvmToolchain(25)
    }

    tasks.withType<Test>().configureEach {
        useJUnitPlatform()
    }

    dependencies {
        sharedTestDependencies.forEach { dependency ->
            add("testImplementation", dependency)
        }
    }

    extensions.configure<DetektExtension> {
        config.setFrom(rootProject.file("config/detekt/detekt.yml"))
        buildUponDefaultConfig.set(true)
    }
}
