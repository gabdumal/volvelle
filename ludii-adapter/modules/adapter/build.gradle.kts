val ludiiJar =
    layout.projectDirectory
        .file("libs/Ludii-1.3.14.jar")
        .asFile

check(ludiiJar.isFile) {
    """
    Ludii dependency not found:
    ${ludiiJar.absolutePath}

    Expected location:
    modules/adapter/libs/Ludii-1.3.14.jar
    """.trimIndent()
}

dependencies {
    implementation(files(ludiiJar))
}
