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
