val ludiiJarPath =
    providers
        .gradleProperty("LUDII_JAR_PATH")
        .orNull
        ?: error("Missing Gradle property: LUDII_JAR_PATH")

val ludiiJar = file(ludiiJarPath.trim().removeSurrounding("\""))

require(ludiiJar.isFile) {
    "Ludii JAR does not exist: ${ludiiJar.absolutePath}"
}

dependencies {
    implementation(files(ludiiJar))
}
