plugins {
    application
}

dependencies {
    implementation(project(":transport"))
    implementation(project(":service"))
}

application {
    applicationName = "ludii-service"
    mainClass.set("com.gabdumal.volvelle.app.MainKt")
}

// The process-boundary integration test must run the packaged worker entry point,
// not a directly constructed ExecutorOfLudiiTrial. Keep its inputs explicit so the
// same test can be reproduced locally and in CI.
val installedLibraryDirectory = layout.buildDirectory.dir("install/ludii-service/lib")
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
