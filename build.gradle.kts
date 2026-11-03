plugins {
    kotlin("jvm") version "2.4.21"
}

group = "com.gabdumal"
version = "1.0-SNAPSHOT"

repositories {
    mavenCentral()
}

val ludiiJar = files(providers.gradleProperty("LUDII_JAR_PATH"))

dependencies {
    implementation(ludiiJar)

    testImplementation(kotlin("test"))
}

kotlin {
    jvmToolchain(25)
}

tasks.test {
    useJUnitPlatform()
}