plugins {
    application
}

dependencies {
    implementation(project(":transport"))
    implementation(project(":service"))
    // The application composition root bridges the suspend shutdown API with runBlocking.
    implementation(libs.kotlinx.coroutines.core)
}

val installedLibraryDirectory = layout.buildDirectory.dir("install/ludii-simulation-worker/lib")
val fixtureOfTicTacToe = rootProject.file("modules/service/src/test/resources/games/Tic-Tac-Toe.lud")

tasks.test {
    dependsOn(tasks.named("installDist"))
    inputs
        .dir(installedLibraryDirectory)
        .withPathSensitivity(org.gradle.api.tasks.PathSensitivity.RELATIVE)
    inputs
        .file(fixtureOfTicTacToe)
        .withPathSensitivity(org.gradle.api.tasks.PathSensitivity.RELATIVE)
    systemProperty(
        "volvelle.simulationWorker.libraryDirectory",
        installedLibraryDirectory.get().asFile.absolutePath,
    )
    systemProperty("volvelle.simulationWorker.fixture", fixtureOfTicTacToe.absolutePath)
}

application {
    applicationName = "ludii-simulation-worker"
    mainClass.set("com.gabdumal.volvelle.simulation.worker.MainKt")
}
