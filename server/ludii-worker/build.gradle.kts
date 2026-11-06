val ludiiJar =
    providers.gradleProperty("LUDII_JAR_PATH").map { path ->
        file(path)
    }

dependencies {
    implementation(project(":ludii-protocol"))

    compileOnly(files(ludiiJar))
    testImplementation(files(ludiiJar))
}
