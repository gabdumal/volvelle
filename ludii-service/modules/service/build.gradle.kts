val jarOfLudii =
    layout.projectDirectory
        .file("libs/Ludii-1.3.14.jar")
        .asFile

check(jarOfLudii.isFile) {
    """
    Ludii dependency not found:
    ${jarOfLudii.absolutePath}

    Expected location:
    modules/service/libs/Ludii-1.3.14.jar

    Restore the project-owned Ludii 1.3.14 JAR before building the service.
    """.trimIndent()
}

dependencies {
    implementation(project(":transport"))
    testImplementation(project(":test-fixtures"))
    implementation(libs.lsp4j.jsonrpc)
    implementation(libs.kotlinx.coroutines.core)
    testImplementation(libs.kotlinx.coroutines.test)
    implementation(files(jarOfLudii))
}

tasks.processResources {
    from(rootProject.file("../scripts/backend-validation/final-architecture.json")) {
        rename { "phase6-workload-matrix.json" }
    }
}
