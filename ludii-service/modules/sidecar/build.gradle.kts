plugins {
    application
}

dependencies {
    implementation(project(":transport"))
    implementation(project(":service"))
}

application {
    applicationName = "ludii-sidecar"
    mainClass.set("com.gabdumal.volvelle.sidecar.MainKt")
}
