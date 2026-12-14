plugins {
    application
}

dependencies {
    implementation(project(":transport"))
    implementation(project(":service"))
    implementation(libs.kotlinx.coroutines.core)
}

val installedLibraryDirectory = layout.buildDirectory.dir("install/ludii-runtime/lib")
val fixtureOfTicTacToe = rootProject.file("modules/test-fixtures/src/main/resources/games/Tic-Tac-Toe.lud")

tasks.test {
    dependsOn(tasks.named("installDist"))
    inputs
        .dir(installedLibraryDirectory)
        .withPathSensitivity(org.gradle.api.tasks.PathSensitivity.RELATIVE)
    inputs
        .file(fixtureOfTicTacToe)
        .withPathSensitivity(org.gradle.api.tasks.PathSensitivity.RELATIVE)
    systemProperty(
        "volvelle.runtime.libraryDirectory",
        installedLibraryDirectory.get().asFile.absolutePath,
    )
    systemProperty("volvelle.runtime.fixture", fixtureOfTicTacToe.absolutePath)
}

application {
    applicationName = "ludii-runtime"
    mainClass.set("com.gabdumal.volvelle.runtime.MainKt")
}
