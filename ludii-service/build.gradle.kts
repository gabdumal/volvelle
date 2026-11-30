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
val idOfKotlinJvmPlugin =
    libs.plugins.kotlin.jvm
        .get()
        .pluginId
val idOfKtlintPlugin =
    libs.plugins.ktlint
        .get()
        .pluginId
val idOfDetektPlugin =
    libs.plugins.detekt
        .get()
        .pluginId

val dependenciesForTests =
    listOf(
        libs.kotest.runner,
        libs.kotest.assertions,
        libs.kotest.property,
    )

subprojects {
    group = rootProject.group
    version = rootProject.version

    // Every module in this build is a Kotlin/JVM module.
    apply(plugin = idOfKotlinJvmPlugin)
    apply(plugin = idOfKtlintPlugin)
    apply(plugin = idOfDetektPlugin)

    extensions.configure<KotlinJvmProjectExtension> {
        jvmToolchain(25)
    }

    tasks.withType<Test>().configureEach {
        useJUnitPlatform()
    }

    dependencies {
        dependenciesForTests.forEach { dependency ->
            add("testImplementation", dependency)
        }
    }

    extensions.configure<DetektExtension> {
        config.setFrom(rootProject.file("config/detekt/detekt.yml"))
        buildUponDefaultConfig.set(true)
    }
}
