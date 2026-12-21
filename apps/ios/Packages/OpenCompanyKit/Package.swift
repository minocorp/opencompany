// swift-tools-version: 6.2
import PackageDescription

let package = Package(
    name: "OpenCompanyKit",
    defaultLocalization: "en",
    platforms: [.iOS(.v26)],
    products: [
        .library(name: "OpenCompanyKit", targets: ["OpenCompanyKit"]),
        .library(name: "OpenCompanyUI", targets: ["OpenCompanyUI"]),
        .library(name: "OpenCompanyCalls", targets: ["OpenCompanyCalls"]),
    ],
    dependencies: [
        .package(url: "https://github.com/groue/GRDB.swift.git", exact: "7.12.1"),
        .package(url: "https://github.com/livekit/client-sdk-swift.git", exact: "2.21.0"),
    ],
    targets: [
        .target(
            name: "OpenCompanyKit",
            dependencies: [.product(name: "GRDB", package: "GRDB.swift")],
            swiftSettings: [.treatAllWarnings(as: .error)]
        ),
        .target(
            name: "OpenCompanyUI",
            dependencies: ["OpenCompanyKit"],
            resources: [.process("Colors.xcassets")],
            swiftSettings: [.treatAllWarnings(as: .error)]
        ),
        .target(
            name: "OpenCompanyCalls",
            dependencies: [
                "OpenCompanyKit",
                "OpenCompanyUI",
                .product(name: "LiveKit", package: "client-sdk-swift"),
            ],
            swiftSettings: [.treatAllWarnings(as: .error)]
        ),
        .testTarget(
            name: "OpenCompanyKitTests",
            dependencies: ["OpenCompanyKit"],
            resources: [.copy("Fixtures")]
        ),
        .testTarget(
            name: "OpenCompanyUITests",
            dependencies: ["OpenCompanyUI"]
        ),
    ]
)
