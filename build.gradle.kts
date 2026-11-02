plugins {
    kotlin("jvm") version "2.4.21"
}

group = "com.gabdumal"
version = "1.0-SNAPSHOT"

repositories {
    mavenCentral()
}

val ludiiJarPath = providers.gradleProperty("ludiiJar")
val ludiiJar = files(ludiiJarPath.get())

tasks.register("checkLudiiJar") {
    doLast {
        val path = ludiiJarPath.orNull
            ?: error("Missing 'ludiiJar' property in gradle.properties")

        val jar = file(path)

        check(jar.exists()) {
            "Ludii JAR not found: ${jar.absolutePath}"
        }

        check(jar.isFile) {
            "Ludii path is not a file: ${jar.absolutePath}"
        }

        println("Ludii JAR found successfully: ${jar.absolutePath}")
    }
}

dependencies { // Ludii API: available when compiling and running
    compileOnly(ludiiJar)
    runtimeOnly(ludiiJar)

    testImplementation(kotlin("test"))
}

kotlin {
    jvmToolchain(25)
}

tasks.test {
    useJUnitPlatform()
}