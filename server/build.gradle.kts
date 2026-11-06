import org.gradle.api.tasks.testing.Test
import org.jetbrains.kotlin.gradle.dsl.KotlinJvmProjectExtension

plugins {
    kotlin("jvm") version "2.4.21" apply false
    kotlin("plugin.serialization") version "2.4.21" apply false

    id("org.jlleitschuh.gradle.ktlint") version "14.2.0" apply false

    id("app.cash.sqldelight") version "2.4.0" apply false
}

allprojects {
    group = "com.gabdumal.volvelle"
    version = "0.1.0"
}

subprojects {
    apply(plugin = "org.jetbrains.kotlin.jvm")
    apply(plugin = "org.jlleitschuh.gradle.ktlint")

    extensions.configure<KotlinJvmProjectExtension> {
        jvmToolchain(25)
    }

    tasks.withType<Test>().configureEach {
        useJUnitPlatform()
    }

    dependencies {
        add(
            "testImplementation",
            "io.kotest:kotest-runner-junit5:6.2.6"
        )
        add(
            "testImplementation",
            "io.kotest:kotest-assertions-core:6.2.6"
        )
        add(
            "testImplementation",
            "io.kotest:kotest-property:6.2.6"
        )
    }
}
