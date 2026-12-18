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

// Benchmark workload definitions are available to tests only. They are not packaged
// into the production service JAR or consulted by runtime execution/admission.
tasks.processTestResources {
    from(rootProject.file("../scripts/backend-validation/workload-catalogue.json")) {
        rename { "workload-catalogue.json" }
    }
}
